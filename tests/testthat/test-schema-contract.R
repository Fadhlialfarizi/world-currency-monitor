# ==============================================================================
# tests/testthat/test-schema-contract.R
# Verifies Live Staged / Committed JSON Schema v3.0 Contracts & Invariants
# ==============================================================================

library(testthat)
library(jsonlite)
source("../../R/lib/schema_validate.R")

root_data <- "../../docs/data"

test_that("docs/data bundle passes schema v3.0 validation with zero NaN/Inf", {
  skip_if_not(file.exists(file.path(root_data, "summary.json")), "summary.json not generated yet")
  chk <- validate_staged_bundle(root_data, min_currencies = 50L)
  expect_true(chk$ok, info = paste(chk$errors, collapse = "; "))
  expect_gte(chk$n_currencies, 100L)
})

test_that("global_factors.json and cv_summary.json satisfy schema v3.0 invariants", {
  gf_path <- file.path(root_data, "global_factors.json")
  cv_path <- file.path(root_data, "cv_summary.json")

  if (file.exists(gf_path)) {
    gf <- fromJSON(gf_path, simplifyVector = FALSE)
    expect_equal(gf$schema_version, "3.0")
    expect_true(!is.null(gf$multiple_testing$expected_2s))
    expect_true(!is.null(gf$multiple_testing$fdr_q10_count))
    expect_gte(length(gf$hca_clusters), 2L)
    expect_true(gf$stress_index$stress_score_100 >= 0 && gf$stress_index$stress_score_100 <= 100)
  }

  if (file.exists(cv_path)) {
    cv <- fromJSON(cv_path, simplifyVector = FALSE)
    expect_equal(cv$schema_version, "3.0")
    expect_gte(cv$n_origins, 30L)
    expect_true(cv$summary$conformal_cov_80 >= 65 && cv$summary$conformal_cov_80 <= 98)
    expect_true(cv$summary$conformal_cov_95 >= 82 && cv$summary$conformal_cov_95 <= 100)
  }
})

test_that("a missing value reaches the page as null, never as an empty object", {
  f <- tempfile(fileext = ".json")
  write_page_json(list(vol_weights = NULL, forecast = list(combined = NULL, point = 1.5), beta = NA_real_), f)
  expect_equal(readLines(f, warn = FALSE), '{"vol_weights":null,"forecast":{"combined":null,"point":1.5},"beta":null}')
  # and the pipeline has no other way to write a page file
  code <- paste(readLines("../../R/02_global_fx_pipeline.R"), collapse = "\n")
  calls <- regmatches(code, gregexpr("[a-z_]*json\\((?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))*\\)", code, perl = TRUE))[[1L]]
  staged <- grep("staging_dir", calls, value = TRUE)
  expect_gte(length(staged), 5L)
  expect_true(all(startsWith(staged, "write_page_json(")), info = paste(staged, collapse = "\n"))
})

test_that("very small rates keep their precision on the page", {
  f <- tempfile(fileext = ".json")
  rates <- c(0.0000012345678, 0.31187654, 17832.125, 1.5e-9)
  write_page_json(list(point = rates), f)
  expect_equal(fromJSON(f)$point, rates, tolerance = 1e-7)
  # one rule for all files: no call sets its own number of decimals
  code <- paste(readLines("../../R/02_global_fx_pipeline.R"), collapse = "\n")
  calls <- regmatches(code, gregexpr("write_page_json\\((?:[^()]|\\((?:[^()]|\\((?:[^()]|\\([^()]*\\))*\\))*\\))*\\)", code, perl = TRUE))[[1L]]
  expect_length(calls, 5L)
  expect_false(any(grepl("digits", calls)))
})
