# ==============================================================================
# R/lib/dollar_factor.R
# Splits each standardized residual into a part shared with other currencies (the
# dollar moving) and the rest (something about this country):
#   z = beta * f + country
# f is the first principal component of the OTHER currencies, so a currency never
# explains itself. Loadings, beta and limits come from Phase I only.
# Needs clean_float_panel() and compute_fattail_limits().
# ==============================================================================

MIN_PANEL <- 15L

factor_verdict <- function(z, warn, dollar, country, country_z, country_warn) {
  total_out <- abs(z) > warn
  country_out <- abs(country_z) > country_warn
  same_way <- sign(dollar) == sign(country)
  if (!total_out && !country_out) return("normal")
  # the country part alone is unusual, or the dollar pushed the other way and hid it
  if (country_out && (!same_way || abs(dollar) < 0.5 * abs(country))) return("country")
  if (!country_out && abs(dollar) >= abs(country)) return("dollar")
  "both"
}

split_dollar_country <- function(z_mat, ret_mat, warn_vec, p1_n) {
  p1 <- seq_len(p1_n); codes <- colnames(z_mat)
  z_mat[!is.finite(z_mat)] <- 0
  panel <- intersect(clean_float_panel(ret_mat[p1[-1L], , drop = FALSE] * 100), codes)
  panel <- panel[colMeans(z_mat[p1, panel, drop = FALSE] != 0) > 0.8] # a recent break leaves too little history
  if (length(panel) < MIN_PANEL) return(list())
  W <- pmax(pmin(z_mat[, panel], 4.5), -4.5)
  W <- sweep(W, 2, apply(W[p1, ], 2, sd), "/")
  twin <- suppressWarnings(abs(cor(ret_mat[p1, , drop = FALSE], ret_mat[p1, panel]))) > 0.97

  out <- lapply(setNames(codes, codes), function(cd) {
    z <- z_mat[, cd]
    use <- p1[z[p1] != 0]
    others <- setdiff(panel[!(twin[cd, ] %in% TRUE)], cd)
    if (length(use) < 60L || length(others) < MIN_PANEL) return(NULL)
    load <- eigen(crossprod(W[p1, others]), symmetric = TRUE)$vectors[, 1L]
    f <- as.numeric(W[, others] %*% (load * sign(sum(load)))) # positive = other currencies weaker = dollar stronger
    f <- f / sd(f[p1])
    beta <- cov(z[use], f[use]) / var(f[use])
    dollar <- ifelse(z == 0, 0, beta * f)
    country <- z - dollar
    s <- sd(country[use])
    if (!is.finite(beta) || !is.finite(s) || s < 1e-8) return(NULL)
    country_z <- country / s
    lim <- compute_fattail_limits(country_z[use])
    n <- length(z)
    list(beta = beta, r2 = cor(z[use], f[use])^2, dollar = dollar, country = country, country_z = country_z,
         country_warn = lim$fattail_warn, country_crit = lim$fattail_crit,
         verdict = factor_verdict(z[n], warn_vec[[cd]], dollar[n], country[n], country_z[n], lim$fattail_warn))
  })
  Filter(Negate(is.null), out)
}
