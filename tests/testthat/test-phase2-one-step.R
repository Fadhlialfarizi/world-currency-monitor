library(testthat)
source("../../R/lib/spc_engine.R")

sim_rate <- function(n, seed) {
  set.seed(seed)
  v <- r <- numeric(n + 100); v[1] <- 1e-5
  for (t in 2:(n + 100)) { v[t] <- 1e-6 + 0.08 * r[t - 1]^2 + 0.85 * v[t - 1]; r[t] <- sqrt(v[t]) * rt(1, 6) * sqrt(4 / 6) }
  100 * exp(cumsum(tail(r, n)))
}
n <- 400L
days <- format(seq(as.Date("2025-01-01"), by = "day", length.out = n + 60L), "%Y-%m-%d")
y <- sim_rate(n, 3)

test_that("Phase II data do not touch the Phase I model or its residuals", {
  a <- monitor_phase2(y, days[1:n])
  y2 <- y; y2[380:n] <- y2[380:n] * 1.2
  b <- monitor_phase2(y2, days[1:n])
  expect_identical(a$lock, b$lock)
  expect_equal(a$est$z[1:379], b$est$z[1:379], tolerance = 1e-8) # nothing before the change moves
  expect_gt(b$est$z[380], b$est$limits$fattail_crit)            # and the shock itself is flagged
})

test_that("a stored model survives JSON, is reused, and is renewed when Phase II gets long", {
  a <- monitor_phase2(y[1:370], days[1:370])
  lock <- jsonlite::fromJSON(jsonlite::toJSON(a$lock, auto_unbox = TRUE, digits = NA, na = "null"), simplifyVector = FALSE)
  b <- monitor_phase2(y[1:390], days[1:390], lock = lock)
  expect_true(b$reused)
  expect_equal(b$est$z[1:370], a$est$z, tolerance = 1e-6)
  expect_equal(b$lock$phase1_end, days[310])
  expect_false(monitor_phase2(y[1:400], days[1:400], lock = modifyList(lock, list(phase1_end = days[300])))$reused)
  expect_false(monitor_phase2(y[1:390], days[1:390], lock = lock, break_date = days[5])$reused)
})

test_that("ARIMA models round-trip and the old registry format triggers a clean calibration", {
  set.seed(9); w <- 100 + cumsum(rnorm(90, 0, 0.1)) # short, so no GARCH
  a <- monitor_phase2(w[1:80], days[1:80])
  expect_equal(a$lock$model$type, "arima")
  lock <- jsonlite::fromJSON(jsonlite::toJSON(a$lock, auto_unbox = TRUE, digits = NA, na = "null"), simplifyVector = FALSE)
  b <- monitor_phase2(w, days[1:90], lock = lock)
  expect_true(b$reused)
  expect_equal(b$est$z[1:80], a$est$z, tolerance = 1e-6)
  old <- list(is_garch_std = TRUE, cl = 0, sigma = 1, fattail_warn = 2.1, fattail_crit = 3.8)
  expect_false(monitor_phase2(y, days[1:n], lock = old)$reused)
})

test_that("out-of-sample alarm rate stays near nominal", {
  al <- lapply(1:12, function(s) monitor_phase2(sim_rate(n, 100 + s), days[1:n])$alarms)
  tot <- function(k) sum(vapply(al, function(a) as.numeric(a[[k]]), 0))
  expect_lt(tot("crit") / tot("days"), 0.015)
  expect_gt(tot("warn") / tot("days"), 0.02)
  expect_lt(tot("warn") / tot("days"), 0.09)
})

test_that("one devaluation alarms on its day, not for months after it", {
  set.seed(9)
  q <- 100 + rnorm(n, sd = 0.2) # managed rate: noise around a level
  q[371:n] <- q[371:n] * 1.15
  m <- monitor_phase2(q, days[1:n])
  expect_gt(abs(m$est$z[371]), m$est$limits$fattail_crit)
  expect_lte(m$alarms$crit, 5)
})

test_that("a currency without a lock today keeps its stored Phase I model", {
  lock <- monitor_phase2(y[1:370], days[1:370])$lock
  stored <- list(AAA = lock, BBB = lock, CCC = lock)
  renewed <- modifyList(lock, list(phase1_end = days[320]))
  # AAA is modelled today, BBB is pegged today, CCC is missing from the feed
  reg <- merge_phase1_locks(stored, list(AAA = list(p1_lock = renewed), BBB = list(p1_lock = NULL)))
  expect_identical(reg, list(AAA = renewed, BBB = lock, CCC = lock))
  expect_true(monitor_phase2(y[1:390], days[1:390], lock = reg$CCC)$reused)
  expect_length(merge_phase1_locks(NULL, list(AAA = list(p1_lock = NULL))), 0)
})

test_that("a short series keeps Phase I inside the data and has a valid Phase II", {
  for (k in c(2L, 20L, 29L, 30L, 31L, 45L, 120L)) {
    p1 <- phase1_length(k)
    expect_true(p1 >= 1L && p1 < k, info = k)
  }
  for (k in c(24L, 30L, 40L)) {
    m <- monitor_phase2(y[1:k], days[1:k])
    expect_false(is.na(m$lock$phase1_end), info = k)
    expect_length(m$est$z, k)
    expect_true(all(is.finite(m$est$z)), info = k)
    expect_equal(m$alarms$days, k - m$p1_n)
    expect_lte(m$alarms$warn, m$alarms$days)
  }
})
