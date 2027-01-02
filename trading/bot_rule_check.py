#!/usr/bin/env python3
"""
Checks the slow trend rule AS THE BOT TRADES IT, not as it was first tested.

trend_portfolio.py tested a position that is proportional to the signal, re-sized every day to a
volatility target, with no stop. The bot (quantedge: apex/strategy_slowtrend.py) cannot do that:
it opens one whole position when the signal's sign turns, sizes it once from a protective stop
distance, holds it unchanged, closes it when the sign no longer matches, and does not re-enter a
trend after its stop was hit. This script runs those rules on the same data and costs.

What is approximated, because the free data has daily closes only (no highs or lows):
* the bot's stop is 3 x the 20-day average true range. Here the distance is K x the 20-day mean
  absolute close-to-close move, run for K = 3, 4.5 and 6. True range is larger than the
  close-to-close move, so the bot's real stop sits between those (roughly K = 3.5 to 5);
* a stop is only seen at a daily close and is filled at that close (worse than the stop level).
  Intraday touches that recover by the close are missed.

Timing is the same as the other studies: decided on the close of day t, traded at the close of
day t+1. One run, one set of rules, nothing tuned. Not financial advice.

Usage:  python3 trading/bot_rule_check.py [--offline]
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from edge_study import DAYS, block_bootstrap_sharpe, breakout_position, stats  # noqa: E402
from trend_portfolio import ERAS, LOOKBACKS, M, START, US_RATE, at_10_vol, combine, daily_rate, series  # noqa: E402

HERE = Path(__file__).resolve().parent
RISK_PER_TRADE = 0.005          # fraction of the account lost if the stop is hit at its level
MAX_WEIGHT = 3.0                # cap on one position's size as a multiple of the account
STOP_K = [3.0, 4.5, 6.0]
SIZING_K_NO_STOP = 4.5          # the no-stop comparison row is sized like the middle case
CLASSES = ["currencies", "energy", "indices"]          # crypto is excluded: under three years of history


def bot_market(name: str, k: float, offline: bool, use_stop: bool = True) -> tuple[pd.DataFrame, list]:
    sid, cls, quote, rate_sid, cost, markup = M[name]
    close = series(sid, offline)
    if cls in START:
        close = close.loc[START[cls]:]
    if name == "WTI":
        close = close[close > 1]
    c = close.to_numpy()
    sig = sum(breakout_position(close, n) for n in LOOKBACKS) / len(LOOKBACKS)
    target = np.sign(sig.to_numpy())
    target[: max(LOOKBACKS) + 1] = 0                     # nothing until every lookback has been evaluated
    mad = close.diff().abs().rolling(20).mean().to_numpy()

    diff = np.zeros(len(c))                              # yearly carry earned per unit of signed weight
    fund = np.zeros(len(c))                              # yearly financing paid per unit of long weight
    if cls == "currencies":
        rf, _ = daily_rate(rate_sid, close.index, offline)
        us, _ = daily_rate(US_RATE, close.index, offline)
        d = (rf - us) if quote == "base" else (us - rf)
        diff = d.fillna(0.0).to_numpy()
    elif cls == "indices":
        rf, _ = daily_rate(rate_sid, close.index, offline)
        target[rf.isna().to_numpy()] = 0                 # no local short rate yet: not traded
        fund = rf.fillna(0.0).to_numpy()

    pnl = np.zeros(len(c))
    weight = np.zeros(len(c))
    trades = []
    units = 0.0                                          # signed, per 1.0 of account
    direction = 0
    stop = entry_px = 0.0
    entry_i = -1
    run_dir, run_filled = 0, False
    pending_exit, pending_entry = False, 0
    for i in range(1, len(c)):
        day = 0.0
        if units != 0.0:
            w_prev = units * c[i - 1]
            day += units * (c[i] - c[i - 1]) + w_prev * diff[i] / DAYS - w_prev * fund[i] / DAYS
            day -= abs(w_prev) * markup / DAYS
        closed = None
        if units != 0.0 and pending_exit:
            closed = "signal"
        elif units != 0.0 and use_stop and ((direction > 0 and c[i] <= stop) or (direction < 0 and c[i] >= stop)):
            closed = "stop"
        if closed:
            day -= abs(units * c[i]) * cost
            trades.append({"market": name, "in": str(close.index[entry_i].date()), "out": str(close.index[i].date()),
                           "days": i - entry_i, "exit": closed, "direction": direction,
                           "move": direction * (c[i] / entry_px - 1)})
            units, direction = 0.0, 0
        elif units == 0.0 and pending_entry != 0 and not math.isnan(mad[i]) and mad[i] > 0:
            dist = k * mad[i]
            w = min(MAX_WEIGHT, RISK_PER_TRADE / (dist / c[i]))
            direction = pending_entry
            units = direction * w / c[i]
            stop, entry_px, entry_i = c[i] - direction * dist, c[i], i
            run_filled = True
            day -= w * cost
        pnl[i] = day
        weight[i] = units * c[i]
        t = int(target[i])                               # decisions on today's close, traded tomorrow
        if t != run_dir:
            run_dir, run_filled = t, False
        pending_exit = units != 0.0 and t != direction
        pending_entry = t if (units == 0.0 and t != 0 and not run_filled) else 0
    return pd.DataFrame({"net": pnl, "weight": weight}, index=close.index), trades


def portfolio(per: dict, classes: list) -> pd.Series:
    """What the bot does: every trade risks the same fraction, so market P&L simply adds up."""
    df = pd.DataFrame({n: per[n]["net"] for n in per if M[n][1] in classes})
    df = df[df.index.dayofweek < 5]
    s = df.sum(axis=1, min_count=1).dropna()
    live = pd.DataFrame({n: per[n]["weight"] for n in per if M[n][1] in classes}).reindex(s.index).abs().sum(axis=1) > 0
    return s.loc[live.idxmax():] if live.any() else s


def era_rows(r: pd.Series) -> dict:
    out = {}
    for label, a, b in ERAS + [("2000-2026", "2000", "2026")]:
        part = r.loc[a:b]
        st = stats(part)
        if st:
            lo, hi, p0 = block_bootstrap_sharpe(part)
            out[label] = {"sharpe": st["sharpe"], "ann_return_at_10_vol": at_10_vol(part)["ann_return"],
                          "max_drawdown_at_10_vol": at_10_vol(part)["max_drawdown"], "losing_years": st["losing_years"],
                          "n_years": st["n_years"], "ci_low": lo, "ci_high": hi, "p_sharpe_le_0": p0,
                          "ann_vol_unscaled": st["ann_vol"]}
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true")
    args = ap.parse_args()
    names = [n for n in M if M[n][1] in CLASSES]
    cases = [(f"Stop at {k:g} x average daily move", k, True) for k in STOP_K] + [("No stop (signal exit only)", SIZING_K_NO_STOP, False)]
    R = {"risk_per_trade": RISK_PER_TRADE, "lookbacks": LOOKBACKS, "markets": names, "cases": {}}
    for label, k, use_stop in cases:
        per, trades = {}, []
        for n in names:
            per[n], t = bot_market(n, k, args.offline, use_stop)
            trades += t
        since = [t for t in trades if t["in"] >= "2013"]
        R["cases"][label] = {
            "all": era_rows(portfolio(per, CLASSES)),
            "currencies": era_rows(portfolio(per, ["currencies"])),
            "class_balanced": era_rows(combine(per, CLASSES)),
            "by_class_2013_2026": {cls: stats(portfolio(per, [cls]).loc["2013":"2026"]).get("sharpe") for cls in CLASSES},
            "trades_since_2013": len(since),
            "stopped_share_since_2013": (sum(t["exit"] == "stop" for t in since) / len(since)) if since else None,
            "median_days_held_since_2013": float(np.median([t["days"] for t in since])) if since else None,
            "win_share_since_2013": (sum(t["move"] > 0 for t in since) / len(since)) if since else None,
        }
        R["data_through"] = str(max(df.index[-1] for df in per.values()).date())
    (HERE / "bot_rule_results.json").write_text(json.dumps(R, indent=2))
    write_report(R)
    print((HERE / "BOT_RULE_REPORT.md").read_text())


def f2(x):
    return "n/a" if x is None else f"{x:.2f}"


def pc(x):
    return "n/a" if x is None else f"{100 * x:.1f}%"


def write_report(R):
    L = ["# The slow trend rule as the bot trades it", "",
         f"Data through {R['data_through']}. {len(R['markets'])} markets (currencies, oil, two stock indices; no crypto). "
         "Run once, nothing tuned. Produced by `trading/bot_rule_check.py`.", "",
         "The first test (`TREND_REPORT.md`) re-sized a position every day and used no stop. The bot opens one whole "
         "position per trend, sizes it once from its protective stop, closes it when the signal's sign changes, and does "
         "not go back into a trend after its stop was hit. This is the same rule under those constraints.", "",
         "## Result, all 15 markets together, after costs", "",
         "| Version | 2013-2026 Sharpe | 95% range | Yearly return at 10% risk | Worst fall | Losing years | 2000-2026 Sharpe | 1975-1999 Sharpe |",
         "|---|---|---|---|---|---|---|---|"]
    for label, case in R["cases"].items():
        a = case["all"]
        e = a.get("2013-2026", {})
        L.append(f"| {label} | {f2(e.get('sharpe'))} | {f2(e.get('ci_low'))} to {f2(e.get('ci_high'))} | "
                 f"{pc(e.get('ann_return_at_10_vol'))} | {pc(e.get('max_drawdown_at_10_vol'))} | "
                 f"{e.get('losing_years')} of {e.get('n_years')} | {f2(a.get('2000-2026', {}).get('sharpe'))} | "
                 f"{f2(a.get('1975-1999', {}).get('sharpe'))} |")
    L += ["", "## Currencies only", "",
          "| Version | 2013-2026 Sharpe | 95% range | 2000-2026 Sharpe | 1975-1999 Sharpe |", "|---|---|---|---|---|"]
    for label, case in R["cases"].items():
        a = case["currencies"]
        e = a.get("2013-2026", {})
        L.append(f"| {label} | {f2(e.get('sharpe'))} | {f2(e.get('ci_low'))} to {f2(e.get('ci_high'))} | "
                 f"{f2(a.get('2000-2026', {}).get('sharpe'))} | {f2(a.get('1975-1999', {}).get('sharpe'))} |")
    L += ["", "## Equal risk per class instead (currencies, oil, indices each a third, as in the first test)", "",
          "The bot does not do this today: it risks the same amount on every trade.", "",
          "| Version | 2013-2026 Sharpe | 95% range | 2000-2026 Sharpe | Currencies alone | Oil alone | Indices alone |",
          "|---|---|---|---|---|---|---|"]
    for label, case in R["cases"].items():
        a = case["class_balanced"]
        e = a.get("2013-2026", {})
        b = case["by_class_2013_2026"]
        L.append(f"| {label} | {f2(e.get('sharpe'))} | {f2(e.get('ci_low'))} to {f2(e.get('ci_high'))} | "
                 f"{f2(a.get('2000-2026', {}).get('sharpe'))} | {f2(b.get('currencies'))} | {f2(b.get('energy'))} | "
                 f"{f2(b.get('indices'))} |")
    L += ["", "## Trades since 2013", "",
          "| Version | Trades | Closed by the stop | Median days held | Trades that moved the right way |", "|---|---|---|---|---|"]
    for label, case in R["cases"].items():
        L.append(f"| {label} | {case['trades_since_2013']} | {pc(case['stopped_share_since_2013'])} | "
                 f"{case['median_days_held_since_2013']:.0f} | {pc(case['win_share_since_2013'])} |")
    base = R["cases"]["Stop at 4.5 x average daily move"]["all"].get("2013-2026", {})
    L += ["", "## What this means", "",
          f"- With the middle stop the 2013-2026 Sharpe is {f2(base.get('sharpe'))}, and the 95% range "
          f"({f2(base.get('ci_low'))} to {f2(base.get('ci_high'))}) includes zero. There is no demonstrated edge.",
          "- That is lower than the 0.20 of the first test. Most of the difference is weighting: the first test gave "
          "currencies, oil and indices a third of the risk each, and currencies are the weakest group.",
          "- It is still better than the 20-bar breakout the bot shipped with (-0.53 on daily currency data, 2013-2026), "
          "which lost in 9 years of 14.",
          "- A Sharpe of 1 is usually the least a strategy needs to be worth running with real money. None of these reach it.",
          "- The stop distance here is built from daily closes because the free data has no highs or lows. The bot's own "
          "stop (3 x the 20-day average true range) is somewhere between the rows above. Stops seen only at the close "
          "miss intraday touches.",
          "- Equal risk per trade means the 11 currency pairs carry most of the result.",
          "- Costs are estimates (1 to 5 basis points a side, 1% to 3% a year financing). A broker's real spreads, swaps "
          "and slippage will differ.", "",
          "This is a test on past prices. It is not a forecast and not financial advice."]
    (HERE / "BOT_RULE_REPORT.md").write_text("\n".join(L) + "\n")


if __name__ == "__main__":
    main()
