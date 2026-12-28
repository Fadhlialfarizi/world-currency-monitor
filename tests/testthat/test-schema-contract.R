# =======================================================================})

# tests/testthat/test-schema-contract.R
# Verifies Live Staged / Committed JSON Schema v3.0 Contracts & Invariants
# =======================================================================})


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

test_that("the summary says null when there are no volatility weights", {
  vol_w <- NULL
  f <- tempfile(fileext = ".json")
  write_page_json(list(meta = list(vol_weight_method = vol_w$method)), f)
  expect_equal(readLines(f, warn = FALSE), '{"meta":{"vol_weight_method":null}}')
})

test_that("state for the next run changes only together with the page data", {
  root <- tempfile("commit"); staging <- file.path(root, "staging"); target <- file.path(root, "docs")
  dir.create(file.path(staging, "currencies"), recursive = TRUE)
  reg <- file.path(root, "registry.json"); writeLines("old", reg)
  codes <- sprintf("X%02d", 1:50)
  bundle <- function(n) {
    for (cd in codes) write_page_json(list(code = cd), file.path(staging, "currencies", paste0(cd, ".json")))
    write_page_json(list(schema_version = SCHEMA_VERSION, meta = list(a = 1), currencies = lapply(codes[seq_len(n)], function(cd) list(code = cd))),
                    file.path(staging, "summary.json"))
  }
  bundle(3L) # too few currencies: the run is rejected
  state <- stage_state(list(new = 1), reg)
  expect_equal(readLines(reg), "old")
  expect_error(atomic_commit_staged_data(staging, target, state_files = state), "Fail-safe")
  expect_equal(readLines(reg), "old")
  expect_false(file.exists(paste0(reg, ".tmp")))
  bundle(50L)
  atomic_commit_staged_data(staging, target, state_files = stage_state(list(new = 1, rate = 0.0000012345678), reg))
  expect_equal(fromJSON(reg)$new, 1)
  expect_equal(fromJSON(reg)$rate, 0.0000012345678, tolerance = 1e-7)
  expect_true(file.exists(file.path(target, "summary.json")))
  # and the pipeline writes nothing of its own before that point
  code <- readLines("../../R/02_global_fx_pipeline.R")
  expect_false(any(grepl("(^|[^_a-z])write_json\\(|file\\.rename\\(", code)))
})
