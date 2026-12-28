library(testthat)
source("../../R/lib/data_validation.R")
source("../../R/lib/spc_engine.R")
source("../../R/lib/dollar_factor.R")

set.seed(8)
n <- 400L; k <- 24L
f <- rnorm(n); b <- seq(0.2, 0.9, length.out = k)
z <- sapply(b, function(bi) bi * f + sqrt(1 - bi^2) * rnorm(n))
colnames(z) <- sprintf("C%02d", seq_len(k))
warn <- setNames(rep(2, k), colnames(z))
run <- function(z) split_dollar_country(z, z / 200, warn, 340L)
s <- run(z)

test_that("parts add up and betas are recovered", {
  expect_length(s, k)
  for (x in names(s)) expect_equal(s[[x]]$dollar + s[[x]]$country, unname(z[, x]))
  expect_gt(cor(vapply(s, `[[`, 0, "beta"), b), 0.95)
  expect_lt(sd(s$C24$country), sd(z[, "C24"]) * 0.7)
})

test_that("a currency never explains itself and Phase II never moves beta", {
  z2 <- z; z2[, "C24"] <- z2[, "C24"] + rnorm(n, sd = 0.3)
  a <- s$C24$dollar / s$C24$beta; c2 <- run(z2)$C24
  expect_equal(c2$dollar / c2$beta, a)
  z3 <- z; z3[341:n, ] <- z3[341:n, ] * 5
  expect_equal(run(z3)$C10$beta, s$C10$beta)
})

test_that("verdict covers every case", {
  v <- function(z, d, cz) factor_verdict(z, 2, d, z - d, cz, 2)
  expect_equal(v(0.5, 0.3, 0.2), "normal")
  expect_equal(v(3, 2.6, 0.5), "dollar")
  expect_equal(v(3, 0.4, 2.8), "country")
  expect_equal(v(0.5, -2, 2.7), "country") # hidden by the dollar moving the other way
  expect_equal(v(4, 2, 2.4), "both")
  expect_equal(v(2.2, 0.8, 1.6), "both")
})

test_that("small panels, empty and broken columns are safe", {
  expect_length(run(z[, 1:10]), 0)
  z4 <- cbind(z, FLAT = 0, BAD = c(NA, rnorm(n - 1)))
  out <- split_dollar_country(z4, z4 / 200, c(warn, FLAT = 2, BAD = 2), 340L)
  expect_null(out$FLAT)
  expect_true(all(is.finite(out$BAD$country)))
})
