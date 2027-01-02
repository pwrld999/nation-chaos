# Putting the slow trend rule into the bot

For whoever works on the QuantEdge / APEX code next. The bot's code is not in this repository; this folder holds the research and a rule that is ready to move across.

## What the tests found

| Rule | Markets | 2013 to 2026, after costs |
|---|---|---|
| 20-bar breakout (what the bot ships with) | 7 major currency pairs | Sharpe -0.53; lost 2.8% a year; still negative with no costs |
| Slow trend (average of 50, 100, 200-day breakouts) | 11 currency pairs | Sharpe -0.25 |
| Slow trend | currencies + 2 crude oils + 2 share indices | Sharpe 0.20; 95% range -0.41 to 0.78 |
| Holding the Nasdaq 100, for scale | 1 | Sharpe 0.68 |

Full tables: [REPORT.md](REPORT.md) and [TREND_REPORT.md](TREND_REPORT.md). Daily bars only; the bot's intraday entries, stops and targets were not reproduced.

**What this does and does not justify.** Replacing the 20-bar breakout with the slow trend rule across several asset classes moves the strategy from losing to about break-even. The range still includes zero, and it did worse than simply holding a share index. It is a better default for the demo account. It is not a reason to trade real money.

## What is ready

`strategy/slow_trend.py`: standard library only, no I/O, deterministic.

- `targets(closes_by_market, Config(classes=...))` returns, per market, the signal, the measured volatility, a signed target weight (notional as a fraction of equity) and a plain-language reason built from those numbers.
- `lots_for_weight(...)` turns a weight into lots, rounding towards zero and returning 0 instead of rounding up to the broker minimum.
- `should_trade(...)` skips adjustments smaller than a quarter of the target, to keep turnover down.
- `strategy/test_slow_trend.py`: 20 tests, including no look-ahead and a check that the module makes the same decisions as the research code on real data.

```sh
python3 -m unittest discover -s trading/strategy -v
```

## Changes to make in the bot

1. **Add it as a second decision engine** beside the breakout fixture; do not delete the fixture or its tests.
2. **Daily bars.** Compute targets once, after the daily close, from completed bars only. Trade at the next session. The test traded one full day after the signal, so there is no need to rush the order.
3. **Symbols.** `TESTED_CLASSES` uses generic names. Map them to the broker's real symbols in configuration, read from the terminal, not typed from memory. Leave out any market the broker does not offer; the class weights adjust by themselves.
4. **Existing risk limits stay in charge.** Take the smaller of this rule's size and whatever the bot's own limits allow. Keep `portfolio_scale` at 1.0 to start: that ran at about 4% a year portfolio volatility in the test.
5. **Stops.** The rule was tested with no stop-loss: it exits when the trend signal turns. If the bot requires a broker-held stop on every position, use a wide protective stop only (far enough that a normal week does not touch it) and record that this variant is untested. A tight stop makes it a different strategy from the one measured.
6. **No crypto** by default. Two assets, ten years, and a guessed financing cost are not evidence.
7. **The promotion gate does not move.** Before any live use: replay and walk-forward on the broker's own history for the exact symbols, with the broker's real spreads and swap table, and require the walk-forward result to be clearly positive after costs. On the evidence here it probably will not be.

## What was not tested

Intraday bars; stops and targets; gaps and slippage; the real swap on each instrument (a 1% to 3% a year mark-up was assumed); the shape of the oil futures curve; dividends on index CFDs; bonds, metals and grains (no free public daily data).
