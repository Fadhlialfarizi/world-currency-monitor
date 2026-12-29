# World Currency Monitor: daily control charts for 150 exchange rates

**English** | [Bahasa Indonesia](README.id.md)

Every day this site checks 150 currencies against the US dollar and answers three questions: did a currency move outside its own normal range, did the dollar or the country cause it, and how wide is the likely range for the next 30 trading days.

**Live page:** [fadhlialfarizi.github.io/world-currency-monitor](https://fadhlialfarizi.github.io/world-currency-monitor/). The earlier design is still at [`/classic/`](https://fadhlialfarizi.github.io/world-currency-monitor/classic/).

## Key findings

Numbers from the data up to 25 December 2026.

- **The last rate is hard to beat.** In 60 past starting points per currency, a model clearly beat both the last rate and a simple drift for 43 of 136 floating currencies (31.6%). For 93 currencies the recommended forecast is the last rate itself.
- **The width of the range is more useful than the direction.** Past 95% ranges held the actual rate 94.0% of the time.
- **Combining volatility models helps a little.** On days they had not seen, weights based on past errors scored 0.6322 (QLIKE, lower is better), GARCH-t alone 0.6354, XGBoost weights 0.6364 and equal weights 0.6390. XGBoost is retrained every week and used only when it wins, so it is not in use now.
- **Alarms come in clusters.** Over the last 250 trading days, 1 to 23 currencies a day were outside their limits on nine days out of ten, with a median of 5. One alarm is a reason to look, not a conclusion.
- **On IDR/USD, early 2026 alarms changed direction.** Five signals from January to March were sudden rupiah gains, four in April and May were sudden losses.

## How to read the page

The site opens on a landing page. **Open dashboard** leads to four pages: **Overview**, **Explorer**, **Compare** and **Methodology**. On a computer each page fits on one screen. A currency in **Explorer** has four tabs: **Today**, **Control chart**, **Forecast** and **Details**.

The labels below are the English ones. Press **ID** for Indonesian.

| On the page | What it tells you |
| :--- | :--- |
| **Global Currency Pulse** and the globe | Pink countries weakened against the dollar, lavender countries strengthened. A strong colour means the currency is outside its limits. |
| **Whole move** / **Country part** | Switches the globe between the full move and the part that other currencies did not share. |
| **Most unusual moves** | Currencies ranked by size of the surprise in SD, their own standard deviations. |
| **Is today unusual?** | The thick mark is today, the shaded band is the normal range, the dots are the 20 trading days before. |
| **The dollar, or the country?** | Splits today's move into the part shared with other currencies and the rest. |
| **Control chart** | One point per day. Points outside the dashed limits are signals. **CUSUM** and **EWMA** find slow shifts. |
| **Forecast** | The likely range for the chosen model. Every model stays available in the **Model** menu. |
| **Details**, then **Volatility** | The weight of each volatility model and the score of each weighting method. |

## Methods

**Data.** Daily rates for about two years from [fawazahmed0/currency-api](https://github.com/fawazahmed0/exchange-api). It is one free source, not an official fixing. One-day glitches are repaired and logged in `data/data_anomalies.json`.

**Forecast models.** ARIMA, ARIMA with GARCH-t or GJR-GARCH-t, ETS, Theta, a local level model (KFAS), their equal-weight ensemble, and the last rate as the yardstick. A weekly test with 60 starting points and the Diebold-Mariano test decides whether a model may be recommended over the last rate.

**Range.** Six volatility models (constant, EWMA, HAR, GARCH-t, GJR-GARCH-t, FIGARCH-t) are combined. Each week the XGBoost weights and the past-error weights are scored on days held out in time, and the better one is used.

**Monitoring.** A model is fitted on Phase I, then frozen. Each later day is compared with the forecast made the day before (Phase II). The model is refitted after at most 90 trading days or when a structural break is found. Limits allow for fat tails. CUSUM, EWMA, adaptive EWMA and Nelson rules run on the same residuals, and false discovery control handles testing many currencies at once.

**Dollar or country.** The dollar part comes from the first principal component of all other floating currencies. A currency is never used to explain itself.

**Tried and left out.** Ridge and gradient boosting on top of an AR(1) model had a slightly larger median error than AR(1) alone (0.5% and 0.8%, 73 currencies). Extreme value limits gave an alarm rate of 0.43%, Student-t limits 0.37%, so the simpler limits stayed.

## Limits

- Exchange rates are close to a random walk, so do not read the forecast line as a direction call.
- Fixed currencies have no daily surprise to monitor and show no limits.
- Rates that rarely change can show very large values in SD when they do move.
- This is a statistical tool, not investment advice.

## The study behind it

> Alfarizi, M. F., & Fadani, R. I. (2026). *Deteksi Sinyal Out-of-Control pada Peramalan Nilai Tukar Melalui Pendekatan ARIMA-Control Chart*. Seminar Nasional Statistika XIV, Departemen Statistika FMIPA Universitas Padjadjaran.

The paper fits ARIMA(0,1,3) with drift to 148 daily IDR/USD rates (1 January to 28 May 2026) and puts the residuals on an individuals chart. It finds 9 signals at two standard deviations and none at three. All tables and tests are in [outputs/README.md](outputs/README.md).

![Residual control chart of IDR/USD with two and three standard deviation limits](outputs/figures/03_residual_ichart_dual_limits.png)

## Run it locally

You need R 4.4 or later and Python 3.10 or later. Node 20 or later is only for the page tests.

```bash
Rscript -e "install.packages(c('forecast','tseries','lmtest','rugarch','fracdiff','KFAS','changepoint','strucchange','xgboost','future','future.apply','testthat','ggplot2','scales','qcc','jsonlite'))"
python scripts/fetch_global_fx.py          # update the rates
Rscript R/03_weekly_cv_benchmark.R         # weekly: test the forecast models
Rscript R/05_train_vol_weights.R           # weekly: train the volatility weights
Rscript R/02_global_fx_pipeline.R          # daily: models, monitoring, JSON for the page
python -m http.server 8000 --directory docs
```

Then open <http://localhost:8000>. To see the page only, the last command is enough.

Tests:

```bash
Rscript -e "testthat::test_dir('tests/testthat', stop_on_failure = TRUE)"
node --test tests/js/*.test.mjs
```

GitHub Actions runs the daily update at 02:00 UTC and the weekly steps on Sundays at 03:00 UTC. New data are committed only when all steps and tests pass.

## Files

```text
R/01_arima_control_chart.R     the IDR/USD study
R/02_global_fx_pipeline.R      daily run for all currencies
R/03_weekly_cv_benchmark.R     weekly test of the forecast models
R/05_train_vol_weights.R       weekly training of the volatility weights
R/lib/                         one file per method
data/                          rates and what the runs remember
docs/                          the page, its data, and the earlier design in docs/classic/
outputs/                       figures and tables of the study
tests/                         R and JavaScript tests
```

## Authors and licence

Muhamad Fadhli Alfarizi ([portfolio](https://fadhlialfarizi.github.io), [LinkedIn](https://www.linkedin.com/in/fadhlialfarizi)). Contributor: [Febrianggi](https://github.com/Febrianggi). Code under the [MIT licence](LICENSE); fonts, map and libraries keep their own licences, stored next to them.
