# The slow trend rule as the bot trades it

Data through 2026-12-31. 15 markets (currencies, oil, two stock indices; no crypto). Run once, nothing tuned. Produced by `trading/bot_rule_check.py`.

The first test (`TREND_REPORT.md`) re-sized a position every day and used no stop. The bot opens one whole position per trend, sizes it once from its protective stop, closes it when the signal's sign changes, and does not go back into a trend after its stop was hit. This is the same rule under those constraints.

## Result, all 15 markets together, after costs

| Version | 2013-2026 Sharpe | 95% range | Yearly return at 10% risk | Worst fall | Losing years | 2000-2026 Sharpe | 1975-1999 Sharpe |
|---|---|---|---|---|---|---|---|
| Stop at 3 x average daily move | -0.08 | -0.63 to 0.47 | -0.8% | -49.8% | 7 of 14 | 0.14 | 0.81 |
| Stop at 4.5 x average daily move | -0.05 | -0.59 to 0.49 | -0.5% | -48.1% | 8 of 14 | 0.13 | 0.86 |
| Stop at 6 x average daily move | -0.10 | -0.65 to 0.42 | -1.0% | -50.4% | 8 of 14 | 0.08 | 0.85 |
| No stop (signal exit only) | -0.15 | -0.67 to 0.37 | -1.5% | -52.4% | 8 of 14 | 0.05 | 0.83 |

## Currencies only

| Version | 2013-2026 Sharpe | 95% range | 2000-2026 Sharpe | 1975-1999 Sharpe |
|---|---|---|---|---|
| Stop at 3 x average daily move | -0.12 | -0.66 to 0.41 | 0.14 | 0.83 |
| Stop at 4.5 x average daily move | -0.12 | -0.65 to 0.40 | 0.12 | 0.89 |
| Stop at 6 x average daily move | -0.17 | -0.70 to 0.35 | 0.08 | 0.88 |
| No stop (signal exit only) | -0.16 | -0.68 to 0.34 | 0.08 | 0.85 |

## Equal risk per class instead (currencies, oil, indices each a third, as in the first test)

The bot does not do this today: it risks the same amount on every trade.

| Version | 2013-2026 Sharpe | 95% range | 2000-2026 Sharpe | Currencies alone | Oil alone | Indices alone |
|---|---|---|---|---|---|---|
| Stop at 3 x average daily move | 0.09 | -0.47 to 0.64 | 0.15 | -0.12 | 0.06 | 0.05 |
| Stop at 4.5 x average daily move | 0.17 | -0.39 to 0.72 | 0.14 | -0.12 | 0.03 | 0.22 |
| Stop at 6 x average daily move | 0.14 | -0.43 to 0.69 | 0.10 | -0.17 | 0.01 | 0.17 |
| No stop (signal exit only) | 0.02 | -0.54 to 0.58 | 0.03 | -0.16 | -0.07 | 0.08 |

## Trades since 2013

| Version | Trades | Closed by the stop | Median days held | Trades that moved the right way |
|---|---|---|---|---|
| Stop at 3 x average daily move | 626 | 70.0% | 17 | 20.6% |
| Stop at 4.5 x average daily move | 622 | 55.3% | 27 | 26.4% |
| Stop at 6 x average daily move | 621 | 38.3% | 41 | 29.1% |
| No stop (signal exit only) | 620 | 0.0% | 50 | 32.1% |

## What this means

- With the middle stop the 2013-2026 Sharpe is -0.05, and the 95% range (-0.59 to 0.49) includes zero. There is no demonstrated edge.
- That is lower than the 0.20 of the first test. Most of the difference is weighting: the first test gave currencies, oil and indices a third of the risk each, and currencies are the weakest group.
- It is still better than the 20-bar breakout the bot shipped with (-0.53 on daily currency data, 2013-2026), which lost in 9 years of 14.
- A Sharpe of 1 is usually the least a strategy needs to be worth running with real money. None of these reach it.
- The stop distance here is built from daily closes because the free data has no highs or lows. The bot's own stop (3 x the 20-day average true range) is somewhere between the rows above. Stops seen only at the close miss intraday touches.
- Equal risk per trade means the 11 currency pairs carry most of the result.
- Costs are estimates (1 to 5 basis points a side, 1% to 3% a year financing). A broker's real spreads, swaps and slippage will differ.

This is a test on past prices. It is not a forecast and not financial advice.
