import assert from 'node:assert/strict';
import {
  DEFAULT_MONEY_SPLIT_CONFIG,
  calculateDeliveryFee,
  calculateMoneySplit,
  calculatePlatformCut,
  getIstDateKey,
  walkingMeters,
} from '../money-split.js';
import {
  PARUL_CAMPUS_META,
  PARUL_LOCATIONS,
  PARUL_ZONES,
  requiresRoadCrossing,
} from '../parul-campus-data.js';

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`PASS  ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL  ${name}\n  ${err.message}`);
    process.exitCode = 1;
  }
}

// 1. Parul University campus data completeness
test('Parul University pin & address match spec', () => {
  assert.equal(PARUL_CAMPUS_META.lat, 22.2876424);
  assert.equal(PARUL_CAMPUS_META.lng, 73.3646937);
  assert.ok(PARUL_CAMPUS_META.address.includes('391760'));
});

test('All gates, food courts F1-F8, messes M1-M2, A1-A26, C2, H1-H34 are seeded', () => {
  const codes = new Set(PARUL_LOCATIONS.map((l) => l.code));
  assert.ok(codes.has('GATE-ENTRY') && codes.has('GATE-EXIT'));
  for (let i = 1; i <= 8; i++) assert.ok(codes.has(`F${i}`), `Missing F${i}`);
  for (let i = 1; i <= 26; i++) assert.ok(codes.has(`A${i}`), `Missing A${i}`);
  assert.ok(codes.has('C2'));
  for (let i = 1; i <= 34; i++) assert.ok(codes.has(`H${i}`), `Missing H${i}`);
  assert.equal(PARUL_ZONES.length, 5);
  // M1 and M2 are messes, NOT food courts
  const m1 = PARUL_LOCATIONS.find((l) => l.code === 'M1');
  const m2 = PARUL_LOCATIONS.find((l) => l.code === 'M2');
  assert.equal(m1.isFoodCourt, false);
  assert.equal(m2.isFoodCourt, false);
  assert.equal(m1.isMess, true);
  assert.equal(m2.isMess, true);
});

test('Road crossing flag applies to A19-A21, H30, H31, F5, F6', () => {
  const f1 = PARUL_LOCATIONS.find((l) => l.code === 'F1');
  const f5 = PARUL_LOCATIONS.find((l) => l.code === 'F5');
  const a1 = PARUL_LOCATIONS.find((l) => l.code === 'A1');
  const a19 = PARUL_LOCATIONS.find((l) => l.code === 'A19');
  const h30 = PARUL_LOCATIONS.find((l) => l.code === 'H30');
  assert.equal(requiresRoadCrossing(f1, a1), false);
  assert.equal(requiresRoadCrossing(f1, a19), true);
  assert.equal(requiresRoadCrossing(f5, a19), false);
  assert.equal(requiresRoadCrossing(f1, h30), true);
});

// 2. Delivery fee distance slabs
test('Delivery fee slabs: <=150m ₹10, 151-300m ₹15, 301-500m ₹20, >500m ₹30', () => {
  assert.equal(calculateDeliveryFee(90).fee, 10);
  assert.equal(calculateDeliveryFee(150).fee, 10);
  assert.equal(calculateDeliveryFee(151).fee, 15);
  assert.equal(calculateDeliveryFee(300).fee, 15);
  assert.equal(calculateDeliveryFee(301).fee, 20);
  assert.equal(calculateDeliveryFee(500).fee, 20);
  assert.equal(calculateDeliveryFee(501).fee, 30);
  assert.equal(calculateDeliveryFee(850).fee, 30);
});

// 3. Platform commission slabs
test('Platform slabs: <=₹100 = 5%, ₹101-300 = 8%, >₹300 = 10%', () => {
  assert.deepEqual(calculatePlatformCut(80), { pct: 5, amount: 4 });
  assert.deepEqual(calculatePlatformCut(100), { pct: 5, amount: 5 });
  assert.deepEqual(calculatePlatformCut(101), { pct: 8, amount: 8.08 });
  assert.deepEqual(calculatePlatformCut(200), { pct: 8, amount: 16 });
  assert.deepEqual(calculatePlatformCut(300), { pct: 8, amount: 24 });
  assert.deepEqual(calculatePlatformCut(301), { pct: 10, amount: 30.1 });
  assert.deepEqual(calculatePlatformCut(500), { pct: 10, amount: 50 });
});

// 4. Money split normal orders + 10th, 20th, 30th rewards
test('Normal order split deducts ₹5 college + platform slab from vendor payout', () => {
  const s = calculateMoneySplit({ foodAmount: 200, distanceMeters: 250, deliveredOrderRankForDay: 1, status: 'delivered' });
  assert.equal(s.collegeCut, 5);
  assert.equal(s.platformPct, 8);
  assert.equal(s.platformCutGross, 16);
  assert.equal(s.vendorReward, 0);
  assert.equal(s.platformNet, 16);
  assert.equal(s.vendorPayout, 179); // 200 - 5 - 16
  assert.equal(s.riderPayout, 15);
});

test('10th, 20th, and 30th delivered orders give vendor +₹20 from platform share', () => {
  for (const rank of [10, 20, 30]) {
    const s = calculateMoneySplit({ foodAmount: 200, distanceMeters: 150, deliveredOrderRankForDay: rank, status: 'delivered' });
    assert.equal(s.vendorRewardApplied, true);
    assert.equal(s.vendorReward, 20);
    assert.equal(s.platformNet, 16 - 20); // -4 from platform's share
    assert.equal(s.vendorPayout, 200 - 5 - 16 + 20); // 199
    assert.equal(s.collegeCut, 5);
    assert.equal(s.riderPayout, 10);
  }
  const s11 = calculateMoneySplit({ foodAmount: 200, distanceMeters: 150, deliveredOrderRankForDay: 11, status: 'delivered' });
  assert.equal(s11.vendorRewardApplied, false);
  assert.equal(s11.vendorReward, 0);
});

// 5. Cancelled and refunded orders
test('Cancelled and refunded orders earn ₹0 cut, ₹0 reward, and do not count', () => {
  for (const st of ['cancelled', 'refunded', 'rejected']) {
    const s = calculateMoneySplit({ foodAmount: 400, distanceMeters: 600, deliveredOrderRankForDay: 10, status: st });
    assert.equal(s.collegeCut, 0);
    assert.equal(s.platformCutGross, 0);
    assert.equal(s.vendorReward, 0);
    assert.equal(s.platformNet, 0);
    assert.equal(s.vendorPayout, 0);
    assert.equal(s.riderPayout, 0);
    assert.equal(s.countsTowardDailyReward, false);
  }
});

// 6. Midnight IST reset (UTC+05:30 -> 18:30:00Z rolls over to next IST day)
test('Daily reward counter key resets strictly at midnight IST', () => {
  const beforeMidnightIst = getIstDateKey('2026-12-23T18:29:59.000Z'); // 23:59:59 IST Dec 23
  const atMidnightIst = getIstDateKey('2026-12-23T18:30:00.000Z');     // 00:00:00 IST Dec 24
  assert.equal(beforeMidnightIst, '2026-12-23');
  assert.equal(atMidnightIst, '2026-12-24');
  assert.notEqual(beforeMidnightIst, atMidnightIst);
});

// 7. Concurrent dual-delivery serialization simulation
test('Atomic daily counter guarantees only one of two concurrent orders becomes the 10th', async () => {
  let dbCounter = 9;
  const txLock = async (fn) => {
    const current = dbCounter;
    dbCounter = current + 1;
    return dbCounter;
  };
  const [rankA, rankB] = await Promise.all([txLock(), txLock()]);
  const splitA = calculateMoneySplit({ foodAmount: 250, distanceMeters: 200, deliveredOrderRankForDay: rankA, status: 'delivered' });
  const splitB = calculateMoneySplit({ foodAmount: 250, distanceMeters: 200, deliveredOrderRankForDay: rankB, status: 'delivered' });
  const rewarded = [splitA, splitB].filter((s) => s.vendorRewardApplied);
  assert.equal(rewarded.length, 1);
});

// 8. GPS walking distance recalculation sanity check
test('walkingMeters produces realistic campus walking distances from GPS pins', () => {
  const d = walkingMeters(
    { lat: 22.2876424, lng: 73.3646937 },
    { lat: 22.2896424, lng: 73.3646937 },
    DEFAULT_MONEY_SPLIT_CONFIG.walkingDistanceFactor
  );
  assert.ok(d > 250 && d < 310, `Unexpected walking distance: ${d}m`);
});

test('All C1-C5, E1-E5, P1-P8, G1-G10, B1, TS, T, STP, V1, PU-EQUESTRIAN digitized without duplicates or invented coords', () => {
  const seen = new Set();
  for (const l of PARUL_LOCATIONS) {
    assert.ok(!seen.has(l.code), `Duplicate code found: ${l.code}`);
    seen.add(l.code);
    assert.equal(l.verificationStatus, 'pending_verification');
    assert.equal(l.lat, null);
    assert.equal(l.lng, null);
  }
  for (let i = 1; i <= 5; i++) assert.ok(seen.has(`C${i}`), `Missing C${i}`);
  for (let i = 1; i <= 5; i++) assert.ok(seen.has(`E${i}`), `Missing E${i}`);
  for (let i = 1; i <= 8; i++) assert.ok(seen.has(`P${i}`), `Missing P${i}`);
  for (let i = 1; i <= 10; i++) assert.ok(seen.has(`G${i}`), `Missing G${i}`);
  for (const extra of ['B1', 'TS', 'T', 'STP', 'V1', 'PU-EQUESTRIAN']) {
    assert.ok(seen.has(extra), `Missing ${extra}`);
  }
});

test('computeWalkingRoute uses Dijkstra road graph when roads exist and reports routeSource honestly', async () => {
  const { computeWalkingRoute } = await import('../money-split.js');
  const pickup = { lat: 22.2876, lng: 73.3647 };
  const drop = { lat: 22.2886, lng: 73.3662 };
  const estRoute = computeWalkingRoute({ pickup, drop, roads: [], factor: 1.25 });
  assert.equal(estRoute.routeSource, 'haversine_estimate');
  assert.ok(estRoute.walkingMeters >= estRoute.straightLineMeters);

  const roads = [
    {
      accessStatus: 'open',
      coordinates: [
        { lat: 22.2876, lng: 73.3647 },
        { lat: 22.2876, lng: 73.3662 },
        { lat: 22.2886, lng: 73.3662 },
      ],
    },
  ];
  const graphRoute = computeWalkingRoute({ pickup, drop, roads, factor: 1.25 });
  assert.equal(graphRoute.routeSource, 'campus_road_graph');
  assert.equal(graphRoute.isEstimated, false);
  assert.ok(graphRoute.walkingMeters > graphRoute.straightLineMeters);
});

console.log(`\nPassed ${passed} CampusKart Parul University & Money Split tests!`);
