import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { initializeApp, applicationDefault, getApps } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import {
  SEED_COLLEGES,
  SEED_LOCATIONS,
  SEED_VENDORS,
  SEED_PRODUCTS,
  SEED_COUPONS,
  SEED_PLATFORM_CONFIG,
} from './server-seed.js';
import {
  PARUL_CAMPUS_META,
  PARUL_LOCATIONS,
  PARUL_ZONES,
  PARUL_ZONE_NEIGHBORS,
  requiresRoadCrossing,
} from './parul-campus-data.js';
import {
  DEFAULT_MONEY_SPLIT_CONFIG,
  normalizeMoneySplitConfig,
  calculateDeliveryFee,
  calculateMoneySplit,
  getIstDateKey,
  walkingMeters,
  haversineMeters,
  computeWalkingRoute,
} from './money-split.js';

const UPI_REGEX = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
const FSSAI_REGEX = /^\d{14}$/;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const configPath = path.join(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const DATABASE_ID = firebaseConfig.firestoreDatabaseId || 'campuskart-db';
const PROJECT_ID = firebaseConfig.projectId;
const SUPER_ADMIN_EMAIL = (process.env.SUPER_ADMIN_EMAIL || 'arykothari@gmail.com').toLowerCase();
const EXTRA_SUPER_ADMIN_EMAILS = [
  'rehanjamj@gmail.com',
  'rohitharsh4266@gmail.com',
  'rayyans9109@gmail.com',
];
const ENV_SUPER_ADMIN_EMAILS = (process.env.SUPER_ADMIN_EMAILS || '')
  .split(',')
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);
const SUPER_ADMIN_EMAILS = [...new Set([SUPER_ADMIN_EMAIL, ...EXTRA_SUPER_ADMIN_EMAILS, ...ENV_SUPER_ADMIN_EMAILS])];
function isConfiguredSuperAdminEmail(email) {
  return Boolean(email && SUPER_ADMIN_EMAILS.includes(String(email).toLowerCase()));
}

if (!getApps().length) {
  initializeApp({
    projectId: PROJECT_ID,
    credential: applicationDefault(),
  });
}

const adminAuth = getAuth();
const db = getFirestore(DATABASE_ID);
db.settings({ ignoreUndefinedProperties: true });

const app = express();
const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

// Wrap Express 4 route methods so async rejections never crash the Node process
for (const method of ['get', 'post', 'put', 'delete', 'patch']) {
  const orig = app[method].bind(app);
  app[method] = (pathArg, ...handlers) => {
    // Express uses app.get('setting') with 1 arg — leave untouched
    if (handlers.length === 0) return orig(pathArg);
    const wrapped = handlers.map((fn) =>
      typeof fn === 'function' && fn.length < 4
        ? (req, res, next) => {
            try {
              const out = fn(req, res, next);
              if (out && typeof out.catch === 'function') out.catch(next);
            } catch (err) {
              next(err);
            }
          }
        : fn
    );
    return orig(pathArg, ...wrapped);
  };
}

// Fast in-memory TTL cache (invalidated immediately on catalog/config mutations)
const ttlCache = new Map(); // key -> { value, expiresAt }
function cacheGet(key) {
  const entry = ttlCache.get(key);
  if (!entry) return undefined;
  if (Date.now() > entry.expiresAt) {
    ttlCache.delete(key);
    return undefined;
  }
  return entry.value;
}
function cacheSet(key, value, ttlMs = 30_000) {
  if (ttlCache.size > 200) {
    const oldest = ttlCache.keys().next().value;
    if (oldest) ttlCache.delete(oldest);
  }
  ttlCache.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}
function cacheDelPrefix(prefix) {
  for (const key of ttlCache.keys()) {
    if (key.startsWith(prefix)) ttlCache.delete(key);
  }
}
function invalidateCatalogCache() {
  cacheDelPrefix('bootstrap:');
  cacheDelPrefix('colleges:');
  cacheDelPrefix('locations:');
  cacheDelPrefix('platformConfig');
}

app.set('trust proxy', 1);
app.use(compression());
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginEmbedderPolicy: false,
  })
);
app.use(
  cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      if (
        origin.includes('localhost') ||
        origin.endsWith('.run.app') ||
        origin.endsWith('.cloud.run')
      ) {
        return cb(null, true);
      }
      return cb(null, false);
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '10mb' }));

// Simple sliding-window rate limiter
const rateBuckets = new Map();
function rateLimit(maxReqs = 120, windowMs = 60_000) {
  return (req, res, next) => {
    const key = `${req.ip}:${req.path.split('/').slice(0, 4).join('/')}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key) || [];
    const fresh = bucket.filter((t) => now - t < windowMs);
    if (fresh.length >= maxReqs) {
      return res.status(429).json({ error: 'Too many requests. Please slow down.', code: 'RATE_LIMITED' });
    }
    fresh.push(now);
    rateBuckets.set(key, fresh);
    next();
  };
}
app.use('/api', rateLimit(200, 60_000));

// Automatically invalidate cached catalog/config after successful admin/vendor mutations
app.use(['/api/admin', '/api/vendor', '/api/vendors'], (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS') {
    const skip = req.path.includes('/orders/') || req.path.includes('/menu-from-image') || req.path.includes('/tickets/');
    if (!skip) {
      res.on('finish', () => {
        if (res.statusCode < 400) invalidateCatalogCache();
      });
    }
  }
  next();
});

// Real-time SSE hub (supplementing Firestore onSnapshot)
const sseClients = new Map(); // uid -> Set<res>
function pushSse(uid, event, payload) {
  const set = sseClients.get(uid);
  if (!set) return;
  const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of set) {
    try {
      res.write(msg);
    } catch {
      set.delete(res);
    }
  }
}

// Utilities
const nowIso = () => new Date().toISOString();
const genId = (prefix) => `${prefix}-${crypto.randomBytes(5).toString('hex')}`;
const genOtp = () => String(crypto.randomInt(1000, 9999));
const maskPhone = (phone = '') => {
  const clean = String(phone).replace(/\D/g, '');
  if (clean.length < 4) return '******XXXX';
  return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
};
const safeStr = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const safeNum = (v, min = 0, max = 1_000_000, fallback = 0) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
};
const safeBool = (v, fallback = false) => (typeof v === 'boolean' ? v : fallback);
const sanitizeSlug = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 50);

async function writeAudit({ collegeId, actor, action, resourceType, resourceId, details }) {
  try {
    const id = genId('aud');
    await db.collection('auditLogs').doc(id).set({
      id,
      collegeId: collegeId || 'platform',
      actorUid: actor?.uid || 'system',
      actorEmail: actor?.email || 'system',
      actorRole: actor?.role || 'system',
      action: safeStr(action, 80),
      resourceType: safeStr(resourceType, 40),
      resourceId: safeStr(resourceId, 100),
      details: safeStr(details, 400),
      createdAt: nowIso(),
    });
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}

async function notifyUser({ collegeId, recipientId, role, orderId, title, body, type = 'order' }) {
  if (!recipientId || String(recipientId).startsWith('seed-')) return;
  const id = genId('ntf');
  const doc = {
    id,
    collegeId: collegeId || 'platform',
    recipientId,
    role: role || 'user',
    orderId: orderId || '',
    title: safeStr(title, 140),
    body: safeStr(body, 400),
    type,
    isRead: false,
    createdAt: nowIso(),
  };
  await db.collection('notifications').doc(id).set(doc);
  pushSse(recipientId, 'notification', doc);
}

async function recordLedger({ collegeId, orderId, partyId, partyType, entryType, amount, status = 'posted', note = '' }) {
  const id = genId('ldg');
  await db.collection('ledgerEntries').doc(id).set({
    id,
    collegeId,
    orderId: orderId || '',
    partyId: partyId || 'platform',
    partyType,
    entryType,
    amount: Math.round(Number(amount) * 100) / 100,
    status,
    note: safeStr(note, 240),
    createdAt: nowIso(),
  });
}

// Seed initial catalog once
let seedPromise = null;
let seedDone = false;
async function ensureSeeded() {
  if (seedDone) return;
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    const snap = await db.collection('colleges').limit(1).get();
    if (snap.empty) {
      console.log('Seeding CampusKart multi-college catalog into Firestore...');
      const batch = db.batch();
      const ts = nowIso();
      for (const c of SEED_COLLEGES) {
        batch.set(db.collection('colleges').doc(c.id), { ...c, createdAt: ts, updatedAt: ts });
      }
      for (const l of SEED_LOCATIONS) {
        batch.set(db.collection('campusLocations').doc(l.id), l);
      }
      for (const v of SEED_VENDORS) {
        batch.set(db.collection('vendors').doc(v.id), { ...v, createdAt: ts, updatedAt: ts });
      }
      for (const p of SEED_PRODUCTS) {
        batch.set(db.collection('products').doc(p.id), { ...p, createdAt: ts, updatedAt: ts });
      }
      for (const cpn of SEED_COUPONS) {
        batch.set(db.collection('coupons').doc(cpn.id), cpn);
      }
      batch.set(db.collection('platformConfig').doc('global'), { ...SEED_PLATFORM_CONFIG, updatedAt: ts });
      await batch.commit();
      console.log('Seed complete: 3 colleges, 13 locations, 11 vendors, 17 products, 6 coupons.');
    }
    // Backfill default College Admin email on existing colleges idempotently
    const cols = await db.collection('colleges').get();
    const fixBatch = db.batch();
    let fixCount = 0;
    for (const d of cols.docs) {
      const list = Array.isArray(d.data().adminEmails) ? d.data().adminEmails : [];
      const merged = [...new Set([...list.map((e) => String(e).toLowerCase()), ...SUPER_ADMIN_EMAILS])];
      if (merged.length !== list.length || merged.some((e, i) => e !== list[i])) {
        fixBatch.update(d.ref, { adminEmails: merged, updatedAt: nowIso() });
        fixCount += 1;
      }
    }
    if (fixCount > 0) await fixBatch.commit();

    // Idempotent Parul University campus data backfill (preserves any existing admin GPS pins!)
    const puRef = db.collection('colleges').doc('parul-university');
    const puSnap = await puRef.get();
    if (puSnap.exists) {
      await puRef.set({
        address: PARUL_CAMPUS_META.address,
        pincode: '391760',
        lat: PARUL_CAMPUS_META.lat,
        lng: PARUL_CAMPUS_META.lng,
        googleMapsUrl: PARUL_CAMPUS_META.googleMapsUrl,
        deliveryZones: PARUL_ZONES,
        deliveryFeeSlabs: puSnap.data().deliveryFeeSlabs || DEFAULT_MONEY_SPLIT_CONFIG.deliveryFeeSlabs,
      }, { merge: true });
    }
    const existingLocSnap = await db.collection('campusLocations').where('collegeId', '==', 'parul-university').get();
    const existingLocIds = new Set(existingLocSnap.docs.map((d) => d.id));
    const missingLocs = PARUL_LOCATIONS.filter((l) => !existingLocIds.has(l.id));
    for (let i = 0; i < missingLocs.length; i += 400) {
      const b = db.batch();
      for (const l of missingLocs.slice(i, i + 400)) {
        b.set(db.collection('campusLocations').doc(l.id), l);
      }
      await b.commit();
    }
    if (missingLocs.length > 0) {
      console.log(`Backfilled ${missingLocs.length} Parul University campus locations (gates, F1-F8, M1-M2, C2, A1-A26, H1-H34).`);
    }
    // Tag seeded Parul vendors with Food Court F1-F8 & new zones if missing
    const vendorFcMap = {
      'v-pu-spice': { foodCourt: 'F1', zone: 'Zone 1: Central' },
      'v-pu-momo': { foodCourt: 'F2', zone: 'Zone 1: Central' },
      'v-pu-brew': { foodCourt: 'F3', zone: 'Zone 1: Central' },
      'v-pu-mart': { foodCourt: 'F8', zone: 'Zone 4: South-East End' },
      'v-pu-stat': { foodCourt: 'F7', zone: 'Zone 3: Middle' },
    };
    const vSnaps = await db.getAll(...Object.keys(vendorFcMap).map((vid) => db.collection('vendors').doc(vid)));
    const vBatch = db.batch();
    let vUpdates = 0;
    for (const vs of vSnaps) {
      const meta = vendorFcMap[vs.id];
      if (vs.exists && meta && !vs.data().foodCourt) {
        vBatch.update(vs.ref, meta);
        vUpdates += 1;
      }
    }
    if (vUpdates > 0) await vBatch.commit();

    // Ensure global moneySplitConfig exists
    const cfgRef = db.collection('platformConfig').doc('global');
    const cfgSnap = await cfgRef.get();
    if (!cfgSnap.exists || !cfgSnap.data().moneySplitConfig) {
      await cfgRef.set({ moneySplitConfig: DEFAULT_MONEY_SPLIT_CONFIG }, { merge: true });
    }
    seedDone = true;
  })().catch((err) => {
    seedPromise = null;
    console.error('Seed error:', err);
  });
  return seedPromise;
}

async function getPlatformConfigCached() {
  const cached = cacheGet('platformConfig');
  if (cached) return cached;
  const snap = await db.collection('platformConfig').doc('global').get();
  const data = snap.exists ? snap.data() : SEED_PLATFORM_CONFIG;
  return cacheSet('platformConfig', data, 60_000);
}

async function getCollegeLocationsCached(collegeId) {
  const key = `locations:${collegeId}`;
  const cached = cacheGet(key);
  if (cached) return cached;
  const locSnap = await db.collection('campusLocations').where('collegeId', '==', collegeId).get();
  const locs = locSnap.docs.map((d) => d.data());
  return cacheSet(key, locs, 60_000);
}

async function getMoneySplitConfig() {
  try {
    const cfg = await getPlatformConfigCached();
    if (cfg?.moneySplitConfig) {
      return normalizeMoneySplitConfig(cfg.moneySplitConfig);
    }
  } catch {
    // fallback to defaults
  }
  return DEFAULT_MONEY_SPLIT_CONFIG;
}

// Authentication middleware — verifies Firebase ID token signature!
async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) {
      return res.status(401).json({ error: 'Sign in required. Please authenticate with Google.', code: 'UNAUTHENTICATED' });
    }
    const decoded = await adminAuth.verifyIdToken(token);
    req.authUser = decoded;
    const profileSnap = await db.collection('userProfiles').doc(decoded.uid).get();
    let profile = profileSnap.exists ? profileSnap.data() : null;
    const emailLower = (decoded.email || '').toLowerCase();

    // Bootstrap designated Super Admin account safely (also grants full College Admin access across every college)
    if (emailLower && decoded.email_verified === true && isConfiguredSuperAdminEmail(emailLower) && (!profile || profile.role !== 'super_admin')) {
      profile = {
        uid: decoded.uid,
        email: emailLower,
        displayName: decoded.name || profile?.displayName || 'CampusKart Super & College Admin',
        photoURL: decoded.picture || profile?.photoURL || '',
        collegeId: profile?.collegeId || 'parul-university',
        role: 'super_admin',
        collegeIdNumber: profile?.collegeIdNumber || 'CK-ADMIN-001',
        department: profile?.department || 'Administration',
        phone: profile?.phone || '+91-9800000001',
        verificationStatus: 'verified',
        savedAddresses: profile?.savedAddresses || [],
        wishlist: profile?.wishlist || [],
        favoriteVendors: profile?.favoriteVendors || [],
        createdAt: profile?.createdAt || nowIso(),
        updatedAt: nowIso(),
      };
      await db.collection('userProfiles').doc(decoded.uid).set(profile, { merge: true });
    } else if (emailLower && decoded.email_verified === true && (!profile || !['super_admin', 'college_admin'].includes(profile.role))) {
      // Check if this verified email was assigned as a College Admin for any college
      const adminColSnap = await db.collection('colleges').where('adminEmails', 'array-contains', emailLower).limit(1).get();
      if (!adminColSnap.empty) {
        const assignedCollege = adminColSnap.docs[0].data();
        profile = {
          uid: decoded.uid,
          email: emailLower,
          displayName: decoded.name || profile?.displayName || 'College Admin',
          photoURL: decoded.picture || profile?.photoURL || '',
          collegeId: assignedCollege.id,
          role: 'college_admin',
          collegeIdNumber: profile?.collegeIdNumber || `CA-${assignedCollege.shortName.slice(0, 6).toUpperCase()}`,
          department: profile?.department || 'College Administration',
          phone: profile?.phone || '',
          verificationStatus: 'verified',
          savedAddresses: profile?.savedAddresses || [],
          wishlist: profile?.wishlist || [],
          favoriteVendors: profile?.favoriteVendors || [],
          createdAt: profile?.createdAt || nowIso(),
          updatedAt: nowIso(),
        };
        await db.collection('userProfiles').doc(decoded.uid).set(profile, { merge: true });
      }
    }

    req.profile = profile;
    next();
  } catch (err) {
    console.error('Auth verification failed:', err.message);
    return res.status(401).json({ error: 'Invalid or expired authentication token.', code: 'INVALID_TOKEN' });
  }
}

function isSuperAdmin(profile) {
  return profile?.role === 'super_admin' && profile?.verificationStatus !== 'suspended';
}
function isCollegeAdminOf(profile, collegeId) {
  return (
    isSuperAdmin(profile) ||
    (profile?.role === 'college_admin' &&
      profile?.verificationStatus === 'verified' &&
      profile?.collegeId === collegeId)
  );
}
function assertTenant(profile, collegeId) {
  if (!profile) return false;
  if (isSuperAdmin(profile)) return true;
  return Boolean(collegeId && profile.collegeId === collegeId);
}

// Compute unit price respecting faculty/student role and product discount
function computeUnitPrice(product, role) {
  const base =
    role === 'faculty' && Number(product.facultyPrice) > 0
      ? Number(product.facultyPrice)
      : Number(product.price);
  const disc = Number(product.discountPct) > 0 ? Number(product.discountPct) : 0;
  return Math.max(1, Math.round(base * (1 - disc / 100)));
}

// Resolve delivery distance (metres), routeSource, and road-crossing flag between pickup food court & drop point
async function resolveDeliveryDistance({ collegeId, vendor, deliveryAddress, config }) {
  const pickupCode = String(vendor?.foodCourt || '').toUpperCase();
  const dropId = safeStr(deliveryAddress?.id, 64);
  const dropName = safeStr(deliveryAddress?.buildingName, 140).toLowerCase();
  let dropLoc = null;
  let pickupLoc = null;

  const locs = await getCollegeLocationsCached(collegeId);
  if (dropId) dropLoc = locs.find((l) => l.id === dropId) || null;
  if (!dropLoc && dropName) {
    dropLoc =
      locs.find((l) => (l.name || '').toLowerCase() === dropName) ||
      locs.find((l) => dropName.includes((l.code || '___').toLowerCase())) ||
      null;
  }
  if (pickupCode) {
    pickupLoc = locs.find((l) => String(l.code || '').toUpperCase() === pickupCode) || null;
  }

  let distanceMeters = 250;
  let straightLineMeters = null;
  let routeSource = 'default_estimate';
  let pathCoords = [];
  let isEstimated = true;

  const pickupPt =
    vendor?.lat != null && vendor?.lng != null
      ? { lat: Number(vendor.lat), lng: Number(vendor.lng) }
      : pickupLoc?.entranceLat != null && pickupLoc?.entranceLng != null
      ? { lat: Number(pickupLoc.entranceLat), lng: Number(pickupLoc.entranceLng) }
      : pickupLoc?.lat != null && pickupLoc?.lng != null
      ? { lat: Number(pickupLoc.lat), lng: Number(pickupLoc.lng) }
      : null;

  const dropPt =
    deliveryAddress?.lat != null &&
    deliveryAddress?.lng != null &&
    Number.isFinite(Number(deliveryAddress.lat)) &&
    Number.isFinite(Number(deliveryAddress.lng))
      ? { lat: Number(deliveryAddress.lat), lng: Number(deliveryAddress.lng), isLiveGps: true }
      : dropLoc?.entranceLat != null && dropLoc?.entranceLng != null
      ? { lat: Number(dropLoc.entranceLat), lng: Number(dropLoc.entranceLng) }
      : dropLoc?.lat != null && dropLoc?.lng != null
      ? { lat: Number(dropLoc.lat), lng: Number(dropLoc.lng) }
      : null;

  if (pickupPt && dropPt && Number.isFinite(pickupPt.lat) && Number.isFinite(dropPt.lat)) {
    // Load cached campusRoads for Dijkstra walking graph when available
    let roads = cacheGet(`roads:${collegeId}`);
    if (!roads) {
      const roadSnap = await db.collection('campusRoads').where('collegeId', '==', collegeId).get();
      roads = roadSnap.docs.map((d) => d.data());
      cacheSet(`roads:${collegeId}`, roads, 60_000);
    }

    // 1. Try Google Maps Routes API if GOOGLE_MAPS_API_KEY is configured
    const gmKey = process.env.GOOGLE_MAPS_API_KEY || '';
    if (gmKey) {
      try {
        const rr = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': gmKey,
            'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration',
          },
          body: JSON.stringify({
            origin: { location: { latLng: { latitude: pickupPt.lat, longitude: pickupPt.lng } } },
            destination: { location: { latLng: { latitude: dropPt.lat, longitude: dropPt.lng } } },
            travelMode: 'WALK',
          }),
          signal: AbortSignal.timeout(2500),
        });
        if (rr.ok) {
          const rj = await rr.json();
          const m = Number(rj?.routes?.[0]?.distanceMeters);
          if (Number.isFinite(m) && m > 0) {
            straightLineMeters = Math.round(haversineMeters(pickupPt.lat, pickupPt.lng, dropPt.lat, dropPt.lng));
            distanceMeters = Math.round(m);
            routeSource = 'google_routes_walk';
            isEstimated = false;
            pathCoords = [pickupPt, dropPt];
          }
        }
      } catch {
        // Fallback to free OSRM foot routing / campus graph below
      }
    }

    // 2. Try free keyless OSRM pedestrian routing (2.2s timeout, never blocks checkout!)
    if (routeSource === 'default_estimate') {
      try {
        const osrmUrl = `https://router.project-osrm.org/route/v1/foot/${pickupPt.lng},${pickupPt.lat};${dropPt.lng},${dropPt.lat}?overview=simplified&geometries=geojson`;
        const oRes = await fetch(osrmUrl, { signal: AbortSignal.timeout(2200) });
        if (oRes.ok) {
          const oj = await oRes.json();
          const routeObj = oj?.routes?.[0];
          const m = Number(routeObj?.distance);
          if (Number.isFinite(m) && m > 0) {
            straightLineMeters = Math.round(haversineMeters(pickupPt.lat, pickupPt.lng, dropPt.lat, dropPt.lng));
            distanceMeters = Math.round(m);
            routeSource = 'osrm_foot';
            isEstimated = false;
            const coords = routeObj?.geometry?.coordinates;
            pathCoords = Array.isArray(coords) && coords.length >= 2
              ? coords.map(([lng, lat]) => ({ lat, lng }))
              : [pickupPt, dropPt];
          }
        }
      } catch {
        // Fallback cleanly to campus graph / Haversine walking estimate
      }
    }

    // 3. Fallback to Dijkstra campus road graph or Haversine × walking factor
    if (routeSource === 'default_estimate') {
      const route = computeWalkingRoute({
        pickup: pickupPt,
        drop: dropPt,
        roads,
        factor: config.walkingDistanceFactor || 1.25,
      });
      straightLineMeters = route.straightLineMeters;
      distanceMeters = route.walkingMeters || 250;
      routeSource = dropPt.isLiveGps ? `live_gps_${route.routeSource}` : route.routeSource;
      pathCoords = route.pathCoords;
      isEstimated = route.isEstimated;
    }
  } else if (dropLoc?.foodCourtDistancesM && pickupCode && dropLoc.foodCourtDistancesM[pickupCode]) {
    distanceMeters = Number(dropLoc.foodCourtDistancesM[pickupCode]);
    routeSource = 'map_table_estimate';
    isEstimated = Boolean(dropLoc.isEstimated !== false);
  } else if (dropLoc?.nearestDistanceM) {
    distanceMeters = Number(dropLoc.nearestDistanceM);
    routeSource = 'map_table_estimate';
    isEstimated = Boolean(dropLoc.isEstimated !== false);
  }

  const crossesRoad = requiresRoadCrossing(pickupLoc || { code: pickupCode, zone: vendor?.zone }, dropLoc);
  return {
    distanceMeters: Math.max(20, Math.round(distanceMeters)),
    straightLineMeters,
    routeSource,
    pathCoords,
    pickupPt: pickupPt ? { lat: pickupPt.lat, lng: pickupPt.lng } : null,
    dropPt: dropPt ? { lat: dropPt.lat, lng: dropPt.lng } : null,
    pickupFoodCourt: pickupCode || dropLoc?.nearestFoodCourt || '',
    crossesRoad,
    isEstimated,
  };
}

// Server-side order quote calculation (uses backend-only moneySplitConfig & distance slabs)
async function buildOrderQuote({ college, profile, vendor, rawItems, couponCode, deliveryAddress }) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new Error('Cart is empty.');
  }
  const role = profile?.role === 'faculty' ? 'faculty' : 'student';
  const cleanItems = rawItems.slice(0, 40);
  const cleanCoupon = safeStr(couponCode, 40).toUpperCase();
  const productIds = [...new Set(cleanItems.map((raw) => safeStr(raw.productId, 64)).filter(Boolean))];
  if (productIds.length === 0) throw new Error('Cart is empty.');

  const [productSnaps, couponSnap, config] = await Promise.all([
    db.getAll(...productIds.map((pid) => db.collection('products').doc(pid))),
    cleanCoupon
      ? db
          .collection('coupons')
          .where('collegeId', '==', college.id)
          .where('code', '==', cleanCoupon)
          .where('isActive', '==', true)
          .limit(1)
          .get()
      : Promise.resolve(null),
    getMoneySplitConfig(),
  ]);
  const productMap = new Map(productSnaps.filter((s) => s.exists).map((s) => [s.id, s.data()]));

  const items = [];
  let subtotal = 0;

  for (const raw of cleanItems) {
    const qty = Math.floor(safeNum(raw.qty, 1, 25, 1));
    const pid = safeStr(raw.productId, 64);
    const product = productMap.get(pid);
    if (!product) throw new Error(`Product ${raw.productId} not found.`);
    if (product.collegeId !== college.id || product.vendorId !== vendor.id) {
      throw new Error('All items must belong to the same vendor and college.');
    }
    if (!product.inStock) {
      throw new Error(`"${product.name}" is currently out of stock.`);
    }

    let unit = computeUnitPrice(product, role);
    let variantLabel = '';
    if (raw.variantLabel && Array.isArray(product.variants)) {
      const v = product.variants.find((x) => x.label === raw.variantLabel);
      if (v) {
        unit += Number(v.priceDelta || 0);
        variantLabel = v.label;
      }
    }
    const addOnLabels = [];
    if (Array.isArray(raw.addOnLabels) && Array.isArray(product.addOns)) {
      for (const label of raw.addOnLabels.slice(0, 8)) {
        const ao = product.addOns.find((x) => x.label === label);
        if (ao) {
          unit += Number(ao.price || 0);
          addOnLabels.push(ao.label);
        }
      }
    }
    unit = Math.max(1, Math.round(unit));
    const lineTotal = unit * qty;
    subtotal += lineTotal;
    items.push({
      productId: product.id,
      name: product.name,
      qty,
      unitPrice: unit,
      variantLabel,
      addOnLabels,
      lineTotal,
      instructions: safeStr(raw.instructions, 200),
    });
  }

  let discountAmount = 0;
  let appliedCoupon = '';
  if (cleanCoupon) {
    if (!couponSnap || couponSnap.empty) {
      throw new Error(`Coupon "${cleanCoupon}" is invalid or expired for ${college.shortName}.`);
    }
    const cpn = couponSnap.docs[0].data();
    if (cpn.audience !== 'all' && cpn.audience !== role) {
      throw new Error(`Coupon "${cleanCoupon}" is only valid for ${cpn.audience} accounts.`);
    }
    if (subtotal < Number(cpn.minOrder || 0)) {
      throw new Error(`Minimum order of ₹${cpn.minOrder} required for ${cleanCoupon}.`);
    }
    if (cpn.discountType === 'percent') {
      discountAmount = Math.min(
        Number(cpn.maxDiscount || 999),
        Math.round((subtotal * Number(cpn.discountValue || 0)) / 100)
      );
    } else {
      discountAmount = Math.min(subtotal, Number(cpn.discountValue || 0));
    }
    appliedCoupon = cleanCoupon;
  } else {
    const pct = role === 'faculty' ? Number(college.facultyDiscountPct || 0) : Number(college.studentDiscountPct || 0);
    if (pct > 0) {
      discountAmount = Math.min(60, Math.round((subtotal * pct) / 100));
    }
  }

  const effectiveConfig = college.deliveryFeeSlabs
    ? { ...config, deliveryFeeSlabs: college.deliveryFeeSlabs }
    : config;
  const distInfo = await resolveDeliveryDistance({
    collegeId: college.id,
    vendor,
    deliveryAddress,
    config: effectiveConfig,
  });

  const foodAmount = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100);
  const feeInfo = calculateDeliveryFee(distInfo.distanceMeters, effectiveConfig);
  const deliveryFee =
    role === 'faculty' && college.facultyFreeDelivery ? 0 : feeInfo.fee;
  const serviceFee = Number(college.serviceFeeFlat ?? 0);
  const totalAmount = Math.max(1, Math.round((foodAmount + deliveryFee + serviceFee) * 100) / 100);

  // Money split calculated strictly on the backend (rider always receives full distance-slab fee)
  const moneySplit = calculateMoneySplit({
    foodAmount,
    distanceMeters: distInfo.distanceMeters,
    deliveredOrderRankForDay: 0,
    status: 'placed',
    config: effectiveConfig,
  });

  return {
    items,
    subtotal,
    discountAmount,
    couponCode: appliedCoupon,
    foodAmount,
    deliveryFee,
    serviceFee,
    totalAmount,
    distanceMeters: distInfo.distanceMeters,
    straightLineMeters: distInfo.straightLineMeters,
    routeSource: distInfo.routeSource,
    pathCoords: distInfo.pathCoords,
    shopLocation: distInfo.pickupPt,
    customerLocation: distInfo.dropPt,
    distanceEstimated: distInfo.isEstimated,
    pickupFoodCourt: distInfo.pickupFoodCourt,
    crossesRoad: distInfo.crossesRoad,
    commissionRatePct: moneySplit.platformPct,
    commissionAmount: moneySplit.platformCutGross,
    collegeCutAmount: moneySplit.collegeCut,
    vendorNetAmount: moneySplit.vendorPayout,
    riderFeeAmount: feeInfo.fee,
    platformRevenueAmount: Math.round((moneySplit.platformNet + serviceFee) * 100) / 100,
    moneySplit,
    estimatedMins: Math.max(10, Number(vendor.avgPrepTimeMins || 15) + Math.ceil(distInfo.distanceMeters / 75) + (distInfo.crossesRoad ? 3 : 0)),
  };
}

// Intelligent Nearest-Rider GPS Dispatch Engine (with Zone-First fallback)
async function runDispatchEngine(order) {
  const [ridersSnap, existingReqs, vendorSnap] = await Promise.all([
    db
      .collection('riders')
      .where('collegeId', '==', order.collegeId)
      .where('verificationStatus', '==', 'verified')
      .where('isOnline', '==', true)
      .get(),
    db
      .collection('dispatchRequests')
      .where('orderId', '==', order.id)
      .where('status', '==', 'pending')
      .get(),
    order.vendorId ? db.collection('vendors').doc(order.vendorId).get() : Promise.resolve(null),
  ]);
  const alreadyNotified = new Set(existingReqs.docs.map((d) => d.data().riderId));
  const vendor = vendorSnap?.exists ? vendorSnap.data() : null;
  const shopLoc =
    order.shopLocation?.lat != null && order.shopLocation?.lng != null
      ? { lat: Number(order.shopLocation.lat), lng: Number(order.shopLocation.lng) }
      : vendor?.lat != null && vendor?.lng != null
      ? { lat: Number(vendor.lat), lng: Number(vendor.lng) }
      : null;

  const pickupZone = order.vendorZone || 'Zone 1: Central';
  const neighbors = PARUL_ZONE_NEIGHBORS[pickupZone] || [];

  const eligible = [];
  const now = Date.now();
  for (const doc of ridersSnap.docs) {
    const r = doc.data();
    if (r.isPaused) continue;
    if (alreadyNotified.has(r.id)) continue;
    const active = Number(r.activeOrderCount || 0);
    const maxCap = Number(r.maxCapacity || 2);
    if (active >= maxCap) continue;

    // Auto availability timeout check (default 180 min)
    if (r.lastHeartbeatAt) {
      const idleMin = (now - new Date(r.lastHeartbeatAt).getTime()) / 60_000;
      if (idleMin > Number(r.autoTimeoutMinutes || 180)) continue;
    }

    const rLat = Number(r.liveLocation?.lat);
    const rLng = Number(r.liveLocation?.lng);
    const hasRiderGps = Number.isFinite(rLat) && Number.isFinite(rLng) && r.liveLocation?.lat != null;
    const riderToShopMeters =
      shopLoc && hasRiderGps
        ? Math.round(haversineMeters(rLat, rLng, shopLoc.lat, shopLoc.lng))
        : null;

    const riderZone = r.homeZone || r.currentZone || '';
    const sameZone = riderZone && riderZone === pickupZone;
    const neighborIdx = neighbors.indexOf(riderZone);
    const proximityScore =
      riderToShopMeters !== null
        ? Math.max(0, 100 - Math.round(riderToShopMeters / 20))
        : sameZone
        ? 60
        : neighborIdx === 0
        ? 40
        : neighborIdx === 1
        ? 30
        : neighborIdx >= 2
        ? 18
        : 10;
    const tier =
      riderToShopMeters !== null
        ? 'nearest_gps'
        : sameZone
        ? 'home_zone'
        : neighborIdx >= 0
        ? 'neighbour_zone'
        : 'other_zone';
    const distanceKm = Math.round(((order.distanceMeters || 250) / 1000) * 100) / 100;
    const loadScore = (maxCap - active) * 20;
    const fairnessScore = Math.max(0, 15 - (Number(r.completedDeliveries || 0) % 15));
    const ratingScore = Number(r.rating || 4.8) * 3;
    const score = Math.round(proximityScore + loadScore + fairnessScore + ratingScore);

    eligible.push({ rider: r, distanceKm, score, tier, neighborIdx, riderToShopMeters });
  }

  // Sort strictly by REAL nearest live GPS distance to the shop FIRST, then zone/score fallback
  eligible.sort((a, b) => {
    const aHasGps = a.riderToShopMeters !== null;
    const bHasGps = b.riderToShopMeters !== null;
    if (aHasGps && bHasGps) {
      if (a.riderToShopMeters !== b.riderToShopMeters) return a.riderToShopMeters - b.riderToShopMeters;
      return b.score - a.score;
    }
    if (aHasGps !== bHasGps) return aHasGps ? -1 : 1;
    const rank = { nearest_gps: 0, home_zone: 1, neighbour_zone: 2, other_zone: 3 };
    if (rank[a.tier] !== rank[b.tier]) return rank[a.tier] - rank[b.tier];
    if (a.tier === 'neighbour_zone' && a.neighborIdx !== b.neighborIdx) return a.neighborIdx - b.neighborIdx;
    return b.score - a.score;
  });

  // Notify closest online riders (top 3 nearest by GPS so closest rider gets priority immediately)
  const topCandidates = eligible.slice(0, 3);
  const expiresAt = new Date(now + 120_000).toISOString();
  const notifiedIds = topCandidates.map((c) => c.rider.id);

  if (topCandidates.length > 0) {
    await Promise.all(
      topCandidates.map(async (c, idx) => {
        const reqId = genId('dsp');
        const batchBonus = Number(c.rider.activeOrderCount || 0) > 0 ? 10 : 0;
        const dropMeters = Number(order.distanceMeters || 250);
        const payload = {
          id: reqId,
          collegeId: order.collegeId,
          orderId: order.id,
          orderNumber: order.orderNumber,
          riderId: c.rider.id,
          rank: idx + 1,
          vendorId: order.vendorId,
          vendorName: order.vendorName,
          vendorZone: pickupZone,
          pickupFoodCourt: order.pickupFoodCourt || '',
          crossesRoad: Boolean(order.crossesRoad),
          dispatchTier: c.tier,
          riderToShopMeters: c.riderToShopMeters,
          shopToCustomerMeters: dropMeters,
          shopLocation: shopLoc,
          customerLocation: order.customerLocation || (order.deliveryAddress?.lat != null ? { lat: Number(order.deliveryAddress.lat), lng: Number(order.deliveryAddress.lng) } : null),
          dropSummary: `${order.deliveryAddress?.buildingName || 'Campus'}${order.deliveryAddress?.roomOrDept ? ', ' + order.deliveryAddress.roomOrDept : ''}`,
          estimatedDistanceKm: c.distanceKm,
          distanceMeters: dropMeters,
          payoutAmount: Number(order.riderFeeAmount || 15) + batchBonus,
          score: c.score,
          status: 'pending',
          expiresAt,
          createdAt: nowIso(),
        };
        const toShopText = c.riderToShopMeters !== null ? `Shop ${c.riderToShopMeters}m away · ` : '';
        await Promise.all([
          db.collection('dispatchRequests').doc(reqId).set(payload),
          notifyUser({
            collegeId: order.collegeId,
            recipientId: c.rider.id,
            role: 'delivery_partner',
            orderId: order.id,
            title: `Nearest Delivery · Earn ₹${payload.payoutAmount}${order.crossesRoad ? ' (Crossing)' : ''}`,
            body: `${toShopText}${order.vendorName} → ${payload.dropSummary} (${dropMeters}m drop)`,
            type: 'dispatch',
          }),
        ]);
      })
    );
    await db.collection('orders').doc(order.id).update({
      dispatchCandidates: FieldValue.arrayUnion(...notifiedIds),
      updatedAt: nowIso(),
    });
  }
  return {
    notifiedCount: notifiedIds.length,
    riderIds: notifiedIds,
    candidates: topCandidates.map((c) => ({
      id: c.rider.id,
      tier: c.tier,
      riderToShopMeters: c.riderToShopMeters,
      score: c.score,
    })),
  };
}

// ==========================================
// PUBLIC & HEALTH ROUTES
// ==========================================
app.get('/api/health', async (_req, res) => {
  await ensureSeeded();
  res.json({
    ok: true,
    service: 'campuskart-api',
    projectId: PROJECT_ID,
    databaseId: DATABASE_ID,
    timestamp: nowIso(),
    paymentMode: 'sandbox',
    pushConfigured: false,
  });
});

app.get('/api/platform-config', async (_req, res) => {
  await ensureSeeded();
  const cfg = await getPlatformConfigCached();
  res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=45');
  res.json(cfg);
});

app.get('/api/geocode/reverse', async (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({ error: 'Valid lat and lng required.' });
  }
  const cacheKey = `revgeo:${lat.toFixed(4)},${lng.toFixed(4)}`;
  const cached = cacheGet(cacheKey);
  if (cached) return res.json(cached);

  try {
    const r = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18`,
      {
        headers: { 'User-Agent': 'CampusKart/1.3 (campus delivery app)' },
        signal: AbortSignal.timeout(2500),
      }
    );
    if (r.ok) {
      const j = await r.json();
      const parts = [
        j?.address?.amenity || j?.address?.building || j?.name,
        j?.address?.road || j?.address?.neighbourhood || j?.address?.suburb,
        j?.address?.village || j?.address?.town || j?.address?.city,
      ].filter(Boolean);
      const label = parts.slice(0, 2).join(', ') || (j?.display_name || '').split(',').slice(0, 2).join(',').trim();
      const out = { ok: true, label: label || 'Live GPS Location', source: 'nominatim' };
      return res.json(cacheSet(cacheKey, out, 300_000));
    }
  } catch {
    // Graceful offline/timeout fallback
  }
  return res.json({ ok: true, label: 'Live GPS Location', source: 'fallback' });
});

app.get('/api/colleges', async (req, res) => {
  await ensureSeeded();
  const q = safeStr(req.query.q, 80).toLowerCase();
  const includeAll = req.query.all === 'true';
  let allColleges = cacheGet('colleges:all');
  if (!allColleges) {
    const snap = await db.collection('colleges').get();
    allColleges = snap.docs.map((d) => d.data());
    cacheSet('colleges:all', allColleges, 60_000);
  }
  let colleges = includeAll ? allColleges : allColleges.filter((c) => c.status === 'active');
  if (q) {
    colleges = colleges.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.city.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        (c.emailDomains || []).some((dom) => dom.toLowerCase().includes(q))
    );
  }
  res.setHeader('Cache-Control', 'public, max-age=15, stale-while-revalidate=45');
  res.json({ colleges });
});

app.get('/api/colleges/:id/bootstrap', async (req, res) => {
  await ensureSeeded();
  const collegeId = safeStr(req.params.id, 64);
  const cacheKey = `bootstrap:${collegeId}`;
  const cached = cacheGet(cacheKey);
  if (cached) {
    res.setHeader('Cache-Control', 'public, max-age=10, stale-while-revalidate=30');
    return res.json(cached);
  }
  const [cSnap, locs, vendSnap, prodSnap, cpnSnap] = await Promise.all([
    db.collection('colleges').doc(collegeId).get(),
    getCollegeLocationsCached(collegeId),
    db.collection('vendors').where('collegeId', '==', collegeId).where('verificationStatus', '==', 'approved').get(),
    db.collection('products').where('collegeId', '==', collegeId).get(),
    db.collection('coupons').where('collegeId', '==', collegeId).where('isActive', '==', true).get(),
  ]);
  if (!cSnap.exists) return res.status(404).json({ error: 'College not found.' });
  const prodList = prodSnap.docs.map((d) => d.data());
  const vegMap = new Map();
  for (const p of prodList) {
    const prev = vegMap.get(p.vendorId) || { total: 0, nonVeg: 0 };
    prev.total += 1;
    if (!p.isVeg) prev.nonVeg += 1;
    vegMap.set(p.vendorId, prev);
  }
  const payload = {
    college: cSnap.data(),
    locations: locs.filter((l) => l.isActive !== false),
    vendors: vendSnap.docs.map((d) => {
      const v = d.data();
      const stats = vegMap.get(v.id);
      const isPureVeg = typeof v.isPureVeg === 'boolean' ? v.isPureVeg : stats ? stats.total > 0 && stats.nonVeg === 0 : false;
      return { ...v, isPureVeg };
    }),
    products: prodList,
    coupons: cpnSnap.docs.map((d) => d.data()),
  };
  cacheSet(cacheKey, payload, 30_000);
  res.setHeader('Cache-Control', 'public, max-age=10, stale-while-revalidate=30');
  res.json(payload);
});

// ==========================================
// AUTHENTICATED USER & ONBOARDING ROUTES
// ==========================================
app.get('/api/events', async (req, res) => {
  // Authenticated SSE stream via token query param (EventSource cannot set custom headers)
  try {
    const token = safeStr(req.query.token, 4096);
    if (!token) return res.status(401).end();
    const decoded = await adminAuth.verifyIdToken(token);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    if (!sseClients.has(decoded.uid)) sseClients.set(decoded.uid, new Set());
    sseClients.get(decoded.uid).add(res);
    res.write(`event: connected\ndata: ${JSON.stringify({ uid: decoded.uid, ts: nowIso() })}\n\n`);
    const ping = setInterval(() => res.write(': ping\n\n'), 25_000);
    req.on('close', () => {
      clearInterval(ping);
      sseClients.get(decoded.uid)?.delete(res);
    });
  } catch {
    res.status(401).end();
  }
});

// ==========================================
// MANDATORY EMAIL + PHONE OTP VERIFICATION
// ==========================================
const otpSendLimiter = rateLimit(12, 60_000);
const otpVerifyLimiter = rateLimit(20, 60_000);

function isEmailProviderConfigured() {
  return Boolean(process.env.RESEND_API_KEY || process.env.SENDGRID_API_KEY);
}

function isSmsProviderConfigured() {
  return Boolean(
    (process.env.MSG91_AUTH_KEY && process.env.MSG91_TEMPLATE_ID) ||
    (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER)
  );
}

function getOtpStatus(profile, authUser) {
  const sandboxAllowed = process.env.ALLOW_SANDBOX_OTP === 'true';
  const emailProviderConfigured = isEmailProviderConfigured();
  const smsProviderConfigured = isSmsProviderConfigured();

  const firebaseEmailVerified = authUser?.email_verified === true;
  const emailOtpLiveVerified =
    profile?.emailOtpVerified === true &&
    (profile?.emailVerificationMethod === 'email_otp' ||
      profile?.emailVerificationMethod === 'firebase_email_link' ||
      sandboxAllowed);
  const emailOtpVerified = Boolean(firebaseEmailVerified || emailOtpLiveVerified);

  const phoneOtpVerified = Boolean(
    profile?.phoneOtpVerified === true &&
      (profile?.phoneVerificationMethod === 'sms_otp' || sandboxAllowed)
  );
  const normalizedSavedPhone = normalizePhone(profile?.verifiedPhone || profile?.phone || '');
  const phoneSaved = Boolean(normalizedSavedPhone);
  const phoneVerificationStatus = phoneOtpVerified
    ? 'verified'
    : phoneSaved
    ? 'awaiting_sms_gateway'
    : 'unverified';

  const emailVerificationMethod = firebaseEmailVerified
    ? 'firebase_email_link'
    : emailOtpLiveVerified
    ? profile?.emailVerificationMethod || 'email_otp'
    : '';
  const phoneVerificationMethod = phoneOtpVerified
    ? profile?.phoneVerificationMethod || 'sms_otp'
    : '';

  // Strict real SMS OTP whenever a live SMS gateway is configured;
  // When no SMS gateway is attached yet, require real verified Email + saved valid +91 mobile (honestly marked awaiting_sms_gateway).
  const canEnterApp =
    emailOtpVerified &&
    (smsProviderConfigured || sandboxAllowed ? phoneOtpVerified : phoneSaved);

  return {
    emailOtpVerified,
    phoneOtpVerified,
    phoneSaved,
    phoneVerificationStatus,
    emailVerificationMethod,
    phoneVerificationMethod,
    verifiedEmail: firebaseEmailVerified
      ? authUser.email || ''
      : profile?.verifiedEmail || authUser?.email || '',
    verifiedPhone: normalizedSavedPhone || profile?.phone || '',
    fullyVerified: emailOtpVerified && phoneOtpVerified,
    canEnterApp,
    emailProviderConfigured,
    smsProviderConfigured,
    firebaseEmailAuthAvailable: true,
    sandboxAllowed,
  };
}

function requireOtpVerified(req, res, next) {
  const otp = getOtpStatus(req.profile, req.authUser);
  if (!otp.canEnterApp) {
    return res.status(403).json({
      error: otp.smsProviderConfigured
        ? 'Please verify both your Email ID and Phone Number via SMS OTP before using this feature.'
        : 'Please verify your Email ID and save your valid +91 mobile number before using this feature.',
      code: 'OTP_REQUIRED',
      otpStatus: otp,
    });
  }
  return next();
}

function hashOtp(code, salt) {
  return crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

function normalizePhone(raw = '') {
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  if (digits.length >= 10 && digits.length <= 15) return `+${digits}`;
  return '';
}

async function deliverEmailOtp(toEmail, code) {
  if (process.env.RESEND_API_KEY) {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.OTP_FROM_EMAIL || 'CampusKart <noreply@campuskart.in>',
        to: [toEmail],
        subject: `Your CampusKart Verification OTP: ${code}`,
        html: `<p>Your CampusKart email verification code is <strong>${code}</strong>. It expires in 10 minutes.</p>`,
      }),
    });
    if (!r.ok) throw new Error('Email provider rejected OTP delivery.');
    return { mode: 'live' };
  }
  if (process.env.SENDGRID_API_KEY) {
    const r = await fetch('https://api.sendgrid.com/v3/mail/send', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.SENDGRID_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: toEmail }] }],
        from: { email: process.env.OTP_FROM_EMAIL || 'noreply@campuskart.in', name: 'CampusKart' },
        subject: `Your CampusKart Verification OTP: ${code}`,
        content: [{ type: 'text/plain', value: `Your CampusKart email verification code is ${code}. Valid for 10 minutes.` }],
      }),
    });
    if (!r.ok) throw new Error('SendGrid rejected OTP delivery.');
    return { mode: 'live' };
  }
  return { mode: 'sandbox' };
}

async function deliverSmsOtp(phoneE164, code) {
  if (process.env.MSG91_AUTH_KEY && process.env.MSG91_TEMPLATE_ID) {
    const mobile = phoneE164.replace(/\D/g, '');
    const r = await fetch(`https://control.msg91.com/api/v5/otp?template_id=${encodeURIComponent(process.env.MSG91_TEMPLATE_ID)}&mobile=${encodeURIComponent(mobile)}&otp=${encodeURIComponent(code)}`, {
      method: 'POST',
      headers: { authkey: process.env.MSG91_AUTH_KEY, 'Content-Type': 'application/json' },
    });
    if (!r.ok) throw new Error('MSG91 rejected SMS OTP delivery.');
    return { mode: 'live' };
  }
  if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER) {
    const authHdr = Buffer.from(`${process.env.TWILIO_ACCOUNT_SID}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
    const body = new URLSearchParams({
      To: phoneE164,
      From: process.env.TWILIO_PHONE_NUMBER,
      Body: `Your CampusKart verification OTP is ${code}. Valid for 10 minutes.`,
    });
    const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(process.env.TWILIO_ACCOUNT_SID)}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: `Basic ${authHdr}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
    });
    if (!r.ok) throw new Error('Twilio rejected SMS OTP delivery.');
    return { mode: 'live' };
  }
  return { mode: 'sandbox' };
}

// Real Firebase inbox email verification sync (uses cryptographically signed decoded.email_verified)
app.post('/api/auth/email/sync-verification', requireAuth, async (req, res) => {
  try {
    if (req.authUser.email_verified !== true) {
      return res.status(400).json({
        error: 'Email is not verified yet. Open the verification link sent to your inbox, then tap Check Again.',
        code: 'EMAIL_NOT_VERIFIED',
        otpStatus: getOtpStatus(req.profile, req.authUser),
      });
    }
    const uid = req.authUser.uid;
    const ts = nowIso();
    const emailLower = String(req.authUser.email || '').toLowerCase();
    const profileRef = db.collection('userProfiles').doc(uid);
    const pSnap = await profileRef.get();
    const baseProfile = pSnap.exists
      ? pSnap.data()
      : {
          uid,
          email: emailLower,
          displayName: req.authUser.name || emailLower.split('@')[0],
          photoURL: req.authUser.picture || '',
          collegeId: 'parul-university',
          role: 'student',
          collegeIdNumber: 'PENDING',
          verificationStatus: 'pending',
          savedAddresses: [],
          wishlist: [],
          favoriteVendors: [],
          createdAt: ts,
        };

    const patch = {
      emailOtpVerified: true,
      emailVerificationMethod: 'firebase_email_link',
      verifiedEmail: emailLower,
      emailVerifiedAt: ts,
      updatedAt: ts,
    };
    const updatedProfile = { ...baseProfile, ...patch };
    await profileRef.set(updatedProfile, { merge: true });

    await writeAudit({
      collegeId: updatedProfile.collegeId || 'platform',
      actor: { uid, email: emailLower, role: updatedProfile.role || 'user' },
      action: 'EMAIL_VERIFIED_REAL',
      resourceType: 'userProfile',
      resourceId: uid,
      details: `${emailLower} verified via Firebase inbox verification`,
    });

    res.json({ ok: true, profile: updatedProfile, otpStatus: getOtpStatus(updatedProfile, req.authUser) });
  } catch (err) {
    console.error('Email sync error:', err.message);
    res.status(500).json({ error: err.message || 'Could not sync email verification.' });
  }
});

// Save real +91 mobile number honestly while awaiting live SMS gateway configuration
app.post('/api/auth/phone/save', requireAuth, async (req, res) => {
  try {
    const normalized = normalizePhone(req.body.phone || req.body.target);
    if (!normalized || !/^\+91\d{10}$/.test(normalized)) {
      return res.status(400).json({ error: 'Enter a valid 10-digit Indian mobile number (e.g. 9876543210).' });
    }
    const uid = req.authUser.uid;
    const ts = nowIso();
    const profileRef = db.collection('userProfiles').doc(uid);
    const pSnap = await profileRef.get();
    const baseProfile = pSnap.exists
      ? pSnap.data()
      : {
          uid,
          email: String(req.authUser.email || '').toLowerCase(),
          displayName: req.authUser.name || String(req.authUser.email || '').split('@')[0],
          photoURL: req.authUser.picture || '',
          collegeId: 'parul-university',
          role: 'student',
          collegeIdNumber: 'PENDING',
          verificationStatus: 'pending',
          savedAddresses: [],
          wishlist: [],
          favoriteVendors: [],
          createdAt: ts,
        };

    // Changing phone number clears any prior OTP verification honestly
    const patch = {
      phone: normalized,
      phoneOtpVerified: false,
      phoneVerificationStatus: 'awaiting_sms_gateway',
      phoneUpdatedAt: ts,
      updatedAt: ts,
    };
    const updatedProfile = { ...baseProfile, ...patch };
    await profileRef.set(updatedProfile, { merge: true });

    await writeAudit({
      collegeId: updatedProfile.collegeId || 'platform',
      actor: { uid, email: req.authUser.email, role: updatedProfile.role || 'user' },
      action: 'PHONE_SAVED_AWAITING_SMS',
      resourceType: 'userProfile',
      resourceId: uid,
      details: `${normalized} saved (awaiting live SMS OTP gateway)`,
    });

    res.json({ ok: true, profile: updatedProfile, otpStatus: getOtpStatus(updatedProfile, req.authUser) });
  } catch (err) {
    console.error('Phone save error:', err.message);
    res.status(500).json({ error: err.message || 'Could not save mobile number.' });
  }
});

app.post('/api/auth/otp/send', otpSendLimiter, requireAuth, async (req, res) => {
  try {
    const uid = req.authUser.uid;
    const channel = req.body.channel === 'phone' ? 'phone' : 'email';
    const sandboxAllowed = process.env.ALLOW_SANDBOX_OTP === 'true';
    let target = '';
    if (channel === 'email') {
      if (!isEmailProviderConfigured() && !sandboxAllowed) {
        return res.status(503).json({
          error: 'Email OTP provider (Resend/SendGrid) not configured. Use the real Firebase inbox verification link instead.',
          code: 'EMAIL_OTP_PROVIDER_NOT_CONFIGURED',
        });
      }
      target = String(req.authUser.email || req.body.target || '').trim().toLowerCase();
      if (!target || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) {
        return res.status(400).json({ error: 'Valid email address required.' });
      }
      if (req.authUser.email && target !== req.authUser.email.toLowerCase()) {
        return res.status(400).json({ error: 'Email OTP must match your signed-in account email.' });
      }
    } else {
      if (!isSmsProviderConfigured() && !sandboxAllowed) {
        return res.status(503).json({
          error: 'Live SMS OTP provider is not configured yet. Add MSG91 (MSG91_AUTH_KEY & MSG91_TEMPLATE_ID) or Twilio (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER) to send real SMS OTPs.',
          code: 'SMS_PROVIDER_NOT_CONFIGURED',
        });
      }
      target = normalizePhone(req.body.target);
      if (!target) {
        return res.status(400).json({ error: 'Enter a valid 10-digit mobile number (e.g. 9876543210).' });
      }
    }

    const code = String(crypto.randomInt(100000, 999999));
    const salt = crypto.randomBytes(16).toString('hex');
    const otpHash = hashOtp(code, salt);
    const expiresAt = Date.now() + 10 * 60_000;

    const delivery = channel === 'email' ? await deliverEmailOtp(target, code) : await deliverSmsOtp(target, code);

    if (delivery.mode !== 'live' && !sandboxAllowed) {
      return res.status(503).json({
        error: `Live ${channel.toUpperCase()} OTP delivery is not configured.`,
        code: channel === 'phone' ? 'SMS_PROVIDER_NOT_CONFIGURED' : 'EMAIL_OTP_PROVIDER_NOT_CONFIGURED',
      });
    }

    await db.collection('otpChallenges').doc(`${uid}_${channel}`).set({
      uid,
      channel,
      target,
      salt,
      otpHash,
      expiresAt,
      attempts: 0,
      maxAttempts: 5,
      verified: false,
      mode: delivery.mode,
      updatedAt: nowIso(),
    });

    const resp = {
      ok: true,
      channel,
      target,
      mode: delivery.mode,
      expiresInSec: 600,
    };
    if (delivery.mode === 'sandbox' && sandboxAllowed) {
      resp.sandboxOtp = code;
      resp.notice = 'Sandbox OTP mode explicitly enabled via ALLOW_SANDBOX_OTP=true.';
    }
    res.json(resp);
  } catch (err) {
    console.error('OTP send error:', err.message);
    res.status(500).json({ error: err.message || 'Could not send OTP.' });
  }
});

app.post('/api/auth/otp/verify', otpVerifyLimiter, requireAuth, async (req, res) => {
  try {
    const uid = req.authUser.uid;
    const channel = req.body.channel === 'phone' ? 'phone' : 'email';
    const sandboxAllowed = process.env.ALLOW_SANDBOX_OTP === 'true';
    const code = String(req.body.code || '').replace(/\D/g, '');
    if (code.length !== 6) {
      return res.status(400).json({ error: 'Enter the 6-digit OTP code.' });
    }

    const ref = db.collection('otpChallenges').doc(`${uid}_${channel}`);
    const snap = await ref.get();
    if (!snap.exists) {
      return res.status(400).json({ error: `Request a ${channel} OTP first.` });
    }
    const ch = snap.data();
    if (ch.mode !== 'live' && !sandboxAllowed) {
      return res.status(403).json({
        error: 'Sandbox OTPs are disabled. Please verify using a live SMS/Email provider.',
        code: 'REAL_OTP_REQUIRED',
      });
    }
    if (ch.verified) {
      return res.json({ ok: true, otpStatus: getOtpStatus(req.profile, req.authUser) });
    }
    if (Date.now() > Number(ch.expiresAt || 0)) {
      return res.status(400).json({ error: 'OTP expired. Request a new code.' });
    }
    if (Number(ch.attempts || 0) >= Number(ch.maxAttempts || 5)) {
      return res.status(429).json({ error: 'Too many invalid attempts. Request a new OTP.' });
    }

    const expected = Buffer.from(ch.otpHash, 'hex');
    const actual = Buffer.from(hashOtp(code, ch.salt), 'hex');
    const match = expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
    if (!match) {
      await ref.update({ attempts: FieldValue.increment(1), updatedAt: nowIso() });
      return res.status(400).json({ error: 'Invalid OTP code. Please check and try again.' });
    }

    const ts = nowIso();
    await ref.update({ verified: true, verifiedAt: ts, updatedAt: ts });

    const profileRef = db.collection('userProfiles').doc(uid);
    const pSnap = await profileRef.get();
    const baseProfile = pSnap.exists
      ? pSnap.data()
      : {
          uid,
          email: (req.authUser.email || '').toLowerCase(),
          displayName: req.authUser.name || (req.authUser.email || '').split('@')[0],
          photoURL: req.authUser.picture || '',
          collegeId: 'parul-university',
          role: 'student',
          collegeIdNumber: 'PENDING',
          verificationStatus: 'pending',
          savedAddresses: [],
          wishlist: [],
          favoriteVendors: [],
          createdAt: ts,
        };

    const patch =
      channel === 'email'
        ? {
            emailOtpVerified: true,
            emailVerificationMethod: ch.mode === 'live' ? 'email_otp' : 'sandbox_email',
            verifiedEmail: ch.target,
            emailVerifiedAt: ts,
            updatedAt: ts,
          }
        : {
            phoneOtpVerified: true,
            phoneVerificationMethod: ch.mode === 'live' ? 'sms_otp' : 'sandbox_sms',
            verifiedPhone: ch.target,
            phone: ch.target,
            phoneVerifiedAt: ts,
            updatedAt: ts,
          };

    const updatedProfile = { ...baseProfile, ...patch };
    await profileRef.set(updatedProfile, { merge: true });

    await writeAudit({
      collegeId: updatedProfile.collegeId || 'platform',
      actor: { uid, email: req.authUser.email, role: updatedProfile.role || 'user' },
      action: channel === 'email' ? 'EMAIL_OTP_VERIFIED' : 'PHONE_OTP_VERIFIED',
      resourceType: 'userProfile',
      resourceId: uid,
      details: `${ch.target} verified via ${ch.mode} OTP`,
    });

    res.json({ ok: true, profile: updatedProfile, otpStatus: getOtpStatus(updatedProfile, req.authUser) });
  } catch (err) {
    console.error('OTP verify error:', err.message);
    res.status(500).json({ error: err.message || 'Could not verify OTP.' });
  }
});

app.get('/api/me', requireAuth, async (req, res) => {
  const uid = req.authUser.uid;
  const [riderSnap, vendorsSnap, notifSnap] = await Promise.all([
    db.collection('riders').doc(uid).get(),
    db.collection('vendors').where('ownerId', '==', uid).get(),
    db.collection('notifications').where('recipientId', '==', uid).where('isRead', '==', false).get(),
  ]);
  res.json({
    authUser: {
      uid,
      email: req.authUser.email,
      name: req.authUser.name,
      picture: req.authUser.picture,
    },
    profile: req.profile,
    otpStatus: getOtpStatus(req.profile, req.authUser),
    rider: riderSnap.exists ? riderSnap.data() : null,
    vendors: vendorsSnap.docs.map((d) => d.data()),
    unreadNotifications: notifSnap.size,
  });
});

app.post('/api/auth/onboard', requireAuth, async (req, res) => {
  await ensureSeeded();
  const uid = req.authUser.uid;
  const email = (req.authUser.email || '').toLowerCase();
  const collegeId = safeStr(req.body.collegeId, 64);
  const requestedRole = safeStr(req.body.role, 30);
  const allowedSelfRoles = ['student', 'faculty', 'delivery_partner', 'vendor'];
  if (!allowedSelfRoles.includes(requestedRole)) {
    return res.status(400).json({ error: 'Invalid role selected.' });
  }

  // Prevent privilege downgrade of existing super_admin or verified college_admin
  if (req.profile && ['super_admin', 'college_admin'].includes(req.profile.role)) {
    return res.json({ profile: req.profile, note: 'Admin role preserved.' });
  }

  // Strict account separation: a Customer account cannot be reused in Rider or Vendor Studio, and vice versa
  if (req.profile?.role) {
    const existingGroup = ['student', 'faculty'].includes(req.profile.role) ? 'customer' : req.profile.role;
    const requestedGroup = ['student', 'faculty'].includes(requestedRole) ? 'customer' : requestedRole;
    if (existingGroup !== requestedGroup) {
      return res.status(403).json({
        error: `This email is already registered as a ${existingGroup.replace('_', ' ')} account. Please use a separate email ID for ${requestedGroup.replace('_', ' ')}.`,
        code: 'ROLE_MISMATCH',
        existingRole: req.profile.role,
      });
    }
  }

  const cSnap = await db.collection('colleges').doc(collegeId).get();
  if (!cSnap.exists) return res.status(404).json({ error: 'Selected college not found.' });
  const college = cSnap.data();

  const collegeIdNumber = safeStr(req.body.collegeIdNumber, 60).toUpperCase();
  const phone = safeStr(req.body.phone, 20);
  const department = safeStr(req.body.department, 100);
  const emergencyContact = safeStr(req.body.emergencyContact, 60);
  const deliveryMode = safeStr(req.body.deliveryMode || 'bicycle', 24);
  const fullName = safeStr(req.body.displayName || req.authUser.name || email.split('@')[0], 120);

  if (['student', 'faculty', 'delivery_partner'].includes(requestedRole)) {
    if (!collegeIdNumber || collegeIdNumber.length < 4) {
      return res.status(400).json({
        error: `Please enter a valid ${requestedRole === 'faculty' ? 'Faculty / Employee ID' : 'College ID / Enrollment Number'} (e.g. ${requestedRole === 'faculty' ? college.facultyIdExample : college.idExample}).`,
      });
    }
    const regexStr = requestedRole === 'faculty' ? college.facultyIdFormatRegex : college.idFormatRegex;
    if (regexStr) {
      try {
        const re = new RegExp(regexStr, 'i');
        if (!re.test(collegeIdNumber)) {
          return res.status(400).json({
            error: `ID "${collegeIdNumber}" does not match ${college.shortName}'s required format (example: ${requestedRole === 'faculty' ? college.facultyIdExample : college.idExample}).`,
          });
        }
      } catch {
        // Ignore malformed admin regex safely
      }
    }
  }

  // Strict backend university email domain enforcement for Customer (student/faculty) accounts!
  const emailDomain = email.split('@')[1] || '';
  const allowedDomains = Array.isArray(college.emailDomains) ? college.emailDomains : [];
  const domainMatches =
    allowedDomains.length > 0 &&
    allowedDomains.some(
      (d) => emailDomain === d.toLowerCase() || emailDomain.endsWith(`.${d.toLowerCase()}`)
    );

  if (['student', 'faculty'].includes(requestedRole) && allowedDomains.length > 0) {
    if (!domainMatches) {
      return res.status(403).json({
        error: `Access denied: ${college.name} requires an official university email (${allowedDomains.map((d) => '@' + d).join(', ')}). Your email "${email}" is not authorized.`,
        code: 'INVALID_EMAIL_DOMAIN',
      });
    }
    const emailVerified =
      req.authUser.email_verified === true || req.profile?.emailOtpVerified === true;
    if (!emailVerified) {
      return res.status(403).json({
        error: 'Please verify your university email address before completing registration.',
        code: 'EMAIL_NOT_VERIFIED',
      });
    }
  }

  // Role access rule:
  // - Verified-domain customers (student / faculty) get access immediately on first authenticated sign-in.
  // - Delivery partners and vendors stay pending until approved by the college administrator.
  // - Admin roles can only be assigned by the Super Admin.
  const verificationStatus = ['student', 'faculty'].includes(requestedRole) ? 'verified' : 'pending';
  const profile = {
    uid,
    email,
    displayName: fullName,
    photoURL: req.authUser.picture || req.profile?.photoURL || '',
    collegeId,
    role: requestedRole,
    collegeIdNumber: collegeIdNumber || 'PENDING',
    department,
    phone,
    emergencyContact,
    deliveryMode,
    domainMatched: domainMatches,
    verificationStatus,
    savedAddresses: req.profile?.savedAddresses || [],
    wishlist: req.profile?.wishlist || [],
    favoriteVendors: req.profile?.favoriteVendors || [],
    createdAt: req.profile?.createdAt || nowIso(),
    updatedAt: nowIso(),
  };

  await db.collection('userProfiles').doc(uid).set(profile, { merge: true });

  if (requestedRole === 'delivery_partner') {
    await db.collection('riders').doc(uid).set(
      {
        id: uid,
        collegeId,
        fullName,
        collegeIdNumber,
        phone,
        photoURL: profile.photoURL,
        deliveryMode: ['bicycle', 'ev_scooter', 'walk', 'bike'].includes(deliveryMode) ? deliveryMode : 'bicycle',
        emergencyContact,
        verificationStatus: 'pending',
        isOnline: false,
        isPaused: false,
        autoTimeoutMinutes: 180,
        currentZone: college.deliveryZones?.[0] || 'Central Campus',
        activeOrderCount: 0,
        maxCapacity: 2,
        completedDeliveries: 0,
        todayEarnings: 0,
        weeklyEarnings: 0,
        monthlyEarnings: 0,
        pendingPayout: 0,
        totalEarnings: 0,
        rating: 5.0,
        acceptanceRate: 100,
        updatedAt: nowIso(),
      },
      { merge: true }
    );
  }

  await writeAudit({
    collegeId,
    actor: { uid, email, role: requestedRole },
    action: 'USER_ONBOARD_SUBMITTED',
    resourceType: 'userProfile',
    resourceId: uid,
    details: `Submitted ${requestedRole} ID ${collegeIdNumber} (domainMatched=${domainMatches})`,
  });

  res.status(201).json({
    profile,
    domainMatched: domainMatches,
    message: 'Account submitted for college administrator verification.',
  });
});

app.put('/api/me/addresses', requireAuth, async (req, res) => {
  if (!req.profile) return res.status(400).json({ error: 'Complete onboarding first.' });
  const raw = Array.isArray(req.body.savedAddresses) ? req.body.savedAddresses.slice(0, 10) : [];
  const savedAddresses = raw.map((a) => ({
    id: safeStr(a.id || genId('addr'), 40),
    label: safeStr(a.label || 'Campus Point', 40),
    locationType: ['hostel', 'academic_building', 'pickup_point'].includes(a.locationType)
      ? a.locationType
      : 'hostel',
    buildingName: safeStr(a.buildingName, 120),
    block: safeStr(a.block, 60),
    roomOrDept: safeStr(a.roomOrDept, 60),
    floor: safeStr(a.floor, 30),
    dropPoint: safeStr(a.dropPoint, 100),
    zone: safeStr(a.zone, 60),
    instructions: safeStr(a.instructions, 200),
  }));
  await db.collection('userProfiles').doc(req.authUser.uid).update({
    savedAddresses,
    updatedAt: nowIso(),
  });
  res.json({ savedAddresses });
});

app.put('/api/me/profile', requireAuth, async (req, res) => {
  const uid = req.authUser.uid;
  const pRef = db.collection('userProfiles').doc(uid);
  const snap = await pRef.get();
  if (!snap.exists) return res.status(404).json({ error: 'Profile not found.' });
  const updates = { updatedAt: nowIso() };
  if (req.body.displayName !== undefined) {
    const clean = safeStr(req.body.displayName, 120);
    if (clean.length >= 2) updates.displayName = clean;
  }
  if (req.body.photoURL !== undefined) {
    const url = String(req.body.photoURL || '').trim();
    if (url.length > 350_000) {
      return res.status(413).json({ error: 'Profile picture is too large (max ~250 KB after compression).' });
    }
    if (!url || /^https:\/\//i.test(url) || /^data:image\/(jpeg|jpg|png|webp);base64,/i.test(url)) {
      updates.photoURL = url;
    } else {
      return res.status(400).json({ error: 'Invalid profile picture format.' });
    }
  }
  await pRef.update(updates);
  res.json({ ok: true, profile: { ...snap.data(), ...updates } });
});

app.put('/api/me/wishlist', requireAuth, async (req, res) => {
  if (!req.profile) return res.status(400).json({ error: 'Complete onboarding first.' });
  const productId = safeStr(req.body.productId, 64);
  const vendorId = safeStr(req.body.vendorId, 64);
  const wishlist = new Set(req.profile.wishlist || []);
  const favoriteVendors = new Set(req.profile.favoriteVendors || []);
  if (productId) {
    wishlist.has(productId) ? wishlist.delete(productId) : wishlist.add(productId);
  }
  if (vendorId) {
    favoriteVendors.has(vendorId) ? favoriteVendors.delete(vendorId) : favoriteVendors.add(vendorId);
  }
  const nextWishlist = [...wishlist].slice(0, 100);
  const nextFavs = [...favoriteVendors].slice(0, 50);
  await db.collection('userProfiles').doc(req.authUser.uid).update({
    wishlist: nextWishlist,
    favoriteVendors: nextFavs,
    updatedAt: nowIso(),
  });
  res.json({ wishlist: nextWishlist, favoriteVendors: nextFavs });
});

// ==========================================
// ORDERING & SANDBOX PAYMENTS
// ==========================================
app.post('/api/orders/quote', requireAuth, async (req, res) => {
  try {
    if (!req.profile) {
      return res.status(400).json({ error: 'Please complete your campus profile first to compute delivery quotes.' });
    }
    const collegeId = isSuperAdmin(req.profile) && req.body.collegeId
      ? safeStr(req.body.collegeId, 64)
      : req.profile.collegeId;
    if (!assertTenant(req.profile, collegeId)) {
      return res.status(403).json({ error: 'Switch back to your registered college to order from campus vendors.', code: 'TENANT_VIOLATION' });
    }
    const vendorId = safeStr(req.body.vendorId, 64);
    const [cSnap, vSnap] = await Promise.all([
      db.collection('colleges').doc(collegeId).get(),
      db.collection('vendors').doc(vendorId).get(),
    ]);
    if (!cSnap.exists) return res.status(404).json({ error: 'College not found.' });
    if (!vSnap.exists) return res.status(404).json({ error: 'Vendor not found.' });
    if (vSnap.data().collegeId !== collegeId) {
      return res.status(403).json({ error: 'This shop belongs to a different university. Switch back to your registered college.', code: 'TENANT_VIOLATION' });
    }
    const quote = await buildOrderQuote({
      college: cSnap.data(),
      profile: req.profile,
      vendor: vSnap.data(),
      rawItems: req.body.items,
      couponCode: req.body.couponCode,
      deliveryAddress: req.body.deliveryAddress,
    });
    res.json(quote);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

app.post('/api/orders', requireAuth, requireOtpVerified, async (req, res) => {
  try {
    if (!req.profile) return res.status(400).json({ error: 'Please complete your campus profile first.' });
    if (req.profile.verificationStatus === 'suspended') {
      return res.status(403).json({ error: 'Your account is suspended. Contact your college administrator.' });
    }
    if (!['student', 'faculty', 'super_admin', 'college_admin'].includes(req.profile.role)) {
      return res.status(403).json({ error: 'Switch to a Student or Faculty profile to place orders.' });
    }

    // Never trust frontend collegeId — enforce profile's tenant!
    const collegeId = isSuperAdmin(req.profile) && req.body.collegeId
      ? safeStr(req.body.collegeId, 64)
      : req.profile.collegeId;

    const idempotencyKey = safeStr(req.body.idempotencyKey, 100);
    if (idempotencyKey) {
      const dup = await db
        .collection('orders')
        .where('customerId', '==', req.authUser.uid)
        .where('idempotencyKey', '==', idempotencyKey)
        .limit(1)
        .get();
      if (!dup.empty) {
        return res.json({ order: dup.docs[0].data(), duplicatePrevented: true });
      }
    }

    const vendorId = safeStr(req.body.vendorId, 64);
    const [cSnap, vSnap] = await Promise.all([
      db.collection('colleges').doc(collegeId).get(),
      db.collection('vendors').doc(vendorId).get(),
    ]);
    if (!cSnap.exists || cSnap.data().status !== 'active') {
      return res.status(400).json({ error: 'This college campus is currently inactive.' });
    }
    if (!vSnap.exists || vSnap.data().collegeId !== collegeId) {
      return res.status(403).json({ error: 'Cross-college vendor order denied.', code: 'TENANT_VIOLATION' });
    }
    const college = cSnap.data();
    const vendor = vSnap.data();
    if (vendor.verificationStatus !== 'approved' || !vendor.isOpen) {
      return res.status(400).json({ error: 'This vendor is currently closed or unavailable.' });
    }

    const paymentMethod = safeStr(req.body.paymentMethod, 30);
    if (!['upi_sandbox', 'cod', 'gateway_sandbox'].includes(paymentMethod)) {
      return res.status(400).json({ error: 'Invalid payment method.' });
    }
    if (paymentMethod === 'cod' && !college.codEnabled) {
      return res.status(400).json({ error: `Cash on Delivery is disabled by ${college.shortName}.` });
    }

    const quote = await buildOrderQuote({
      college,
      profile: req.profile,
      vendor,
      rawItems: req.body.items,
      couponCode: req.body.couponCode,
      deliveryAddress: req.body.deliveryAddress,
    });

    if (quote.subtotal < Number(vendor.minOrderAmount || 0)) {
      return res.status(400).json({ error: `Minimum order amount for ${vendor.name} is ₹${vendor.minOrderAmount}.` });
    }

    const simulatePaymentFail = req.body.simulatePaymentFail === true;
    if (simulatePaymentFail && paymentMethod !== 'cod') {
      return res.status(402).json({
        error: 'Payment sandbox declined transaction (simulated failure). No order was placed.',
        code: 'PAYMENT_FAILED_SANDBOX',
      });
    }

    const deliveryAddress = req.body.deliveryAddress || {};
    if (!safeStr(deliveryAddress.buildingName, 120)) {
      return res.status(400).json({ error: 'Please select a campus hostel, building, or drop point.' });
    }

    const orderId = genId('ord');
    const orderNumber = `CK${Math.floor(100000 + crypto.randomInt(899999))}`;
    const pickupOtp = genOtp();
    const deliveryOtp = genOtp();
    const ts = nowIso();
    const paymentStatus = paymentMethod === 'cod' ? 'paid_cod' : 'authorized_sandbox';
    const paymentRef =
      paymentMethod === 'cod'
        ? `COD-${orderNumber}`
        : `SBX-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    const orderDoc = {
      id: orderId,
      orderNumber,
      collegeId,
      customerId: req.authUser.uid,
      customerName: req.profile.displayName,
      customerRole: req.profile.role,
      customerPhoneMasked: maskPhone(req.profile.phone || '9876543210'),
      vendorId: vendor.id,
      vendorOwnerId: vendor.ownerId,
      vendorName: vendor.name,
      vendorZone: vendor.zone || 'Central Campus',
      riderId: '',
      riderName: '',
      riderPhoneMasked: '',
      deliveryMode: '',
      items: quote.items,
      deliveryAddress: {
        id: safeStr(deliveryAddress.id || 'selected', 40),
        label: safeStr(deliveryAddress.label || 'Campus Delivery', 40),
        locationType: safeStr(deliveryAddress.locationType || 'hostel', 30),
        buildingName: safeStr(deliveryAddress.buildingName, 120),
        block: safeStr(deliveryAddress.block, 60),
        roomOrDept: safeStr(deliveryAddress.roomOrDept, 60),
        floor: safeStr(deliveryAddress.floor, 30),
        dropPoint: safeStr(deliveryAddress.dropPoint, 100),
        zone: safeStr(deliveryAddress.zone || vendor.zone, 60),
        instructions: safeStr(deliveryAddress.instructions, 200),
        ...(deliveryAddress.lat != null && deliveryAddress.lng != null && Number.isFinite(Number(deliveryAddress.lat)) && Number.isFinite(Number(deliveryAddress.lng))
          ? {
              lat: Number(Number(deliveryAddress.lat).toFixed(6)),
              lng: Number(Number(deliveryAddress.lng).toFixed(6)),
              accuracy: safeNum(deliveryAddress.accuracy, 0, 5000, 0),
              isLiveGps: Boolean(deliveryAddress.isLiveGps),
            }
          : {}),
      },
      ...quote,
      paymentMethod,
      paymentStatus,
      paymentRef,
      status: 'placed',
      statusHistory: [
        {
          status: 'placed',
          at: ts,
          byRole: req.profile.role,
          note: paymentMethod === 'cod' ? 'Order placed (Cash on Delivery)' : `Order placed (${paymentRef} sandbox)`,
        },
      ],
      idempotencyKey,
      deliveryOtpForCustomer: deliveryOtp,
      dispatchCandidates: [],
      createdAt: ts,
      updatedAt: ts,
    };

    const batch = db.batch();
    batch.set(db.collection('orders').doc(orderId), orderDoc);
    batch.set(db.collection('orderSecrets').doc(orderId), {
      orderId,
      collegeId,
      pickupOtp,
      deliveryOtp,
      customerPhone: req.profile.phone || '',
      vendorPhone: vendor.phone || '',
      paymentRef,
      paymentMode: 'sandbox',
      createdAt: ts,
    });
    await batch.commit();

    // Update coupon count if used
    if (quote.couponCode) {
      const cSnap = await db
        .collection('coupons')
        .where('collegeId', '==', collegeId)
        .where('code', '==', quote.couponCode)
        .limit(1)
        .get();
      if (!cSnap.empty) {
        await cSnap.docs[0].ref.update({ usedCount: FieldValue.increment(1) });
      }
    }

    await recordLedger({
      collegeId,
      orderId,
      partyId: req.authUser.uid,
      partyType: 'customer',
      entryType: 'order_payment',
      amount: quote.totalAmount,
      status: paymentStatus,
      note: `Order ${orderNumber} via ${paymentMethod}`,
    });
    await notifyUser({
      collegeId,
      recipientId: req.authUser.uid,
      role: req.profile.role,
      orderId,
      title: `Order ${orderNumber} Placed`,
      body: `Waiting for ${vendor.name} to accept. Share delivery OTP ${deliveryOtp} only at handover.`,
    });
    await notifyUser({
      collegeId,
      recipientId: vendor.ownerId,
      role: 'vendor',
      orderId,
      title: `New Incoming Order ${orderNumber}`,
      body: `${quote.items.length} item(s) · ₹${quote.totalAmount} · Pickup OTP ready`,
    });
    await writeAudit({
      collegeId,
      actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile.role },
      action: 'ORDER_PLACED',
      resourceType: 'order',
      resourceId: orderId,
      details: `${orderNumber} ₹${quote.totalAmount} at ${vendor.name}`,
    });

    res.status(201).json({ order: orderDoc });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Helper to redact OTPs strictly per caller role!
function sanitizeOrderForCaller(order, profile) {
  const out = { ...order };
  const admin = isCollegeAdminOf(profile, order.collegeId);
  const isCust = order.customerId === profile?.uid;
  const isVend = order.vendorOwnerId === profile?.uid;
  if (!isVend && !admin) delete out.pickupOtpForVendor;
  if (!isCust && !admin) delete out.deliveryOtpForCustomer;
  return out;
}

app.get('/api/orders', requireAuth, async (req, res) => {
  const uid = req.authUser.uid;
  const role = req.profile?.role;
  const scope = safeStr(req.query.scope, 20);
  let snap;

  if (scope === 'admin' && isSuperAdmin(req.profile)) {
    const cid = safeStr(req.query.collegeId, 64);
    snap = cid
      ? await db.collection('orders').where('collegeId', '==', cid).get()
      : await db.collection('orders').get();
  } else if (scope === 'admin' && role === 'college_admin' && req.profile.verificationStatus === 'verified') {
    snap = await db.collection('orders').where('collegeId', '==', req.profile.collegeId).get();
  } else if (scope === 'vendor') {
    snap = await db.collection('orders').where('vendorOwnerId', '==', uid).get();
  } else if (scope === 'rider') {
    snap = await db.collection('orders').where('riderId', '==', uid).get();
  } else {
    snap = await db.collection('orders').where('customerId', '==', uid).get();
  }

  const orders = snap.docs
    .map((d) => sanitizeOrderForCaller(d.data(), req.profile))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    .slice(0, 100);
  res.json({ orders });
});

app.get('/api/orders/:id', requireAuth, async (req, res) => {
  const snap = await db.collection('orders').doc(safeStr(req.params.id, 64)).get();
  if (!snap.exists) return res.status(404).json({ error: 'Order not found.' });
  const order = snap.data();
  const uid = req.authUser.uid;
  const allowed =
    order.customerId === uid ||
    order.vendorOwnerId === uid ||
    order.riderId === uid ||
    isCollegeAdminOf(req.profile, order.collegeId);
  if (!allowed) {
    return res.status(403).json({ error: 'Access denied to this order.', code: 'TENANT_VIOLATION' });
  }
  const out = sanitizeOrderForCaller(order, req.profile);
  if (order.vendorOwnerId === uid || isCollegeAdminOf(req.profile, order.collegeId)) {
    const sec = await db.collection('orderSecrets').doc(order.id).get();
    if (sec.exists) out.pickupOtpForVendor = sec.data().pickupOtp;
  }
  res.json({ order: out });
});

app.post('/api/orders/:id/cancel', requireAuth, async (req, res) => {
  const id = safeStr(req.params.id, 64);
  const snap = await db.collection('orders').doc(id).get();
  if (!snap.exists) return res.status(404).json({ error: 'Order not found.' });
  const order = snap.data();
  const uid = req.authUser.uid;
  const isCust = order.customerId === uid;
  const isAdmin = isCollegeAdminOf(req.profile, order.collegeId);
  if (!isCust && !isAdmin) {
    return res.status(403).json({ error: 'Not authorized to cancel this order.' });
  }
  if (['picked_up', 'out_for_delivery', 'delivered', 'cancelled', 'rejected'].includes(order.status)) {
    return res.status(400).json({ error: `Cannot cancel order in "${order.status}" state.` });
  }
  const reason = safeStr(req.body.reason || 'Cancelled by customer', 240);
  const ts = nowIso();
  const nextPayStatus = order.paymentStatus === 'authorized_sandbox' ? 'refunded' : order.paymentStatus;
  await db.collection('orders').doc(id).update({
    status: 'cancelled',
    cancelReason: reason,
    paymentStatus: nextPayStatus,
    statusHistory: FieldValue.arrayUnion({ status: 'cancelled', at: ts, byRole: req.profile.role, note: reason }),
    updatedAt: ts,
  });

  // Cancel any pending dispatch requests
  const dspSnap = await db.collection('dispatchRequests').where('orderId', '==', id).where('status', '==', 'pending').get();
  for (const d of dspSnap.docs) {
    await d.ref.update({ status: 'cancelled' });
  }
  if (order.riderId) {
    await db.collection('riders').doc(order.riderId).update({ activeOrderCount: FieldValue.increment(-1) }).catch(() => {});
  }
  if (nextPayStatus === 'refunded') {
    await recordLedger({
      collegeId: order.collegeId,
      orderId: id,
      partyId: order.customerId,
      partyType: 'customer',
      entryType: 'refund',
      amount: order.totalAmount,
      status: 'refunded_sandbox',
      note: `Refund for cancelled ${order.orderNumber}: ${reason}`,
    });
  }
  await notifyUser({
    collegeId: order.collegeId,
    recipientId: order.vendorOwnerId,
    role: 'vendor',
    orderId: id,
    title: `Order ${order.orderNumber} Cancelled`,
    body: reason,
    type: 'cancel',
  });
  res.json({ ok: true, paymentStatus: nextPayStatus });
});

// ==========================================
// VENDOR (RESTAURANT & SHOP) ROUTES
// ==========================================
app.post('/api/vendor/register', requireAuth, requireOtpVerified, async (req, res) => {
  await ensureSeeded();
  if (req.profile?.role && !['vendor', 'super_admin', 'college_admin'].includes(req.profile.role)) {
    return res.status(403).json({
      error: `This email is already registered as a ${req.profile.role.replace('_', ' ')} account. Please use a separate email ID for Vendor Studio.`,
      code: 'ROLE_MISMATCH',
    });
  }
  const uid = req.authUser.uid;
  const collegeId = safeStr(req.body.collegeId || req.profile?.collegeId, 64);
  const cSnap = await db.collection('colleges').doc(collegeId).get();
  if (!cSnap.exists) return res.status(404).json({ error: 'College not found.' });

  const name = safeStr(req.body.name, 120);
  if (!name) return res.status(400).json({ error: 'Shop/restaurant name is required.' });
  const upiHandle = safeStr(req.body.upiHandle, 100);
  if (!upiHandle || !UPI_REGEX.test(upiHandle)) {
    return res.status(400).json({
      error: 'A valid UPI Payout Handle is mandatory (e.g. yourshop@upi or name@okaxis).',
      code: 'INVALID_UPI',
    });
  }
  const fssaiClean = safeStr(req.body.fssaiOrLicenseRef, 30).replace(/\s+/g, '');
  if (!FSSAI_REGEX.test(fssaiClean)) {
    return res.status(400).json({
      error: 'A valid 14-digit numeric FSSAI Licence Number is mandatory.',
      code: 'INVALID_FSSAI',
    });
  }
  const category = ['restaurant', 'food_stall', 'bakery_cafe', 'grocery', 'stationery', 'beverages'].includes(req.body.category)
    ? req.body.category
    : 'restaurant';

  const imgMap = {
    restaurant: '/images/biryani.jpg',
    food_stall: '/images/snacks.jpg',
    bakery_cafe: '/images/beverages.jpg',
    grocery: '/images/grocery.jpg',
    stationery: '/images/stationery.jpg',
    beverages: '/images/beverages.jpg',
  };

  const rawLat = Number(req.body.lat);
  const rawLng = Number(req.body.lng);
  const hasShopGps = req.body.lat != null && req.body.lng != null && Number.isFinite(rawLat) && Number.isFinite(rawLng) && rawLat >= -90 && rawLat <= 90 && rawLng >= -180 && rawLng <= 180;

  const vendorId = genId('v');
  const ts = nowIso();
  const vendor = {
    id: vendorId,
    collegeId,
    ownerId: uid,
    name,
    ownerName: safeStr(req.body.ownerName || req.profile?.displayName || req.authUser.name, 120),
    category,
    description: safeStr(req.body.description, 400),
    imageUrl: safeStr(req.body.imageUrl, 500) || imgMap[category],
    zone: safeStr(req.body.zone || cSnap.data().deliveryZones?.[0] || 'Central Campus', 60),
    foodCourt: safeStr(req.body.foodCourt || '', 12).toUpperCase(),
    shopAddress: safeStr(req.body.shopAddress, 200),
    ...(hasShopGps
      ? {
          lat: Math.round(rawLat * 1e6) / 1e6,
          lng: Math.round(rawLng * 1e6) / 1e6,
          gpsAccuracy: safeNum(req.body.gpsAccuracy, 0, 5000, 0),
          gpsUpdatedAt: ts,
        }
      : {}),
    operatingHours: safeStr(req.body.operatingHours || '9:00 AM – 10:00 PM', 80),
    isOpen: true,
    isFeatured: false,
    isPureVeg: Boolean(req.body.isPureVeg),
    profileComplete: true,
    upiHandlePresent: true,
    fssaiValid: true,
    rating: 5.0,
    reviewCount: 0,
    avgPrepTimeMins: safeNum(req.body.avgPrepTimeMins, 3, 90, 15),
    minOrderAmount: safeNum(req.body.minOrderAmount, 0, 1000, 40),
    commissionRatePct: Number(cSnap.data().commissionRatePct ?? 12),
    verificationStatus: 'pending',
    phone: safeStr(req.body.phone, 20),
    email: safeStr(req.body.email || req.authUser.email, 160),
    createdAt: ts,
    updatedAt: ts,
  };

  const batch = db.batch();
  batch.set(db.collection('vendors').doc(vendorId), vendor);
  batch.set(db.collection('vendorSecrets').doc(vendorId), {
    vendorId,
    collegeId,
    upiHandle,
    bankAccountName: safeStr(req.body.bankAccountName, 120),
    bankAccountLast4: safeStr(req.body.bankAccountLast4, 10),
    ifscCode: safeStr(req.body.ifscCode, 20),
    fssaiOrLicenseRef: fssaiClean,
    updatedAt: ts,
  });
  await batch.commit();

  if (!req.profile || !['super_admin', 'college_admin'].includes(req.profile.role)) {
    await db.collection('userProfiles').doc(uid).set(
      {
        uid,
        email: (req.authUser.email || '').toLowerCase(),
        displayName: req.profile?.displayName || req.authUser.name || vendor.ownerName,
        collegeId,
        role: 'vendor',
        collegeIdNumber: vendorId,
        phone: vendor.phone,
        verificationStatus: 'pending',
        savedAddresses: req.profile?.savedAddresses || [],
        wishlist: req.profile?.wishlist || [],
        favoriteVendors: req.profile?.favoriteVendors || [],
        createdAt: req.profile?.createdAt || ts,
        updatedAt: ts,
      },
      { merge: true }
    );
  }

  await writeAudit({
    collegeId,
    actor: { uid, email: req.authUser.email, role: 'vendor' },
    action: 'VENDOR_REGISTERED',
    resourceType: 'vendor',
    resourceId: vendorId,
    details: `${name} (${category}) awaiting college approval`,
  });

  res.status(201).json({ vendor, message: 'Vendor application submitted for college admin approval.' });
});

app.put('/api/vendor/location', requireAuth, async (req, res) => {
  const vendorId = safeStr(req.body.vendorId, 64);
  const lat = Number(req.body.lat);
  const lng = Number(req.body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({ error: 'Valid shop GPS coordinates (lat, lng) required.' });
  }
  const vSnap = await db.collection('vendors').doc(vendorId).get();
  if (!vSnap.exists) return res.status(404).json({ error: 'Shop not found.' });
  const vendor = vSnap.data();
  if (vendor.ownerId !== req.authUser.uid && !isCollegeAdminOf(req.profile, vendor.collegeId)) {
    return res.status(403).json({ error: 'Not authorized to update this shop location.' });
  }
  const ts = nowIso();
  const updates = {
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    gpsAccuracy: safeNum(req.body.accuracy, 0, 5000, 0),
    gpsUpdatedAt: ts,
    updatedAt: ts,
  };
  await vSnap.ref.update(updates);
  invalidateCatalogCache();
  res.json({ ok: true, vendor: { ...vendor, ...updates } });
});

app.get('/api/vendor/dashboard', requireAuth, async (req, res) => {
  if (req.profile?.role && !['vendor', 'super_admin', 'college_admin'].includes(req.profile.role)) {
    return res.status(403).json({
      error: `This email is registered as a ${req.profile.role.replace('_', ' ')} account. Please sign in with a dedicated Vendor email ID.`,
      code: 'ROLE_MISMATCH',
    });
  }
  const uid = req.authUser.uid;
  const requestedVendorId = safeStr(req.query.vendorId, 64);
  const ownedSnap = await db.collection('vendors').where('ownerId', '==', uid).get();
  let vendors = ownedSnap.docs
    .map((d) => d.data())
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  let vendor = requestedVendorId
    ? vendors.find((v) => v.id === requestedVendorId) || null
    : vendors[0] || null;

  if (!vendor && isSuperAdmin(req.profile) && requestedVendorId) {
    const v = await db.collection('vendors').doc(requestedVendorId).get();
    if (v.exists) {
      vendor = v.data();
      if (!vendors.some((x) => x.id === vendor.id)) vendors = [vendor, ...vendors];
    }
  }
  if (!vendor) return res.json({ vendor: null, vendors: [], products: [], orders: [], payouts: [], analytics: null });

  const [prodSnap, ordSnap, paySnap] = await Promise.all([
    db.collection('products').where('vendorId', '==', vendor.id).get(),
    db.collection('orders').where('vendorId', '==', vendor.id).get(),
    db.collection('payouts').where('partyId', '==', uid).get(),
  ]);

  const products = prodSnap.docs.map((d) => d.data());
  const rawOrders = ordSnap.docs
    .map((d) => sanitizeOrderForCaller(d.data(), req.profile))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const activeOrderIds = rawOrders
    .filter((o) => !['delivered', 'cancelled', 'rejected'].includes(o.status))
    .map((o) => o.id);
  const secretMap = new Map();
  if (activeOrderIds.length > 0) {
    const secretSnaps = await db.getAll(...activeOrderIds.map((oid) => db.collection('orderSecrets').doc(oid)));
    for (const sec of secretSnaps) {
      if (sec.exists) secretMap.set(sec.id, sec.data().pickupOtp);
    }
  }
  const orders = rawOrders.map((o) =>
    secretMap.has(o.id) ? { ...o, pickupOtpForVendor: secretMap.get(o.id) } : o
  );

  const todayStr = new Date().toISOString().slice(0, 10);
  const delivered = orders.filter((o) => o.status === 'delivered');
  const todayOrders = orders.filter((o) => (o.createdAt || '').startsWith(todayStr));
  const grossSales = delivered.reduce((s, o) => s + Number(o.subtotal || 0), 0);
  const totalCommission = delivered.reduce((s, o) => s + Number(o.commissionAmount || 0), 0);
  const netRevenue = delivered.reduce((s, o) => s + Number(o.vendorNetAmount || 0), 0);
  const todaySales = todayOrders
    .filter((o) => !['cancelled', 'rejected'].includes(o.status))
    .reduce((s, o) => s + Number(o.subtotal || 0), 0);

  // Best-selling products & peak hours
  const productCounts = new Map();
  const hourly = Array.from({ length: 12 }, (_, idx) => {
    const hr = idx * 2;
    return { label: `${hr}:00`, orders: 0 };
  });
  for (const o of orders) {
    if (['cancelled', 'rejected'].includes(o.status)) continue;
    const hr = new Date(o.createdAt).getHours();
    hourly[Math.floor(hr / 2)].orders += 1;
    for (const item of o.items || []) {
      const prev = productCounts.get(item.name) || { name: item.name, qty: 0, revenue: 0 };
      prev.qty += item.qty;
      prev.revenue += item.lineTotal;
      productCounts.set(item.name, prev);
    }
  }

  const secDoc = await db.collection('vendorSecrets').doc(vendor.id).get();
  const secData = secDoc.exists ? secDoc.data() : {};
  const upiOk = UPI_REGEX.test(String(secData.upiHandle || '').trim());
  const fssaiOk = FSSAI_REGEX.test(String(secData.fssaiOrLicenseRef || '').replace(/\s+/g, ''));
  const enrichedVendor = {
    ...vendor,
    upiHandlePresent: upiOk,
    fssaiValid: fssaiOk,
    profileComplete: upiOk && fssaiOk,
  };

  res.json({
    vendor: enrichedVendor,
    vendors,
    products,
    orders,
    payouts: paySnap.docs.map((d) => d.data()),
    analytics: {
      todayOrders: todayOrders.length,
      incomingCount: orders.filter((o) => o.status === 'placed').length,
      activeCount: orders.filter((o) => ['accepted', 'preparing', 'ready_for_pickup', 'rider_assigned', 'picked_up', 'out_for_delivery'].includes(o.status)).length,
      completedCount: delivered.length,
      cancelledCount: orders.filter((o) => ['cancelled', 'rejected'].includes(o.status)).length,
      todaySales,
      grossSales,
      totalCommission,
      netRevenue,
      avgPrepTimeMins: vendor.avgPrepTimeMins || 15,
      bestSellers: [...productCounts.values()].sort((a, b) => b.qty - a.qty).slice(0, 5),
      peakHours: hourly,
    },
  });
});

app.put('/api/vendor/store', requireAuth, async (req, res) => {
  const vendorId = safeStr(req.body.vendorId, 64);
  const vSnap = await db.collection('vendors').doc(vendorId).get();
  if (!vSnap.exists) return res.status(404).json({ error: 'Vendor not found.' });
  const vendor = vSnap.data();
  if (vendor.ownerId !== req.authUser.uid && !isCollegeAdminOf(req.profile, vendor.collegeId)) {
    return res.status(403).json({ error: 'Not authorized to manage this vendor.' });
  }

  const secretRef = db.collection('vendorSecrets').doc(vendorId);
  const secretSnap = await secretRef.get();
  const secret = secretSnap.exists ? secretSnap.data() : {};

  let nextUpi = secret.upiHandle || '';
  if (req.body.upiHandle !== undefined) {
    const cleanUpi = safeStr(req.body.upiHandle, 100);
    if (!UPI_REGEX.test(cleanUpi)) {
      return res.status(400).json({ error: 'Enter a valid UPI Payout Handle (e.g. shop@upi).', code: 'INVALID_UPI' });
    }
    nextUpi = cleanUpi;
  }

  let nextFssai = secret.fssaiOrLicenseRef || '';
  if (req.body.fssaiOrLicenseRef !== undefined) {
    const cleanFssai = safeStr(req.body.fssaiOrLicenseRef, 30).replace(/\s+/g, '');
    if (!FSSAI_REGEX.test(cleanFssai)) {
      return res.status(400).json({ error: 'FSSAI Licence Number must be exactly 14 numeric digits.', code: 'INVALID_FSSAI' });
    }
    nextFssai = cleanFssai;
  }

  const upiOk = UPI_REGEX.test(nextUpi);
  const fssaiOk = FSSAI_REGEX.test(String(nextFssai).replace(/\s+/g, ''));
  const updates = {
    isOpen: safeBool(req.body.isOpen, Boolean(vendor.isOpen)),
    operatingHours: safeStr(req.body.operatingHours ?? vendor.operatingHours ?? '8:00 AM – 10:00 PM', 80),
    avgPrepTimeMins: safeNum(req.body.avgPrepTimeMins ?? vendor.avgPrepTimeMins ?? 15, 3, 90, 15),
    isPureVeg: typeof req.body.isPureVeg === 'boolean' ? req.body.isPureVeg : Boolean(vendor.isPureVeg),
    upiHandlePresent: upiOk,
    fssaiValid: fssaiOk,
    profileComplete: upiOk && fssaiOk,
    updatedAt: nowIso(),
  };
  if (req.body.foodCourt !== undefined) updates.foodCourt = safeStr(req.body.foodCourt, 12).toUpperCase();
  if (req.body.lat !== undefined && req.body.lng !== undefined) {
    const lat = Number(req.body.lat);
    const lng = Number(req.body.lng);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
      updates.lat = Math.round(lat * 1e7) / 1e7;
      updates.lng = Math.round(lng * 1e7) / 1e7;
    }
  }

  const batch = db.batch();
  batch.update(vSnap.ref, updates);
  if (req.body.upiHandle !== undefined || req.body.fssaiOrLicenseRef !== undefined) {
    batch.set(
      secretRef,
      {
        vendorId,
        collegeId: vendor.collegeId,
        upiHandle: nextUpi,
        fssaiOrLicenseRef: nextFssai,
        updatedAt: nowIso(),
      },
      { merge: true }
    );
  }
  await batch.commit();
  res.json({ vendor: { ...vendor, ...updates } });
});

// Parse OCR text lines from a menu photo into structured orderable items
function parseMenuOcrText(rawText = '') {
  const lines = String(rawText || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 3);

  const nonVegRe = /\b(chicken|mutton|fish|egg|eggs|prawn|prawns|meat|keema|pepperoni|bacon|ham|beef|pork|non[- ]?veg)\b/i;
  const headingRe = /^(starters?|appetizers?|mains?|main course|biryani|rice|noodles|chinese|rolls?|wraps?|sandwiches?|burgers?|pizza|snacks?|beverages?|drinks?|shakes?|coffee|tea|chai|desserts?|sweets?|breakfast|thali|combos?|grocery|essentials|stationery|sides?)$/i;
  const priceLineRe = /^(.{2,65}?)\s*(?:[-:–—.|]+|\s)\s*(?:₹|rs\.?|inr)?\s*(\d{2,4})(?:\s*\/-|\s*\.00)?\s*$/i;

  let currentCategory = 'Specials';
  const items = [];
  const seen = new Set();

  for (const line of lines) {
    const cleaned = line.replace(/[|•·▪︎*]+/g, ' ').trim();
    if (!cleaned) continue;
    const headingClean = cleaned.replace(/[:\-–—]/g, '').trim();
    if (headingClean.length <= 24 && headingRe.test(headingClean)) {
      currentCategory = headingClean.replace(/\b\w/g, (c) => c.toUpperCase());
      continue;
    }
    const m = cleaned.match(priceLineRe);
    if (!m) continue;
    const name = m[1].replace(/[.\-–—:]+$/g, '').replace(/^\d+[.)]\s*/, '').trim();
    const price = Number(m[2]);
    if (name.length < 2 || !Number.isFinite(price) || price < 5 || price > 9999) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    let category = currentCategory;
    if (/coffee|tea|chai|lassi|shake|juice|soda|cola|mojito|drink/i.test(name)) category = 'Beverages';
    else if (/biryani|pulao|thali|rice|paneer|dal|curry/i.test(name)) category = 'Meals & Biryani';
    else if (/momo|fries|sandwich|burger|maggi|wrap|roll|puff|samosa/i.test(name)) category = 'Snacks';
    else if (/notebook|pen|pencil|calc|highlighter|marker|diary|scale/i.test(name)) category = 'Stationery';

    items.push({
      name: name.slice(0, 100),
      category,
      description: `Freshly added from uploaded menu (${category}).`,
      price,
      facultyPrice: Math.max(5, Math.round(price * 0.92)),
      isVeg: !nonVegRe.test(name),
      prepTimeMins: category === 'Beverages' ? 8 : 15,
    });
    if (items.length >= 40) break;
  }
  return items;
}

app.post('/api/vendor/menu-from-image', requireAuth, async (req, res) => {
  const vendorId = safeStr(req.body.vendorId, 64);
  const vSnap = await db.collection('vendors').doc(vendorId).get();
  if (!vSnap.exists) return res.status(404).json({ error: 'Vendor not found.' });
  const vendor = vSnap.data();
  if (vendor.ownerId !== req.authUser.uid && !isCollegeAdminOf(req.profile, vendor.collegeId)) {
    return res.status(403).json({ error: 'Not authorized to scan menu for this vendor.' });
  }

  const imageBase64 = String(req.body.imageBase64 || '').replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
  const mimeType = safeStr(req.body.mimeType || 'image/jpeg', 40).toLowerCase();
  const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
  if (imageBase64.length > 0) {
    if (!allowedMimes.includes(mimeType)) {
      return res.status(400).json({ error: 'Unsupported image format. Please upload a JPG, PNG, or WebP menu photo.' });
    }
    const approxBytes = Math.floor((imageBase64.length * 3) / 4);
    if (approxBytes > 6 * 1024 * 1024) {
      return res.status(413).json({ error: 'Image is too large (max 6 MB after compression). Please crop or pick a smaller photo.' });
    }
  }
  const ocrText = String(req.body.ocrText || '').slice(0, 15000);

  // Use Gemini 2.5 Flash Vision when GEMINI_API_KEY is configured
  const geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY || '';
  if (geminiKey && imageBase64.length > 100) {
    try {
      const apiRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: 'Extract every visible food, drink, grocery, or shop item with its INR price from this menu image. Return ONLY valid JSON array with objects: [{"name":string,"category":string,"description":string,"price":number,"isVeg":boolean,"prepTimeMins":number}]. Do not invent items not visible in the image.',
                  },
                  { inline_data: { mime_type: mimeType, data: imageBase64 } },
                ],
              },
            ],
            generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
          }),
        }
      );
      if (apiRes.ok) {
        const payload = await apiRes.json();
        const raw = payload?.candidates?.[0]?.content?.parts?.[0]?.text || '[]';
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const items = parsed
            .slice(0, 40)
            .filter((x) => x && x.name && Number(x.price) > 0)
            .map((x) => ({
              name: safeStr(x.name, 100),
              category: safeStr(x.category || 'Specials', 50),
              description: safeStr(x.description || '', 240),
              price: Math.round(safeNum(x.price, 1, 50000, 99)),
              facultyPrice: Math.round(safeNum(x.price, 1, 50000, 99) * 0.92),
              isVeg: x.isVeg !== false,
              prepTimeMins: Math.round(safeNum(x.prepTimeMins, 2, 90, 15)),
            }));
          return res.json({ engine: 'gemini-vision', items });
        }
      }
    } catch (err) {
      console.error('Gemini Vision menu parse fallback:', err.message);
    }
  }

  // Fallback: smart parser over real OCR text extracted in the browser
  const items = parseMenuOcrText(ocrText);
  return res.json({
    engine: 'ocr-parser',
    geminiConfigured: Boolean(geminiKey),
    items,
  });
});

app.post('/api/vendor/products/bulk', requireAuth, requireOtpVerified, async (req, res) => {
  const vendorId = safeStr(req.body.vendorId, 64);
  const vSnap = await db.collection('vendors').doc(vendorId).get();
  if (!vSnap.exists) return res.status(404).json({ error: 'Vendor not found.' });
  const vendor = vSnap.data();
  if (vendor.ownerId !== req.authUser.uid && !isCollegeAdminOf(req.profile, vendor.collegeId)) {
    return res.status(403).json({ error: 'Not authorized to publish menu items for this vendor.' });
  }

  const rawItems = Array.isArray(req.body.items) ? req.body.items.slice(0, 40) : [];
  if (rawItems.length === 0) return res.status(400).json({ error: 'No valid menu items provided.' });

  const imgForCat = (cat = '') => {
    const c = cat.toLowerCase();
    if (c.includes('bev') || c.includes('drink') || c.includes('coffee') || c.includes('tea') || c.includes('shake')) return '/images/beverages.jpg';
    if (c.includes('snack') || c.includes('momo') || c.includes('burger') || c.includes('sand')) return '/images/snacks.jpg';
    if (c.includes('groc') || c.includes('fruit') || c.includes('essential')) return '/images/grocery.jpg';
    if (c.includes('stat') || c.includes('book') || c.includes('pen')) return '/images/stationery.jpg';
    return vendor.imageUrl || '/images/biryani.jpg';
  };

  const batch = db.batch();
  const created = [];
  const ts = nowIso();
  for (const r of rawItems) {
    const name = safeStr(r.name, 120);
    const price = safeNum(r.price, 1, 50_000, 0);
    if (!name || price <= 0) continue;
    const id = genId('p');
    const category = safeStr(r.category || 'Specials', 60);
    const product = {
      id,
      collegeId: vendor.collegeId,
      vendorId: vendor.id,
      vendorOwnerId: vendor.ownerId,
      name,
      description: safeStr(r.description || `Freshly prepared at ${vendor.name}.`, 400),
      category,
      imageUrl: safeStr(r.imageUrl, 500) || imgForCat(category),
      price: Math.round(price),
      facultyPrice: r.facultyPrice ? Math.round(safeNum(r.facultyPrice, 0, 50_000, 0)) : Math.round(price * 0.92),
      discountPct: safeNum(r.discountPct, 0, 80, 0),
      isVeg: safeBool(r.isVeg, true),
      inStock: true,
      stockQty: safeNum(r.stockQty, 1, 9999, 30),
      prepTimeMins: safeNum(r.prepTimeMins, 2, 120, vendor.avgPrepTimeMins || 15),
      variants: [],
      addOns: [],
      isPopular: false,
      isPromoted: false,
      rating: 5.0,
      tags: ['Menu Scan'],
      createdAt: ts,
      updatedAt: ts,
    };
    batch.set(db.collection('products').doc(id), product);
    created.push(product);
  }
  if (created.length === 0) return res.status(400).json({ error: 'All items were missing a name or positive price.' });
  await batch.commit();

  await writeAudit({
    collegeId: vendor.collegeId,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile?.role || 'vendor' },
    action: 'VENDOR_BULK_MENU_PUBLISHED',
    resourceType: 'vendor',
    resourceId: vendor.id,
    details: `Published ${created.length} menu item(s) from image scan`,
  });

  res.status(201).json({ count: created.length, products: created });
});

app.post('/api/vendor/products', requireAuth, requireOtpVerified, async (req, res) => {
  const vendorId = safeStr(req.body.vendorId, 64);
  const vSnap = await db.collection('vendors').doc(vendorId).get();
  if (!vSnap.exists) return res.status(404).json({ error: 'Vendor not found.' });
  const vendor = vSnap.data();
  if (vendor.ownerId !== req.authUser.uid && !isCollegeAdminOf(req.profile, vendor.collegeId)) {
    return res.status(403).json({ error: 'Not authorized to add products for this vendor.' });
  }

  const name = safeStr(req.body.name, 120);
  if (!name) return res.status(400).json({ error: 'Product name required.' });
  const id = genId('p');
  const product = {
    id,
    collegeId: vendor.collegeId,
    vendorId: vendor.id,
    vendorOwnerId: vendor.ownerId,
    name,
    description: safeStr(req.body.description, 400),
    category: safeStr(req.body.category || 'Specials', 60),
    imageUrl: safeStr(req.body.imageUrl, 500) || vendor.imageUrl || '/images/biryani.jpg',
    price: safeNum(req.body.price, 1, 50_000, 99),
    facultyPrice: req.body.facultyPrice ? safeNum(req.body.facultyPrice, 1, 50_000, 0) : 0,
    discountPct: safeNum(req.body.discountPct, 0, 80, 0),
    isVeg: safeBool(req.body.isVeg, true),
    inStock: safeBool(req.body.inStock, true),
    stockQty: safeNum(req.body.stockQty, 0, 9999, 25),
    prepTimeMins: safeNum(req.body.prepTimeMins, 2, 120, vendor.avgPrepTimeMins || 15),
    variants: Array.isArray(req.body.variants) ? req.body.variants.slice(0, 6) : [],
    addOns: Array.isArray(req.body.addOns) ? req.body.addOns.slice(0, 8) : [],
    isPopular: safeBool(req.body.isPopular, false),
    isPromoted: false,
    rating: 5.0,
    tags: [],
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
  await db.collection('products').doc(id).set(product);
  res.status(201).json({ product });
});

app.put('/api/vendor/products/:id', requireAuth, async (req, res) => {
  const pSnap = await db.collection('products').doc(safeStr(req.params.id, 64)).get();
  if (!pSnap.exists) return res.status(404).json({ error: 'Product not found.' });
  const p = pSnap.data();
  if (p.vendorOwnerId !== req.authUser.uid && !isCollegeAdminOf(req.profile, p.collegeId)) {
    return res.status(403).json({ error: 'Not authorized to edit this product.' });
  }
  const updates = {
    name: safeStr(req.body.name ?? p.name, 120),
    description: safeStr(req.body.description ?? p.description, 400),
    category: safeStr(req.body.category ?? p.category, 60),
    price: safeNum(req.body.price ?? p.price, 1, 50_000, p.price),
    facultyPrice: req.body.facultyPrice !== undefined ? safeNum(req.body.facultyPrice, 0, 50_000, 0) : p.facultyPrice,
    discountPct: safeNum(req.body.discountPct ?? p.discountPct, 0, 80, 0),
    inStock: safeBool(req.body.inStock, p.inStock),
    stockQty: safeNum(req.body.stockQty ?? p.stockQty, 0, 9999, p.stockQty),
    prepTimeMins: safeNum(req.body.prepTimeMins ?? p.prepTimeMins, 2, 120, p.prepTimeMins),
    updatedAt: nowIso(),
  };
  await pSnap.ref.update(updates);
  res.json({ product: { ...p, ...updates } });
});

app.delete('/api/vendor/products/:id', requireAuth, async (req, res) => {
  const pSnap = await db.collection('products').doc(safeStr(req.params.id, 64)).get();
  if (!pSnap.exists) return res.status(404).json({ error: 'Product not found.' });
  const p = pSnap.data();
  if (p.vendorOwnerId !== req.authUser.uid && !isCollegeAdminOf(req.profile, p.collegeId)) {
    return res.status(403).json({ error: 'Not authorized to delete this product.' });
  }
  await pSnap.ref.delete();
  res.json({ ok: true });
});

app.post('/api/vendor/orders/:id/action', requireAuth, async (req, res) => {
  const id = safeStr(req.params.id, 64);
  const action = safeStr(req.body.action, 30);
  const snap = await db.collection('orders').doc(id).get();
  if (!snap.exists) return res.status(404).json({ error: 'Order not found.' });
  const order = snap.data();

  if (order.vendorOwnerId !== req.authUser.uid && !isCollegeAdminOf(req.profile, order.collegeId)) {
    return res.status(403).json({ error: 'Not authorized to update this order.' });
  }

  const ts = nowIso();
  if (action === 'accept') {
    if (order.status !== 'placed') return res.status(400).json({ error: 'Order is no longer awaiting acceptance.' });
    // Enforce mandatory UPI Payout Handle & 14-digit FSSAI even on existing legacy shops
    const secSnap = await db.collection('vendorSecrets').doc(order.vendorId).get();
    const sec = secSnap.exists ? secSnap.data() : {};
    const upiOk = UPI_REGEX.test(String(sec.upiHandle || '').trim());
    const fssaiOk = FSSAI_REGEX.test(String(sec.fssaiOrLicenseRef || '').replace(/\s+/g, ''));
    if (!upiOk || !fssaiOk) {
      return res.status(400).json({
        error: 'Complete your shop profile before accepting orders: add a valid UPI Payout Handle and 14-digit FSSAI Licence Number.',
        code: 'COMPLETE_VENDOR_PROFILE',
        missingUpi: !upiOk,
        missingFssai: !fssaiOk,
      });
    }
    await snap.ref.update({
      status: 'accepted',
      statusHistory: FieldValue.arrayUnion({ status: 'accepted', at: ts, byRole: 'vendor', note: 'Accepted by vendor' }),
      updatedAt: ts,
    });
    const [dispatchResult] = await Promise.all([
      runDispatchEngine({ ...order, status: 'accepted' }),
      notifyUser({
        collegeId: order.collegeId,
        recipientId: order.customerId,
        role: order.customerRole,
        orderId: id,
        title: `${order.vendorName} Accepted Your Order`,
        body: `Order ${order.orderNumber} is confirmed. Looking for a nearby campus delivery partner.`,
      }),
    ]);
    return res.json({ ok: true, status: 'accepted', dispatch: dispatchResult });
  }

  if (action === 'reject') {
    if (!['placed', 'accepted'].includes(order.status)) {
      return res.status(400).json({ error: 'Cannot reject at this stage.' });
    }
    const reason = safeStr(req.body.reason || 'Item unavailable', 240);
    const nextPayStatus = order.paymentStatus === 'authorized_sandbox' ? 'refunded' : order.paymentStatus;
    await snap.ref.update({
      status: 'rejected',
      rejectReason: reason,
      paymentStatus: nextPayStatus,
      statusHistory: FieldValue.arrayUnion({ status: 'rejected', at: ts, byRole: 'vendor', note: reason }),
      updatedAt: ts,
    });
    if (nextPayStatus === 'refunded') {
      await recordLedger({
        collegeId: order.collegeId,
        orderId: id,
        partyId: order.customerId,
        partyType: 'customer',
        entryType: 'refund',
        amount: order.totalAmount,
        status: 'refunded_sandbox',
        note: `Vendor rejected ${order.orderNumber}: ${reason}`,
      });
    }
    await notifyUser({
      collegeId: order.collegeId,
      recipientId: order.customerId,
      role: order.customerRole,
      orderId: id,
      title: `Order ${order.orderNumber} Rejected`,
      body: `${order.vendorName}: ${reason}. Sandbox payment refunded if charged.`,
      type: 'cancel',
    });
    return res.json({ ok: true, status: 'rejected', paymentStatus: nextPayStatus });
  }

  if (action === 'preparing') {
    await snap.ref.update({
      status: 'preparing',
      statusHistory: FieldValue.arrayUnion({ status: 'preparing', at: ts, byRole: 'vendor', note: 'Preparation started' }),
      updatedAt: ts,
    });
    await notifyUser({
      collegeId: order.collegeId,
      recipientId: order.customerId,
      orderId: id,
      title: `Preparing ${order.orderNumber}`,
      body: `${order.vendorName} has started preparing your order.`,
    });
    return res.json({ ok: true, status: 'preparing' });
  }

  if (action === 'ready_for_pickup') {
    await snap.ref.update({
      status: 'ready_for_pickup',
      statusHistory: FieldValue.arrayUnion({ status: 'ready_for_pickup', at: ts, byRole: 'vendor', note: 'Ready at counter' }),
      updatedAt: ts,
    });
    if (order.riderId) {
      await notifyUser({
        collegeId: order.collegeId,
        recipientId: order.riderId,
        role: 'delivery_partner',
        orderId: id,
        title: `Pickup Ready · ${order.orderNumber}`,
        body: `Collect from ${order.vendorName} and confirm Pickup OTP with staff.`,
      });
    }
    await notifyUser({
      collegeId: order.collegeId,
      recipientId: order.customerId,
      orderId: id,
      title: `Order ${order.orderNumber} Ready`,
      body: `Packed & awaiting delivery partner pickup.`,
    });
    return res.json({ ok: true, status: 'ready_for_pickup' });
  }

  if (action === 'request_rider') {
    if (order.riderId) return res.status(400).json({ error: 'A delivery partner is already assigned.' });
    const dispatchResult = await runDispatchEngine(order);
    return res.json({ ok: true, dispatch: dispatchResult });
  }

  return res.status(400).json({ error: `Unsupported action: ${action}` });
});

// ==========================================
// DELIVERY PARTNER (RIDER) & DISPATCH ROUTES
// ==========================================
app.get('/api/rider/dashboard', requireAuth, async (req, res) => {
  if (req.profile?.role && !['delivery_partner', 'super_admin', 'college_admin'].includes(req.profile.role)) {
    return res.status(403).json({
      error: `This email is already registered as a ${req.profile.role.replace('_', ' ')} account. Please use a separate email ID for CampusKart Rider.`,
      code: 'ROLE_MISMATCH',
    });
  }
  const uid = req.authUser.uid;
  const [rSnap, dspSnap, ordSnap, paySnap] = await Promise.all([
    db.collection('riders').doc(uid).get(),
    db.collection('dispatchRequests').where('riderId', '==', uid).where('status', '==', 'pending').get(),
    db.collection('orders').where('riderId', '==', uid).get(),
    db.collection('payouts').where('partyId', '==', uid).get(),
  ]);
  const rider = rSnap.exists ? rSnap.data() : null;
  const now = Date.now();
  const requests = dspSnap.docs
    .map((d) => d.data())
    .filter((r) => new Date(r.expiresAt).getTime() > now)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const orders = ordSnap.docs
    .map((d) => sanitizeOrderForCaller(d.data(), req.profile))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  res.json({
    rider,
    requests,
    activeOrders: orders.filter((o) => !['delivered', 'cancelled', 'rejected'].includes(o.status)),
    completedOrders: orders.filter((o) => o.status === 'delivered').slice(0, 30),
    payouts: paySnap.docs.map((d) => d.data()),
  });
});

app.put('/api/rider/availability', requireAuth, requireOtpVerified, async (req, res) => {
  const uid = req.authUser.uid;
  const rSnap = await db.collection('riders').doc(uid).get();
  if (!rSnap.exists) return res.status(404).json({ error: 'Complete delivery partner registration first.' });
  const rider = rSnap.data();
  if (rider.verificationStatus !== 'verified' && req.body.isOnline === true) {
    return res.status(403).json({
      error: 'Your delivery partner profile must be verified by your college admin before going online.',
    });
  }
  const updates = {
    isOnline: safeBool(req.body.isOnline, rider.isOnline),
    isPaused: safeBool(req.body.isPaused, rider.isPaused),
    currentZone: safeStr(req.body.currentZone || rider.currentZone, 60),
    lastHeartbeatAt: nowIso(),
    updatedAt: nowIso(),
  };
  await rSnap.ref.update(updates);
  res.json({ rider: { ...rider, ...updates } });
});

app.post('/api/dispatch/:reqId/accept', requireAuth, async (req, res) => {
  const uid = req.authUser.uid;
  const reqId = safeStr(req.params.reqId, 64);

  try {
    const result = await db.runTransaction(async (tx) => {
      const reqRef = db.collection('dispatchRequests').doc(reqId);
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists) throw new Error('Dispatch request not found.');
      const dsp = reqSnap.data();
      if (dsp.riderId !== uid) throw new Error('This request belongs to another rider.');
      if (dsp.status !== 'pending') throw new Error('This request is no longer active.');

      const riderRef = db.collection('riders').doc(uid);
      const riderSnap = await tx.get(riderRef);
      if (!riderSnap.exists) throw new Error('Rider profile missing.');
      const rider = riderSnap.data();
      if (rider.verificationStatus !== 'verified' || !rider.isOnline || rider.isPaused) {
        throw new Error('You must be verified, online, and unpaused to accept deliveries.');
      }
      if (Number(rider.activeOrderCount || 0) >= Number(rider.maxCapacity || 2)) {
        throw new Error('Maximum active delivery capacity reached.');
      }

      const ordRef = db.collection('orders').doc(dsp.orderId);
      const ordSnap = await tx.get(ordRef);
      if (!ordSnap.exists) throw new Error('Order not found.');
      const order = ordSnap.data();
      if (order.riderId) throw new Error('Another rider already accepted this order.');
      if (['cancelled', 'rejected', 'delivered'].includes(order.status)) {
        throw new Error('This order was cancelled or completed.');
      }

      const ts = nowIso();
      tx.update(reqRef, { status: 'accepted', acceptedAt: ts });
      tx.update(ordRef, {
        riderId: uid,
        riderName: rider.fullName,
        riderPhoneMasked: maskPhone(rider.phone),
        deliveryMode: rider.deliveryMode,
        riderFeeAmount: dsp.payoutAmount,
        status: order.status === 'ready_for_pickup' ? 'rider_assigned' : 'rider_assigned',
        statusHistory: FieldValue.arrayUnion({
          status: 'rider_assigned',
          at: ts,
          byRole: 'delivery_partner',
          note: `${rider.fullName} (${rider.deliveryMode}) assigned`,
        }),
        updatedAt: ts,
      });
      tx.update(riderRef, {
        activeOrderCount: FieldValue.increment(1),
        lastHeartbeatAt: ts,
        updatedAt: ts,
      });
      return { order, rider, payoutAmount: dsp.payoutAmount };
    });

    // Cancel competing pending requests for same order
    const others = await db
      .collection('dispatchRequests')
      .where('orderId', '==', result.order.id)
      .where('status', '==', 'pending')
      .get();
    for (const d of others.docs) {
      if (d.id !== reqId) await d.ref.update({ status: 'expired' });
    }

    await notifyUser({
      collegeId: result.order.collegeId,
      recipientId: result.order.customerId,
      orderId: result.order.id,
      title: `Rider Assigned · ${result.rider.fullName}`,
      body: `Heading to ${result.order.vendorName} on ${result.rider.deliveryMode}.`,
    });
    await notifyUser({
      collegeId: result.order.collegeId,
      recipientId: result.order.vendorOwnerId,
      role: 'vendor',
      orderId: result.order.id,
      title: `Rider Assigned · ${result.order.orderNumber}`,
      body: `${result.rider.fullName} is coming for pickup. Verify Pickup OTP.`,
    });

    res.json({ ok: true, orderId: result.order.id });
  } catch (err) {
    res.status(409).json({ error: err.message });
  }
});

app.post('/api/dispatch/:reqId/reject', requireAuth, async (req, res) => {
  const reqRef = db.collection('dispatchRequests').doc(safeStr(req.params.reqId, 64));
  const snap = await reqRef.get();
  if (!snap.exists || snap.data().riderId !== req.authUser.uid) {
    return res.status(404).json({ error: 'Request not found.' });
  }
  await reqRef.update({ status: 'rejected' });
  res.json({ ok: true });
});

app.post('/api/rider/orders/:id/pickup', requireAuth, async (req, res) => {
  const id = safeStr(req.params.id, 64);
  const otp = safeStr(req.body.otp, 10);
  const [ordSnap, secSnap] = await Promise.all([
    db.collection('orders').doc(id).get(),
    db.collection('orderSecrets').doc(id).get(),
  ]);
  if (!ordSnap.exists || !secSnap.exists) return res.status(404).json({ error: 'Order not found.' });
  const order = ordSnap.data();
  if (order.riderId !== req.authUser.uid) return res.status(403).json({ error: 'Not assigned to this order.' });
  if (otp !== secSnap.data().pickupOtp) {
    return res.status(400).json({ error: 'Invalid Pickup OTP. Check the code with vendor staff.' });
  }

  const ts = nowIso();
  await ordSnap.ref.update({
    status: 'picked_up',
    statusHistory: FieldValue.arrayUnion({ status: 'picked_up', at: ts, byRole: 'delivery_partner', note: 'Pickup OTP verified' }),
    updatedAt: ts,
  });
  await notifyUser({
    collegeId: order.collegeId,
    recipientId: order.customerId,
    orderId: id,
    title: `Order ${order.orderNumber} Picked Up!`,
    body: `${order.riderName} collected your order and is on the way.`,
  });
  res.json({ ok: true, status: 'picked_up' });
});

app.post('/api/rider/orders/:id/out-for-delivery', requireAuth, async (req, res) => {
  const id = safeStr(req.params.id, 64);
  const ordSnap = await db.collection('orders').doc(id).get();
  if (!ordSnap.exists) return res.status(404).json({ error: 'Order not found.' });
  const order = ordSnap.data();
  if (order.riderId !== req.authUser.uid) return res.status(403).json({ error: 'Not assigned to this order.' });
  const ts = nowIso();
  await ordSnap.ref.update({
    status: 'out_for_delivery',
    statusHistory: FieldValue.arrayUnion({ status: 'out_for_delivery', at: ts, byRole: 'delivery_partner', note: 'En route to drop point' }),
    updatedAt: ts,
  });
  res.json({ ok: true, status: 'out_for_delivery' });
});

app.put('/api/rider/home-zone', requireAuth, async (req, res) => {
  const uid = req.authUser.uid;
  const homeZone = safeStr(req.body.homeZone, 80);
  if (!homeZone) return res.status(400).json({ error: 'Select a valid home zone.' });
  const rRef = db.collection('riders').doc(uid);
  const rSnap = await rRef.get();
  if (!rSnap.exists) return res.status(404).json({ error: 'Delivery partner profile not found.' });
  await rRef.update({ homeZone, currentZone: homeZone, updatedAt: nowIso() });
  res.json({ ok: true, homeZone });
});

app.put('/api/rider/location', requireAuth, async (req, res) => {
  const uid = req.authUser.uid;
  const lat = Number(req.body.lat);
  const lng = Number(req.body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({ error: 'Valid GPS coordinates (lat, lng) required.' });
  }
  const rRef = db.collection('riders').doc(uid);
  const rSnap = await rRef.get();
  if (!rSnap.exists) return res.status(404).json({ error: 'Delivery partner profile not found.' });
  const loc = {
    lat: Math.round(lat * 1e6) / 1e6,
    lng: Math.round(lng * 1e6) / 1e6,
    accuracy: safeNum(req.body.accuracy, 0, 5000, 0),
    heading: safeNum(req.body.heading, 0, 360, 0),
    updatedAt: nowIso(),
  };
  await rRef.update({ liveLocation: loc, lastHeartbeatAt: loc.updatedAt, updatedAt: loc.updatedAt });
  const ordSnap = await db.collection('orders').where('riderId', '==', uid).get();
  const activeDocs = ordSnap.docs.filter((d) =>
    ['rider_assigned', 'picked_up', 'out_for_delivery', 'accepted', 'preparing', 'ready_for_pickup'].includes(d.data().status)
  );
  if (activeDocs.length > 0) {
    const batch = db.batch();
    for (const d of activeDocs) {
      batch.update(d.ref, { riderLocation: loc, updatedAt: loc.updatedAt });
    }
    await batch.commit();
  }
  res.json({ ok: true, liveLocation: loc, updatedOrders: activeDocs.length });
});

app.post('/api/rider/orders/:id/deliver', requireAuth, async (req, res) => {
  const id = safeStr(req.params.id, 64);
  const otp = safeStr(req.body.otp, 10);
  const [ordRef, secRef] = [db.collection('orders').doc(id), db.collection('orderSecrets').doc(id)];
  const [ordSnapPre, secSnapPre] = await Promise.all([ordRef.get(), secRef.get()]);
  if (!ordSnapPre.exists || !secSnapPre.exists) return res.status(404).json({ error: 'Order not found.' });
  const preOrder = ordSnapPre.data();
  if (preOrder.riderId !== req.authUser.uid) return res.status(403).json({ error: 'Not assigned to this order.' });
  if (preOrder.status === 'delivered') return res.json({ ok: true, alreadyDelivered: true, moneySplit: preOrder.moneySplit });
  if (otp !== secSnapPre.data().deliveryOtp) {
    return res.status(400).json({ error: 'Invalid Delivery OTP. Ask the customer for their 4-digit code.' });
  }

  const config = await getMoneySplitConfig();
  const cSnap = await db.collection('colleges').doc(preOrder.collegeId).get();
  const effectiveConfig = cSnap.exists && cSnap.data().deliveryFeeSlabs
    ? { ...config, deliveryFeeSlabs: cSnap.data().deliveryFeeSlabs }
    : config;
  const ts = nowIso();
  const istDay = getIstDateKey(ts);
  const statsRef = db.collection('vendorDailyStats').doc(`${preOrder.vendorId}_${istDay}`);
  const riderRef = db.collection('riders').doc(req.authUser.uid);

  let finalSplit;
  let order;
  let alreadyDone = false;

  // Atomic transaction guarantees two orders delivered simultaneously can NEVER both claim the 10th reward!
  await db.runTransaction(async (tx) => {
    const [freshOrdSnap, statsSnap] = await Promise.all([tx.get(ordRef), tx.get(statsRef)]);
    if (!freshOrdSnap.exists) throw new Error('Order not found.');
    order = freshOrdSnap.data();
    if (order.status === 'delivered') {
      alreadyDone = true;
      finalSplit = order.moneySplit;
      return;
    }
    if (['cancelled', 'rejected'].includes(order.status)) {
      throw new Error('Cannot deliver a cancelled or rejected order.');
    }

    const prevCount = statsSnap.exists ? Number(statsSnap.data().deliveredCount || 0) : 0;
    const nextCount = prevCount + 1;
    const foodAmount = Number(order.foodAmount ?? Math.max(0, Number(order.subtotal || 0) - Number(order.discountAmount || 0)));
    const distanceMeters = Number(order.distanceMeters || 250);

    finalSplit = calculateMoneySplit({
      foodAmount,
      distanceMeters,
      deliveredOrderRankForDay: nextCount,
      status: 'delivered',
      config: effectiveConfig,
      istDay,
    });

    const prevRewards = statsSnap.exists ? Number(statsSnap.data().vendorRewardsINR || 0) : 0;
    const prevFoodGmv = statsSnap.exists ? Number(statsSnap.data().foodGmvINR || 0) : 0;

    tx.set(statsRef, {
      vendorId: order.vendorId,
      collegeId: order.collegeId,
      istDay,
      deliveredCount: nextCount,
      vendorRewardsINR: Math.round((prevRewards + finalSplit.vendorReward) * 100) / 100,
      foodGmvINR: Math.round((prevFoodGmv + foodAmount) * 100) / 100,
      updatedAt: ts,
    }, { merge: true });

    tx.update(ordRef, {
      status: 'delivered',
      deliveredAt: ts,
      istDay,
      moneySplit: finalSplit,
      commissionRatePct: finalSplit.platformPct,
      commissionAmount: finalSplit.platformCutGross,
      collegeCutAmount: finalSplit.collegeCut,
      vendorRewardAmount: finalSplit.vendorReward,
      vendorNetAmount: finalSplit.vendorPayout,
      riderFeeAmount: finalSplit.riderPayout,
      platformRevenueAmount: Math.round((finalSplit.platformNet + Number(order.serviceFee || 0)) * 100) / 100,
      statusHistory: FieldValue.arrayUnion({
        status: 'delivered',
        at: ts,
        byRole: 'delivery_partner',
        note: finalSplit.vendorRewardApplied
          ? `Delivery OTP verified · #${nextCount} order today (+₹${finalSplit.vendorReward} vendor reward)`
          : `Delivery OTP verified · #${nextCount} order today`,
      }),
      updatedAt: ts,
    });

    tx.update(riderRef, {
      activeOrderCount: FieldValue.increment(-1),
      completedDeliveries: FieldValue.increment(1),
      todayEarnings: FieldValue.increment(finalSplit.riderPayout),
      weeklyEarnings: FieldValue.increment(finalSplit.riderPayout),
      monthlyEarnings: FieldValue.increment(finalSplit.riderPayout),
      pendingPayout: FieldValue.increment(finalSplit.riderPayout),
      totalEarnings: FieldValue.increment(finalSplit.riderPayout),
      updatedAt: ts,
    });
  });

  if (alreadyDone) {
    return res.json({ ok: true, alreadyDelivered: true, moneySplit: finalSplit });
  }

  // Immutable financial ledger entries
  await Promise.all([
    recordLedger({
      collegeId: order.collegeId,
      orderId: id,
      partyId: req.authUser.uid,
      partyType: 'rider',
      entryType: 'rider_earning',
      amount: finalSplit.riderPayout,
      note: `Completed ${order.orderNumber} (${finalSplit.distanceMeters}m slab)`,
    }),
    recordLedger({
      collegeId: order.collegeId,
      orderId: id,
      partyId: order.vendorOwnerId,
      partyType: 'vendor',
      entryType: 'vendor_earning',
      amount: finalSplit.vendorPayout,
      note: `Order #${finalSplit.vendorDailyDeliveredCount} on ${istDay}: food ₹${finalSplit.foodAmount} - ₹${finalSplit.collegeCut} college - ${finalSplit.platformPct}% platform${finalSplit.vendorReward > 0 ? ` + ₹${finalSplit.vendorReward} reward` : ''}`,
    }),
    recordLedger({
      collegeId: order.collegeId,
      orderId: id,
      partyId: order.collegeId,
      partyType: 'college',
      entryType: 'college_fixed_cut',
      amount: finalSplit.collegeCut,
      note: `Fixed ₹${finalSplit.collegeCut} college share on ${order.orderNumber}`,
    }),
    recordLedger({
      collegeId: order.collegeId,
      orderId: id,
      partyId: 'platform',
      partyType: 'platform',
      entryType: 'platform_commission_net',
      amount: finalSplit.platformNet,
      note: `${finalSplit.platformPct}% gross (₹${finalSplit.platformCutGross})${finalSplit.vendorReward > 0 ? ` minus ₹${finalSplit.vendorReward} milestone reward` : ''} on ${order.orderNumber}`,
    }),
    notifyUser({
      collegeId: order.collegeId,
      recipientId: order.customerId,
      orderId: id,
      title: `Delivered! Enjoy your order`,
      body: `Order ${order.orderNumber} was handed over safely.`,
    }),
    notifyUser({
      collegeId: order.collegeId,
      recipientId: order.vendorOwnerId,
      role: 'vendor',
      orderId: id,
      title: finalSplit.vendorRewardApplied
        ? `Order ${order.orderNumber} Completed (+₹${finalSplit.vendorReward} Reward!)`
        : `Order ${order.orderNumber} Completed`,
      body: `₹${finalSplit.vendorPayout} net credited (#${finalSplit.vendorDailyDeliveredCount} delivered today in IST).`,
    }),
    writeAudit({
      collegeId: order.collegeId,
      actor: { uid: req.authUser.uid, email: req.authUser.email, role: 'delivery_partner' },
      action: 'ORDER_DELIVERED',
      resourceType: 'order',
      resourceId: id,
      details: `Delivered ${order.orderNumber} | Split: vendor ₹${finalSplit.vendorPayout}, rider ₹${finalSplit.riderPayout}, college ₹${finalSplit.collegeCut}, platform net ₹${finalSplit.platformNet}${finalSplit.vendorRewardApplied ? ` (REWARD #${finalSplit.vendorDailyDeliveredCount})` : ''}`,
    }),
  ]);

  res.json({ ok: true, status: 'delivered', earned: finalSplit.riderPayout, moneySplit: finalSplit });
});

app.post('/api/payouts/request', requireAuth, requireOtpVerified, async (req, res) => {
  const uid = req.authUser.uid;
  const amount = Math.round(safeNum(req.body.amount, 10, 500_000, 0));
  const partyType = req.body.partyType === 'vendor' ? 'vendor' : 'rider';
  const method = safeStr(req.body.method || 'UPI Transfer', 60);
  if (amount <= 0) return res.status(400).json({ error: 'Enter a valid payout amount.' });

  const id = genId('pay');
  const doc = {
    id,
    collegeId: req.profile?.collegeId || 'parul-university',
    partyId: uid,
    partyType,
    partyName: req.profile?.displayName || req.authUser.name || 'Partner',
    amount,
    method,
    status: 'requested',
    referenceId: '',
    requestedAt: nowIso(),
    processedAt: '',
    processedBy: '',
  };
  await db.collection('payouts').doc(id).set(doc);
  res.status(201).json({ payout: doc, note: 'Payout requested. Admin must confirm transfer before completion.' });
});

// ==========================================
// NOTIFICATIONS & SUPPORT / SAFETY TICKETS
// ==========================================
app.get('/api/notifications', requireAuth, async (req, res) => {
  const snap = await db.collection('notifications').where('recipientId', '==', req.authUser.uid).get();
  const list = snap.docs
    .map((d) => d.data())
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    .slice(0, 50);
  res.json({ notifications: list });
});

app.post('/api/notifications/read-all', requireAuth, async (req, res) => {
  const snap = await db
    .collection('notifications')
    .where('recipientId', '==', req.authUser.uid)
    .where('isRead', '==', false)
    .get();
  const batch = db.batch();
  for (const d of snap.docs) batch.update(d.ref, { isRead: true });
  await batch.commit();
  res.json({ ok: true, count: snap.size });
});

const VALID_TICKET_CATEGORIES = [
  'late_delivery',
  'wrong_item',
  'food_quality',
  'rider_behavior',
  'customer_unavailable',
  'vendor_delay',
  'payout_issue',
  'order_issue',
  'safety_sos',
  'refund',
  'payment',
  'onboarding',
  'technical',
  'other',
];

app.post('/api/tickets', requireAuth, async (req, res) => {
  const category = VALID_TICKET_CATEGORIES.includes(req.body.category)
    ? req.body.category
    : 'other';
  const id = genId('tkt');
  const ts = nowIso();
  const collegeId = req.profile?.collegeId || safeStr(req.body.collegeId || 'platform', 64);
  const subject = safeStr(
    req.body.subject || (category === 'safety_sos' ? 'Emergency SOS Alert' : 'Support Complaint'),
    140
  );
  const description = safeStr(req.body.description, 1000);
  if (!description && category !== 'safety_sos') {
    return res.status(400).json({ error: 'Please describe your complaint.' });
  }
  const ticket = {
    id,
    collegeId,
    ownerId: req.authUser.uid,
    ownerRole: req.profile?.role || 'user',
    ownerName: req.profile?.displayName || req.authUser.name || req.authUser.email,
    orderId: safeStr(req.body.orderId, 64),
    orderNumber: safeStr(req.body.orderNumber, 40),
    againstRole: ['customer', 'delivery_partner', 'vendor', 'platform', ''].includes(String(req.body.againstRole || ''))
      ? String(req.body.againstRole || '')
      : '',
    category,
    priority: category === 'safety_sos'
      ? 'critical'
      : ['normal', 'high', 'critical'].includes(req.body.priority)
      ? req.body.priority
      : 'normal',
    subject,
    description,
    status: 'open',
    resolution: '',
    createdAt: ts,
    updatedAt: ts,
  };
  await db.collection('supportTickets').doc(id).set(ticket);

  // Notify verified college admins (and super admins) about new complaints / SOS alerts
  try {
    const adminSnap = await db.collection('userProfiles').where('role', 'in', ['college_admin', 'super_admin']).get();
    const recipients = adminSnap.docs
      .map((d) => d.data())
      .filter((u) => u.role === 'super_admin' || u.collegeId === collegeId)
      .slice(0, 5);
    await Promise.all(
      recipients.map((admin) =>
        notifyUser({
          collegeId,
          recipientId: admin.uid,
          role: admin.role,
          orderId: ticket.orderId || undefined,
          title:
            category === 'safety_sos'
              ? `URGENT SOS · ${ticket.ownerName}`
              : `New Complaint (${ticket.ownerRole.replace(/_/g, ' ')})`,
          body: `${ticket.subject}${ticket.orderNumber ? ` · Order #${ticket.orderNumber}` : ''}`,
          type: category === 'safety_sos' ? 'sos' : 'complaint',
        })
      )
    );
  } catch (err) {
    console.warn('Admin complaint notification failed:', err.message);
  }

  res.status(201).json({ ticket });
});

app.get('/api/tickets', requireAuth, async (req, res) => {
  let snap;
  if (isSuperAdmin(req.profile) && req.query.scope === 'admin') {
    snap = await db.collection('supportTickets').get();
  } else if (req.profile?.role === 'college_admin' && req.profile.verificationStatus === 'verified' && req.query.scope === 'admin') {
    snap = await db.collection('supportTickets').where('collegeId', '==', req.profile.collegeId).get();
  } else {
    snap = await db.collection('supportTickets').where('ownerId', '==', req.authUser.uid).get();
  }
  const roleFilter = safeStr(req.query.role, 30);
  const catFilter = safeStr(req.query.category, 40);
  const tickets = snap.docs
    .map((d) => d.data())
    .filter((t) => (!roleFilter || roleFilter === 'all' ? true : roleFilter === 'customer' ? ['student', 'faculty', 'user'].includes(t.ownerRole) : t.ownerRole === roleFilter))
    .filter((t) => (!catFilter || catFilter === 'all' ? true : t.category === catFilter))
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
    .slice(0, 80);
  res.json({ tickets });
});

// ==========================================
// ADMIN PORTAL (SUPER ADMIN + COLLEGE ADMIN)
// ==========================================
app.get('/api/admin/overview', requireAuth, async (req, res) => {
  const superMode = isSuperAdmin(req.profile);
  const collegeAdmin = req.profile?.role === 'college_admin' && req.profile?.verificationStatus === 'verified';
  if (!superMode && !collegeAdmin) {
    return res.status(403).json({ error: 'Administrator access required.', code: 'FORBIDDEN' });
  }

  const filterCollegeId = superMode
    ? safeStr(req.query.collegeId, 64)
    : req.profile.collegeId;

  const [colSnap, userSnap, vendSnap, ridSnap, ordSnap, paySnap, tktSnap, locSnap, cpnSnap, audSnap] = await Promise.all([
    db.collection('colleges').get(),
    filterCollegeId ? db.collection('userProfiles').where('collegeId', '==', filterCollegeId).get() : db.collection('userProfiles').get(),
    filterCollegeId ? db.collection('vendors').where('collegeId', '==', filterCollegeId).get() : db.collection('vendors').get(),
    filterCollegeId ? db.collection('riders').where('collegeId', '==', filterCollegeId).get() : db.collection('riders').get(),
    filterCollegeId ? db.collection('orders').where('collegeId', '==', filterCollegeId).get() : db.collection('orders').get(),
    filterCollegeId ? db.collection('payouts').where('collegeId', '==', filterCollegeId).get() : db.collection('payouts').get(),
    filterCollegeId ? db.collection('supportTickets').where('collegeId', '==', filterCollegeId).get() : db.collection('supportTickets').get(),
    filterCollegeId ? db.collection('campusLocations').where('collegeId', '==', filterCollegeId).get() : db.collection('campusLocations').get(),
    filterCollegeId ? db.collection('coupons').where('collegeId', '==', filterCollegeId).get() : db.collection('coupons').get(),
    filterCollegeId ? db.collection('auditLogs').where('collegeId', '==', filterCollegeId).get() : db.collection('auditLogs').get(),
  ]);

  const colleges = colSnap.docs.map((d) => d.data()).filter((c) => superMode || c.id === req.profile.collegeId);
  const orders = ordSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  const deliveredOrders = orders.filter((o) => o.status === 'delivered');
  const gmv = orders.filter((o) => !['cancelled', 'rejected'].includes(o.status)).reduce((s, o) => s + Number(o.totalAmount || 0), 0);
  const platformRevenue = deliveredOrders.reduce((s, o) => s + Number(o.moneySplit?.platformNet ?? o.platformRevenueAmount ?? 0), 0);
  const collegeCutTotal = deliveredOrders.reduce((s, o) => s + Number(o.moneySplit?.collegeCut ?? o.collegeCutAmount ?? 0), 0);
  const vendorRewardsTotal = deliveredOrders.reduce((s, o) => s + Number(o.moneySplit?.vendorReward ?? o.vendorRewardAmount ?? 0), 0);
  const riderPayoutsTotal = deliveredOrders.reduce((s, o) => s + Number(o.moneySplit?.riderPayout ?? o.riderFeeAmount ?? 0), 0);
  const vendorPayoutsTotal = deliveredOrders.reduce((s, o) => s + Number(o.moneySplit?.vendorPayout ?? o.vendorNetAmount ?? 0), 0);
  const moneySplitConfig = await getMoneySplitConfig();
  const istDay = getIstDateKey();

  res.json({
    scope: superMode ? 'super_admin' : 'college_admin',
    activeCollegeId: filterCollegeId || 'all',
    istDay,
    moneySplitConfig,
    metrics: {
      collegesCount: colleges.length,
      totalUsers: userSnap.size,
      pendingUsers: userSnap.docs.filter((d) => d.data().verificationStatus === 'pending').length,
      vendorsCount: vendSnap.size,
      pendingVendors: vendSnap.docs.filter((d) => d.data().verificationStatus === 'pending').length,
      ridersCount: ridSnap.size,
      onlineRiders: ridSnap.docs.filter((d) => d.data().isOnline && !d.data().isPaused).length,
      ordersCount: orders.length,
      activeOrders: orders.filter((o) => !['delivered', 'cancelled', 'rejected'].includes(o.status)).length,
      deliveredCount: deliveredOrders.length,
      gmv: Math.round(gmv * 100) / 100,
      platformRevenue: Math.round(platformRevenue * 100) / 100,
      collegeCutTotal: Math.round(collegeCutTotal * 100) / 100,
      vendorRewardsTotal: Math.round(vendorRewardsTotal * 100) / 100,
      riderPayoutsTotal: Math.round(riderPayoutsTotal * 100) / 100,
      vendorPayoutsTotal: Math.round(vendorPayoutsTotal * 100) / 100,
      openTickets: tktSnap.docs.filter((d) => d.data().status !== 'resolved').length,
      pendingPayouts: paySnap.docs.filter((d) => d.data().status === 'requested').length,
    },
    colleges,
    users: userSnap.docs.map((d) => d.data()).slice(0, 100),
    vendors: vendSnap.docs.map((d) => d.data()),
    riders: ridSnap.docs.map((d) => d.data()),
    orders: orders.slice(0, 80),
    payouts: paySnap.docs.map((d) => d.data()).sort((a, b) => (b.requestedAt || '').localeCompare(a.requestedAt || '')),
    tickets: tktSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
    locations: locSnap.docs.map((d) => d.data()),
    coupons: cpnSnap.docs.map((d) => d.data()),
    auditLogs: audSnap.docs.map((d) => d.data()).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, 80),
  });
});

app.post('/api/admin/colleges', requireAuth, async (req, res) => {
  if (!isSuperAdmin(req.profile)) {
    return res.status(403).json({ error: 'Only Super Admin can register new college tenants.' });
  }
  const name = safeStr(req.body.name, 140);
  if (!name) return res.status(400).json({ error: 'College name is required.' });
  const slug = sanitizeSlug(req.body.slug || name);
  if (!slug) return res.status(400).json({ error: 'Invalid college slug.' });
  const exists = await db.collection('colleges').doc(slug).get();
  if (exists.exists) return res.status(409).json({ error: `College "${slug}" already exists.` });

  const ts = nowIso();
  const college = {
    id: slug,
    name,
    shortName: safeStr(req.body.shortName || name.slice(0, 20), 40),
    slug,
    city: safeStr(req.body.city, 80),
    state: safeStr(req.body.state, 80),
    logoUrl: safeStr(req.body.logoUrl, 500),
    bannerUrl: safeStr(req.body.bannerUrl, 500) || '/images/hero-cafe.jpg',
    brandPrimary: safeStr(req.body.brandPrimary || '#FF5B22', 20),
    brandSecondary: safeStr(req.body.brandSecondary || '#0F172A', 20),
    idFormatRegex: safeStr(req.body.idFormatRegex || '^[A-Z0-9-]{5,18}$', 120),
    idExample: safeStr(req.body.idExample || 'STU2026001', 60),
    facultyIdFormatRegex: safeStr(req.body.facultyIdFormatRegex || '^[A-Z0-9-]{4,18}$', 120),
    facultyIdExample: safeStr(req.body.facultyIdExample || 'FAC1001', 60),
    emailDomains: String(req.body.emailDomains || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    status: 'active',
    operatingHours: safeStr(req.body.operatingHours || '8:00 AM – 10:30 PM', 80),
    codEnabled: safeBool(req.body.codEnabled, true),
    deliveryFeeBase: safeNum(req.body.deliveryFeeBase, 0, 200, 20),
    deliveryFeePerKm: safeNum(req.body.deliveryFeePerKm, 0, 50, 7),
    serviceFeeFlat: safeNum(req.body.serviceFeeFlat, 0, 50, 5),
    commissionRatePct: safeNum(req.body.commissionRatePct, 0, 40, 12),
    subscriptionPlan: ['starter', 'growth', 'enterprise'].includes(req.body.subscriptionPlan)
      ? req.body.subscriptionPlan
      : 'starter',
    studentDiscountPct: safeNum(req.body.studentDiscountPct, 0, 50, 5),
    facultyDiscountPct: safeNum(req.body.facultyDiscountPct, 0, 50, 5),
    facultyFreeDelivery: safeBool(req.body.facultyFreeDelivery, false),
    deliveryZones: String(req.body.deliveryZones || 'Main Campus, Hostel Block A, Academic Block')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    adminEmails: [...SUPER_ADMIN_EMAILS],
    createdAt: ts,
    updatedAt: ts,
  };
  await db.collection('colleges').doc(slug).set(college);
  await writeAudit({
    collegeId: slug,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: 'super_admin' },
    action: 'COLLEGE_REGISTERED',
    resourceType: 'college',
    resourceId: slug,
    details: `${name} (${college.city}, ${college.state}) · ${college.subscriptionPlan}`,
  });
  res.status(201).json({ college });
});

app.put('/api/admin/colleges/:id', requireAuth, async (req, res) => {
  const cid = safeStr(req.params.id, 64);
  if (!isCollegeAdminOf(req.profile, cid)) {
    return res.status(403).json({ error: 'Not authorized to modify this college.' });
  }
  const ref = db.collection('colleges').doc(cid);
  const snap = await ref.get();
  if (!snap.exists) return res.status(404).json({ error: 'College not found.' });
  const c = snap.data();

  const updates = {
    name: safeStr(req.body.name ?? c.name, 140),
    shortName: safeStr(req.body.shortName ?? c.shortName, 40),
    brandPrimary: safeStr(req.body.brandPrimary ?? c.brandPrimary, 20),
    operatingHours: safeStr(req.body.operatingHours ?? c.operatingHours, 80),
    codEnabled: safeBool(req.body.codEnabled, c.codEnabled),
    deliveryFeeBase: safeNum(req.body.deliveryFeeBase ?? c.deliveryFeeBase, 0, 200, c.deliveryFeeBase),
    serviceFeeFlat: safeNum(req.body.serviceFeeFlat ?? c.serviceFeeFlat, 0, 50, c.serviceFeeFlat),
    studentDiscountPct: safeNum(req.body.studentDiscountPct ?? c.studentDiscountPct, 0, 50, c.studentDiscountPct),
    facultyDiscountPct: safeNum(req.body.facultyDiscountPct ?? c.facultyDiscountPct, 0, 50, c.facultyDiscountPct),
    facultyFreeDelivery: safeBool(req.body.facultyFreeDelivery, c.facultyFreeDelivery),
    updatedAt: nowIso(),
  };
  if (isSuperAdmin(req.profile)) {
    if (['active', 'pending', 'suspended'].includes(req.body.status)) updates.status = req.body.status;
    if (['starter', 'growth', 'enterprise'].includes(req.body.subscriptionPlan)) updates.subscriptionPlan = req.body.subscriptionPlan;
    if (req.body.commissionRatePct !== undefined) updates.commissionRatePct = safeNum(req.body.commissionRatePct, 0, 40, c.commissionRatePct);
  }
  await ref.update(updates);
  await writeAudit({
    collegeId: cid,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile.role },
    action: 'COLLEGE_UPDATED',
    resourceType: 'college',
    resourceId: cid,
    details: Object.keys(updates).join(', '),
  });
  res.json({ college: { ...c, ...updates } });
});

app.post('/api/admin/colleges/:id/admins', requireAuth, async (req, res) => {
  if (!isSuperAdmin(req.profile)) {
    return res.status(403).json({ error: 'Only Super Admin can assign College Admin emails.' });
  }
  const cid = safeStr(req.params.id, 64);
  const email = safeStr(req.body.email, 160).toLowerCase();
  const action = req.body.action === 'remove' ? 'remove' : 'add';
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  const ref = db.collection('colleges').doc(cid);
  const snap = await ref.get();
  if (!snap.exists) return res.status(404).json({ error: 'College not found.' });
  const current = new Set(Array.isArray(snap.data().adminEmails) ? snap.data().adminEmails : []);
  if (action === 'add') current.add(email);
  else if (!isConfiguredSuperAdminEmail(email)) current.delete(email);
  const adminEmails = [...current];
  await ref.update({ adminEmails, updatedAt: nowIso() });
  await writeAudit({
    collegeId: cid,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: 'super_admin' },
    action: action === 'add' ? 'COLLEGE_ADMIN_ADDED' : 'COLLEGE_ADMIN_REMOVED',
    resourceType: 'college',
    resourceId: cid,
    details: `${email} (${action})`,
  });
  res.json({ adminEmails });
});

app.post('/api/admin/users/:uid/verify', requireAuth, async (req, res) => {
  const targetUid = safeStr(req.params.uid, 128);
  const nextStatus = safeStr(req.body.status, 24);
  if (!['verified', 'rejected', 'suspended', 'pending'].includes(nextStatus)) {
    return res.status(400).json({ error: 'Invalid verification status.' });
  }
  const uRef = db.collection('userProfiles').doc(targetUid);
  const uSnap = await uRef.get();
  if (!uSnap.exists) return res.status(404).json({ error: 'User not found.' });
  const target = uSnap.data();
  if (!isCollegeAdminOf(req.profile, target.collegeId)) {
    return res.status(403).json({ error: 'Cross-college verification denied.', code: 'TENANT_VIOLATION' });
  }
  if (isConfiguredSuperAdminEmail(target.email) && (nextStatus !== 'verified' || (req.body.role && req.body.role !== 'super_admin'))) {
    return res.status(403).json({ error: 'Cannot suspend, reject, or demote a configured Super Admin account.' });
  }
  const updates = {
    verificationStatus: nextStatus,
    rejectionReason: safeStr(req.body.reason, 240),
    updatedAt: nowIso(),
  };
  if (isSuperAdmin(req.profile) && ['student', 'faculty', 'delivery_partner', 'vendor', 'college_admin'].includes(req.body.role)) {
    updates.role = req.body.role;
  }
  await uRef.update(updates);
  if (target.role === 'delivery_partner' || updates.role === 'delivery_partner') {
    const rRef = db.collection('riders').doc(targetUid);
    if ((await rRef.get()).exists) {
      await rRef.update({ verificationStatus: nextStatus, updatedAt: nowIso() });
    }
  }
  await notifyUser({
    collegeId: target.collegeId,
    recipientId: targetUid,
    role: target.role,
    title: `Account ${nextStatus === 'verified' ? 'Verified!' : nextStatus.toUpperCase()}`,
    body: nextStatus === 'verified' ? 'You now have full verified campus access.' : (updates.rejectionReason || `Status changed to ${nextStatus}.`),
    type: 'verification',
  });
  await writeAudit({
    collegeId: target.collegeId,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile.role },
    action: 'USER_VERIFICATION_UPDATED',
    resourceType: 'userProfile',
    resourceId: targetUid,
    details: `${target.collegeIdNumber} -> ${nextStatus}`,
  });
  res.json({ ok: true });
});

app.post('/api/admin/vendors/:id/verify', requireAuth, async (req, res) => {
  const vid = safeStr(req.params.id, 64);
  const nextStatus = safeStr(req.body.status, 24);
  if (!['approved', 'rejected', 'suspended', 'pending'].includes(nextStatus)) {
    return res.status(400).json({ error: 'Invalid vendor status.' });
  }
  const vRef = db.collection('vendors').doc(vid);
  const vSnap = await vRef.get();
  if (!vSnap.exists) return res.status(404).json({ error: 'Vendor not found.' });
  const v = vSnap.data();
  if (!isCollegeAdminOf(req.profile, v.collegeId)) {
    return res.status(403).json({ error: 'Cross-college vendor action denied.', code: 'TENANT_VIOLATION' });
  }
  await vRef.update({ verificationStatus: nextStatus, updatedAt: nowIso() });
  await notifyUser({
    collegeId: v.collegeId,
    recipientId: v.ownerId,
    role: 'vendor',
    title: `Store ${nextStatus.toUpperCase()}`,
    body: `${v.name} status is now ${nextStatus}.`,
    type: 'verification',
  });
  await writeAudit({
    collegeId: v.collegeId,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile.role },
    action: 'VENDOR_VERIFICATION_UPDATED',
    resourceType: 'vendor',
    resourceId: vid,
    details: `${v.name} -> ${nextStatus}`,
  });
  res.json({ ok: true });
});

app.post('/api/admin/locations', requireAuth, async (req, res) => {
  const collegeId = isSuperAdmin(req.profile) ? safeStr(req.body.collegeId, 64) : req.profile?.collegeId;
  if (!isCollegeAdminOf(req.profile, collegeId)) return res.status(403).json({ error: 'Admin access required.' });
  const id = genId('loc');
  const doc = {
    id,
    collegeId,
    type: ['hostel', 'academic_building', 'department', 'pickup_point'].includes(req.body.type) ? req.body.type : 'hostel',
    name: safeStr(req.body.name, 120),
    blocks: String(req.body.blocks || 'Block A').split(',').map((s) => s.trim()).filter(Boolean),
    floors: String(req.body.floors || 'Ground, 1st, 2nd').split(',').map((s) => s.trim()).filter(Boolean),
    zone: safeStr(req.body.zone || 'Central Campus', 60),
    isActive: true,
  };
  await db.collection('campusLocations').doc(id).set(doc);
  res.status(201).json({ location: doc });
});

// Drop real GPS pin on any delivery point, food court, or gate
app.put('/api/admin/locations/:id/pin', requireAuth, async (req, res) => {
  const locId = safeStr(req.params.id, 64);
  const lRef = db.collection('campusLocations').doc(locId);
  const lSnap = await lRef.get();
  if (!lSnap.exists) return res.status(404).json({ error: 'Campus location not found.' });
  const loc = lSnap.data();
  if (!isCollegeAdminOf(req.profile, loc.collegeId)) {
    return res.status(403).json({ error: 'Cross-college GPS pin update denied.' });
  }
  const lat = Number(req.body.lat);
  const lng = Number(req.body.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
    return res.status(400).json({ error: 'Enter valid latitude (-90..90) and longitude (-180..180).' });
  }
  const updates = {
    lat: Math.round(lat * 1e7) / 1e7,
    lng: Math.round(lng * 1e7) / 1e7,
    verificationStatus: ['verified', 'pending_verification', 'needs_review'].includes(req.body.verificationStatus)
      ? req.body.verificationStatus
      : 'verified',
    coordinateSource: safeStr(req.body.coordinateSource || 'admin_verified', 60),
    isEstimated: false,
    gpsPinnedAt: nowIso(),
    gpsPinnedBy: req.authUser.email,
    updatedAt: nowIso(),
  };
  if (req.body.entranceLat !== undefined && req.body.entranceLng !== undefined) {
    const eLat = Number(req.body.entranceLat);
    const eLng = Number(req.body.entranceLng);
    if (Number.isFinite(eLat) && Number.isFinite(eLng) && eLat >= -90 && eLat <= 90 && eLng >= -180 && eLng <= 180) {
      updates.entranceLat = Math.round(eLat * 1e7) / 1e7;
      updates.entranceLng = Math.round(eLng * 1e7) / 1e7;
    }
  }
  if (req.body.deliveryPoint !== undefined) {
    updates.deliveryPoint = safeStr(req.body.deliveryPoint, 120);
  }
  await lRef.update(updates);
  await writeAudit({
    collegeId: loc.collegeId,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile?.role || 'admin' },
    action: 'LOCATION_GPS_PINNED',
    resourceType: 'campusLocation',
    resourceId: locId,
    details: `Pinned ${loc.name} to (${updates.lat}, ${updates.lng}) [${updates.coordinateSource}]`,
  });
  res.json({ ok: true, location: { ...loc, ...updates } });
});

app.get('/api/campus-map/:collegeId/roads', async (req, res) => {
  const collegeId = safeStr(req.params.collegeId, 64);
  const key = `roads:${collegeId}`;
  let roads = cacheGet(key);
  if (!roads) {
    const snap = await db.collection('campusRoads').where('collegeId', '==', collegeId).get();
    roads = snap.docs.map((d) => d.data());
    cacheSet(key, roads, 60_000);
  }
  res.json({ roads });
});

app.post('/api/admin/roads', requireAuth, async (req, res) => {
  const collegeId = isSuperAdmin(req.profile) ? safeStr(req.body.collegeId, 64) : req.profile?.collegeId;
  if (!isCollegeAdminOf(req.profile, collegeId)) {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  const coords = Array.isArray(req.body.coordinates)
    ? req.body.coordinates
        .filter((c) => Number.isFinite(Number(c?.lat)) && Number.isFinite(Number(c?.lng)))
        .map((c) => ({ lat: Math.round(Number(c.lat) * 1e7) / 1e7, lng: Math.round(Number(c.lng) * 1e7) / 1e7 }))
    : [];
  if (coords.length < 2) {
    return res.status(400).json({ error: 'Provide at least 2 valid coordinate points for a campus road segment.' });
  }
  const id = genId('rd');
  const road = {
    id,
    collegeId,
    name: safeStr(req.body.name || 'Campus Path', 100),
    roadType: ['pedestrian', 'internal_road', 'main_road_crossing', 'bicycle'].includes(req.body.roadType)
      ? req.body.roadType
      : 'pedestrian',
    accessStatus: ['open', 'restricted', 'closed'].includes(req.body.accessStatus) ? req.body.accessStatus : 'open',
    coordinates: coords,
    createdAt: nowIso(),
    createdBy: req.authUser.email,
  };
  await db.collection('campusRoads').doc(id).set(road);
  cacheDelPrefix(`roads:${collegeId}`);
  res.status(201).json({ road });
});

// Recalculate real walking distances from GPS-pinned food courts F1-F8 to every pinned delivery point
app.post('/api/admin/locations/recalculate-distances', requireAuth, async (req, res) => {
  const collegeId = isSuperAdmin(req.profile) ? safeStr(req.body.collegeId || 'parul-university', 64) : req.profile?.collegeId;
  if (!isCollegeAdminOf(req.profile, collegeId)) {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  const cfg = await getMoneySplitConfig();
  const snap = await db.collection('campusLocations').where('collegeId', '==', collegeId).get();
  const locs = snap.docs.map((d) => ({ ref: d.ref, data: d.data() }));
  const pinnedFoodCourts = locs.filter(
    (x) =>
      (x.data.isFoodCourt || /^F[1-8]$/i.test(x.data.code || '')) &&
      !x.data.isMess &&
      Number.isFinite(Number(x.data.lat)) &&
      Number.isFinite(Number(x.data.lng))
  );
  if (pinnedFoodCourts.length === 0) {
    return res.status(400).json({ error: 'Pin at least one food court (F1–F8) with GPS coordinates first.' });
  }

  let updatedCount = 0;
  const factor = cfg.walkingDistanceFactor || 1.25;
  for (const item of locs) {
    const d = item.data;
    if (d.isFoodCourt || d.isGate || d.isMess) continue;
    if (!Number.isFinite(Number(d.lat)) || !Number.isFinite(Number(d.lng))) continue;

    const pairs = pinnedFoodCourts
      .map((fc) => ({
        code: String(fc.data.code || fc.data.name).toUpperCase(),
        meters: walkingMeters(
          { lat: Number(fc.data.lat), lng: Number(fc.data.lng) },
          { lat: Number(d.lat), lng: Number(d.lng) },
          factor
        ),
        crossesRoad: requiresRoadCrossing(fc.data, d),
      }))
      .sort((a, b) => a.meters - b.meters);

    const foodCourtDistancesM = { ...(d.foodCourtDistancesM || {}) };
    for (const p of pairs) foodCourtDistancesM[p.code] = p.meters;
    const nearest = pairs[0];
    const second = pairs[1];

    await item.ref.update({
      foodCourtDistancesM,
      nearestFoodCourt: nearest?.code || d.nearestFoodCourt || '',
      nearestDistanceM: nearest?.meters ?? d.nearestDistanceM,
      secondFoodCourt: second?.code || d.secondFoodCourt || '',
      secondDistanceM: second?.meters ?? d.secondDistanceM,
      secondCrossesRoad: Boolean(second?.crossesRoad),
      isEstimated: false,
      recalculatedAt: nowIso(),
    });
    updatedCount += 1;
  }

  await writeAudit({
    collegeId,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile?.role || 'admin' },
    action: 'DISTANCES_RECALCULATED',
    resourceType: 'campusLocations',
    resourceId: collegeId,
    details: `Recalculated walking distances for ${updatedCount} pinned delivery points using ${pinnedFoodCourts.length} food court pins (factor=${factor})`,
  });
  res.json({ ok: true, updatedCount, pinnedFoodCourts: pinnedFoodCourts.length, walkingDistanceFactor: factor });
});

app.get('/api/admin/money-split-config', requireAuth, async (_req, res) => {
  const moneySplitConfig = await getMoneySplitConfig();
  res.json({ moneySplitConfig, istDay: getIstDateKey() });
});

app.put('/api/admin/money-split-config', requireAuth, async (req, res) => {
  if (!isSuperAdmin(req.profile)) {
    return res.status(403).json({ error: 'Only Super Admin can edit money split and delivery slab rules.' });
  }
  const normalized = normalizeMoneySplitConfig(req.body.moneySplitConfig || req.body);
  await db.collection('platformConfig').doc('global').set({
    moneySplitConfig: normalized,
    updatedAt: nowIso(),
    updatedBy: req.authUser.email,
  }, { merge: true });

  // Also sync Parul/college deliveryFeeSlabs if requested
  if (req.body.collegeId) {
    const cRef = db.collection('colleges').doc(safeStr(req.body.collegeId, 64));
    const cSnap = await cRef.get();
    if (cSnap.exists) {
      await cRef.update({ deliveryFeeSlabs: normalized.deliveryFeeSlabs, updatedAt: nowIso() });
    }
  }

  await writeAudit({
    collegeId: 'platform',
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: 'super_admin' },
    action: 'MONEY_SPLIT_UPDATED',
    resourceType: 'platformConfig',
    resourceId: 'global',
    details: `College ₹${normalized.collegeFixedCutINR} | Reward ₹${normalized.vendorRewardAmountINR} every ${normalized.vendorRewardEveryN} orders`,
  });
  res.json({ ok: true, moneySplitConfig: normalized });
});

app.post('/api/admin/coupons', requireAuth, async (req, res) => {
  const collegeId = isSuperAdmin(req.profile) ? safeStr(req.body.collegeId, 64) : req.profile?.collegeId;
  if (!isCollegeAdminOf(req.profile, collegeId)) return res.status(403).json({ error: 'Admin access required.' });
  const code = safeStr(req.body.code, 40).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!code) return res.status(400).json({ error: 'Valid alphanumeric coupon code required.' });
  const id = genId('cpn');
  const doc = {
    id,
    collegeId,
    code,
    title: safeStr(req.body.title || code, 120),
    description: safeStr(req.body.description, 240),
    discountType: req.body.discountType === 'percent' ? 'percent' : 'flat',
    discountValue: safeNum(req.body.discountValue, 1, 500, 30),
    maxDiscount: safeNum(req.body.maxDiscount, 1, 1000, 75),
    minOrder: safeNum(req.body.minOrder, 0, 5000, 99),
    audience: ['all', 'student', 'faculty'].includes(req.body.audience) ? req.body.audience : 'all',
    usageLimit: safeNum(req.body.usageLimit, 1, 100_000, 500),
    usedCount: 0,
    isActive: true,
  };
  await db.collection('coupons').doc(id).set(doc);
  res.status(201).json({ coupon: doc });
});

app.post('/api/admin/payouts/:id/process', requireAuth, async (req, res) => {
  const pid = safeStr(req.params.id, 64);
  const pRef = db.collection('payouts').doc(pid);
  const pSnap = await pRef.get();
  if (!pSnap.exists) return res.status(404).json({ error: 'Payout not found.' });
  const p = pSnap.data();
  if (!isCollegeAdminOf(req.profile, p.collegeId)) {
    return res.status(403).json({ error: 'Cross-college payout access denied.' });
  }
  const status = safeStr(req.body.status, 24);
  const referenceId = safeStr(req.body.referenceId, 80);
  if (!['processing', 'completed', 'failed'].includes(status)) {
    return res.status(400).json({ error: 'Invalid payout status.' });
  }
  if (status === 'completed' && !referenceId) {
    return res.status(400).json({ error: 'Payment transfer reference ID is required before marking completed.' });
  }
  const ts = nowIso();
  await pRef.update({ status, referenceId, processedAt: ts, processedBy: req.authUser.email });
  if (status === 'completed' && p.partyType === 'rider') {
    await db.collection('riders').doc(p.partyId).update({
      pendingPayout: FieldValue.increment(-Number(p.amount || 0)),
    }).catch(() => {});
  }
  await recordLedger({
    collegeId: p.collegeId,
    partyId: p.partyId,
    partyType: p.partyType,
    entryType: `payout_${status}`,
    amount: p.amount,
    status,
    note: `Ref: ${referenceId || 'pending'}`,
  });
  await notifyUser({
    collegeId: p.collegeId,
    recipientId: p.partyId,
    role: p.partyType,
    title: `Payout ${status.toUpperCase()} · ₹${p.amount}`,
    body: referenceId ? `Reference: ${referenceId}` : `Status updated to ${status}.`,
    type: 'payout',
  });
  res.json({ ok: true });
});

app.put('/api/admin/tickets/:id', requireAuth, async (req, res) => {
  const tRef = db.collection('supportTickets').doc(safeStr(req.params.id, 64));
  const tSnap = await tRef.get();
  if (!tSnap.exists) return res.status(404).json({ error: 'Ticket not found.' });
  const t = tSnap.data();
  if (!isCollegeAdminOf(req.profile, t.collegeId)) {
    return res.status(403).json({ error: 'Cross-college ticket access denied.' });
  }
  const status = ['open', 'in_progress', 'resolved'].includes(req.body.status) ? req.body.status : t.status;
  const resolution = safeStr(req.body.resolution !== undefined ? req.body.resolution : t.resolution, 500);
  const ts = nowIso();
  await tRef.update({ status, resolution, updatedAt: ts });

  if (t.ownerId) {
    await notifyUser({
      collegeId: t.collegeId,
      recipientId: t.ownerId,
      role: t.ownerRole || 'user',
      orderId: t.orderId || undefined,
      title: `Complaint ${status.replace('_', ' ').toUpperCase()}`,
      body: resolution || `Your complaint "${t.subject}" was updated to ${status.replace('_', ' ')}.`,
      type: 'complaint_update',
    }).catch(() => {});
  }

  await writeAudit({
    collegeId: t.collegeId,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile?.role || 'admin' },
    action: 'TICKET_UPDATED',
    resourceType: 'supportTicket',
    resourceId: t.id,
    details: `Status → ${status}${resolution ? ` | Reply: ${resolution.slice(0, 80)}` : ''}`,
  });

  res.json({ ok: true, status, resolution });
});

// ==========================================
// DELETE ENDPOINTS (TENANT & ROLE ISOLATED)
// ==========================================
async function batchDeleteRefs(refs) {
  for (let i = 0; i < refs.length; i += 400) {
    const batch = db.batch();
    for (const ref of refs.slice(i, i + 400)) batch.delete(ref);
    await batch.commit();
  }
}

app.delete('/api/admin/colleges/:id', requireAuth, async (req, res) => {
  if (!isSuperAdmin(req.profile)) {
    return res.status(403).json({ error: 'Only Super Admin can delete a college tenant.' });
  }
  const collegeId = safeStr(req.params.id, 64);
  const cRef = db.collection('colleges').doc(collegeId);
  const cSnap = await cRef.get();
  if (!cSnap.exists) return res.status(404).json({ error: 'College not found.' });

  const [locSnap, cpnSnap, vendSnap, prodSnap] = await Promise.all([
    db.collection('campusLocations').where('collegeId', '==', collegeId).get(),
    db.collection('coupons').where('collegeId', '==', collegeId).get(),
    db.collection('vendors').where('collegeId', '==', collegeId).get(),
    db.collection('products').where('collegeId', '==', collegeId).get(),
  ]);
  const refs = [
    cRef,
    ...locSnap.docs.map((d) => d.ref),
    ...cpnSnap.docs.map((d) => d.ref),
    ...prodSnap.docs.map((d) => d.ref),
    ...vendSnap.docs.map((d) => d.ref),
    ...vendSnap.docs.map((d) => db.collection('vendorSecrets').doc(d.id)),
  ];
  await batchDeleteRefs(refs);
  await writeAudit({
    collegeId,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile?.role || 'super_admin' },
    action: 'COLLEGE_DELETED',
    resourceType: 'college',
    resourceId: collegeId,
    details: `Deleted ${cSnap.data().name} (${locSnap.size} locations, ${vendSnap.size} vendors, ${prodSnap.size} products, ${cpnSnap.size} coupons)`,
  });
  res.json({ ok: true, deletedId: collegeId });
});

app.delete('/api/admin/users/:uid', requireAuth, async (req, res) => {
  const targetUid = safeStr(req.params.uid, 128);
  if (targetUid === req.authUser.uid) {
    return res.status(400).json({ error: 'You cannot delete your own admin account from this panel.' });
  }
  const uRef = db.collection('userProfiles').doc(targetUid);
  const uSnap = await uRef.get();
  if (!uSnap.exists) return res.status(404).json({ error: 'User profile not found.' });
  const u = uSnap.data();
  if (isConfiguredSuperAdminEmail(u.email)) {
    return res.status(403).json({ error: 'Cannot delete a configured Super Admin account.' });
  }
  if (!isCollegeAdminOf(req.profile, u.collegeId)) {
    return res.status(403).json({ error: 'Cross-college user deletion denied.' });
  }
  const refs = [uRef, db.collection('riders').doc(targetUid)];
  await batchDeleteRefs(refs);
  await writeAudit({
    collegeId: u.collegeId || 'platform',
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile?.role || 'admin' },
    action: 'USER_DELETED',
    resourceType: 'userProfile',
    resourceId: targetUid,
    details: `Deleted user ${u.email} (${u.role})`,
  });
  res.json({ ok: true, deletedId: targetUid });
});

app.delete('/api/me', requireAuth, async (req, res) => {
  const uid = req.authUser.uid;
  const emailLower = String(req.authUser.email || '').toLowerCase();
  if (isConfiguredSuperAdminEmail(emailLower)) {
    return res.status(403).json({ error: 'Configured Super Admin account cannot be self-deleted.' });
  }
  const notifSnap = await db.collection('notifications').where('recipientId', '==', uid).get();
  const refs = [
    db.collection('userProfiles').doc(uid),
    db.collection('riders').doc(uid),
    db.collection('otpChallenges').doc(`${uid}_email`),
    db.collection('otpChallenges').doc(`${uid}_phone`),
    ...notifSnap.docs.map((d) => d.ref),
  ];
  await batchDeleteRefs(refs);
  await writeAudit({
    collegeId: req.profile?.collegeId || 'platform',
    actor: { uid, email: emailLower, role: req.profile?.role || 'user' },
    action: 'ACCOUNT_DELETED',
    resourceType: 'userProfile',
    resourceId: uid,
    details: 'User deleted their CampusKart profile data',
  });
  res.json({ ok: true });
});

app.delete('/api/me/addresses/:addressId', requireAuth, async (req, res) => {
  const addressId = safeStr(req.params.addressId, 80);
  const pRef = db.collection('userProfiles').doc(req.authUser.uid);
  const pSnap = await pRef.get();
  if (!pSnap.exists) return res.status(404).json({ error: 'Profile not found.' });
  const current = Array.isArray(pSnap.data().savedAddresses) ? pSnap.data().savedAddresses : [];
  const next = current.filter((a) => a.id !== addressId);
  await pRef.update({ savedAddresses: next, updatedAt: nowIso() });
  res.json({ ok: true, savedAddresses: next });
});

app.delete('/api/vendors/:id', requireAuth, async (req, res) => {
  const vendorId = safeStr(req.params.id, 64);
  const vRef = db.collection('vendors').doc(vendorId);
  const vSnap = await vRef.get();
  if (!vSnap.exists) return res.status(404).json({ error: 'Vendor not found.' });
  const v = vSnap.data();
  if (v.ownerId !== req.authUser.uid && !isCollegeAdminOf(req.profile, v.collegeId)) {
    return res.status(403).json({ error: 'Not authorized to delete this shop.' });
  }
  const prodSnap = await db.collection('products').where('vendorId', '==', vendorId).get();
  const refs = [
    vRef,
    db.collection('vendorSecrets').doc(vendorId),
    ...prodSnap.docs.map((d) => d.ref),
  ];
  await batchDeleteRefs(refs);
  await writeAudit({
    collegeId: v.collegeId,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile?.role || 'vendor' },
    action: 'VENDOR_DELETED',
    resourceType: 'vendor',
    resourceId: vendorId,
    details: `Deleted shop ${v.name} and ${prodSnap.size} products`,
  });
  res.json({ ok: true, deletedId: vendorId });
});

app.delete('/api/admin/riders/:id', requireAuth, async (req, res) => {
  const riderId = safeStr(req.params.id, 128);
  const rRef = db.collection('riders').doc(riderId);
  const rSnap = await rRef.get();
  if (!rSnap.exists) return res.status(404).json({ error: 'Rider not found.' });
  const r = rSnap.data();
  if (!isCollegeAdminOf(req.profile, r.collegeId)) {
    return res.status(403).json({ error: 'Cross-college rider deletion denied.' });
  }
  await rRef.delete();
  await writeAudit({
    collegeId: r.collegeId,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile?.role || 'admin' },
    action: 'RIDER_DELETED',
    resourceType: 'rider',
    resourceId: riderId,
    details: `Deleted delivery partner ${r.fullName}`,
  });
  res.json({ ok: true, deletedId: riderId });
});

app.delete('/api/orders/:id', requireAuth, async (req, res) => {
  const orderId = safeStr(req.params.id, 64);
  const oRef = db.collection('orders').doc(orderId);
  const oSnap = await oRef.get();
  if (!oSnap.exists) return res.status(404).json({ error: 'Order not found.' });
  const o = oSnap.data();
  const isAdmin = isCollegeAdminOf(req.profile, o.collegeId);
  const isOwner = o.customerId === req.authUser.uid;
  if (!isAdmin && !isOwner) {
    return res.status(403).json({ error: 'Not authorized to delete this order.' });
  }
  if (!isAdmin && !['delivered', 'cancelled', 'rejected'].includes(o.status)) {
    return res.status(400).json({ error: 'Cancel an active order before deleting it from history.' });
  }
  await batchDeleteRefs([oRef, db.collection('orderSecrets').doc(orderId)]);
  await writeAudit({
    collegeId: o.collegeId,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile?.role || 'user' },
    action: 'ORDER_DELETED',
    resourceType: 'order',
    resourceId: orderId,
    details: `Deleted order ${o.orderNumber} (${o.status})`,
  });
  res.json({ ok: true, deletedId: orderId });
});

app.delete('/api/admin/locations/:id', requireAuth, async (req, res) => {
  const locId = safeStr(req.params.id, 64);
  const lRef = db.collection('campusLocations').doc(locId);
  const lSnap = await lRef.get();
  if (!lSnap.exists) return res.status(404).json({ error: 'Campus location not found.' });
  const loc = lSnap.data();
  if (!isCollegeAdminOf(req.profile, loc.collegeId)) {
    return res.status(403).json({ error: 'Cross-college location deletion denied.' });
  }
  await lRef.delete();
  await writeAudit({
    collegeId: loc.collegeId,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile?.role || 'admin' },
    action: 'LOCATION_DELETED',
    resourceType: 'campusLocation',
    resourceId: locId,
    details: `Deleted ${loc.name}`,
  });
  res.json({ ok: true, deletedId: locId });
});

app.delete('/api/admin/coupons/:id', requireAuth, async (req, res) => {
  const cpnId = safeStr(req.params.id, 64);
  const cRef = db.collection('coupons').doc(cpnId);
  const cSnap = await cRef.get();
  if (!cSnap.exists) return res.status(404).json({ error: 'Coupon not found.' });
  const cpn = cSnap.data();
  if (!isCollegeAdminOf(req.profile, cpn.collegeId)) {
    return res.status(403).json({ error: 'Cross-college coupon deletion denied.' });
  }
  await cRef.delete();
  await writeAudit({
    collegeId: cpn.collegeId,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile?.role || 'admin' },
    action: 'COUPON_DELETED',
    resourceType: 'coupon',
    resourceId: cpnId,
    details: `Deleted coupon ${cpn.code}`,
  });
  res.json({ ok: true, deletedId: cpnId });
});

app.delete('/api/payouts/:id', requireAuth, async (req, res) => {
  const pid = safeStr(req.params.id, 64);
  const pRef = db.collection('payouts').doc(pid);
  const pSnap = await pRef.get();
  if (!pSnap.exists) return res.status(404).json({ error: 'Payout not found.' });
  const p = pSnap.data();
  const isAdmin = isCollegeAdminOf(req.profile, p.collegeId);
  const isOwner = p.partyId === req.authUser.uid;
  if (!isAdmin && !isOwner) {
    return res.status(403).json({ error: 'Not authorized to delete this payout request.' });
  }
  if (p.status === 'completed') {
    return res.status(400).json({ error: 'Completed payouts are preserved for financial reconciliation.' });
  }
  if (!isAdmin && p.status !== 'requested') {
    return res.status(400).json({ error: 'Only pending payout requests can be deleted by partners.' });
  }
  await pRef.delete();
  await writeAudit({
    collegeId: p.collegeId,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile?.role || 'user' },
    action: 'PAYOUT_DELETED',
    resourceType: 'payout',
    resourceId: pid,
    details: `Deleted ${p.status} payout of ₹${p.amount}`,
  });
  res.json({ ok: true, deletedId: pid });
});

app.delete('/api/tickets/:id', requireAuth, async (req, res) => {
  const tid = safeStr(req.params.id, 64);
  const tRef = db.collection('supportTickets').doc(tid);
  const tSnap = await tRef.get();
  if (!tSnap.exists) return res.status(404).json({ error: 'Complaint not found.' });
  const t = tSnap.data();
  const isAdmin = isCollegeAdminOf(req.profile, t.collegeId);
  const isOwner = t.ownerId === req.authUser.uid;
  if (!isAdmin && !isOwner) {
    return res.status(403).json({ error: 'Not authorized to delete this complaint.' });
  }
  await tRef.delete();
  await writeAudit({
    collegeId: t.collegeId,
    actor: { uid: req.authUser.uid, email: req.authUser.email, role: req.profile?.role || 'user' },
    action: 'TICKET_DELETED',
    resourceType: 'supportTicket',
    resourceId: tid,
    details: `Deleted complaint "${t.subject}"`,
  });
  res.json({ ok: true, deletedId: tid });
});

app.delete('/api/notifications/:id', requireAuth, async (req, res) => {
  const nid = safeStr(req.params.id, 64);
  const nRef = db.collection('notifications').doc(nid);
  const nSnap = await nRef.get();
  if (!nSnap.exists) return res.status(404).json({ error: 'Notification not found.' });
  if (nSnap.data().recipientId !== req.authUser.uid) {
    return res.status(403).json({ error: 'Not authorized to delete this notification.' });
  }
  await nRef.delete();
  res.json({ ok: true, deletedId: nid });
});

app.delete('/api/notifications', requireAuth, async (req, res) => {
  const snap = await db.collection('notifications').where('recipientId', '==', req.authUser.uid).get();
  await batchDeleteRefs(snap.docs.map((d) => d.ref));
  res.json({ ok: true, count: snap.size });
});

app.delete('/api/admin/audit-logs/:id', requireAuth, async (req, res) => {
  if (!isSuperAdmin(req.profile)) {
    return res.status(403).json({ error: 'Only Super Admin can delete audit log entries.' });
  }
  const lid = safeStr(req.params.id, 64);
  const lRef = db.collection('auditLogs').doc(lid);
  const lSnap = await lRef.get();
  if (!lSnap.exists) return res.status(404).json({ error: 'Audit log not found.' });
  await lRef.delete();
  res.json({ ok: true, deletedId: lid });
});

// ==========================================
// INTERACTIVE API DOCUMENTATION (/api/docs)
// ==========================================
app.get('/api/openapi.json', (_req, res) => {
  res.json({
    openapi: '3.1.0',
    info: { title: 'CampusKart Multi-College API', version: '1.1.0', description: 'Centralized multi-tenant REST & real-time API for Customer, Delivery Partner, Vendor, and Admin applications.' },
    paths: {
      '/api/health': { get: { summary: 'Health check & integration status' } },
      '/api/colleges': { get: { summary: 'Search & list registered colleges' } },
      '/api/colleges/{id}/bootstrap': { get: { summary: 'Fetch isolated college config, locations, vendors, products & coupons' } },
      '/api/auth/otp/send': { post: { summary: 'Send 6-digit Email or Phone OTP (live provider or honest sandbox)' } },
      '/api/auth/otp/verify': { post: { summary: 'Verify 6-digit Email or Phone OTP using salted SHA-256 hash' } },
      '/api/auth/onboard': { post: { summary: 'Submit College/Faculty/Rider ID for verification (Firebase Auth required)' } },
      '/api/orders/quote': { post: { summary: 'Server-side pricing, coupon & student/faculty discount quote' } },
      '/api/orders': { post: { summary: 'Create idempotent order (OTP verified required)' }, get: { summary: 'Role/tenant-scoped order list' } },
      '/api/orders/{id}/cancel': { post: { summary: 'Cancel order & create sandbox refund ledger entry' } },
      '/api/vendor/register': { post: { summary: 'Register campus vendor (OTP verified required)' } },
      '/api/vendor/dashboard': { get: { summary: 'Vendor sales, peak hours, best sellers & orders' } },
      '/api/vendor/orders/{id}/action': { post: { summary: 'accept | reject | preparing | ready_for_pickup | request_rider' } },
      '/api/vendor/products': { post: { summary: 'Create menu item / SKU (OTP verified required)' } },
      '/api/vendor/products/bulk': { post: { summary: 'Bulk publish scanned menu items (OTP verified required)' } },
      '/api/rider/dashboard': { get: { summary: 'Rider earnings, dispatch offers & active deliveries' } },
      '/api/rider/availability': { put: { summary: 'Go Online / Offline / Pause duty (OTP verified required)' } },
      '/api/dispatch/{reqId}/accept': { post: { summary: 'Atomic transactional delivery job acceptance' } },
      '/api/rider/orders/{id}/pickup': { post: { summary: 'Confirm vendor pickup using 4-digit Pickup OTP' } },
      '/api/rider/orders/{id}/deliver': { post: { summary: 'Complete delivery using 4-digit Delivery OTP & credit ledger' } },
      '/api/admin/overview': { get: { summary: 'Super Admin platform analytics or College Admin tenant overview' } },
      '/api/admin/colleges': { post: { summary: 'Register new college tenant (Super Admin)' } },
      '/api/admin/users/{uid}/verify': { post: { summary: 'Approve, reject or suspend student/faculty/rider' } },
      '/api/admin/vendors/{id}/verify': { post: { summary: 'Approve, reject or suspend vendor' } },
      '/api/admin/payouts/{id}/process': { post: { summary: 'Admin-controlled payout reconciliation' } },
      '/api/admin/tickets/{id}': { put: { summary: 'Update complaint/SOS status and notify owner' } },
      '/api/tickets': { post: { summary: 'Submit customer, delivery partner, vendor complaint or SOS ticket' }, get: { summary: 'List scoped complaints with optional role/category filters' } },
    },
  });
});

app.get('/api/docs', (_req, res) => {
  res.type('html').send(`<!doctype html><html><head><title>CampusKart API Docs</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font-family:system-ui,sans-serif;max-width:920px;margin:40px auto;padding:0 20px;background:#0f172a;color:#e2e8f0}h1{color:#ff6b2c}pre{background:#1e293b;padding:16px;border-radius:12px;overflow:auto;font-size:13px}a{color:#38bdf8}.badge{background:#1e293b;border:1px solid #334155;padding:4px 10px;border-radius:99px;font-size:12px;margin-right:6px}</style></head><body><h1>CampusKart Centralized API</h1><p><span class="badge">v1.0.0</span><span class="badge">Multi-Tenant Isolation</span><span class="badge">Firebase Auth Verified</span><span class="badge">Payment Sandbox</span></p><p>Raw OpenAPI spec: <a href="/api/openapi.json">/api/openapi.json</a> · Back to <a href="/">CampusKart Hub</a></p><div id="out">Loading endpoints...</div><script>fetch('/api/openapi.json').then(r=>r.json()).then(d=>{document.getElementById('out').innerHTML=Object.entries(d.paths).map(([p,m])=>'<pre><b>'+p+'</b>\n'+Object.entries(m).map(([k,v])=>k.toUpperCase()+' — '+v.summary).join('\n')+'</pre>').join('')})</script></body></html>`);
});

// Unknown API routes return JSON 404
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Direct signed Android APK downloads (Customer, Rider, Vendor)
const ALLOWED_APKS = new Set([
  'CampusKart-Customer.apk',
  'CampusKart-Rider.apk',
  'CampusKart-Vendor.apk',
  'CampusKart-SuperAdmin.apk',
]);
app.get('/downloads/:file', (req, res, next) => {
  const file = path.basename(String(req.params.file || ''));
  if (!ALLOWED_APKS.has(file)) return res.status(404).send('APK not found');
  const apkPath = path.join(__dirname, 'dist', 'downloads', file);
  if (!fs.existsSync(apkPath)) return res.status(404).send('APK file missing');
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', `attachment; filename="${file}"`);
  res.sendFile(apkPath);
});

// Serve built frontend SPA for /, /app, /rider, /vendor, /admin, /downloads
const distDir = path.join(__dirname, 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir, { maxAge: '1h', index: false }));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.send('CampusKart API is running. Run "npm run build" to serve the web apps.');
  });
}

// Global error handler
app.use((err, _req, res, _next) => {
  console.error('Unhandled API error:', err?.stack || err?.message || err);
  if (res.headersSent) return;
  res.status(err?.status || 500).json({ error: err?.publicMessage || 'Internal server error. Please try again.' });
});

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
});

app.listen(PORT, HOST, () => {
  console.log(`CampusKart server listening at http://localhost:${PORT}`);
  ensureSeeded().catch(() => {});
});
