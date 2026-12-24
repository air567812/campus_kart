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
