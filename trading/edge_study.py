#!/usr/bin/env python3
"""
Does an N-bar breakout have an edge on major currency pairs, after costs?

Daily closes for seven major pairs from FRED (Federal Reserve H.10 noon rates,
public domain). No API key. Run:

    python3 trading/edge_study.py            # downloads data if missing, writes REPORT.md
    python3 trading/edge_study.py --offline  # use files already in trading/data/

What is tested
  * Breakout: long when the close is above the highest close of the previous N
    days, short when below the lowest; exit when the close crosses the N/2-day
    channel the other way. N in {10, 20, 40, 55, 100, 200}. All six are reported.
  * Benchmark: 12-month time-series momentum (sign of the trailing 252-day return).
  * Walk-forward: each calendar year trades the N that had the best net Sharpe
    on all earlier years only. This is the only number that is out of sample.

Deliberately conservative choices
  * A signal seen at today's close is traded at TOMORROW's close.
  * Costs are charged on every change of position.
  * Position size uses volatility measured before the signal, never after.

What is NOT modelled (stated in the report too)
  * Intraday bars, stops and take-profits: FRED has one price a day.
  * The interest-rate differential (swap) between the two currencies. Only a
    broker mark-up on financing is charged.
  * Slippage on gaps, requotes, weekend gaps, broker outages.
"""
import argparse
import json
import math
import sys
import time
import urllib.request
from pathlib import Path

import numpy as np
import pandas as pd

HERE = Path(__file__).resolve().parent
DATA = HERE / "data"

PAIRS = {
    "EURUSD": "DEXUSEU",
    "GBPUSD": "DEXUSUK",
    "USDJPY": "DEXJPUS",
    "AUDUSD": "DEXUSAL",
    "USDCAD": "DEXCAUS",
    "USDCHF": "DEXSZUS",
    "NZDUSD": "DEXUSNZ",
}
START = "1975-01-01"          # after the move to floating rates
LOOKBACKS = [10, 20, 40, 55, 100, 200]
TARGET_VOL = 0.10             # each pair sized to 10% a year before costs
MAX_LEVERAGE = 3.0
COST_PER_SIDE = 0.0001        # 1 basis point each way: about 2 pips round trip on EURUSD
FINANCING_MARKUP = 0.01       # 1% a year broker mark-up on notional held
DAYS = 252
ERAS = [("1975-1999", "1975", "1999"), ("2000-2012", "2000", "2012"), ("2013-2026", "2013", "2026")]
SEED = 7


def fetch(series_id: str) -> Path:
    path = DATA / f"{series_id}.csv"
    if path.exists() and path.stat().st_size > 1000:
        return path
    DATA.mkdir(parents=True, exist_ok=True)
    url = f"https://fred.stlouisfed.org/graph/fredgraph.csv?id={series_id}"
    req = urllib.request.Request(url, headers={"User-Agent": "edge-study/1.0"})
    with urllib.request.urlopen(req, timeout=60) as r:
        path.write_bytes(r.read())
    time.sleep(1)
    return path


def load_prices(offline: bool) -> pd.DataFrame:
    cols = {}
    for name, sid in PAIRS.items():
        path = DATA / f"{sid}.csv"
        if not offline:
            path = fetch(sid)
        if not path.exists():
            sys.exit(f"missing {path}; run without --offline")
        s = pd.read_csv(path, index_col=0, parse_dates=True, na_values=["."]).iloc[:, 0]
        cols[name] = pd.to_numeric(s, errors="coerce")
    px = pd.DataFrame(cols).sort_index()
    return px.loc[START:]


def breakout_position(close: pd.Series, n: int) -> pd.Series:
    """+1 / 0 / -1 decided at each close, using only closes up to that day."""
    m = max(2, n // 2)
    c = close.to_numpy()
    prev = close.shift(1)
    hi_n = prev.rolling(n).max().to_numpy()
    lo_n = prev.rolling(n).min().to_numpy()
    hi_m = prev.rolling(m).max().to_numpy()
    lo_m = prev.rolling(m).min().to_numpy()
    pos = np.zeros(len(c))
    cur = 0.0
    for i in range(len(c)):
        if np.isnan(hi_n[i]):
            pos[i] = 0.0
            continue
        if c[i] > hi_n[i]:
            cur = 1.0
        elif c[i] < lo_n[i]:
            cur = -1.0
        elif cur > 0 and c[i] < lo_m[i]:
            cur = 0.0
        elif cur < 0 and c[i] > hi_m[i]:
            cur = 0.0
        pos[i] = cur
    return pd.Series(pos, index=close.index)


def momentum_position(close: pd.Series, n: int = 252) -> pd.Series:
    return np.sign(close / close.shift(n) - 1.0).fillna(0.0)


def strategy_returns(close: pd.Series, pos: pd.Series, cost_per_side: float = COST_PER_SIDE) -> pd.DataFrame:
    """Daily gross and net returns for one pair. Nothing here looks ahead."""
    close = close.dropna()
    pos = pos.reindex(close.index).fillna(0.0)
    ret = close.pct_change()
    vol = ret.ewm(span=60, min_periods=40).std() * math.sqrt(DAYS)
    lever = (TARGET_VOL / vol).clip(upper=MAX_LEVERAGE)
    want = (pos * lever).fillna(0.0)      # known at close t
    held = want.shift(2).fillna(0.0)      # traded at close t+1, earns the return of day t+2
    gross = held * ret
    traded = held.diff().abs().fillna(0.0)
    cost = traded * cost_per_side
    fin = held.abs() * FINANCING_MARKUP / DAYS
    out = pd.DataFrame({"gross": gross, "net": gross - cost - fin, "held": held, "traded": traded})
    return out.iloc[1:]


def sharpe(r: pd.Series) -> float:
    r = r.dropna()
    sd = r.std()
    return float(r.mean() / sd * math.sqrt(DAYS)) if sd > 0 else 0.0


def stats(r: pd.Series) -> dict:
    r = r.dropna()
    if len(r) < 60:
        return {}
    eq = (1 + r).cumprod()
    dd = float((eq / eq.cummax() - 1).min())
    years = len(r) / DAYS
    s = sharpe(r)
    return {
        "years": round(years, 1),
        "ann_return": float(r.mean() * DAYS),
        "ann_vol": float(r.std() * math.sqrt(DAYS)),
        "sharpe": s,
        "t_stat": s * math.sqrt(years),
        "max_drawdown": dd,
        "worst_year": float(r.groupby(r.index.year).sum().min()),
        "losing_years": int((r.groupby(r.index.year).sum() < 0).sum()),
        "n_years": int(r.groupby(r.index.year).sum().shape[0]),
    }


def block_bootstrap_sharpe(r: pd.Series, block: int = 21, n: int = 4000, seed: int = SEED):
    """Circular block bootstrap of the annualised Sharpe ratio."""
    x = r.dropna().to_numpy()
    rng = np.random.default_rng(seed)
    t = len(x)
    k = math.ceil(t / block)
    starts = rng.integers(0, t, size=(n, k))
    idx = (starts[:, :, None] + np.arange(block)[None, None, :]) % t
    samples = x[idx].reshape(n, -1)[:, :t]
    sh = samples.mean(axis=1) / samples.std(axis=1, ddof=1) * math.sqrt(DAYS)
    return float(np.percentile(sh, 2.5)), float(np.percentile(sh, 97.5)), float((sh <= 0).mean())


def portfolio(px: pd.DataFrame, pos_fn, cost_per_side: float = COST_PER_SIDE) -> pd.DataFrame:
    gross, net, turn = {}, {}, {}
    for pair in px.columns:
        c = px[pair].dropna()
        res = strategy_returns(c, pos_fn(c), cost_per_side)
        gross[pair], net[pair], turn[pair] = res["gross"], res["net"], res["traded"]
    g = pd.DataFrame(gross)
    n = pd.DataFrame(net)
    t = pd.DataFrame(turn)
    return pd.DataFrame({
        "gross": g.mean(axis=1, skipna=True),
        "net": n.mean(axis=1, skipna=True),
        "turnover": t.mean(axis=1, skipna=True),
    }), n


def walk_forward(by_n: dict) -> pd.Series:
    """Each year trades the lookback with the best net Sharpe over all earlier years."""
    idx = by_n[LOOKBACKS[0]].index
    years = sorted(set(idx.year))
    out = []
    picks = {}
    for y in years[5:]:                     # first five years are training only
        past = {n: sharpe(r[r.index.year < y]) for n, r in by_n.items()}
        best = max(past, key=past.get)
        picks[y] = best
        out.append(by_n[best][by_n[best].index.year == y])
    return pd.concat(out), picks


def pct(x):
    return f"{x * 100:+.1f}%"


def money_table(s: dict, fx_note: str) -> str:
    """What capital would GBP 5,000 a month need at the measured return and risk?"""
    rows = []
    target = 60000.0
    r = s["ann_return"]
    for label, mult in [("as tested (about 1x)", 1.0), ("2x the risk", 2.0), ("4x the risk", 4.0)]:
        ret = r * mult
        dd = 1 - (1 + s["max_drawdown"]) ** mult if s["max_drawdown"] > -1 else 1.0
        if ret <= 0:
            rows.append(f"| {label} | {pct(ret)} | not reachable: the average year loses money | {-dd * 100:.0f}% |")
        else:
            rows.append(f"| {label} | {pct(ret)} | £{target / ret:,.0f} | {-dd * 100:.0f}% |")
    head = "| Risk level | Average year | Account needed for £60,000 a year | Worst peak-to-trough loss (approx.) |\n|---|---|---|---|\n"
    return head + "\n".join(rows) + f"\n\n{fx_note}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true")
    args = ap.parse_args()

    px = load_prices(args.offline)
    last_day = px.dropna(how="all").index[-1].date()

    results = {"data_through": str(last_day), "pairs": list(px.columns), "params": {
        "lookbacks": LOOKBACKS, "target_vol": TARGET_VOL, "cost_per_side": COST_PER_SIDE,
        "financing_markup": FINANCING_MARKUP, "execution_lag_days": 1}}

    by_n_net, by_n_gross, rows = {}, {}, []
    per_pair_20 = None
    for n in LOOKBACKS:
        port, per_pair = portfolio(px, lambda c, n=n: breakout_position(c, n))
        by_n_net[n], by_n_gross[n] = port["net"], port["gross"]
        if n == 20:
            per_pair_20 = per_pair
        row = {"n": n, "gross_sharpe_all": sharpe(port["gross"]),
               "gross_sharpe_2013_2026": sharpe(port["gross"].loc["2013":"2026"]), "net_all": stats(port["net"]),
               "turnover_per_year": float(port["turnover"].mean() * DAYS)}
        for label, a, b in ERAS:
            row[label] = stats(port["net"].loc[a:b])
        rows.append(row)
    results["breakout"] = rows

    mom, _ = portfolio(px, momentum_position)
    results["momentum_12m"] = {"all": stats(mom["net"]), **{l: stats(mom["net"].loc[a:b]) for l, a, b in ERAS}}

    wf, picks = walk_forward(by_n_net)
    results["walk_forward"] = {"all": stats(wf), **{l: stats(wf.loc[a:b]) for l, a, b in ERAS},
                               "picks_last_10_years": {str(k): v for k, v in list(picks.items())[-10:]}}

    recent20 = by_n_net[20].loc["2013":"2026"]
    lo, hi, p_le0 = block_bootstrap_sharpe(recent20)
    results["bootstrap_20bar_2013_2026"] = {"ci95": [lo, hi], "share_of_resamples_at_or_below_zero": p_le0}
    lo_w, hi_w, p_w = block_bootstrap_sharpe(wf.loc["2013":"2026"])
    results["bootstrap_walk_forward_2013_2026"] = {"ci95": [lo_w, hi_w], "share_of_resamples_at_or_below_zero": p_w}

    results["per_pair_20bar_2013_2026"] = {p: stats(per_pair_20[p].loc["2013":"2026"]) for p in per_pair_20.columns}

    # cost sensitivity for the 20-bar rule, recent era
    sens = []
    for c in [0.0, 0.00005, 0.0001, 0.0002, 0.0004]:
        p, _ = portfolio(px, lambda s: breakout_position(s, 20), cost_per_side=c)
        sens.append({"cost_per_side_bp": c * 1e4, "sharpe_2013_2026": sharpe(p["net"].loc["2013":"2026"]),
                     "ann_return_2013_2026": float(p["net"].loc["2013":"2026"].mean() * DAYS)})
    results["cost_sensitivity_20bar"] = sens

    (HERE / "results.json").write_text(json.dumps(results, indent=1))
    write_report(results)
    print(f"wrote {HERE / 'REPORT.md'} and results.json (data through {last_day})")


def write_report(R: dict):
    b20 = next(r for r in R["breakout"] if r["n"] == 20)
    rec = b20["2013-2026"]
    wf = R["walk_forward"]
    boot = R["bootstrap_20bar_2013_2026"]
    bootw = R["bootstrap_walk_forward_2013_2026"]
    L = []
    A = L.append
    A("# Does the breakout have an edge? A test on 50 years of currency data\n")
    A(f"_Generated by `python3 trading/edge_study.py`. Data: Federal Reserve H.10 daily noon rates via FRED, "
      f"{START[:4]} to {R['data_through']}. Seven pairs: {', '.join(R['pairs'])}._\n")
    A("This is a research result, not advice, and not a forecast. No money was traded.\n")

    A("## The short answer\n")
    verdict_recent = ("lost money" if rec["ann_return"] < 0 else "made a small amount")
    A(f"- The 20-day breakout (the rule the APEX bot ships with), traded on daily bars across seven major pairs, "
      f"**{verdict_recent} after costs from 2013 to 2026**: {pct(rec['ann_return'])} a year at "
      f"{rec['ann_vol'] * 100:.1f}% volatility, Sharpe {rec['sharpe']:.2f}, "
      f"{rec['losing_years']} losing years out of {rec['n_years']}, worst drawdown {rec['max_drawdown'] * 100:.0f}%.")
    A(f"- Costs are not the reason. With no costs at all the same rule still has a Sharpe of "
      f"{b20['gross_sharpe_2013_2026']:.2f} for 2013 to 2026.")
    A(f"- Resampling those years 4,000 times gives a 95% range for the Sharpe ratio of "
      f"{boot['ci95'][0]:.2f} to {boot['ci95'][1]:.2f}; {boot['share_of_resamples_at_or_below_zero'] * 100:.0f}% "
      f"of resamples were at or below zero. "
      + ("That range includes zero: the data cannot tell this rule apart from no edge at all."
         if boot['ci95'][0] <= 0 <= boot['ci95'][1] else
         ("The whole range is below zero." if boot['ci95'][1] < 0 else "The whole range is above zero.")))
    A(f"- Picking the best lookback each year from earlier years only (walk-forward) gives Sharpe "
      f"{wf['2013-2026']['sharpe']:.2f} for 2013 to 2026 and {wf['all']['sharpe']:.2f} over the whole period "
      f"(95% range for 2013 to 2026: {bootw['ci95'][0]:.2f} to {bootw['ci95'][1]:.2f}).")
    A("- Breakout rules did work on currencies from 1975 to 1999. From 2000 to 2012 the edge was close to zero, "
      "and since 2013 it has been negative. The era columns below show it.\n")

    A("## All six lookbacks, after costs\n")
    A("Equal risk in each pair, each sized to 10% a year before costs. Sharpe is return divided by volatility; "
      "above about 0.5 sustained would be respectable, near zero is noise.\n")
    A("| Lookback (days) | Sharpe before costs, all years | Sharpe after costs, all years | 1975-1999 | 2000-2012 | 2013-2026 | 2013-2026 before costs | Return a year 2013-2026 | Worst drawdown 2013-2026 |")
    A("|---|---|---|---|---|---|---|---|---|")
    for r in R["breakout"]:
        A(f"| {r['n']} | {r['gross_sharpe_all']:.2f} | {r['net_all']['sharpe']:.2f} | {r['1975-1999']['sharpe']:.2f} | "
          f"{r['2000-2012']['sharpe']:.2f} | {r['2013-2026']['sharpe']:.2f} | {r['gross_sharpe_2013_2026']:.2f} | {pct(r['2013-2026']['ann_return'])} | "
          f"{r['2013-2026']['max_drawdown'] * 100:.0f}% |")
    m = R["momentum_12m"]
    A(f"| 12-month momentum (benchmark) | | {m['all']['sharpe']:.2f} | {m['1975-1999']['sharpe']:.2f} | "
      f"{m['2000-2012']['sharpe']:.2f} | {m['2013-2026']['sharpe']:.2f} | | {pct(m['2013-2026']['ann_return'])} | "
      f"{m['2013-2026']['max_drawdown'] * 100:.0f}% |")
    A(f"| Walk-forward pick | | {wf['all']['sharpe']:.2f} | {wf['1975-1999']['sharpe']:.2f} | "
      f"{wf['2000-2012']['sharpe']:.2f} | {wf['2013-2026']['sharpe']:.2f} | | {pct(wf['2013-2026']['ann_return'])} | "
      f"{wf['2013-2026']['max_drawdown'] * 100:.0f}% |")
    A("")
    A("Six lookbacks were tried. With six tries the best one always looks better than it is, which is why the "
      "walk-forward row, not the best row, is the number to believe.\n")

    A("## 20-day breakout by pair, 2013 to 2026, after costs\n")
    A("| Pair | Sharpe | Return a year | Worst drawdown | Losing years |")
    A("|---|---|---|---|---|")
    for p, s in R["per_pair_20bar_2013_2026"].items():
        A(f"| {p} | {s['sharpe']:.2f} | {pct(s['ann_return'])} | {s['max_drawdown'] * 100:.0f}% | {s['losing_years']} of {s['n_years']} |")
    A("")

    A("## How much do costs matter?\n")
    A("20-day breakout, 2013 to 2026. 1 basis point each way is about 2 pips round trip on EURUSD.\n")
    A("| Cost each way (basis points) | Sharpe | Return a year |")
    A("|---|---|---|")
    for s in R["cost_sensitivity_20bar"]:
        A(f"| {s['cost_per_side_bp']:.1f} | {s['sharpe_2013_2026']:.2f} | {pct(s['ann_return_2013_2026'])} |")
    A("")
    A(f"The 20-day rule turns over about {b20['turnover_per_year']:.0f} times its capital a year on daily bars. "
      "On 5-minute or hourly bars the same rule trades many times more often while each move is smaller, "
      "so costs take a larger share. A daily result is an upper bound on what the same rule keeps intraday, not a lower one.\n")

    A("## What £5,000 a month would take\n")
    A("£5,000 a month is £60,000 a year. Using the 2013 to 2026 walk-forward result as the most favourable honest estimate:\n")
    A(money_table(wf["2013-2026"],
                  "Raising the risk raises the drawdown in step. Retail leverage limits on major pairs in the UK (30:1) "
                  "allow far more than 4x, which is how small accounts are lost quickly."))
    A("")
    A("No rule tested here turns a small account into £5,000 a month. That is not a flaw in the bot's engineering; "
      "it is what the data says about this family of rules.\n")

    A("## What was not tested\n")
    A("- Intraday bars, stops and take-profits. FRED has one price a day, so the bot's exact entry, stop and target logic is not reproduced.")
    A("- The overnight interest (swap) between the two currencies. Only a 1% a year broker mark-up is charged. Real swaps can help or hurt.")
    A("- Gaps, requotes, slippage in fast markets, broker downtime.")
    A("- Other markets. Published research on trend following finds most of its return comes from spreading across "
      "many unrelated markets (rates, commodities, equity indices), not from currencies alone. That was not tested here "
      "because free public-domain daily data for those was not available to this study.")
    A("- FRED noon rates are not tradable prices. They are a fair daily reference, nothing more.\n")

    A("## What this means for the bot\n")
    A("1. Keep it on the demo account. The engineering (order safety, reconciliation, risk limits) is worth finishing; "
      "the strategy has no demonstrated edge, so real money would be a bet, not an income.")
    A("2. Before any live trading, run the bot's own replay and walk-forward screens on the broker's real history "
      "for the exact symbols and bar size it trades, with the broker's real spread and swap. Require the walk-forward "
      "result, not the best back-test, to be clearly positive after costs.")
    A("3. If the aim is income, a trading bot is the wrong tool at small account sizes. Even a good systematic "
      "strategy earns a modest percentage with deep drawdowns; the pounds only get large when the account is large.")
    A("4. A second test spreads a slower rule across currencies, oil and share indices: see `TREND_REPORT.md`. "
      "It does better than this one, about break-even, and `HANDOFF.md` says how to move it into the bot.")
    A("5. Re-run this file whenever you like: `python3 trading/edge_study.py`. It downloads fresh data and rewrites this report.\n")

    A("## Method\n")
    A(f"- Signal at the close of day t; traded at the close of day t+1; earns from t+1 to t+2.")
    A(f"- Size per pair: {TARGET_VOL * 100:.0f}% target volatility divided by a 60-day exponentially weighted volatility measured at signal time, capped at {MAX_LEVERAGE:.0f}x.")
    A(f"- Costs: {COST_PER_SIDE * 1e4:.1f} basis point per side on every change in position, plus {FINANCING_MARKUP * 100:.0f}% a year on notional held.")
    A("- Portfolio: equal-weight average of the pairs available on each day. Returns are not compounded in the tables (simple annualised mean).")
    A("- Bootstrap: circular blocks of 21 trading days, 4,000 resamples, fixed seed.")
    A("- Walk-forward: the first five years only train. From then on each year uses the lookback with the best net Sharpe on all earlier years.")
    (HERE / "REPORT.md").write_text("\n".join(L) + "\n")


if __name__ == "__main__":
    main()
