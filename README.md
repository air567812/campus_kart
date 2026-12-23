# CampusKart — Universal Multi-College Delivery Platform

CampusKart is a multi-tenant hyperlocal delivery ecosystem designed for Indian universities and colleges. Every college operates inside an isolated data tenant with its own branding, College ID verification rules, hostels/academic buildings, vendors, delivery partners, pricing, coupons, and analytics.

## Applications

All portals are served from a single deployable Node.js service with independent PWA manifests, themes, and code-split routes:

| Route | Application | Target Users |
| --- | --- | --- |
| `/` | **CampusKart Hub** | Public college discovery & app launcher |
| `/app` | **Customer App (App 1)** | Students & Faculty (separate Student/Faculty login tabs, pricing & offers) |
| `/rider` | **Delivery Partner App (App 2)** | Student riders & approved delivery staff (duty toggles, smart dispatch, OTP handover, wallet, SOS) |
| `/vendor` | **Restaurant & Shop App (App 3)** | Campus restaurants, stalls, groceries & stationery (live order queue, menu CRUD, stock toggle, analytics) |
| `/admin` | **Admin Console** | Super Admin HQ & College Admin tenant portal |
| `/api/docs` | **API Documentation** | Interactive OpenAPI 3.1 endpoint explorer |

## Architecture & Security

- **Authentication**: Firebase Auth (Google Sign-In via `signInWithPopup`). Backend (`server.js`) cryptographically verifies every Bearer ID token via `firebase-admin/auth` `verifyIdToken`.
- **College ID Verification**: Users submit their institutional Enrollment/Employee ID, validated server-side against each college's regex format and email domain, entering `pending` status until approved by a College Admin or Super Admin.
- **Database**: Cloud Firestore Enterprise (`campuskart-db`, `asia-southeast1`) with strict flat top-level tenant collections (`collegeId`).
- **Firestore Security Rules (`firestore.rules`)**: Default-deny; zero direct browser writes (`allow write: if false`). Browser clients only subscribe to their own authenticated `notifications` and `orders` streams.
- **Secrets Isolation**: Order OTPs (`pickupOtp`, `deliveryOtp`) and full contact numbers live in server-only `orderSecrets`. Vendor UPI/bank details live in server-only `vendorSecrets`.
- **Intelligent Dispatch**: Scores verified, online, unpaused riders under capacity by zone proximity, active load, fairness, and rating. Transactional accept prevents double-assignment.
- **Financial Ledger**: Immutable `ledgerEntries` record payments, vendor earnings, commissions, rider payouts, and refunds. Payouts stay `requested` until an admin enters a confirmed bank/UPI reference ID.

## Local Development

```bash
bun install
npm run typecheck
npm run build
npm start
```

Open `http://localhost:8080`. Run automated API & tenant-isolation verification:

```bash
npm run test:api
```

## Integration Status (Honest Configuration Disclosure)

- **Payments**: Runs in **Sandbox Mode** (`upi_sandbox`, `gateway_sandbox`, plus Cash on Delivery where enabled by college). Supports testing simulated payment failures. Live payment processing requires configuring merchant gateway credentials (see `.env.example`).
- **Notifications**: **In-app real-time notifications** are live via Firestore `onSnapshot` + server SSE. External FCM Web Push / SMS OTP requires VAPID/SMS provider keys.
- **Seeded Demo Campuses**: 3 Indian university tenants (`parul-university`, `iit-gandhinagar`, `msu-baroda`) with 13 campus locations, 11 vendors, 17 products, and 6 student/faculty coupons are seeded automatically on startup if empty.
