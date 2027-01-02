"""
Slow diversified trend: a drop-in decision rule for a daily-bar trading bot.

Pure Python, standard library only, no I/O, no clock, no randomness: given the same closes it
always returns the same answer, so it can be replayed, tested and audited.

The rule (identical to trading/trend_portfolio.py, whose results are in trading/TREND_REPORT.md):
  1. For each market, three breakout states on daily closes (50, 100 and 200 days). A state goes
     long when the close is above the highest of the previous N closes, short when below the
     lowest, and flat when the close crosses the N/2-day channel the other way.
  2. The signal is the average of the three states: between -1 and +1.
  3. Size = signal x (per-market volatility target / recent volatility), capped.
  4. Each asset class gets an equal share of risk; markets share their class equally.

Evidence, stated plainly: on 2013 to 2026 data this rule was roughly break-even to slightly
positive after costs on currencies, energy and indices together (Sharpe 0.20, 95% range -0.41
to 0.78), and it lost money on currencies alone. It is an improvement on the single 20-bar
breakout, which lost. It is NOT evidence of a dependable income. Run it on a demo account.

Nothing here sends an order. The caller decides whether and how to trade the targets.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Dict, List, Mapping, Optional, Sequence

TRADING_DAYS = 252


@dataclass(frozen=True)
class Config:
    lookbacks: Sequence[int] = (50, 100, 200)
    market_vol_target: float = 0.10      # annual volatility each market is sized to, before class weights
    vol_span: int = 60                   # days, exponentially weighted
    vol_min_obs: int = 40                # returns needed before a market may be traded
    max_market_leverage: float = 3.0     # cap on |notional / equity| per market before class weights
    portfolio_scale: float = 1.0         # 1.0 gave about 4% a year portfolio volatility in the test
    max_gross_exposure: float = 3.0      # cap on the sum of |weights| after scaling; weights shrink to fit
    classes: Mapping[str, str] = field(default_factory=dict)   # market -> asset class name

    def __post_init__(self):
        if not self.lookbacks or min(self.lookbacks) < 4:
            raise ValueError("lookbacks must be at least 4 days")
        for name in ("market_vol_target", "max_market_leverage", "portfolio_scale", "max_gross_exposure"):
            if not (getattr(self, name) > 0 and math.isfinite(getattr(self, name))):
                raise ValueError(f"{name} must be a positive number")
        if self.vol_min_obs < 2 or self.vol_span < 2:
            raise ValueError("vol_span and vol_min_obs must be at least 2")


@dataclass(frozen=True)
class Target:
    market: str
    signal: float                 # -1 .. +1
    annual_vol: Optional[float]   # None when there is not enough history
    weight: float                 # signed notional as a fraction of account equity; 0 means flat
    reason: str                   # human-readable, built only from the numbers above


def _clean(closes: Sequence[float]) -> List[float]:
    out = []
    for c in closes:
        if c is None:
            continue
        c = float(c)
        if not math.isfinite(c) or c <= 0:
            raise ValueError("closes must be positive, finite numbers")
        out.append(c)
    return out


def breakout_state(closes: Sequence[float], n: int) -> int:
    """State (+1, 0, -1) after the last close, using only the closes given."""
    c = _clean(closes)
    m = max(2, n // 2)
    state = 0
    for i in range(n, len(c)):
        window = c[i - n:i]                 # the previous n closes, today excluded
        half = c[i - m:i]
        if c[i] > max(window):
            state = 1
        elif c[i] < min(window):
            state = -1
        elif state > 0 and c[i] < min(half):
            state = 0
        elif state < 0 and c[i] > max(half):
            state = 0
    return state


def ensemble_signal(closes: Sequence[float], lookbacks: Sequence[int] = (50, 100, 200)) -> float:
    return sum(breakout_state(closes, n) for n in lookbacks) / len(lookbacks)


def annual_volatility(closes: Sequence[float], span: int = 60, min_obs: int = 40) -> Optional[float]:
    """Exponentially weighted volatility of daily returns, annualised. None if history is too short."""
    c = _clean(closes)
    rets = [c[i] / c[i - 1] - 1.0 for i in range(1, len(c))]
    if len(rets) < min_obs:
        return None
    alpha = 2.0 / (span + 1.0)
    num = den = 0.0
    for r in rets:                          # weights (1-alpha)^age, newest last
        num = num * (1 - alpha) + r * r
        den = den * (1 - alpha) + 1.0
    var = num / den
    return math.sqrt(var * TRADING_DAYS) if var > 0 else None


def targets(closes_by_market: Mapping[str, Sequence[float]], config: Config) -> Dict[str, Target]:
    """
    Target weight per market from daily closes (oldest first, last item = the latest completed day).

    Markets without enough history, or missing from config.classes, get weight 0 and say why.
    Trade the result on the NEXT session, as the test did; never on the bar that produced it.
    """
    known = {m: config.classes[m] for m in closes_by_market if m in config.classes}
    raw: Dict[str, Target] = {}
    live_by_class: Dict[str, List[str]] = {}
    for market, closes in closes_by_market.items():
        if market not in known:
            raw[market] = Target(market, 0.0, None, 0.0, "not in the configured market list: flat")
            continue
        need = max(config.lookbacks) + 1
        c = _clean(closes)
        if len(c) < need:
            raw[market] = Target(market, 0.0, None, 0.0, f"needs {need} daily closes, has {len(c)}: flat")
            continue
        vol = annual_volatility(c, config.vol_span, config.vol_min_obs)
        if vol is None:
            raw[market] = Target(market, 0.0, None, 0.0, "volatility not measurable yet: flat")
            continue
        sig = ensemble_signal(c, config.lookbacks)
        raw[market] = Target(market, sig, vol, 0.0, "")
        live_by_class.setdefault(known[market], []).append(market)

    n_classes = len(live_by_class)
    out: Dict[str, Target] = {}
    for market, t in raw.items():
        if t.annual_vol is None:
            out[market] = t
            continue
        share = 1.0 / n_classes / len(live_by_class[known[market]])
        lever = min(config.market_vol_target / t.annual_vol, config.max_market_leverage)
        out[market] = Target(market, t.signal, t.annual_vol, t.signal * lever * share * config.portfolio_scale, "")

    gross = sum(abs(t.weight) for t in out.values())
    shrink = min(1.0, config.max_gross_exposure / gross) if gross > 0 else 1.0
    final: Dict[str, Target] = {}
    for market, t in out.items():
        if t.annual_vol is None:
            final[market] = t
            continue
        w = t.weight * shrink
        states = ", ".join(f"{n}d {breakout_state(closes_by_market[market], n):+d}" for n in config.lookbacks)
        side = "long" if w > 0 else "short" if w < 0 else "flat"
        reason = (f"{side}: breakout states {states} (signal {t.signal:+.2f}); volatility {t.annual_vol * 100:.1f}% a year; "
                  f"weight {w:+.3f} of equity" + ("; scaled down to the gross exposure cap" if shrink < 1 else ""))
        final[market] = Target(market, t.signal, t.annual_vol, w, reason)
    return final


def lots_for_weight(weight: float, equity: float, price_in_account_ccy: float, contract_size: float,
                    lot_step: float, min_lot: float, max_lot: Optional[float] = None) -> float:
    """
    Signed lots for a target weight. Always rounds TOWARDS ZERO to the lot step, and returns 0 rather
    than rounding a too-small position up to the broker minimum.
    price_in_account_ccy is the value of ONE unit of the instrument in the account currency.
    """
    for name, v in (("equity", equity), ("price_in_account_ccy", price_in_account_ccy), ("contract_size", contract_size),
                    ("lot_step", lot_step), ("min_lot", min_lot)):
        if not (v > 0 and math.isfinite(v)):
            raise ValueError(f"{name} must be a positive number")
    if not math.isfinite(weight):
        raise ValueError("weight must be finite")
    raw = abs(weight) * equity / (price_in_account_ccy * contract_size)
    steps = math.floor(raw / lot_step + 1e-9)
    lots = steps * lot_step
    if max_lot is not None:
        lots = min(lots, math.floor(max_lot / lot_step + 1e-9) * lot_step)
    if lots < min_lot - 1e-12:
        return 0.0
    lots = round(lots, 8)
    return lots if weight > 0 else -lots


def should_trade(current_lots: float, target_lots: float, lot_step: float, band: float = 0.25) -> bool:
    """
    Skip small adjustments: trade only when the side changes, the position opens or closes, or the
    size is off by more than `band` of the target. Keeps turnover, and so cost, down.
    """
    if abs(current_lots - target_lots) < lot_step / 2:
        return False
    if current_lots == 0 or target_lots == 0 or (current_lots > 0) != (target_lots > 0):
        return True
    return abs(current_lots - target_lots) > band * abs(target_lots)


# The classes used in the test. Symbol names differ between brokers: map them in the caller.
TESTED_CLASSES = {
    "EURUSD": "currencies", "GBPUSD": "currencies", "AUDUSD": "currencies", "NZDUSD": "currencies",
    "USDJPY": "currencies", "USDCAD": "currencies", "USDCHF": "currencies", "USDSEK": "currencies",
    "USDNOK": "currencies", "USDMXN": "currencies", "USDZAR": "currencies",
    "WTI": "energy", "BRENT": "energy",
    "NASDAQ100": "indices", "NIKKEI225": "indices",
}
