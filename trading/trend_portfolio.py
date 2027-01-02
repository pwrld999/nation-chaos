#!/usr/bin/env python3
"""
Second test: does spreading a slow trend rule across several kinds of market do better
than the single 20-bar breakout on currencies?

    python3 trading/trend_portfolio.py            # downloads data if missing, writes TREND_REPORT.md
    python3 trading/trend_portfolio.py --offline

THE RULE WAS FIXED BEFORE ANY RESULT WAS LOOKED AT, and nothing was tuned afterwards:
  * Signal per market: the average of three breakout states (50, 100 and 200 days; exit on the
    half-length channel). So each market is between fully short (-1) and fully long (+1).
    Three standard lookbacks averaged, so that no single one has to be picked.
  * Size per market: 10% target volatility over a 60-day volatility measured before the signal.
  * Weights: equal risk to each asset class that has data on the day, equal within the class.
  * A signal seen at today's close is traded at tomorrow's close.

Markets (daily closes from FRED; free, no key):
  currencies   EURUSD GBPUSD USDJPY AUDUSD USDCAD USDCHF NZDUSD USDSEK USDNOK USDMXN USDZAR
  energy       WTI crude, Brent crude (spot prices)
  indices      Nasdaq 100, Nikkei 225 (price indices, no dividends)
  crypto       Bitcoin, Ether (Coinbase)

Costs charged
  * Each change of position: 1 bp per side on major pairs, 3 bp on SEK and NOK, 5 bp on MXN and ZAR,
    3 bp on oil, 1.5 bp on indices, 10 bp on crypto.
  * Financing mark-up on the size held, per year: 1% currencies, 3% oil, 2.5% indices, 15% crypto.
    These are assumptions, not a broker's published swap table.
  * Currencies also earn or pay the interest-rate difference between the two currencies
    (OECD 3-month interbank rates, monthly, used one month late). Where a rate series does not
    reach back far enough, the difference is taken as zero.
  * Index returns are measured over the local short-term interest rate.

Not modelled: intraday bars, stops and targets, gaps, the shape of the oil futures curve (which sets
the real swap on an oil CFD), dividends on index CFDs, weekend trading in crypto, broker limits.
"""
import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from edge_study import DATA, DAYS, breakout_position, fetch, sharpe, stats, block_bootstrap_sharpe, pct  # noqa: E402

HERE = Path(__file__).resolve().parent
LOOKBACKS = [50, 100, 200]
TARGET_VOL = 0.10
MAX_LEVERAGE = 3.0

# name: (series, class, quoted as 'base' (USD per unit, long earns foreign - US) or 'usd' (units per USD), rate series, cost/side, markup/yr)
M = {
    "EURUSD": ("DEXUSEU", "currencies", "base", "IR3TIB01EZM156N", 0.0001, 0.01),
    "GBPUSD": ("DEXUSUK", "currencies", "base", "IR3TIB01GBM156N", 0.0001, 0.01),
    "AUDUSD": ("DEXUSAL", "currencies", "base", "IR3TIB01AUM156N", 0.0001, 0.01),
    "NZDUSD": ("DEXUSNZ", "currencies", "base", "IR3TIB01NZM156N", 0.0001, 0.01),
    "USDJPY": ("DEXJPUS", "currencies", "usd", "IR3TIB01JPM156N", 0.0001, 0.01),
    "USDCAD": ("DEXCAUS", "currencies", "usd", "IR3TIB01CAM156N", 0.0001, 0.01),
    "USDCHF": ("DEXSZUS", "currencies", "usd", "IR3TIB01CHM156N", 0.0001, 0.01),
    "USDSEK": ("DEXSDUS", "currencies", "usd", "IR3TIB01SEM156N", 0.0003, 0.01),
    "USDNOK": ("DEXNOUS", "currencies", "usd", "IR3TIB01NOM156N", 0.0003, 0.01),
    "USDMXN": ("DEXMXUS", "currencies", "usd", "IR3TIB01MXM156N", 0.0005, 0.01),
    "USDZAR": ("DEXSFUS", "currencies", "usd", "IR3TIB01ZAM156N", 0.0005, 0.01),
    "WTI": ("DCOILWTICO", "energy", None, None, 0.0003, 0.03),
    "Brent": ("DCOILBRENTEU", "energy", None, None, 0.0003, 0.03),
    "Nasdaq 100": ("NASDAQ100", "indices", None, "IR3TIB01USM156N", 0.00015, 0.025),
    "Nikkei 225": ("NIKKEI225", "indices", None, "IR3TIB01JPM156N", 0.00015, 0.025),
    "Bitcoin": ("CBBTCUSD", "crypto", None, None, 0.0010, 0.15),
    "Ether": ("CBETHUSD", "crypto", None, None, 0.0010, 0.15),
}
US_RATE = "IR3TIB01USM156N"
START = {"currencies": "1975-01-01", "indices": "1986-01-01"}
ERAS = [("1975-1999", "1975", "1999"), ("2000-2012", "2000", "2012"), ("2013-2026", "2013", "2026")]


def series(sid: str, offline: bool) -> pd.Series:
    path = DATA / f"{sid}.csv"
    if not offline:
        path = fetch(sid)
    if not path.exists():
        sys.exit(f"missing {path}; run without --offline")
    s = pd.read_csv(path, index_col=0, parse_dates=True, na_values=["."]).iloc[:, 0]
    return pd.to_numeric(s, errors="coerce").dropna()


def daily_rate(sid, index, offline):
    """Monthly % rate -> daily decimal rate known at the time (previous month's value)."""
    if sid is None:
        return pd.Series(0.0, index=index), False
    m = series(sid, offline) / 100.0
    m.index = m.index + pd.offsets.MonthBegin(1)        # a month's average is only known once the month is over
    d = m.reindex(m.index.union(index)).ffill().reindex(index)
    return d, True


def signal(close: pd.Series) -> pd.Series:
    return sum(breakout_position(close, n) for n in LOOKBACKS) / len(LOOKBACKS)


def market_returns(name: str, offline: bool) -> pd.DataFrame:
    sid, cls, quote, rate_sid, cost, markup = M[name]
    close = series(sid, offline)
    if cls in START:
        close = close.loc[START[cls]:]
    if cls == "crypto":
        close = close[close.index.dayofweek < 5]           # weekdays only, like the other markets
    if name == "WTI":
        close = close[close > 1]                           # drop the negative print of April 2020 and its neighbours
    ret = close.pct_change()
    vol = ret.ewm(span=60, min_periods=40).std() * math.sqrt(DAYS)
    want = (signal(close) * (TARGET_VOL / vol).clip(upper=MAX_LEVERAGE)).fillna(0.0)
    held = want.shift(2).fillna(0.0)
    carry = pd.Series(0.0, index=close.index)
    if cls == "currencies":
        rf, ok1 = daily_rate(rate_sid, close.index, offline)
        us, ok2 = daily_rate(US_RATE, close.index, offline)
        diff = (rf - us) if quote == "base" else (us - rf)
        carry = (held * diff.fillna(0.0) / DAYS)
    elif cls == "indices":
        rf, _ = daily_rate(rate_sid, close.index, offline)
        if name == "Nikkei 225":
            close_ok = rf.notna()
            held = held.where(close_ok, 0.0)               # no Japanese rate before 2002: not traded before then
        carry = -(held * rf.fillna(0.0) / DAYS)            # a long pays the short rate, a short earns it
    gross = held * ret + carry
    traded = held.diff().abs().fillna(0.0)
    net = gross - traded * cost - held.abs() * markup / DAYS
    out = pd.DataFrame({"gross": gross, "net": net, "held": held, "traded": traded}).iloc[1:]
    first = out.index[(out["held"] != 0).to_numpy().argmax()] if (out["held"] != 0).any() else out.index[-1]
    return out.loc[first:]


def combine(per_market: dict, classes: list, col: str = "net") -> pd.Series:
    """Equal risk per class with data that day, equal weight within the class."""
    sleeves = {}
    for cls in classes:
        names = [n for n in per_market if M[n][1] == cls]
        df = pd.DataFrame({n: per_market[n][col] for n in names})
        sleeves[cls] = df.mean(axis=1, skipna=True)
    s = pd.DataFrame(sleeves)
    s = s[s.index.dayofweek < 5]
    return s.mean(axis=1, skipna=True).dropna()


def at_10_vol(r: pd.Series) -> dict:
    """Stats after rescaling the whole series to 10% a year, so rows can be compared."""
    st = stats(r)
    if not st:
        return {}
    k = 0.10 / st["ann_vol"] if st["ann_vol"] > 0 else 0.0
    scaled = stats(r * k)
    scaled["scale_used"] = k
    return scaled


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--offline", action="store_true")
    args = ap.parse_args()

    per = {n: market_returns(n, args.offline) for n in M}
    last = max(df.index[-1] for df in per.values()).date()
    R = {"data_through": str(last), "lookbacks": LOOKBACKS, "markets": {n: {"class": M[n][1], "from": str(per[n].index[0].date())} for n in M}}

    ports = {
        "Currencies only (11 pairs)": ["currencies"],
        "Currencies + energy + indices": ["currencies", "energy", "indices"],
        "All four classes, crypto included": ["currencies", "energy", "indices", "crypto"],
    }
    R["portfolios"] = {}
    series_by_port = {}
    for label, classes in ports.items():
        net, gross = combine(per, classes), combine(per, classes, "gross")
        series_by_port[label] = net
        R["portfolios"][label] = {
            "all": at_10_vol(net), "gross_sharpe_all": sharpe(gross),
            **{e: at_10_vol(net.loc[a:b]) for e, a, b in ERAS},
            "gross_sharpe_2013_2026": sharpe(gross.loc["2013":"2026"]),
            "from": str(net.index[0].date()),
        }
    R["by_class"] = {}
    for cls in ["currencies", "energy", "indices", "crypto"]:
        net = combine(per, [cls])
        R["by_class"][cls] = {"from": str(net.index[0].date()), "all": at_10_vol(net), **{e: at_10_vol(net.loc[a:b]) for e, a, b in ERAS}}
    R["by_market_2013_2026"] = {n: {"sharpe": sharpe(per[n]["net"].loc["2013":"2026"]), "gross_sharpe": sharpe(per[n]["gross"].loc["2013":"2026"]),
                                    "avg_position": float(per[n]["held"].loc["2013":"2026"].mean() / per[n]["held"].loc["2013":"2026"].abs().mean())
                                    if per[n]["held"].loc["2013":"2026"].abs().mean() > 0 else 0.0} for n in M}

    main_label = "Currencies + energy + indices"
    main_net = series_by_port[main_label]
    for key, a in [("2013_2026", "2013"), ("2000_2026", "2000")]:
        lo, hi, p0 = block_bootstrap_sharpe(main_net.loc[a:"2026"])
        R[f"bootstrap_main_{key}"] = {"ci95": [lo, hi], "share_at_or_below_zero": p0}
    lo, hi, p0 = block_bootstrap_sharpe(series_by_port["All four classes, crypto included"].loc["2013":"2026"])
    R["bootstrap_all_2013_2026"] = {"ci95": [lo, hi], "share_at_or_below_zero": p0}

    k = 0.10 / main_net.std() / math.sqrt(DAYS)
    yr = (main_net * k).loc["2013":"2026"]
    R["main_by_year_at_10_vol"] = {int(y): float(v) for y, v in yr.groupby(yr.index.year).sum().items()}

    # what simply holding the Nasdaq 100 (over cash, same financing mark-up) did, for scale
    nas = series("NASDAQ100", args.offline)
    us, _ = daily_rate(US_RATE, nas.index, args.offline)
    hold = (nas.pct_change() - us.fillna(0) / DAYS - 0.025 / DAYS).dropna()
    R["hold_nasdaq_2013_2026"] = at_10_vol(hold.loc["2013":"2026"])

    (HERE / "trend_results.json").write_text(json.dumps(R, indent=1))
    write_report(R, main_label)
    print(f"wrote {HERE / 'TREND_REPORT.md'} (data through {last})")


def row(label, d, extra=""):
    g = lambda e: f"{d[e]['sharpe']:.2f}" if d.get(e) else "n/a"
    rec = d.get("2013-2026") or {}
    return (f"| {label} | {d['from'][:4]} | {d['all']['sharpe']:.2f} | {g('1975-1999')} | {g('2000-2012')} | {g('2013-2026')} | "
            f"{pct(rec['ann_return']) if rec else 'n/a'} | {rec['max_drawdown'] * 100:.0f}% | {rec['losing_years']} of {rec['n_years']} |{extra}")


def write_report(R, main_label):
    P = R["portfolios"]
    main, fx, allc = P[main_label], P["Currencies only (11 pairs)"], P["All four classes, crypto included"]
    rec = main["2013-2026"]
    b13, b00, ball = R["bootstrap_main_2013_2026"], R["bootstrap_main_2000_2026"], R["bootstrap_all_2013_2026"]
    L = []
    A = L.append
    A("# Second test: a slow trend rule spread across several markets\n")
    A(f"_Generated by `python3 trading/trend_portfolio.py`. Daily closes from FRED to {R['data_through']}. "
      "Read `REPORT.md` first: it tests the 20-bar breakout the bot ships with._\n")
    A("This is a research result, not advice, and not a forecast. No money was traded.\n")
    A("## What was tested\n")
    A("One rule, fixed before any result was seen and not tuned afterwards: in each market, average three breakout "
      "signals (50, 100 and 200 days), size every market to the same risk, give each asset class an equal share, "
      "and trade one day after the signal. Seventeen markets: eleven currency pairs (with the interest-rate difference "
      "included), two crude oils, two share indices, two cryptocurrencies.\n")
    A("## The short answer\n")
    A(f"- **Currencies, energy and indices together, 2013 to 2026, after costs: Sharpe {rec['sharpe']:.2f}**, "
      f"{pct(rec['ann_return'])} a year when run at 10% volatility, worst drawdown {rec['max_drawdown'] * 100:.0f}%, "
      f"{rec['losing_years']} losing years out of {rec['n_years']}. Before costs: {main['gross_sharpe_2013_2026']:.2f}.")
    A(f"- Resampled 4,000 times, the 95% range for that Sharpe is {b13['ci95'][0]:.2f} to {b13['ci95'][1]:.2f} "
      f"({b13['share_at_or_below_zero'] * 100:.0f}% of resamples at or below zero). Over 2000 to 2026 it is "
      f"{b00['ci95'][0]:.2f} to {b00['ci95'][1]:.2f} ({b00['share_at_or_below_zero'] * 100:.0f}% at or below zero).")
    A(f"- Currencies alone with the same rule: Sharpe {fx['2013-2026']['sharpe']:.2f} for 2013 to 2026. "
      "The slower, averaged rule and the extra pairs do not rescue currencies.")
    A(f"- With crypto added: Sharpe {allc['2013-2026']['sharpe']:.2f} for 2013 to 2026 "
      f"(95% range {ball['ci95'][0]:.2f} to {ball['ci95'][1]:.2f}). See the warning about crypto below before reading anything into it.")
    A(f"- For scale: simply holding the Nasdaq 100 over the same years, with the same financing mark-up, had a Sharpe of "
      f"{R['hold_nasdaq_2013_2026']['sharpe']:.2f}.\n")

    A("## Portfolios, after costs\n")
    A("Every row is rescaled to 10% volatility a year so rows can be compared. Sharpe is return divided by volatility.\n")
    A("| Portfolio | Data from | Sharpe, all years | 1975-1999 | 2000-2012 | 2013-2026 | Return a year 2013-2026 | Worst drawdown 2013-2026 | Losing years 2013-2026 |")
    A("|---|---|---|---|---|---|---|---|---|")
    for label, d in P.items():
        A(row(label, d))
    A("")
    A("## Each asset class on its own, after costs\n")
    A("| Class | Data from | Sharpe, all years | 1975-1999 | 2000-2012 | 2013-2026 | Return a year 2013-2026 | Worst drawdown 2013-2026 | Losing years 2013-2026 |")
    A("|---|---|---|---|---|---|---|---|---|")
    for cls, d in R["by_class"].items():
        A(row(cls.capitalize(), d))
    A("")
    A("## Each market, 2013 to 2026\n")
    A("\"Lean\" is the average direction held: +1 means always long, -1 always short, 0 balanced. "
      "A market that was profitable only while leaning one way made its money from the market going that way, not from timing.\n")
    A("| Market | Class | Sharpe after costs | Sharpe before costs | Lean |")
    A("|---|---|---|---|---|")
    for n, d in R["by_market_2013_2026"].items():
        A(f"| {n} | {R['markets'][n]['class']} | {d['sharpe']:.2f} | {d['gross_sharpe']:.2f} | {d['avg_position']:+.2f} |")
    A("")
    A(f"## Year by year: {main_label.lower()}, at 10% volatility\n")
    A("| Year | Return |")
    A("|---|---|")
    for y, v in R["main_by_year_at_10_vol"].items():
        A(f"| {y} | {pct(v)} |")
    A("")
    A("## How to read this\n")
    A("- **Crypto.** The crypto rows rest on two assets with about ten years of history, one enormous bull market, and a "
      "financing cost (15% a year) that is a guess. A trend rule on an asset that went up a hundredfold looks brilliant "
      "whatever the rule is. Treat those rows as a description of the past, not as evidence of an edge.")
    A("- **Indices.** Check the \"lean\" column. Where the rule was long most of the time, its return is mostly the index "
      "rising, which holding the index would also have given.")
    A("- **Two markets per class is thin.** Professional trend funds spread over 50 to 150 markets including bonds, metals "
      "and grains. Free public data does not cover those, so they are not here.")
    A("- **One rule was tested, once.** That makes the result honest but not strong: fourteen years is a short record for a "
      "slow rule, which is why the resampled ranges are wide.\n")
    A("## What £5,000 a month would take\n")
    r = rec["ann_return"]
    A("£60,000 a year, using the 2013 to 2026 result for currencies, energy and indices:\n")
    A("| Volatility run at | Average year | Account needed | Worst drawdown in the test (approx.) |")
    A("|---|---|---|---|")
    for vol, mult in [("10%", 1.0), ("20%", 2.0)]:
        if r <= 0:
            A(f"| {vol} | {pct(r * mult)} | not reachable: the average year loses money | {(1 - (1 + rec['max_drawdown']) ** mult) * -100:.0f}% |")
        else:
            A(f"| {vol} | {pct(r * mult)} | £{60000 / (r * mult):,.0f} | {(1 - (1 + rec['max_drawdown']) ** mult) * -100:.0f}% |")
    A("")
    A("The lower end of the resampled range is the figure to plan on, not the middle.\n")
    (HERE / "TREND_REPORT.md").write_text("\n".join(L) + "\n")


if __name__ == "__main__":
    main()
