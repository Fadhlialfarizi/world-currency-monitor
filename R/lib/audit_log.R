# ==============================================================================
# R/lib/audit_log.R
# Scores saved forecasts against realized rates, next to the no-change forecast,
# and keeps a bounded set of rows per currency so verified ones stay visible.
# ==============================================================================

ape_pct <- function(actual, forecast) {
  if (is.finite(actual) && actual > 0 && is.numeric(forecast)) round(abs(actual - forecast) / actual * 100, 3) else NA_real_
}

build_audit_rows <- function(snapshots, series, dates_chr, max_verified = 8L, max_pending = 4L) {
  rows <- list()
  for (snap in rev(snapshots)) {
    for (cd in intersect(names(snap$forecasts), names(series))) {
      f <- snap$forecasts[[cd]]
      actual <- function(d) {
        i <- if (is.null(d)) NA_integer_ else match(d, dates_chr)
        if (is.na(i)) NA_real_ else series[[cd]][i]
      }
      a5 <- actual(f$date_5d); a30 <- actual(f$date_30d)
      ape_5d <- ape_pct(a5, f$fc_5d); ape_30d <- ape_pct(a30, f$fc_30d)
      rows[[length(rows) + 1L]] <- list(
        origin_date = snap$origin_date, code = cd, model = f$model_label, spot_origin = f$spot_origin,
        target_5d = f$date_5d, fc_5d = f$fc_5d, actual_5d = round(a5, 4), ape_5d = ape_5d,
        naive_ape_5d = ape_pct(a5, f$spot_origin),
        target_30d = f$date_30d, fc_30d = f$fc_30d, actual_30d = round(a30, 4), ape_30d = ape_30d,
        naive_ape_30d = ape_pct(a30, f$spot_origin),
        status = if (is.finite(ape_30d)) "30d Verified" else if (is.finite(ape_5d)) "5d Verified" else "Tracking Live"
      )
    }
  }
  if (!length(rows)) return(rows)
  code <- vapply(rows, function(r) r$code, character(1))
  verified <- vapply(rows, function(r) r$status != "Tracking Live", logical(1))
  # rows are newest first, so the running count within currency and state is the age rank
  rank <- ave(seq_along(rows), code, verified, FUN = seq_along)
  rows[rank <= ifelse(verified, max_verified, max_pending)]
}
