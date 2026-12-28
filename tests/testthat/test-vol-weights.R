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
