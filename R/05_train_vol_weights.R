# ==============================================================================
# R/05_train_vol_weights.R
# Weekly: learn how to weight the volatility models, compare both weighting schemes
# out of sample, and store the better one for the daily pipeline.
#
# Rule: XGBoost weights are used only if their mean QLIKE on the test days is lower
# than that of the past-loss weights. Otherwise the simpler scheme stays. The stored
# weights are the scored ones; they are not refitted on the test days.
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
MIN_FIT <- 130L # returns the first fit needs, as in combined_forecast()

t0 <- proc.time()[["elapsed"]]
clean <- validate_and_clean_fx(read.csv("data/global_fx_history.csv", check.names = FALSE))
codes <- if (is.null(subset_codes)) clean$codes else intersect(subset_codes, clean$codes)
codes <- Filter(function(cd) classify_fx_regime(clean$series[[cd]])$regime != "pegged", codes)
stop_early <- function(why) { # nothing to learn from is no failure: the stored weights stay in use
  cat("[Volatility weights] ", why, " Stored weights are unchanged.\n", sep = "")
  quit(save = "no", status = 0L)
}
if (!length(codes)) stop_early("No floating currency matches.")
n <- length(clean$dates_chr) - 1L
if (n < HIST + MIN_FIT) stop_early(sprintf("Only %d daily returns, %d are needed.", n, HIST + MIN_FIT))
R <- vapply(codes, function(cd) diff(log(clean$series[[cd]])) * 100, numeric(n))

# Noisy quotes and duplicates get weights too, but do not teach them
teaches <- clean_float_panel(R)
if (!length(teaches)) stop_early("No currency is clean enough to learn from.")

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

best <- choose_weights(H, teaches, TEST)
method <- best$method; result <- best$qlike
weights <- lapply(best$past_loss, function(w) as.list(round(w, 4)))
out <- list(method = method, trained_on = clean$dates_chr[n + 1L - TEST], test_days = TEST, currencies = length(teaches),
            qlike = lapply(result, round, 4), past_loss_weights = weights)

cat(sprintf("[Volatility weights] %d currencies, %d teach, %.0fs | QLIKE: %s | using %s\n", length(codes), length(teaches),
            proc.time()[["elapsed"]] - t0, paste(names(result), sprintf("%.4f", unlist(result)), collapse = ", "), method))

if (is.null(subset_codes)) {
  if (method == "xgboost") {
    xgb.save(best$model, "data/vol_weights_xgb.tmp.json")
    file.rename("data/vol_weights_xgb.tmp.json", "data/vol_weights_xgb.json")
  }
  write_json(out, "data/vol_weights.json.tmp", auto_unbox = TRUE, pretty = TRUE, digits = NA)
  file.rename("data/vol_weights.json.tmp", "data/vol_weights.json")
}
