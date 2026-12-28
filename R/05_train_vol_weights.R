# ==============================================================================
# R/05_train_vol_weights.R
# Weekly: learn how to weight the volatility models, compare both weighting schemes
# out of sample, and store the better one for the daily pipeline.
#
# Rule: XGBoost weights are used only if their mean QLIKE on the test days is lower
# than that of the past-loss weights. Otherwise the simpler scheme stays.
#
# Usage:
#   Rscript R/05_train_vol_weights.R
#   Rscript R/05_train_vol_weights.R --subset=IDR,EUR,JPY   (prints, writes nothing)
# ==============================================================================
suppressPackageStartupMessages({
  library(rugarch)
  library(xgboost)
  library(future)
  library(future.apply)
  library(jsonlite)
})
source("R/lib/data_validation.R")
source("R/lib/regime_breaks.R")
source("R/lib/spc_engine.R")
source("R/lib/vol_weights.R")

arg <- grep("^--subset=", commandArgs(trailingOnly = TRUE), value = TRUE)
subset_codes <- if (length(arg)) strsplit(sub("^--subset=", "", arg[1L]), ",")[[1L]] else NULL
HIST <- 240L # days of one-step forecasts per currency
TEST <- 120L # last days, never used for the weights that are scored on them
STEP <- 40L  # sessions between refits

t0 <- proc.time()[["elapsed"]]
clean <- validate_and_clean_fx(read.csv("data/global_fx_history.csv", check.names = FALSE))
codes <- if (is.null(subset_codes)) clean$codes else intersect(subset_codes, clean$codes)
codes <- Filter(function(cd) classify_fx_regime(clean$series[[cd]])$regime != "pegged", codes)
R <- sapply(codes, function(cd) diff(log(clean$series[[cd]])) * 100)
n <- nrow(R)

# Noisy quotes and duplicates get weights too, but do not teach them
teaches <- clean_float_panel(R)

plan(multisession, workers = min(8L, max(1L, parallel::detectCores() - 1L)))
hist_one <- function(cd) {
  ret <- R[, cd]
  V <- matrix(NA_real_, n, 6L, dimnames = list(NULL, VOL_MODELS)); loss <- V
  for (s in seq(n - HIST, n - 1L, by = STEP)) {
    ix <- (s + 1L):min(n, s + STEP)
    fit <- fit_vol_pool(ret[1:s])
    V[ix, ] <- apply_vol_pool(fit, ret[1:max(ix)], 1L)$var[ix, ]
    # score against what was known when the forecast was made
    loss[ix, ] <- qlike(V[ix, ], (ret[ix] - fit$mu)^2, fit$sd^2)
    attr(loss, "ref") <- c(attr(loss, "ref"), setNames(rep(fit$sd^2, length(ix)), ix))
    attr(loss, "r2")  <- c(attr(loss, "r2"), (ret[ix] - fit$mu)^2)
  }
  ix <- (n - HIST + 1L):n
  list(V = V[ix, ], L = loss[ix, ], X = vol_features(ret, V)[ix, ], v0 = attr(loss, "ref"), r2 = attr(loss, "r2"))
}
H <- future_lapply(codes, hist_one, future.seed = TRUE)
plan(sequential)
names(H) <- codes

day <- seq_len(HIST); train <- day <= HIST - TEST; test <- !train
# A model that failed to fit scores like the worst one that did
fill <- function(L) { bad <- is.na(L); L[bad] <- apply(L, 1L, max, na.rm = TRUE)[row(L)[bad]]; L }
stack <- function(part, rows, who) do.call(rbind, lapply(H[who], function(h) (if (part == "L") fill(h$L) else h[[part]])[rows, , drop = FALSE]))

fit_w <- function(rows) train_weight_model(stack("X", rows, teaches), stack("L", rows, teaches))
score <- function(weight_of) mean(sapply(teaches, function(cd) {
  h <- H[[cd]]
  mean(qlike(mix_variance(h$V[test, ], weight_of(cd)), h$r2[test], h$v0[test]))
}))
trial <- fit_w(train)
result <- list(
  xgboost   = score(function(cd) predict_weights(trial, H[[cd]]$X[test, , drop = FALSE])),
  past_loss = score(function(cd) past_loss_weights(colMeans(fill(H[[cd]]$L)[train, ]))),
  equal     = score(function(cd) rep(1 / 6, 6)),
  garch     = score(function(cd) as.numeric(VOL_MODELS == "garch"))
)
method <- if (result$xgboost < result$past_loss) "xgboost" else "past_loss"

weights <- lapply(H, function(h) as.list(round(past_loss_weights(colMeans(fill(h$L))), 4)))
weights$default <- as.list(round(past_loss_weights(colMeans(stack("L", day, teaches))), 4))
out <- list(method = method, trained_on = max(clean$dates_chr), test_days = TEST, currencies = length(teaches),
            qlike = lapply(result, round, 4), past_loss_weights = weights)

cat(sprintf("[Volatility weights] %d currencies, %d teach, %.0fs | QLIKE: %s | using %s\n", length(codes), length(teaches),
            proc.time()[["elapsed"]] - t0, paste(names(result), sprintf("%.4f", unlist(result)), collapse = ", "), method))

if (is.null(subset_codes)) {
  if (method == "xgboost") {
    xgb.save(fit_w(day > 0), "data/vol_weights_xgb.tmp.json")
    file.rename("data/vol_weights_xgb.tmp.json", "data/vol_weights_xgb.json")
  }
  write_json(out, "data/vol_weights.json.tmp", auto_unbox = TRUE, pretty = TRUE, digits = NA)
  file.rename("data/vol_weights.json.tmp", "data/vol_weights.json")
}
