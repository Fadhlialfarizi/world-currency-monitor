# ==============================================================================
# R/lib/vol_weights.R
# Six volatility models combined with learned weights.
#   Pool    : constant, EWMA(0.94), HAR on absolute returns, GARCH-t, GJR-GARCH-t, FIGARCH-t
#   Weights : "past_loss" (softmax of each currency's past QLIKE) or "xgboost" (one
#             model over all currencies that maps recent behaviour to weights)
# Variances are one-step-ahead and causal: day t uses returns up to t-1 only.
# Needs garch_spec_for() from spc_engine.R.
# ==============================================================================

VOL_MODELS <- c("const", "ewma", "har", "garch", "gjr", "figarch")
VOL_GARCH  <- c(garch = "sGARCH", gjr = "gjrGARCH")

lag1 <- function(x) c(NA, x[-length(x)])
roll_mean <- function(x, k) as.numeric(stats::filter(x, rep(1 / k, k), sides = 1))

har_inputs <- function(a) cbind(1, a, roll_mean(a, 5L), roll_mean(a, 22L))

# FIGARCH(1,d,1) with Student-t errors, on standardized returns. Written out here because
# the rugarch 1.5.4 version crashes R on some of these series and cannot forecast them.
FIGARCH_LAGS <- 250L

figarch_lambda <- function(phi, d, beta, K = FIGARCH_LAGS) {
  k <- seq_len(K)
  delta <- d * cumprod(c(1, (k[-1L] - 1 - d) / k[-1L]))
  as.numeric(stats::filter(c(phi - beta + d, delta[-1L] - phi * delta[-K]), beta, method = "recursive"))
}

# Variance of each day from earlier squared shocks; days before the sample count as average (1)
figarch_var <- function(p, x2) {
  lam <- figarch_lambda(p[["phi"]], p[["d"]], p[["beta"]])
  v <- stats::filter(c(rep(1, FIGARCH_LAGS), x2), c(0, lam), sides = 1)
  p[["omega"]] + as.numeric(v)[-seq_len(FIGARCH_LAGS)]
}

fit_figarch <- function(x) {
  x2 <- x^2
  par <- function(q) list(omega = exp(q[1L]), phi = plogis(q[2L]), d = plogis(q[3L]), beta = plogis(q[4L]), nu = 2.1 + exp(q[5L]))
  nll <- function(q) {
    p <- par(q)
    lam <- figarch_lambda(p$phi, p$d, p$beta)
    if (any(!is.finite(lam)) || min(lam) < 0) return(1e6)
    v <- figarch_var(p, x2)
    if (min(v) <= 0) return(1e6)
    s <- sqrt(v * (p$nu - 2) / p$nu)
    -sum(dt(x / s, p$nu, log = TRUE) - log(s))
  }
  o <- tryCatch(optim(c(log(0.05), qlogis(0.2), qlogis(0.4), qlogis(0.4), log(4)), nll, control = list(maxit = 600L)), error = function(e) NULL)
  if (is.null(o) || o$value >= 1e6) NULL else par(o$par)
}

# Fit every pool member on one training window of percent log returns
fit_vol_pool <- function(ret) {
  mu <- mean(ret); s <- sd(ret); x <- (ret - mu) / s; n <- length(x); a <- abs(x)
  X <- har_inputs(a)[22:(n - 1L), , drop = FALSE]
  b <- qr.coef(qr(X), a[23:n]); b[!is.finite(b)] <- 0
  f <- pmax(as.numeric(X %*% b), 0.05)
  # Variance targeting keeps the long-run level at the sample variance; a free omega can drift to zero
  garch <- lapply(VOL_GARCH, function(type) {
    g <- tryCatch(suppressWarnings(rugarch::ugarchfit(garch_spec_for(type, 0L, 0L, targeting = TRUE), data = x, solver = "hybrid")), error = function(e) NULL)
    if (is.null(g) || rugarch::convergence(g) != 0) return(NULL)
    cf <- rugarch::coef(g); if (all(is.finite(cf))) as.list(cf) else NULL
  })
  list(mu = mu, sd = s, n = n, har = b, har_scale = mean(x[23:n]^2) / mean(f^2), garch = garch, figarch = fit_figarch(x))
}

# One-step variance of each model for every day, plus a path of h steps after the last day
apply_vol_pool <- function(fit, ret, h = 30L) {
  x <- (ret - fit$mu) / fit$sd; n <- length(x); a <- abs(x)
  V <- matrix(NA_real_, n, 6L, dimnames = list(NULL, VOL_MODELS)); A <- matrix(NA_real_, h, 6L, dimnames = list(NULL, VOL_MODELS))
  V[, "const"] <- 1; A[, "const"] <- 1
  ew <- Reduce(function(v, xi) 0.94 * v + 0.06 * xi^2, x, accumulate = TRUE, 1)
  V[, "ewma"] <- ew[1:n]; A[, "ewma"] <- ew[n + 1L]
  hv <- function(m) pmax(as.numeric(m %*% fit$har), 0.05)
  V[, "har"] <- lag1(hv(har_inputs(a))^2 * fit$har_scale)
  path <- tail(a, 22L)
  for (i in seq_len(h)) {
    f <- hv(cbind(1, tail(path, 1L), mean(tail(path, 5L)), mean(tail(path, 22L))))
    A[i, "har"] <- f^2 * fit$har_scale; path <- c(path, f)
  }
  for (m in names(VOL_GARCH)) if (!is.null(fit$garch[[m]])) {
    sp <- garch_spec_for(VOL_GARCH[[m]], 0L, 0L, fit$garch[[m]])
    fl <- tryCatch(rugarch::ugarchfilter(sp, data = x, n.old = min(fit$n, n)), error = function(e) NULL)
    if (is.null(fl)) next
    V[, m] <- as.numeric(rugarch::sigma(fl))^2
    fc <- tryCatch(rugarch::ugarchforecast(sp, data = x, n.ahead = h), error = function(e) NULL)
    if (!is.null(fc)) A[, m] <- as.numeric(rugarch::sigma(fc))^2
  }
  if (!is.null(fit$figarch)) {
    v <- figarch_var(fit$figarch, c(x^2, 0))
    V[, "figarch"] <- v[1:n]
    x2 <- x^2
    for (i in seq_len(h)) { # an expected future shock equals its own variance
      A[i, "figarch"] <- tail(figarch_var(fit$figarch, c(x2, 0)), 1L)
      x2 <- c(x2, A[i, "figarch"])
    }
  }
  clean <- function(M) { M[!is.finite(M)] <- NA; pmax(M, 0.02) * fit$sd^2 }
  list(var = clean(V), ahead = clean(A))
}

# QLIKE against the constant-variance scale, capped so one jump cannot decide the weights
qlike <- function(v, r2, v0) pmin(log(v / v0) + r2 / v, 60)

# What the weight model sees on day t: behaviour of the series up to t-1
vol_features <- function(ret, V) {
  rsd <- function(k) sqrt(pmax(roll_mean(ret^2, k) - roll_mean(ret, k)^2, 1e-12))
  ac  <- function(x, k = 120L) {
    y <- lag1(x); y[1L] <- 0; mx <- roll_mean(x, k); my <- roll_mean(y, k)
    (roll_mean(x * y, k) - mx * my) / sqrt(pmax(roll_mean(x^2, k) - mx^2, 1e-12) * pmax(roll_mean(y^2, k) - my^2, 1e-12))
  }
  s5 <- rsd(5L); s22 <- rsd(22L); s120 <- rsd(120L); m <- roll_mean(ret, 120L)
  k4 <- roll_mean(ret^4, 120L) - 4 * m * roll_mean(ret^3, 120L) + 6 * m^2 * roll_mean(ret^2, 120L) - 3 * m^4
  past <- cbind(log(s5 / s22), log(s22 / s120), k4 / s120^4 - 3, ac(ret), ac(abs(ret)), abs(ret) / s120, roll_mean(ret, 22L) * 22 / s120)
  lv <- log(V)
  F <- cbind(apply(past, 2L, lag1), lv - rowMeans(lv, na.rm = TRUE))
  colnames(F) <- c("sd5_22", "sd22_120", "kurt", "ac_ret", "ac_abs", "last_abs", "move22", colnames(V))
  F
}

softmax_rows <- function(M) { M <- exp(M - apply(M, 1L, max)); M / rowSums(M) }

# Gradient of sum_m w_m * loss_m with w = softmax(margins)
weight_gradient <- function(margin, L) {
  p <- softmax_rows(margin)
  list(grad = p * (L - rowSums(p * L)), hess = pmax(p * (1 - p), 1e-3))
}

# A model without any score gets no weight. Without a single score all models count equally.
past_loss_weights <- function(mean_loss) {
  ok <- is.finite(mean_loss)
  w <- mean_loss
  if (!any(ok)) { w[] <- 1 / length(w); return(w) }
  w[!ok] <- 0
  w[ok] <- softmax_rows(t(-5 * (mean_loss[ok] - min(mean_loss[ok]))))[1L, ]
  w
}

train_weight_model <- function(X, L, rounds = 60L) {
  K <- ncol(L)
  d <- xgboost::xgb.DMatrix(X, label = numeric(nrow(X)), nthread = 1L)
  obj <- function(preds, dtrain) weight_gradient(matrix(preds, ncol = K), L)
  xgboost::xgb.train(
    params = list(num_class = K, max_depth = 3, eta = 0.05, subsample = 0.7, min_child_weight = 50, lambda = 20,
                  base_score = 0, disable_default_eval_metric = 1, seed = 1, nthread = 1),
    data = d, nrounds = rounds, objective = obj, verbose = 0
  )
}

predict_weights <- function(model, X) {
  m <- predict(model, xgboost::xgb.DMatrix(X, nthread = 1L), outputmargin = TRUE)
  w <- softmax_rows(matrix(m, nrow = nrow(X)))
  colnames(w) <- VOL_MODELS
  w
}

# On a day when only some models could be fitted, the others score like the worst one that
# was. A day without any score, or a model that never scored, stays NA.
fill_losses <- function(L) {
  L[!is.finite(L)] <- NA
  never <- colSums(!is.na(L)) == 0L
  worst <- apply(L, 1L, function(r) if (all(is.na(r))) NA_real_ else max(r, na.rm = TRUE))
  bad <- is.na(L) & !never[col(L)]
  L[bad] <- worst[row(L)[bad]]
  L
}

# Train both weighting schemes on the days before the test, score them on the test days and
# return the better one. What is returned is exactly what was scored: the test days never
# reach the stored weights, so the reported QLIKE describes them.
#   H       : per currency V (variances), L (losses), X (features), r2, v0; one row per day
#   teaches : currencies used for training and scoring
choose_weights <- function(H, teaches, test_days) {
  days <- nrow(H[[1L]]$V); test <- seq_len(days) > days - test_days; train <- !test
  part <- function(f) do.call(rbind, lapply(H[teaches], f))
  X <- part(function(h) h$X[train, , drop = FALSE])
  L <- part(function(h) fill_losses(h$L)[train, , drop = FALSE])
  avg <- function(M) past_loss_weights(colMeans(M, na.rm = TRUE))
  # a model that never scored for a currency must not look good to the weight model
  L_xgb <- t(apply(L, 1L, function(r) { r[is.na(r)] <- if (all(is.na(r))) 0 else max(r, na.rm = TRUE); r }))
  model <- train_weight_model(X, L_xgb)
  past <- lapply(H, function(h) avg(fill_losses(h$L)[train, , drop = FALSE]))
  score <- function(weight_of) mean(vapply(teaches, function(cd) {
    h <- H[[cd]]
    mean(qlike(mix_variance(h$V[test, , drop = FALSE], weight_of(cd)), h$r2[test], h$v0[test]), na.rm = TRUE)
  }, numeric(1)))
  result <- list(
    xgboost   = score(function(cd) predict_weights(model, H[[cd]]$X[test, , drop = FALSE])),
    past_loss = score(function(cd) past[[cd]]),
    equal     = score(function(cd) rep(1 / 6, 6)),
    garch     = score(function(cd) as.numeric(VOL_MODELS == "garch"))
  )
  past$default <- avg(L)
  list(method = if (isTRUE(result$xgboost < result$past_loss)) "xgboost" else "past_loss",
       qlike = result, past_loss = past, model = model)
}

# Models that could not be fitted lose their weight to the others
mix_variance <- function(V, W) {
  W <- matrix(W, nrow(V), ncol(V), byrow = is.null(dim(W)), dimnames = dimnames(V))
  W[is.na(V)] <- 0; V[is.na(V)] <- 0
  rowSums(V * W) / rowSums(W)
}

# Today's weights and the 30-day band around the last rate
combined_forecast <- function(y, weights_file, xgb_model = NULL, code, nu = 8, h = 30L) {
  ret <- diff(log(y)) * 100
  if (is.null(weights_file) || length(ret) < 130L) return(NULL)
  pool <- apply_vol_pool(fit_vol_pool(ret), ret, h)
  w <- if (identical(weights_file$method, "xgboost") && !is.null(xgb_model)) {
    # row n+1 = tomorrow: its features are today's data
    F <- vol_features(c(ret, 0), rbind(pool$var, pool$ahead[1L, ]))
    predict_weights(xgb_model, F[nrow(F), , drop = FALSE])[1L, ]
  } else {
    unlist((weights_file$past_loss_weights[[code]] %||% weights_file$past_loss_weights$default))[VOL_MODELS]
  }
  w[is.na(pool$ahead[1L, ])] <- 0; w <- w / sum(w)
  v <- mix_variance(pool$ahead, w)
  nu <- if (is.finite(nu) && nu > 2.6) nu else 8
  band <- function(p) exp(qt(p, nu) * sqrt((nu - 2) / nu) * sqrt(cumsum(v)) / 100)
  last <- tail(y, 1L)
  list(
    weights = w,
    forecast = list(vol_pct = sqrt(v), point = rep(last, h), lo80 = last / band(0.90), hi80 = last * band(0.90),
                    lo95 = last / band(0.975), hi95 = last * band(0.975))
  )
}
