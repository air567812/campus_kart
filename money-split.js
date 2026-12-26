// Backend-only financial split, distance-slab delivery fee, IST day key & walking distance calculator.
// Imported by both server.js and automated tests as the single source of truth.

export const DEFAULT_MONEY_SPLIT_CONFIG = {
  collegeFixedCutINR: 5,
  platformSlabs: [
    { maxAmount: 100, pct: 5 },
    { maxAmount: 300, pct: 8 },
    { maxAmount: null, pct: 10 },
  ],
  vendorRewardEveryN: 10,
  vendorRewardAmountINR: 20,
  deliveryFeeSlabs: [
    { maxMeters: 150, fee: 10 },
    { maxMeters: 300, fee: 15 },
    { maxMeters: 500, fee: 20 },
    { maxMeters: null, fee: 30 },
  ],
  walkingDistanceFactor: 1.25,
};

/**
 * Returns the calendar date key YYYY-MM-DD in Asia/Kolkata (IST, UTC+05:30).
 * Resets strictly at midnight IST (18:30:00Z previous day).
 */
export function getIstDateKey(input = new Date()) {
  const date = input instanceof Date ? input : new Date(input);
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(date); // e.g. "2026-12-24"
}

export function normalizeMoneySplitConfig(raw = {}) {
  const base = DEFAULT_MONEY_SPLIT_CONFIG;
  const collegeFixedCutINR = Number.isFinite(Number(raw.collegeFixedCutINR))
    ? Math.max(0, Math.round(Number(raw.collegeFixedCutINR) * 100) / 100)
    : base.collegeFixedCutINR;
  const vendorRewardEveryN = Number.isFinite(Number(raw.vendorRewardEveryN)) && Number(raw.vendorRewardEveryN) >= 1
    ? Math.floor(Number(raw.vendorRewardEveryN))
    : base.vendorRewardEveryN;
  const vendorRewardAmountINR = Number.isFinite(Number(raw.vendorRewardAmountINR))
    ? Math.max(0, Math.round(Number(raw.vendorRewardAmountINR) * 100) / 100)
    : base.vendorRewardAmountINR;
  const walkingDistanceFactor = Number.isFinite(Number(raw.walkingDistanceFactor)) && Number(raw.walkingDistanceFactor) >= 1
    ? Math.min(3, Number(raw.walkingDistanceFactor))
    : base.walkingDistanceFactor;

  const platformSlabs = Array.isArray(raw.platformSlabs) && raw.platformSlabs.length > 0
    ? raw.platformSlabs.map((s) => ({
        maxAmount: s.maxAmount === null || s.maxAmount === undefined || s.maxAmount === '' ? null : Math.max(0, Number(s.maxAmount)),
        pct: Math.min(50, Math.max(0, Number(s.pct || 0))),
      }))
    : base.platformSlabs;

  const deliveryFeeSlabs = Array.isArray(raw.deliveryFeeSlabs) && raw.deliveryFeeSlabs.length > 0
    ? raw.deliveryFeeSlabs.map((s) => ({
        maxMeters: s.maxMeters === null || s.maxMeters === undefined || s.maxMeters === '' ? null : Math.max(0, Number(s.maxMeters)),
        fee: Math.max(0, Math.round(Number(s.fee || 0) * 100) / 100),
      }))
    : base.deliveryFeeSlabs;

  return {
    collegeFixedCutINR,
    platformSlabs,
    vendorRewardEveryN,
    vendorRewardAmountINR,
    deliveryFeeSlabs,
    walkingDistanceFactor,
  };
}

/**
 * Calculates distance-slab delivery fee (100% goes to the rider).
 * Defaults: <=150m ₹10, 151–300m ₹15, 301–500m ₹20, >500m ₹30.
 */
export function calculateDeliveryFee(distanceMeters, rawConfig = DEFAULT_MONEY_SPLIT_CONFIG) {
  const cfg = normalizeMoneySplitConfig(rawConfig);
  const d = Math.max(0, Math.round(Number(distanceMeters || 0)));
  for (const slab of cfg.deliveryFeeSlabs) {
    if (slab.maxMeters === null || d <= slab.maxMeters) {
      return { fee: slab.fee, distanceMeters: d, maxMeters: slab.maxMeters };
    }
  }
  const last = cfg.deliveryFeeSlabs[cfg.deliveryFeeSlabs.length - 1];
  return { fee: last.fee, distanceMeters: d, maxMeters: last.maxMeters };
}

/**
 * Calculates platform commission rate & cut from food amount.
 * Defaults: <=₹100 = 5%, ₹101–300 = 8%, >₹300 = 10%.
 */
export function calculatePlatformCut(foodAmount, rawConfig = DEFAULT_MONEY_SPLIT_CONFIG) {
  const cfg = normalizeMoneySplitConfig(rawConfig);
  const amt = Math.max(0, Number(foodAmount || 0));
  let pct = cfg.platformSlabs[cfg.platformSlabs.length - 1].pct;
  for (const slab of cfg.platformSlabs) {
    if (slab.maxAmount === null || amt <= slab.maxAmount) {
      pct = slab.pct;
      break;
    }
  }
  const amount = round2((amt * pct) / 100);
  return { pct, amount };
}

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

/**
 * Computes the complete order money split snapshot.
 * - College fixed cut (₹5) and Platform slab cut (5%/8%/10%) come out of vendor's payout.
 * - Every Nth (10th, 20th, 30th...) delivered order for that vendor in an IST day earns +₹20 from platform's share.
 * - Cancelled or refunded orders earn ₹0 cut, ₹0 reward, and do NOT count toward daily reward.
 */
export function calculateMoneySplit({
  foodAmount,
  distanceMeters = 250,
  deliveredOrderRankForDay = 0,
  status = 'delivered',
  config = DEFAULT_MONEY_SPLIT_CONFIG,
  istDay = getIstDateKey(),
}) {
  const cfg = normalizeMoneySplitConfig(config);
  const cleanFood = Math.max(0, round2(Number(foodAmount || 0)));
  const delivery = calculateDeliveryFee(distanceMeters, cfg);

  if (status === 'cancelled' || status === 'refunded' || status === 'rejected') {
    return {
      status,
      istDay,
      foodAmount: cleanFood,
      distanceMeters: delivery.distanceMeters,
      deliveryFee: 0,
      riderPayout: 0,
      collegeCut: 0,
      platformPct: 0,
      platformCutGross: 0,
      vendorDailyDeliveredCount: 0,
      vendorRewardApplied: false,
      vendorReward: 0,
      platformNet: 0,
      vendorPayout: 0,
      countsTowardDailyReward: false,
    };
  }

  const platform = calculatePlatformCut(cleanFood, cfg);
  const collegeCut = cleanFood > 0 ? cfg.collegeFixedCutINR : 0;
  const rank = Math.max(0, Math.floor(Number(deliveredOrderRankForDay || 0)));
  const qualifiesForReward =
    status === 'delivered' &&
    rank > 0 &&
    cfg.vendorRewardEveryN > 0 &&
    rank % cfg.vendorRewardEveryN === 0;
  const vendorReward = qualifiesForReward ? cfg.vendorRewardAmountINR : 0;

  // Platform pays the vendor reward out of platform's share
  const platformNet = round2(platform.amount - vendorReward);
  const vendorPayout = round2(cleanFood - collegeCut - platform.amount + vendorReward);

  return {
    status,
    istDay,
    foodAmount: cleanFood,
    distanceMeters: delivery.distanceMeters,
    deliveryFee: delivery.fee,
    riderPayout: delivery.fee,
    collegeCut,
    platformPct: platform.pct,
    platformCutGross: platform.amount,
    vendorDailyDeliveredCount: rank,
    vendorRewardApplied: qualifiesForReward,
    vendorReward,
    platformNet,
    vendorPayout,
    countsTowardDailyReward: status === 'delivered',
  };
}

/**
 * Great-circle distance in metres between two GPS coordinates.
 */
export function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function walkingMeters(p1, p2, factor = 1.25) {
  const straight = haversineMeters(p1.lat, p1.lng, p2.lat, p2.lng);
  return Math.max(10, Math.round(straight * factor));
}

/**
 * Computes straight-line (Haversine) distance and practical walking route distance.
 * Uses Dijkstra shortest path over verified campusRoads edges when available;
 * otherwise reports routeSource explicitly as 'haversine_estimate' rather than
 * pretending straight-line distance is an exact pedestrian route.
 */
export function computeWalkingRoute({ pickup, drop, roads = [], factor = 1.25 }) {
  const hasCoords =
    pickup && drop &&
    Number.isFinite(Number(pickup.lat)) && Number.isFinite(Number(pickup.lng)) &&
    Number.isFinite(Number(drop.lat)) && Number.isFinite(Number(drop.lng));

  if (!hasCoords) {
    return {
      straightLineMeters: null,
      walkingMeters: null,
      routeSource: 'unverified_coordinates',
      pathCoords: [],
      isEstimated: true,
    };
  }

  const p1 = { lat: Number(pickup.lat), lng: Number(pickup.lng) };
  const p2 = { lat: Number(drop.lat), lng: Number(drop.lng) };
  const straightLineMeters = Math.max(1, Math.round(haversineMeters(p1.lat, p1.lng, p2.lat, p2.lng)));

  // Try shortest path over accessible campusRoads graph if roads exist
  const accessible = (roads || []).filter((r) => r && r.accessStatus !== 'closed' && Array.isArray(r.coordinates) && r.coordinates.length >= 2);
  if (accessible.length > 0) {
    const nodeKey = (pt) => `${Number(pt.lat).toFixed(5)},${Number(pt.lng).toFixed(5)}`;
    const nodes = new Map();
    const adj = new Map();
    const addEdge = (a, b, w) => {
      const ka = nodeKey(a);
      const kb = nodeKey(b);
      if (!nodes.has(ka)) nodes.set(ka, { lat: Number(a.lat), lng: Number(a.lng) });
      if (!nodes.has(kb)) nodes.set(kb, { lat: Number(b.lat), lng: Number(b.lng) });
      if (!adj.has(ka)) adj.set(ka, []);
      if (!adj.has(kb)) adj.set(kb, []);
      adj.get(ka).push({ to: kb, w });
      adj.get(kb).push({ to: ka, w });
    };
    for (const r of accessible) {
      for (let i = 0; i < r.coordinates.length - 1; i++) {
        const c1 = r.coordinates[i];
        const c2 = r.coordinates[i + 1];
        const w = haversineMeters(c1.lat, c1.lng, c2.lat, c2.lng);
        addEdge(c1, c2, w);
      }
    }
    const nearestNode = (target) => {
      let bestK = null;
      let bestD = Infinity;
      for (const [k, pt] of nodes.entries()) {
        const d = haversineMeters(target.lat, target.lng, pt.lat, pt.lng);
        if (d < bestD) {
          bestD = d;
          bestK = k;
        }
      }
      return bestK && bestD <= 400 ? { key: bestK, dist: bestD } : null;
    };
    const start = nearestNode(p1);
    const end = nearestNode(p2);
    if (start && end) {
      const distMap = new Map([[start.key, 0]]);
      const prev = new Map();
      const unvisited = new Set(nodes.keys());
      while (unvisited.size > 0) {
        let cur = null;
        let curD = Infinity;
        for (const k of unvisited) {
          const d = distMap.has(k) ? distMap.get(k) : Infinity;
          if (d < curD) {
            cur = k;
            curD = d;
          }
        }
        if (!cur || cur === end.key || curD === Infinity) break;
        unvisited.delete(cur);
        for (const edge of adj.get(cur) || []) {
          const nd = curD + edge.w;
          if (nd < (distMap.get(edge.to) ?? Infinity)) {
            distMap.set(edge.to, nd);
            prev.set(edge.to, cur);
          }
        }
      }
      if (distMap.has(end.key)) {
        const pathCoords = [p2];
        let step = end.key;
        while (step) {
          pathCoords.push(nodes.get(step));
          step = prev.get(step);
        }
        pathCoords.push(p1);
        pathCoords.reverse();
        const total = Math.max(straightLineMeters, Math.round(start.dist + distMap.get(end.key) + end.dist));
        return {
          straightLineMeters,
          walkingMeters: total,
          routeSource: 'campus_road_graph',
          pathCoords,
          isEstimated: false,
        };
      }
    }
  }

  return {
    straightLineMeters,
    walkingMeters: Math.max(10, Math.round(straightLineMeters * factor)),
    routeSource: 'haversine_estimate',
    pathCoords: [p1, p2],
    isEstimated: true,
  };
}
