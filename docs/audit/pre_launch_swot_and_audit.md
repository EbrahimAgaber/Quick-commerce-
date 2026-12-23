# Quick-eCommerce — Pre-Launch Honest Codebase Audit & SWOT Report

**Date:** December 23, 2026  
**Target Production Topology:** Firebase Hosting + Cloud Firestore + Vercel Serverless API (`server.ts` / Baileys local or optional)  
**Audit Mode:** Full-stack verification (`tsc --noEmit`, `vitest run`, `vite build`, bundle analysis, Firestore rules, Vercel API handlers, payments, ZATCA/PDPL compliance, frontend architecture)  
**Verdict:** **NO-GO for public paying merchants today** — **Conditional GO after fixing 7 P0 launch blockers** (~3–5 focused engineering days).

---

## 1. Executive Verdict & Brutally Honest Feedback

### The Good News (What You Should Be Proud Of)
This is **not** a toy CRUD app or a half-baked template. You have built an unusually deep, Saudi/GCC-native multi-tenant commerce engine with real domain sophistication:
- **Strong Saudi market fit out of the box:** Arabic-first RTL UX, Arabic-Indic numeral normalization, Saudi city/radius delivery zone enforcement, Moyasar + Paylink + COD + Bank Transfer receipt review, ZATCA Phase 1 QR/VAT logic, Saudi PDPL Article 18 customer anonymization (`anonymizeCustomerData.ts`), National Address/SPL & Saudi carrier abstractions (Torod, SMSA, SPL, Aramex), and WhatsApp invoice/order flows.
- **Serious engineering discipline already visible:** Clean `tsc --noEmit` (0 TypeScript errors), fast Vite 8 production builds (1.73s), 310/311 passing Vitest unit/integration tests across 43 test files, atomic Firestore transactions in `createOrder.ts` and `_paymentReconcile.ts`, durable notification outbox (`_notificationEngine.ts`), strict CSP headers in both `firebase.json` and `vercel.json`, and smart `.vercelignore` + `api/index.ts` single-router consolidation to stay under Vercel Hobby's 12-function limit.
- **Zero tracked secrets in Git:** `.env`, `.env.local`, and `data/stores.json` are properly excluded from version control.

### The Brutally Honest Truth (What Will Hurt You in Production)
If you onboard paying merchants **today**, you are exposed to **active security exploits, silent lost payments, a Firestore cost/timeout bomb, broken merchant-side features, and regulatory risk**:

1. **You have critical authentication & database write-bypass holes that defeat your own hardened API:**
   - Your `api/_handlers/createOrder.ts` is carefully engineered (server-side pricing, stock deduction, Turnstile, rate limiting). **Yet `firestore.rules` still allows ANY unauthenticated browser to write directly to `stores/{storeId}/orders/{orderId}` AND `tracking/{orderId}` (even setting `status: 'Paid'` on `tracking`)!** An attacker can bypass `/api/createOrder` completely, inject 0-SAR fake orders, or spoof `Paid` tracking pages.
   - `api/_handlers/updateOrderStatus.ts` lets **any unauthenticated caller** pass `source: 'driver', status: 'Out for Delivery'` to overwrite `courierName`, `courierPhone`, and `trackingNotes` on **any order in any store** — and then immediately use that hijacked `courierPhone` to **cancel the order** (and corrupt stock via `restockItems: true`)!
2. **Your payment webhooks have a silent "lost payment" bug (idempotency poisoning):**
   - Both `moyasarWebhook.ts` and `paylinkWebhook.ts` write `webhook_idempotency_keys` **before** payment reconciliation succeeds. If Moyasar/Paylink/Firestore blips once, the webhook returns `500`, the gateway retries, and your server responds `200 OK (already processed)` while the customer's paid order stays stuck in `Pending Payment` forever.
   - Worse, `paylinkWebhook.ts` **fails open** when no webhook secret is configured (unlike `moyasarWebhook.ts`, which fails closed).
3. **Your expired-order cron is a Firestore billing & timeout time-bomb:**
   - `releaseExpiredOrders.ts` scans **every store** and queries **every historical order ever placed** older than 30 minutes (`where('timestamp', '<=', cutoff)` with no `status == 'Pending Payment'` filter!). And `vercel.json` only runs it once per day (`0 3 * * *`), meaning abandoned online carts lock merchant stock for up to **24 hours**.
4. **Do NOT advertise "ZATCA Phase 2" to Saudi merchants yet:**
   - `src/services/zatcaPhase2Engine.ts` uses the wrong elliptic curve (`prime256v1` instead of ZATCA's mandatory `secp256k1`), lacks C14N11 XML canonicalization and XML escaping, puts the invoice signature into Tag 9 instead of the CA certificate signature, and has no FATOORA CSR/CSID onboarding or clearance/reporting API. Advertising this as Phase 2 compliant is a real legal liability in KSA. Market **ZATCA Phase 1 (Simplified QR)** honestly until Phase 2 is truly certified.
5. **Architecture drift & "God Files" are slowing you down and causing subtle mismatches:**
   - You are carrying **four overlapping paradigms** in one repo: Firebase + Vercel Serverless + a 1,201-line standalone `server.ts` (Baileys WhatsApp + local JSON files) + Capacitor Android/iOS + `db/schema.sql`.
   - Five files exceed 1,700 lines — led by `SettingsTab.tsx` (**3,863 lines**), `storeManager.ts` (**2,204 lines**), `App.tsx` (**1,883 lines**), `StoreDashboard.tsx` (**1,796 lines**), and `CheckoutModal.tsx` (**1,777 lines**).
   - That complexity is already causing silent production mismatches: e.g., `MerchantCaptainsDirectory` queries `collection(db, 'captains')` which `firestore.rules` **denies** to all merchants; `refundOrder.ts` looks up `pData.secretKey` and misses `pData.moyasarSecretKey`; `createShipment.ts` hardcodes Aramex to sandbox mode (`true`); and `tests/simulationKit.test.ts` is currently timing out at 60s.

---

## 2. Live Verification Results

| Check | Command | Result | Key Observations |
| :--- | :--- | :--- | :--- |
| **TypeScript Typecheck** | `npm run lint` (`tsc --noEmit`) | **PASS (0 errors)** | Clean types across `src/` and `api/` on TS 7.0.2. |
| **Test Suite** | `npm test` (`vitest run`) | **42/43 files PASS (310/311 tests)** | **1 FAIL:** `tests/simulationKit.test.ts` timed out at 60,000ms on the 16-step E2E runner. Also noticed mock drift warning in `_notificationEngine` (`hasFirebaseAdminCredentials`). |
| **Production Build** | `npm run build` (`vite build`) | **PASS (1.73s)** | 2,205 modules transformed. Emits Vite native-config extension warnings for `server.ts` and `storeStorage.ts`. |
| **Git Secret Hygiene** | `git ls-files .env* data/stores.json` | **PASS** | No `.env`, `.env.local`, or `data/stores.json` tracked in Git. |

### Production Bundle Breakdown (`dist/assets`)
- **Eagerly loaded on shopper storefront visit:**
  - `firebase-firestore-*.js`: **449.5 KB** (137.7 KB gzip)
  - `index-*.js`: **326.2 KB** (94.1 KB gzip)
  - `react-vendor-*.js`: **202.0 KB** (64.8 KB gzip)
  - `index-*.css`: **108.7 KB** (17.8 KB gzip)
  - `firebase-auth-*.js`: **105.5 KB** (32.5 KB gzip)
  - **Total initial storefront payload:** **~1.19 MB uncompressed (~347 KB gzip)** — heavy for Saudi mobile shoppers on 4G, especially because `firebase-auth` (105 KB) is loaded eagerly for anonymous shoppers who don't sign in.
- **Lazy-loaded chunks (good code splitting, but oversized merchant bundle):**
  - `merchant-builder-*.js`: **474.0 KB** (120.2 KB gzip)
  - `merchant-admin-*.js`: **90.0 KB** (25.3 KB gzip)
  - `CheckoutModal-*.js`: **52.1 KB** (13.5 KB gzip)

---

## 3. Prioritized Launch-Blocker Checklist (P0 / P1 / P2)

### P0 — MUST FIX BEFORE ONBOARDING A SINGLE PAYING MERCHANT

| # | Severity | Finding | Exact Location | Why It's a Launch Blocker |
| :--- | :--- | :--- | :--- | :--- |
| **P0-1** | **CRITICAL** | **Unauthenticated direct Firestore writes bypass `/api/createOrder` & spoof `Paid` tracking** | `firestore.rules:83-92`, `firestore.rules:135-149` | Any anonymous client can directly create `stores/{storeId}/orders/{id}` with `grandTotal: 0` (bypassing Turnstile, stock deduction, pricing, and rate limits) AND create `tracking/{id}` with `status: 'Paid'`. Lock both `allow create: if false;` so only Admin SDK (`/api/createOrder`) writes them. |
| **P0-2** | **CRITICAL** | **Unauthenticated driver order hijacking & cancellation** | `api/_handlers/updateOrderStatus.ts:128-157` | `source: 'driver'` with `status: 'Out for Delivery'` requires **zero auth**. Any attacker can overwrite `courierName`, `courierPhone`, `trackingNotes`, and even `driverSettled: true` on any order in any store — then use that hijacked `courierPhone` to cancel the order and trigger `restockItems: true`. |
| **P0-3** | **CRITICAL** | **Webhook idempotency poisoning causes silent lost payments** | `api/_handlers/moyasarWebhook.ts:130-176`, `api/_handlers/paylinkWebhook.ts:101-140` | `webhook_idempotency_keys` is committed **before** reconciliation succeeds. A transient gateway/DB error returns 500, and the gateway's retry is silently swallowed as `200 OK (already processed)`, leaving paid orders permanently unpaid. Move idempotency creation *inside* the reconciliation transaction (or delete key on failure). |
| **P0-4** | **CRITICAL** | **`paylinkWebhook.ts` fails OPEN when secret is unset** | `api/_handlers/paylinkWebhook.ts:82-99` | If neither `privateData.paylinkWebhookSecret` nor `PAYLINK_WEBHOOK_SECRET` is set, webhook signature verification is skipped completely (allowing unauthenticated collectionGroup scans & Paylink API abuse). Fail closed like `moyasarWebhook.ts`. |
| **P0-5** | **CRITICAL** | **`releaseExpiredOrders` cron scans ALL historical orders + runs only 1x/day** | `api/_handlers/releaseExpiredOrders.ts:36-46`, `vercel.json:107-112` | Queries every order older than 30 minutes across every store without filtering `status == 'Pending Payment'` — guaranteed Firestore read-cost explosion and Vercel function timeout as orders grow. Use a `collectionGroup('orders')` query filtered by `status == 'Pending Payment'` + composite index, and trigger every 10–15 min. |
| **P0-6** | **CRITICAL** | **ZATCA Phase 2 engine is non-compliant (legal/regulatory risk)** | `src/services/zatcaPhase2Engine.ts:59-231` | Uses `prime256v1` instead of `secp256k1`, no C14N11 XML canonicalization, no XML escaping (XML injection), duplicates Tag 7 into Tag 9 instead of CA cert signature, and has no FATOORA CSR/CSID/reporting integration. Disable/hide Phase 2 claims in UI until genuinely certified; offer Phase 1 QR only. |
| **P0-7** | **CRITICAL** | **VAT-exclusive (`pricesIncludeVat: false`) math bug in `createOrder.ts`** | `api/_handlers/createOrder.ts:439-449` | When `pricesIncludeVat === false`, `vatAmount` is calculated as `grandTotal * effectiveRate` but **never added to `grandTotal`**, causing invoice/gateway mismatch and undercharging the customer by 15%. |

---

### P1 — FIX BEFORE OR IMMEDIATELY AFTER SOFT LAUNCH

| # | Area | Finding | Exact Location |
| :--- | :--- | :--- | :--- |
| **P1-1** | **Payments** | `refundOrder.ts` checks `pData.secretKey` only and misses `pData.moyasarSecretKey` (inconsistent with `_paymentReconcile.ts`), plus has no rate limiting. | `api/_handlers/refundOrder.ts:127-133` |
| **P1-2** | **Payments** | `createPaylinkInvoice.ts` accepts arbitrary client-supplied `callBackUrl` and `cancelUrl` without origin validation (Open Redirect / phishing vector after payment). | `api/_handlers/createPaylinkInvoice.ts:22-120` |
| **P1-3** | **Security** | `verifyWebhookSignature` calls `crypto.timingSafeEqual` without checking equal buffer lengths first — malformed signatures throw unhandled `RangeError` (500). | `api/_security.ts:397` |
| **P1-4** | **Security** | `firestore.rules` on `captains/{captainId}` `allow create` does not enforce `request.auth.uid == captainId`, allowing any signed-in user to spam or pre-claim another UID's captain doc. | `firestore.rules:160-165` |
| **P1-5** | **Broken Feature** | `MerchantCaptainsDirectory` calls `getDocs(collection(db, 'captains'))`, which `firestore.rules` denies to all non-platform-owners (`allow list: if isPlatformOwner()`). Merchants see an empty directory in prod! | `src/services/captainService.ts:63-64`, `firestore.rules:159` |
| **P1-6** | **Auth / Ops** | `PLATFORM_OWNER_EMAIL` (`gaberibra48@gmail.com`) is hardcoded in client JS while Firestore checks custom claim `request.auth.token.role == 'platform_owner'`. Align both via custom claims and remove hardcoded personal email from client bundle. | `src/utils/security.ts:63-73`, `firestore.rules:153-155` |
| **P1-7** | **Shipping** | `createShipment.ts` hardcodes Aramex to sandbox mode (`new AramexCarrierProvider(accNo, pwd, true)`). | `api/_handlers/createShipment.ts:96` |
| **P1-8** | **Inventory** | `createOrder.ts` falls back to legacy `storeData.products` array for reading stock, but only persists stock decrements to the `products` subcollection — legacy-array stores silently never decrement stock. | `api/_handlers/createOrder.ts:268-319` |
| **P1-9** | **Bot Protection** | `createOrder.ts` skips Turnstile verification in production if `TURNSTILE_SECRET_KEY` is accidentally unset (fails open instead of fail-closed). | `api/_handlers/createOrder.ts:93-113` |
| **P1-10** | **Defaults** | `DEFAULT_SETTINGS` hardcodes public Paylink sandbox credentials with `enableOnlinePayments: true`, causing brand-new stores to display live-looking card checkout pointing at Paylink sandbox. | `src/services/storeStorage.ts:49-55` |
| **P1-11** | **Tests / CI** | Fix `tests/simulationKit.test.ts` 60s timeout and add `GEMINI_API_KEY` to `.env.example`. | `tests/simulationKit.test.ts`, `.env.example` |

---

### P2 — POST-LAUNCH ARCHITECTURAL & PERFORMANCE IMPROVEMENTS

1. **Decompose the 5 God Files:** Split `SettingsTab.tsx` (3,863 lines), `storeManager.ts` (2,204 lines), `App.tsx` (1,883 lines), `StoreDashboard.tsx` (1,796 lines), and `CheckoutModal.tsx` (1,777 lines) into domain modules/hooks.
2. **Trim Shopper Storefront Bundle:** Lazy-load `firebase/auth` (105 KB) so anonymous shoppers never download it; consider lightweight REST/API reads for public storefronts to avoid shipping the 450 KB `firebase/firestore` SDK on initial page load.
3. **Remove Production Auth Fallback Trap:** Disable `storelink_local_accounts_v2` localStorage password auth in production (`import.meta.env.PROD`) so merchants never get silently trapped in an offline browser-only account that fails API calls.
4. **Archive/Quarantine Non-Prod Runtimes:** Move `server.ts`, `db/schema.sql`, and `data/` into a clearly separated `tools/local-server/` or `legacy/` folder so developers and build tools don't trip over dual-runtime drift.
5. **Observability & Alerting:** Add structured error tracking (e.g., Sentry) and webhook dead-letter alerting — currently errors only go to `console.error` in ephemeral Vercel logs.

---

## 4. Full SWOT Report (Quick-eCommerce — Pre-Launch KSA/GCC Market)

### S — Strengths (Internal Advantages)
- **Authentic Saudi/GCC Product-Market DNA:** Native Arabic-Indic digits, Saudi phone normalization, city/radius matching, Moyasar + Paylink + Mada + Apple Pay + COD + Bank Transfer receipt upload, and Arabic AI copywriting.
- **High-Leverage Serverless Unit Economics:** Firebase Hosting + Firestore + consolidated Vercel Serverless (`api/index.ts`) delivers near-zero idle cost per merchant.
- **Strong Core Commerce Primitives:** Idempotent order creation, atomic stock deduction, cross-order `paymentClaims` anti-replay protection, durable notification outbox (`notificationJobs`), and PDPL Article 18 customer anonymization.
- **Fast Iteration Velocity:** Vite 8 builds in 1.73s, `tsc --noEmit` is clean, and 43 test files provide a strong regression safety net.

### W — Weaknesses (Internal Liabilities)
- **Defense-in-Depth Gaps Between Client Rules & Server API:** `firestore.rules` still permits direct client writes on `orders` & `tracking`, and `updateOrderStatus` leaves the `driver` role unauthenticated.
- **Fragile Webhook & Cron Edge Cases:** Pre-reconciliation idempotency keys (lost payments on retry), fail-open Paylink webhooks, and full-table historical order scans in `releaseExpiredOrders`.
- **Severe Code Concentration ("God Files"):** `SettingsTab.tsx` (3,863 lines) and `storeManager.ts` (2,204 lines) are high-risk maintenance bottlenecks.
- **Unfinished / Overlapping Subsystems:** `server.ts` (Baileys WhatsApp + local JSON), `db/schema.sql`, Capacitor native shells, and a non-compliant `zatcaPhase2Engine.ts`.
- **Heavy Initial Storefront JS Payload:** ~1.19 MB uncompressed (~347 KB gzip) for anonymous shoppers.

### O — Opportunities (External Upside)
- **Massive Micro-Merchant & Social-Commerce Segment in KSA/GCC:** Thousands of Instagram, TikTok, Snapchat, and WhatsApp home-business sellers want a sub-5-minute "link-in-bio to Mada/COD checkout" storefront without Salla/Zid complexity.
- **AI-First Merchant Onboarding:** Gemini (`api/_handlers/generate.ts`) can generate full Arabic product catalogs, SEO metadata, and store copy in seconds.
- **Hyperlocal Delivery & Fractional-Unit Niche:** Native support for fractional units (`kg`, `meter` — honey, fabrics, dates, perfumes, groceries) plus local driver dispatch & COD settlement.
- **Clean Phase-1-to-Phase-2 Compliance Path:** Launch transparently with ZATCA Phase 1 QR invoices now and partner/integrate a certified Phase 2 EGS later.

### T — Threats (External Risks)
- **Regulatory & Legal Liability (ZATCA & SDAIA PDPL):** Marketing non-certified ZATCA Phase 2 XML/signing exposes merchants to ZATCA penalties and destroys platform trust.
- **Payment Disputes & Fraud on Day 1:** Unauthenticated driver order cancellation, open-redirect Paylink callbacks, or silent lost payments will trigger chargebacks and merchant churn.
- **Firestore Cost & Quota Attacks:** Open Firestore `orders`/`tracking` creates, fail-open Turnstile, and unindexed full-history cron scans can spike Firestore bills.
- **Incumbent Competition (Salla, Zid, Shopify):** Winning requires ruthless reliability, mobile speed, and frictionless onboarding for micro-SMEs rather than matching enterprise feature checklists.

---

## 5. Recommended 5-Day Pre-Launch Action Plan

1. **Day 1 — Close Security & Firestore Holes (P0-1, P0-2, P1-4, P1-5, P1-6)**
2. **Day 2 — Bulletproof Payments & Webhooks (P0-3, P0-4, P0-7, P1-1, P1-2, P1-3, P1-10)**
3. **Day 3 — Fix Cron Scalability, Inventory & Shipping (P0-5, P1-7, P1-8, P1-9)**
4. **Day 4 — Compliance Honesty & Verification (P0-6, P1-11)**
5. **Day 5 — Soft Launch with 3–5 Pilot Merchants (live 1-SAR Moyasar/Paylink tests + Vercel/Firestore telemetry)**
