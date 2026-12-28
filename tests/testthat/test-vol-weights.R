library(testthat)
source("../../R/lib/spc_engine.R")
source("../../R/lib/data_validation.R")
source("../../R/lib/vol_weights.R")

set.seed(4)
n <- 360L
v <- r <- numeric(n); v[1] <- 0.1
for (t in 2:n) { v[t] <- 0.01 + 0.1 * r[t - 1]^2 + 0.8 * v[t - 1]; r[t] <- sqrt(v[t]) * rnorm(1) }
fit <- fit_vol_pool(r[1:300])
pool <- apply_vol_pool(fit, r)

test_that("pool variances and features only use the past", {
  r2 <- r; r2[330:n] <- r2[330:n] * 4
  p2 <- apply_vol_pool(fit, r2)
  expect_equal(p2$var[1:330, ], pool$var[1:330, ])
  expect_equal(vol_features(r2, p2$var)[1:330, ], vol_features(r, pool$var)[1:330, ])
  expect_true(all(pool$var > 0, na.rm = TRUE) && all(pool$ahead > 0, na.rm = TRUE))
})

test_that("the path ahead starts where the next filtered variance lands", {
  nxt <- apply_vol_pool(fit, c(r, 0))$var[n + 1L, ]
  expect_equal(pool$ahead[1L, ], nxt, tolerance = 1e-6)
})

test_that("weights are a proper mix and the gradient is right", {
  L <- matrix(rnorm(12), 2); m <- matrix(rnorm(12), 2)
  loss <- function(m) sum(softmax_rows(m) * L)
  num <- m; for (k in seq_along(m)) { d <- m; d[k] <- d[k] + 1e-5; num[k] <- (loss(d) - loss(m)) / 1e-5 }
  expect_equal(weight_gradient(m, L)$grad, num, tolerance = 1e-3)
  w <- past_loss_weights(c(1, 2, 3, 1, 1, 9))
  expect_equal(sum(w), 1); expect_true(all(w >= 0)); expect_gt(w[1], w[2])
  V <- rbind(c(1, NA, 3)); expect_equal(mix_variance(V, c(0.25, 0.5, 0.25)), 2) # NA model drops out
})

test_that("the weight model learns which model to trust and predicts row by row", {
  skip_if_not_installed("xgboost")
  X <- matrix(runif(2000 * 3), ncol = 3)
  L <- matrix(1, 2000, 6); L[X[, 1] > 0.5, 2] <- -2; L[X[, 1] <= 0.5, 5] <- -2
  m <- train_weight_model(X, L)
  w <- predict_weights(m, rbind(c(0.9, 0.5, 0.5), c(0.1, 0.5, 0.5)))
  expect_equal(rowSums(w), c(1, 1), tolerance = 1e-6)
  expect_equal(unname(apply(w, 1, which.max)), c(2, 5))
  f <- tempfile(fileext = ".json"); xgboost::xgb.save(m, f)
  expect_equal(predict_weights(xgboost::xgb.load(f), X[1:5, ]), predict_weights(m, X[1:5, ]), tolerance = 1e-6)
})

test_that("bands are ordered, positive and centred on the last rate; no weights file means no band", {
  y <- 15000 * exp(cumsum(c(0, r)) / 100)
  w <- list(method = "past_loss", past_loss_weights = list(default = as.list(setNames(rep(1 / 6, 6), VOL_MODELS))))
  f <- combined_forecast(y, w, code = "XXX")$forecast
  expect_true(all(0 < f$lo95 & f$lo95 < f$lo80 & f$lo80 < f$point & f$point < f$hi80 & f$hi80 < f$hi95))
  expect_true(all(diff(f$hi95) > 0))
  expect_equal(f$point[30], tail(y, 1))
  expect_null(combined_forecast(y, NULL, code = "XXX"))
})

test_that("duplicates and bouncing quotes stay out of the learning panel", {
  a <- rnorm(300); b <- rnorm(300); noise <- diff(rnorm(301))
  expect_equal(clean_float_panel(cbind(A = a, B = b, COPY = a + rnorm(300, sd = 0.01), NOISE = noise)), c("A", "B"))
})

# A panel in the shape R/05 builds, with six models of different quality
panel <- function(days = 200L) {
  one <- function(k) {
    set.seed(k)
    r2 <- rexp(days); V <- matrix(rep(c(1, 1.5, 0.7, 2, 3, 0.5), each = days), days, dimnames = list(NULL, VOL_MODELS))
    list(V = V, L = qlike(V, r2, 1), X = matrix(rnorm(days * 13), days), r2 = r2, v0 = rep(1, days))
  }
  list(AAA = one(1), BBB = one(2))
}

test_that("the test days never reach the stored weights, so the reported score describes them", {
  skip_if_not_installed("xgboost")
  H <- panel(); a <- choose_weights(H, names(H), 80L)
  late <- 121:200
  H2 <- lapply(H, function(h) { h$r2[late] <- h$r2[late] * 9; h$L[late, ] <- h$L[late, 6:1] * 3; h$X[late, ] <- -h$X[late, ]; h })
  b <- choose_weights(H2, names(H2), 80L)
  probe <- H$AAA$X[1:20, ]
  expect_identical(a$past_loss, b$past_loss)
  expect_equal(predict_weights(a$model, probe), predict_weights(b$model, probe))
  expect_false(isTRUE(all.equal(a$qlike, b$qlike)))
  # the reported number is the score of the stored model itself
  own <- mean(sapply(H, function(h) mean(qlike(mix_variance(h$V[late, ], predict_weights(a$model, h$X[late, ])), h$r2[late], h$v0[late]))))
  expect_equal(a$qlike$xgboost, own)
})

test_that("a model without a single score gets no weight", {
  L <- cbind(c(1, 1), c(2, 2), NA); L[1, 2] <- NA
  expect_equal(fill_losses(L), cbind(c(1, 1), c(1, 2), NA_real_))
  expect_true(all(is.na(fill_losses(matrix(NA_real_, 2, 3)))))
  w <- past_loss_weights(c(1, 2, -Inf, NaN))
  expect_equal(w[3:4], c(0, 0)); expect_equal(sum(w), 1); expect_gt(w[1], w[2])
  expect_equal(past_loss_weights(rep(NA_real_, 4)), rep(0.25, 4))
  skip_if_not_installed("xgboost")
  H <- lapply(panel(), function(h) { h$V[, 4] <- NA; h$L[, 4] <- NA; h })
  best <- choose_weights(H, names(H), 80L)
  expect_true(all(sapply(best$past_loss, `[[`, "garch") == 0))
  expect_true(all(is.finite(unlist(best$qlike[c("xgboost", "past_loss", "equal")]))))
})

# Runs the real script in a copy of the project
run_training <- function(rows, args = character()) {
  root <- tempfile("weights"); dir.create(file.path(root, "data"), recursive = TRUE)
  file.copy("../../R", root, recursive = TRUE)
  hist <- readLines("../../data/global_fx_history.csv")
  writeLines(c(hist[1L], tail(hist[-1L], rows)), file.path(root, "data", "global_fx_history.csv"))
  writeLines("{\"method\": \"kept\"}", file.path(root, "data", "vol_weights.json"))
  old <- setwd(root); on.exit(setwd(old))
  out <- suppressWarnings(system2(file.path(R.home("bin"), "Rscript"), c("R/05_train_vol_weights.R", args), stdout = TRUE, stderr = TRUE))
  list(status = attr(out, "status") %||% 0L, out = paste(out, collapse = "\n"), stored = readLines("data/vol_weights.json"))
}

test_that("a subset without a match or a short history ends cleanly and keeps the stored weights", {
  for (p in c("xgboost", "rugarch", "future.apply")) skip_if_not_installed(p)
  none <- run_training(400L, "--subset=ZZZ")
  expect_equal(none$status, 0L, info = none$out)
  expect_match(none$out, "No floating currency matches")
  short <- run_training(150L) # validate_and_clean_fx accepts 120 days and more
  expect_equal(short$status, 0L, info = short$out)
  expect_match(short$out, "Only 149 daily returns")
  expect_equal(short$stored, "{\"method\": \"kept\"}")
})

test_that("the weekly commit step works without a weights file", {
  skip_on_os("windows"); skip_if(Sys.which("git") == "")
  yml <- readLines("../../.github/workflows/weekly-cv-benchmark.yml")
  from <- grep("git add data/cv_registry.json", yml); to <- grep("git diff --staged --quiet", yml) - 1L
  root <- tempfile("commit"); dir.create(file.path(root, "data"), recursive = TRUE); dir.create(file.path(root, "docs", "data"), recursive = TRUE)
  old <- setwd(root); on.exit(setwd(old))
  writeLines("{}", "data/cv_registry.json"); writeLines("{}", "docs/data/cv_summary.json")
  writeLines(c("set -e", "git init -q .", yml[from:to]), "step.sh")
  staged <- function() { st <- system2("bash", c("-e", "step.sh"), stdout = FALSE, stderr = FALSE); list(st, system2("git", c("diff", "--cached", "--name-only"), stdout = TRUE)) }
  expect_equal(staged(), list(0L, c("data/cv_registry.json", "docs/data/cv_summary.json")))
  writeLines("{}", "data/vol_weights.json")
  expect_true("data/vol_weights.json" %in% staged()[[2L]])
})
