# The slow trend rule and the bot

Status on 2027-01-02: the rule is in the bot's code (repository `quantedge`, branch `claude/slow-trend-strategy`, `docs/APEX_SLOWTREND.md`). It is off by default, demo only, and refused for a live account. This folder holds the research behind it.

## What the tests found

| Rule | Markets | 2013 to 2026, after costs |
|---|---|---|
| 20-bar breakout (what the bot ships with) | 7 major currency pairs | Sharpe -0.53; lost 2.8% a year; still negative with no costs |
| Slow trend, first test (position re-sized daily, equal risk per asset class, no stop) | 11 currency pairs | Sharpe -0.25 |
| Slow trend, first test | currencies + 2 crude oils + 2 share indices | Sharpe 0.20; 95% range -0.41 to 0.78 |
| **Slow trend as the bot trades it** (one position per trend, same risk on every trade, protective stop) | the same 15 markets | **Sharpe -0.05; 95% range -0.59 to 0.49** |
| Holding the Nasdaq 100, for scale | 1 | Sharpe 0.68 |

Full tables: [REPORT.md](REPORT.md), [TREND_REPORT.md](TREND_REPORT.md) and [BOT_RULE_REPORT.md](BOT_RULE_REPORT.md). Daily bars only.

**What this does and does not justify.** Swapping the 20-bar breakout for the slow trend rule moves the strategy from losing to about zero. It does not make money on this evidence, and it did worse than holding a share index. It is the less bad choice for the demo account. It is not a reason to trade real money, and no version of it gets near £5,000 a month on a small account.

The bot's version scores lower than the first test mainly because the bot risks the same amount on every trade, so the 11 currency pairs (the weakest group) carry most of the result. With equal risk per asset class it scores 0.17 (range -0.39 to 0.72): still not distinguishable from zero.

## What was built in the bot

- `apex/strategy_slowtrend.py`: the rule on completed daily bars, Decimal maths, one position per trend, no re-entry after a stop.
- A signal exit in the worker: the position is closed when the trend signal no longer matches it. A strategy can only ask for a close; sizing and every limit stay with the risk engine.
- A bug fix that applies to both strategies: a signal first seen hours late (new symbol, runner restarted) used to be entered at the current price. It is now recorded and skipped.
- `--strategy slowtrend` on the runner, `QE_APEX_STRATEGY=slowtrend` for the start scripts.
- 20 new tests; the bot's whole backend suite passes (2,171 passed, 103 skipped for missing data files and network). The bot's detector matched this folder's research code on 73,756 real daily bars.

## What is in this folder

- `edge_study.py` → `REPORT.md`: the 20-bar breakout test.
- `trend_portfolio.py` → `TREND_REPORT.md`: the first slow trend test.
- `bot_rule_check.py` → `BOT_RULE_REPORT.md`: the slow trend rule under the bot's constraints.
- `strategy/slow_trend.py` and its 20 tests: a standalone version of the rule (target weights). The bot does not import it; it was the reference for the bot's own module.

```sh
python3 trading/bot_rule_check.py --offline
python3 -m unittest discover -s trading/strategy -v
```

## Before any live use

Replay and walk-forward on the broker's own history for the exact symbols, with the broker's real spreads and swap table, and require the result to be clearly positive after costs. On the evidence here it probably will not be.

## What was not tested

Intraday bars; stops touched inside the day (only daily closes were checked); take-profit targets; gaps and slippage; the real swap on each instrument (a 1% to 3% a year mark-up was assumed); the shape of the oil futures curve; dividends on index CFDs; bonds, metals and grains (no free public daily data).
