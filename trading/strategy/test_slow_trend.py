"""
Tests for the slow trend rule. Run:  python3 -m unittest discover -s trading/strategy -v
The comparison against the research code needs pandas and the data files; it is skipped without them.
"""
import math
import random
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent))

from slow_trend import (Config, TESTED_CLASSES, annual_volatility, breakout_state, ensemble_signal,  # noqa: E402
                        lots_for_weight, should_trade, targets)


def walk(n, seed, drift=0.0, vol=0.01, start=100.0):
    rng = random.Random(seed)
    out, p = [], start
    for _ in range(n):
        p *= 1 + drift + rng.gauss(0, vol)
        out.append(p)
    return out


class BreakoutState(unittest.TestCase):
    def test_long_on_new_high_short_on_new_low(self):
        up = [100 + i for i in range(60)]
        self.assertEqual(breakout_state(up, 20), 1)
        self.assertEqual(breakout_state(up[::-1], 20), -1)

    def test_flat_without_enough_history(self):
        self.assertEqual(breakout_state([100 + i for i in range(20)], 20), 0)   # needs n previous closes plus today

    def test_exit_on_half_channel_then_flat(self):
        closes = [100.0] * 20 + [101, 102, 103, 104, 105, 106, 107, 108, 109, 110]   # long
        self.assertEqual(breakout_state(closes, 20), 1)
        closes += [100.5]            # below the lowest of the previous 10 closes (101), not below the 20-day low (100)
        self.assertEqual(breakout_state(closes, 20), 0)

    def test_a_close_equal_to_the_high_is_not_a_breakout(self):
        self.assertEqual(breakout_state([100.0] * 30, 20), 0)

    def test_no_look_ahead(self):
        closes = walk(600, 1)
        for cut in (250, 400, 599):
            before = ensemble_signal(closes[:cut])
            tampered = closes[:cut] + [c * 5 for c in closes[cut:]]      # change the future
            self.assertEqual(ensemble_signal(tampered[:cut]), before)

    def test_rejects_bad_prices(self):
        for bad in ([1.0, -2.0, 3.0], [1.0, float("nan")], [1.0, 0.0]):
            with self.assertRaises(ValueError):
                breakout_state(bad * 30, 20)

    def test_missing_days_are_skipped_not_guessed(self):
        closes = walk(300, 2)
        holed = closes[:100] + [None] + closes[100:]
        self.assertEqual(ensemble_signal(holed), ensemble_signal(closes))


class Volatility(unittest.TestCase):
    def test_close_to_the_true_value(self):
        v = annual_volatility(walk(3000, 3, vol=0.01))
        self.assertAlmostEqual(v, 0.01 * math.sqrt(252), delta=0.03)

    def test_none_when_short_or_constant(self):
        self.assertIsNone(annual_volatility(walk(30, 4)))
        self.assertIsNone(annual_volatility([100.0] * 100))


class Targets(unittest.TestCase):
    cfg = Config(classes={"A": "fx", "B": "fx", "C": "energy"})

    def test_weights_follow_the_documented_formula(self):
        data = {"A": walk(400, 5, drift=0.002), "B": walk(400, 6, drift=-0.002), "C": walk(400, 7, drift=0.002)}
        t = targets(data, self.cfg)
        for m, share in (("A", 0.25), ("B", 0.25), ("C", 0.5)):      # two classes; fx is split between two markets
            expect = t[m].signal * min(0.10 / t[m].annual_vol, 3.0) * share
            self.assertAlmostEqual(t[m].weight, expect, places=12)
        self.assertGreater(t["A"].weight, 0)
        self.assertLess(t["B"].weight, 0)

    def test_short_history_and_unknown_markets_are_flat_and_say_why(self):
        t = targets({"A": walk(400, 8), "B": walk(100, 9), "Z": walk(400, 10)}, self.cfg)
        self.assertEqual(t["B"].weight, 0.0)
        self.assertIn("needs 201", t["B"].reason)
        self.assertEqual(t["Z"].weight, 0.0)
        self.assertIn("not in the configured", t["Z"].reason)

    def test_a_market_without_history_does_not_dilute_its_class(self):
        full = targets({"A": walk(400, 11, drift=0.003), "C": walk(400, 12, drift=0.003)}, self.cfg)
        with_short = targets({"A": walk(400, 11, drift=0.003), "B": walk(50, 13), "C": walk(400, 12, drift=0.003)}, self.cfg)
        self.assertAlmostEqual(full["A"].weight, with_short["A"].weight, places=12)

    def test_gross_exposure_cap(self):
        cfg = Config(classes={"A": "fx", "C": "energy"}, portfolio_scale=50.0, max_gross_exposure=2.0)
        t = targets({"A": walk(400, 14, drift=0.004, vol=0.002), "C": walk(400, 15, drift=0.004, vol=0.002)}, cfg)
        self.assertLessEqual(sum(abs(x.weight) for x in t.values()), 2.0 + 1e-9)
        self.assertIn("gross exposure cap", t["A"].reason)

    def test_deterministic(self):
        data = {"A": walk(400, 16), "C": walk(400, 17)}
        self.assertEqual(targets(data, self.cfg), targets(data, self.cfg))

    def test_config_rejects_nonsense(self):
        for kw in ({"portfolio_scale": 0}, {"max_gross_exposure": -1}, {"lookbacks": ()}, {"market_vol_target": float("inf")}):
            with self.assertRaises(ValueError):
                Config(**kw)


class Lots(unittest.TestCase):
    def test_rounds_towards_zero_never_up_to_the_minimum(self):
        # weight 0.5 of 10,000 at price 1.0, contract 100,000 -> 0.05 lots exactly
        self.assertEqual(lots_for_weight(0.5, 10_000, 1.0, 100_000, 0.01, 0.01), 0.05)
        self.assertEqual(lots_for_weight(0.599, 10_000, 1.0, 100_000, 0.01, 0.01), 0.05)      # 0.0599 -> 0.05, not 0.06
        self.assertEqual(lots_for_weight(-0.599, 10_000, 1.0, 100_000, 0.01, 0.01), -0.05)
        self.assertEqual(lots_for_weight(0.05, 10_000, 1.0, 100_000, 0.01, 0.01), 0.0)        # 0.005 lots: below minimum -> no trade
        self.assertEqual(lots_for_weight(0.5, 10_000, 1.0, 100_000, 0.1, 0.1), 0.0)           # 0.05 < min 0.1 -> no trade

    def test_max_lot_and_bad_inputs(self):
        self.assertEqual(lots_for_weight(50, 10_000, 1.0, 100_000, 0.01, 0.01, max_lot=1.0), 1.0)
        for kw in ({"equity": 0}, {"lot_step": 0}, {"price_in_account_ccy": -1}):
            args = dict(weight=0.5, equity=10_000, price_in_account_ccy=1.0, contract_size=100_000, lot_step=0.01, min_lot=0.01)
            args.update(kw)
            with self.assertRaises(ValueError):
                lots_for_weight(**args)

    def test_should_trade_band(self):
        self.assertFalse(should_trade(0.10, 0.10, 0.01))
        self.assertFalse(should_trade(0.10, 0.12, 0.01))        # 17% off: inside the 25% band
        self.assertTrue(should_trade(0.10, 0.20, 0.01))
        self.assertTrue(should_trade(0.10, -0.10, 0.01))        # side change
        self.assertTrue(should_trade(0.0, 0.05, 0.01))          # open
        self.assertTrue(should_trade(0.05, 0.0, 0.01))          # close


class MatchesResearch(unittest.TestCase):
    """The module must make the same decisions as the code that produced TREND_REPORT.md."""

    def test_signal_and_size_match_on_real_data(self):
        try:
            import pandas as pd
            import trend_portfolio as tp
        except Exception as e:                                   # pandas not installed
            self.skipTest(f"research code not importable: {e}")
        if not (tp.DATA / "DEXUSEU.csv").exists():
            self.skipTest("data files not downloaded; run trading/edge_study.py once")
        for name, sid in (("EURUSD", "DEXUSEU"), ("USDJPY", "DEXJPUS"), ("WTI", "DCOILWTICO")):
            close = tp.series(sid, True).loc["2005":]
            if name == "WTI":
                close = close[close > 1]
            sig = tp.signal(close)
            vol = close.pct_change().ewm(span=60, min_periods=40).std() * math.sqrt(252)
            for day in ("2015-06-30", "2020-03-31", "2024-11-29"):
                hist = close.loc[:day]
                mine_sig = ensemble_signal(list(hist))
                self.assertAlmostEqual(mine_sig, float(sig.loc[hist.index[-1]]), places=12, msg=f"{name} {day}")
                mine_vol = annual_volatility(list(hist))
                self.assertAlmostEqual(mine_vol / float(vol.loc[hist.index[-1]]), 1.0, delta=0.03, msg=f"{name} {day} volatility")

    def test_tested_classes_cover_the_reported_markets(self):
        self.assertEqual(sum(1 for c in TESTED_CLASSES.values() if c == "currencies"), 11)
        self.assertEqual(set(TESTED_CLASSES.values()), {"currencies", "energy", "indices"})


if __name__ == "__main__":
    unittest.main()
