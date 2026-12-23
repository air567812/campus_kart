import assert from 'node:assert/strict';

const BASE = process.env.BASE_URL || 'http://localhost:8080';

async function check(name, fn) {
  try {
    await fn();
    console.log(`PASS  ${name}`);
  } catch (err) {
    console.error(`FAIL  ${name}:`, err.message);
    process.exitCode = 1;
  }
}

await check('GET /api/health returns ok & sandbox status', async () => {
  const res = await fetch(`${BASE}/api/health`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.databaseId, 'campuskart-db');
  assert.equal(data.paymentMode, 'sandbox');
});

await check('GET /api/colleges returns seeded universities', async () => {
  const res = await fetch(`${BASE}/api/colleges`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.ok(Array.isArray(data.colleges) && data.colleges.length >= 3);
  assert.ok(data.colleges.some((c) => c.id === 'parul-university'));
  assert.ok(data.colleges.some((c) => c.id === 'iit-gandhinagar'));
  assert.ok(data.colleges.some((c) => c.id === 'msu-baroda'));
});

await check('GET /api/colleges?q=parul filters by name/domain', async () => {
  const res = await fetch(`${BASE}/api/colleges?q=paruluniversity.ac.in`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.colleges.length, 1);
  assert.equal(data.colleges[0].id, 'parul-university');
});

await check('Bootstrap isolates Parul vendors from IITGN vendors', async () => {
  const pu = await (await fetch(`${BASE}/api/colleges/parul-university/bootstrap`)).json();
  const iit = await (await fetch(`${BASE}/api/colleges/iit-gandhinagar/bootstrap`)).json();
  assert.ok(pu.vendors.length > 0 && iit.vendors.length > 0);
  assert.ok(pu.vendors.every((v) => v.collegeId === 'parul-university'));
  assert.ok(pu.products.every((p) => p.collegeId === 'parul-university'));
  assert.ok(iit.vendors.every((v) => v.collegeId === 'iit-gandhinagar'));
  assert.ok(iit.products.every((p) => p.collegeId === 'iit-gandhinagar'));
});

await check('Private endpoints reject unauthenticated requests with 401', async () => {
  const routes = [
    ['GET', '/api/me'],
    ['POST', '/api/orders'],
    ['GET', '/api/orders'],
    ['GET', '/api/vendor/dashboard'],
    ['GET', '/api/rider/dashboard'],
    ['GET', '/api/admin/overview'],
    ['POST', '/api/admin/colleges'],
    ['POST', '/api/auth/onboard'],
  ];
  for (const [method, path] of routes) {
    const res = await fetch(`${BASE}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: method === 'POST' ? '{}' : undefined,
    });
    assert.equal(res.status, 401, `${method} ${path} expected 401 got ${res.status}`);
  }
});

await check('Invalid bearer token is rejected (no unverified decode)', async () => {
  const res = await fetch(`${BASE}/api/me`, {
    headers: { Authorization: 'Bearer fake.invalid.token' },
  });
  assert.equal(res.status, 401);
});

await check('OpenAPI spec and interactive docs are served', async () => {
  const spec = await (await fetch(`${BASE}/api/openapi.json`)).json();
  assert.equal(spec.openapi, '3.1.0');
  assert.ok(spec.paths['/api/orders']);
  const docs = await fetch(`${BASE}/api/docs`);
  assert.equal(docs.status, 200);
});

await check('All 5 web app entry routes serve SPA HTML', async () => {
  for (const route of ['/', '/app', '/rider', '/vendor', '/admin']) {
    const res = await fetch(`${BASE}${route}`);
    assert.equal(res.status, 200, `Route ${route} failed`);
    const html = await res.text();
    assert.ok(html.includes('<div id="root"></div>'), `Route ${route} missing root`);
  }
});

await check('PWA manifests and generated image assets load cleanly', async () => {
  for (const asset of [
    '/manifest-customer.json',
    '/manifest-rider.json',
    '/manifest-vendor.json',
    '/manifest-admin.json',
    '/images/hero-cafe.jpg',
    '/images/biryani.jpg',
    '/images/snacks.jpg',
    '/images/beverages.jpg',
    '/images/grocery.jpg',
    '/images/stationery.jpg',
  ]) {
    const res = await fetch(`${BASE}${asset}`);
    assert.equal(res.status, 200, `Asset ${asset} returned ${res.status}`);
  }
});

if (process.exitCode) {
  console.error('\nSome checks failed.');
} else {
  console.log('\nAll CampusKart automated API, security & route checks PASSED!');
}
