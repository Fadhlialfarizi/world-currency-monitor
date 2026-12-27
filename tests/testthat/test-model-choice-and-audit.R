library(testthat)
source("../../R/lib/audit_log.R")
source("../../R/lib/global_factors.R")

days <- format(seq(as.Date("2026-01-01"), by = "day", length.out = 60), "%Y-%m-%d")

test_that("verified forecasts stay visible with many currencies and are compared with the last rate", {
  codes <- sprintf("C%02d", 1:18)
  series <- setNames(lapply(codes, function(x) seq(100, 159)), codes)
  snaps <- lapply(1:20, function(i) list(
    origin_date = days[i],
    forecasts = setNames(lapply(codes, function(x) list(
      model_label = "X", spot_origin = 99 + i, fc_5d = 104 + i, fc_30d = 99 + i,
      date_5d = days[i + 5L], date_30d = days[i + 30L])), codes)
  ))
  rows <- build_audit_rows(snaps, lapply(series, function(y) y[1:24]), days[1:24])
  status <- vapply(rows, function(r) r$status, "")
  expect_equal(sum(status == "5d Verified"), 18L * 8L)
  expect_equal(sum(status == "Tracking Live"), 18L * 1L)
  v <- Filter(function(r) r$status == "5d Verified", rows)[[1]]
  expect_equal(v$ape_5d, 0)
  expect_gt(v$naive_ape_5d, 0)
  expect_equal(build_audit_rows(list(), series, days), list())
})

test_that("typical daily alarm range comes from the history, not from independence", {
  set.seed(1)
  shared <- rnorm(300, sd = 2)
  z <- sapply(1:20, function(i) shared + rnorm(300, sd = 0.2)); colnames(z) <- sprintf("C%02d", 1:20)
  last <- z[300, ]
  out <- compute_global_factors(z, z / 100, rep("2026-01-01", 300), last, rep(0.5, 20), abs(last) > 2, abs(last) > 3,
                                warn_vec = rep(2, 20))$multiple_testing$typical_2s
  expect_equal(out$days, 250)
  expect_equal(out$high, 20) # they all alarm together, far above 20 * 0.0455
})

test_that("pipeline recommends naive without a significant gain and never swaps the ensemble", {
  src <- readLines("../../R/02_global_fx_pipeline.R")
  expect_true(any(grepl('rec_id <- if (dm_beats) rec_active_raw else "naive"', src, fixed = TRUE)))
  expect_false(any(grepl('rec_active_raw == "ensemble"', src, fixed = TRUE)))
})
