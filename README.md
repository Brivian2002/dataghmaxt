# DataGHmart

**Ghana's dual-supplier data-selling platform** — customer storefront, reseller dashboard and Super Admin,
powered by two independent DataMart Store API suppliers (DataGHmart SIMPLE + SwiftBundle GH FULL),
hosted Visa card checkout, weighted new-customer allocation and per-order safe routing.

Built from the *Technical Architecture & Implementation Specification* (12 December 2026).

---

## What is implemented

| Spec area | Status |
| --- | --- |
| §1 Executive architecture | Next.js App Router, server-side only secrets, platform-owned records |
| §2 Supplier registry + adapters | `src/lib/suppliers.ts` — live DataMart adapter (Bearer auth, `X-Idempotency-Key`, 60 req/min token bucket) + deterministic **simulator** for sandbox |
| §3 Catalogue normalization | Canonical `Product` SKUs (MTN-1GB …) mapped per store (`YELLO` / `TELECEL` / `AT_PREMIUM`), price-quote snapshots |
| §4 Allocation & routing | Weighted-deficit home assignment (50/50 default), 7-point per-order eligibility, deterministic ranking, home-supplier preference |
| §5 Order lifecycle | payment vs supplier status kept separate, fulfilment claims (DB-unique), idempotent dispatch, reconcile-before-fallback |
| §6 Visa payments | Provider-agnostic adapter — **Paystack** hosted checkout (HMAC-SHA512 webhook) + **mock** sandbox gateway; card data never touches the platform |
| §7 Database | PostgreSQL + Prisma; money in integer pesewas; all core tables incl. ledgers, attempts, snapshots, audit |
| §8 Internal API | `/api/public/*`, `/api/checkout/*`, `/api/payments/*`, `/api/webhooks/*`, `/api/reseller/*`, `/api/admin/*` |
| §9 Interfaces | DataMart-inspired golden storefront (structured), reseller dashboard, Super Admin (suppliers, routing, orders, payments, wallets, catalogue, audit) |
| §10 Webhooks & jobs | Durable deduplicated webhook events; `/api/cron/reconcile` (reconcile + health + wallet snapshots + expire stale checkouts) |
| §11 Vercel | `vercel.json` cron, env table in `.env.example`, server-only secrets |
| §12 Algorithms | `src/lib/routing.ts` mirrors the spec pseudocode |
| §13 Security | Signed sessions, scrypt hashing, role-based access, HMAC webhook verification, masked phones, audit log |

Not yet (by design, per spec §14): live credentials, gateway merchant approval, real purchases.

## Quick start (sandbox / local dev)

```bash
npm install
npm run db:push:sqlite   # SQLite schema + demo seed (no Postgres needed locally)
npm run dev              # http://localhost:3000
```

Demo accounts (seeded):

| Role | Email | Password |
| --- | --- | --- |
| Super Admin | `admin@dataghmart.com` | `Admin@123` |
| Reseller | `reseller@dataghmart.com` | `Reseller@123` |
| Customer | `customer@dataghmart.com` | `Customer@123` |

**Demo payment flow:** Buy Data → enter phone → Pay → sandbox gateway page (`/pay/<ref>`) → pay or simulate
a decline → order tracking. Supplier outcomes (success/failure/timeout) are injected deterministically by the
simulator so fallback and reconciliation paths can be demonstrated.

## Production (PostgreSQL + Vercel)

```bash
cp .env.example .env      # fill real values
npm run db:push:postgres  # against DATABASE_URL (Neon / Vercel Postgres)
npm run build
```

1. Push this repo to GitHub → import into **Vercel**.
2. Set environment variables from `.env.example` (Production env):
   `DATABASE_URL`, `AUTH_SECRET`, `APP_BASE_URL`, `SUPPLIER_MODE=live`, the four
   `DATAMART_*` secrets, `PAYMENT_PROVIDER=paystack` + `PAYSTACK_*` (after merchant approval),
   `CRON_SECRET`.
3. Never prefix secrets with `NEXT_PUBLIC_`; keep supplier + gateway keys server-side only (§11.1).
4. Point the DataMart store webhooks at `/api/webhooks/datamart/simple` and `/api/webhooks/datamart/full`,
   and the gateway webhook at `/api/webhooks/payments/paystack`.
5. Vercel Cron calls `/api/cron/reconcile` every 5 minutes (Hobby plan limits crons to daily — upgrade or
   use an external scheduler for 5-minute cadence).

## Switching from simulator to real suppliers

1. Verify both store keys read-only first (§14 Phase 1): run “Test connection” on
   `/admin/suppliers` after setting `SUPPLIER_MODE=live`, `DATAMART_API_BASE_URL` and the keys.
2. Confirm store profile, wallet balances and catalogues; then enable checkout traffic gradually (§14.2).
3. The routing engine never combines the two stores' deposit balances for eligibility (§2.3 critical rule).

## Design system

DataMart-inspired, locked tokens (`tailwind.config.ts`):

| Token | Value | Use |
| --- | --- | --- |
| `brand.gold` | `#F8A800` | Primary CTAs, highlights, selection |
| `brand.goldHover` | `#E99B00` | Hover states |
| `brand.yellow` | `#FFBF00` | Promotional banners, gradients |
| `brand.goldLight` | `#FFC928` | Soft gold accents |
| `brand.surface` | `#FFFFFF` | Content cards |
| `brand.mist` | `#F0F0F0` | Page background |
| `brand.navy` | `#182838` | Text, sidebar, dark panels, prices |

Yellow-orange gradients are reserved for hero + promo sections; white surfaces and navy panels provide
balance. All three experiences share these tokens.

## Project layout

```
prisma/                 schema.prisma (PostgreSQL canonical) + SQLite variant + seed
src/app/                storefront pages, /admin, /reseller, /pay/[reference] sandbox gateway
src/app/api/            public, checkout, payments, webhooks, reseller, admin, cron routes
src/lib/                env, db, auth, money, phone, state, routing, suppliers, payments, webhooks, catalogue
src/components/         ui, storefront shell, dash shell, buy flow, tracker, admin actions
scripts/swap-prisma.mjs generates the SQLite schema variant from the canonical one
```

## Documentation

- Architecture decisions: see the specification PDF (26 pages) in the project drive.
- Open items that must be verified before launch: spec §15.2 (store API keys per store, gateway
  merchant approval, Visa-only vs card-only, fee bearer, reseller funding model).
