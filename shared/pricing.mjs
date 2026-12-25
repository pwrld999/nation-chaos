// Unit economics and price recommendations. Pure functions: used by the API, the admin dashboard and automation.
export function unitEconomics(format, cfg, { withShipping = true } = {}) {
  const ship = format.ship && withShipping;
  const revenue = format.price + (ship ? cfg.shipping.flat : 0);
  const fee = Math.round(revenue * cfg.fees.cardPct / 100) + cfg.fees.cardFixed;
  const cost = format.cost + (ship ? cfg.shipping.supplierCost : 0);
  const contribution = revenue - fee - cost;
  return { revenue, fee, cost, contribution, marginPct: Math.round((contribution / revenue) * 1000) / 10 };
}

const charm = p => { const pounds = Math.round(p / 100); return pounds * 100; }; // whole pounds: reads as a considered price, not a discount-store one

/**
 * Recommend a price per format.
 * Inputs: config, competitor price observations (GBP), optional demand stats per format {views, orders}.
 * Rules, in order: (1) never below a margin floor; (2) stay inside the observed competitor band for the comparable size;
 * (3) nudge on measured conversion only when there is enough data to mean something.
 */
export function recommendPrices(cfg, competitors = [], stats = {}, opts = {}) {
  const floorMargin = opts.floorMarginPct ?? 40, minSample = opts.minSample ?? 300;
  const prices = competitors.flatMap(c => c.observations.filter(o => o.priceGBP != null).slice(-1).map(o => o.priceGBP * 100)).sort((a, b) => a - b);
  const q = f => prices.length ? prices[Math.min(prices.length - 1, Math.floor(f * (prices.length - 1) + 0.5))] : null;
  const band = prices.length ? { low: prices[0], median: q(0.5), high: prices[prices.length - 1], n: prices.length } : null;
  return cfg.formats.map(f => {
    const now = unitEconomics(f, cfg);
    const reasons = [];
    let target = f.price;
    if (f.ship) {
      const ship = cfg.shipping, cost = f.cost + ship.supplierCost;
      // smallest price whose contribution margin clears the floor
      let floor = f.cost;
      for (let p = f.cost; p < 20000; p += 50) { const u = unitEconomics({ ...f, price: p }, cfg); if (u.marginPct >= floorMargin) { floor = p; break; } }
      if (target < floor) { target = floor; reasons.push(`Raised to keep contribution margin at or above ${floorMargin}% (costs ${(cost / 100).toFixed(2)} incl. postage).`); }
      if (band && f.id === 'a3') {
        // A3 is the like-for-like size for most competitor listings
        if (target > band.high) { target = Math.max(floor, band.high); reasons.push(`Above the highest competitor price seen (£${band.high / 100}); pulled back to the top of the band.`); }
        else if (target < band.median && now.marginPct < 55) { target = Math.min(band.median, target + 300); reasons.push(`Below the competitor median (£${band.median / 100}) with room to move; step up by at most £3.`); }
        else reasons.push(`Inside the competitor band £${band.low / 100}–£${band.high / 100} (median £${band.median / 100}, ${band.n} listings).`);
      }
    } else if (band) {
      const cap = Math.round(band.low * 0.6);
      if (target > cap) { target = cap; reasons.push(`Digital should stay well under the cheapest physical competitor (£${band.low / 100}).`); }
    }
    const s = stats[f.id];
    if (s && s.views >= minSample) {
      const cr = s.orders / s.views;
      if (cr >= 0.04) { target += f.ship ? 200 : 100; reasons.push(`Conversion ${(cr * 100).toFixed(1)}% on ${s.views} views is strong; test a higher price.`); }
      else if (cr < 0.005) { target -= f.ship ? 200 : 100; reasons.push(`Conversion ${(cr * 100).toFixed(1)}% on ${s.views} views is weak; test a lower price before changing anything else.`); }
      else reasons.push(`Conversion ${(cr * 100).toFixed(1)}% on ${s.views} views: no price change indicated.`);
    } else reasons.push(`Not enough traffic to judge demand yet (${s?.views ?? 0} of ${minSample} views needed).`);
    target = charm(target);
    const after = unitEconomics({ ...f, price: target }, cfg);
    return { format: f.id, name: f.name, current: f.price, recommended: target, action: target === f.price ? 'hold' : target > f.price ? 'raise' : 'lower', now, after, reasons, costVerified: false };
  });
}

/** Monthly profit model. Returns contribution after costs that scale with orders; fixedCosts are listed, never hidden. */
export function viabilityModel(cfg, { visitors, conversionPct, physicalShare = 0.7, fixedCostsP = 0 }) {
  const a3 = cfg.formats.find(f => f.id === cfg.defaultFormat), dig = cfg.formats.find(f => f.id === 'digital');
  const orders = visitors * conversionPct / 100;
  const perOrder = physicalShare * unitEconomics(a3, cfg).contribution + (1 - physicalShare) * unitEconomics(dig, cfg).contribution;
  const revenuePer = physicalShare * unitEconomics(a3, cfg).revenue + (1 - physicalShare) * unitEconomics(dig, cfg).revenue;
  return { orders: Math.round(orders), revenueP: Math.round(orders * revenuePer), contributionPerOrderP: Math.round(perOrder), profitP: Math.round(orders * perOrder - fixedCostsP) };
}
export function visitorsNeeded(cfg, targetProfitP, conversionPct, physicalShare = 0.7) {
  const one = viabilityModel(cfg, { visitors: 100000, conversionPct, physicalShare });
  return Math.ceil(targetProfitP / (one.profitP / 100000));
}
