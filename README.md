# DataGHmart

**Ghana's dual-supplier data-selling platform** — customer storefront, public reseller
storefronts (`dataghmart.com/<username>`), reseller dashboards and Super Admin, running on
**two independent live DataMart Store API suppliers** (DataGHmart SIMPLE + SwiftBundle GH FULL)
with **DataGHmart's own Paystack merchant account** for all customer payments.

> There is **no simulator and no mock gateway** in this codebase. Every integration path —
> catalogue sync, wallet sync, order dispatch, webhook verification, hosted checkout —
> calls the real DataMart Store API / Paystack API as soon as their keys are configured.

---

## Architecture at a glance

| Layer | Implementation |
| --- | --- |
| Framework | Next.js 15 (App Router) + TypeScript + Tailwind |
| Database | PostgreSQL via Prisma (SQLite variant auto-generated for local dev) |
| Suppliers | Live DataMart Store API adapter per store — Bearer auth, `X-Idempotency-Key` on order POST, 60 req/min token bucket, network values `YELLO` / `TELECEL` / `AT_PREMIUM` |
| Routing | Weighted-deficit home assignment (50/50, 60/40, 70/30 configurable in Admin > Routing), 7-point per-order eligibility, reconcile-original-before-fallback on ambiguous outcomes |
| Payments | Paystack hosted checkout (GHS pesewas, card channels), server-side verify + HMAC-SHA512 signed webhook, exactly-once fulfilment |
| Webhooks | `/api/webhooks/datamart/simple|full` (HMAC-SHA256) and `/api/webhooks/payments/paystack` (HMAC-SHA512); persisted + deduplicated before processing |
| Money | Integer pesewas everywhere; platform ledger separate from supplier wallet snapshots |
| Storefronts | `/` customer store, `/<username>` reseller storefront with locked attribution, `/reseller` dashboard, `/admin` Super Admin |

## Environment variables (all required for live operation)

See [.env.example](./.env.example) for the annotated list:

- `DATABASE_URL`, `DATABASE_SSL` — PostgreSQL (Supabase/Neon)
- `AUTH_SECRET`, `APP_BASE_URL`, `CRON_SECRET`
- `DATAMART_API_BASE_URL` — official DataMart Store API host from your store docs
- `DATAMART_SIMPLE_API_KEY`, `DATAMART_SIMPLE_WEBHOOK_SECRET` — DataGHmart SIMPLE store
- `DATAMART_FULL_API_KEY`, `DATAMART_FULL_WEBHOOK_SECRET` — SwiftBundle GH FULL store
- `SUPPLIER_SIMPLE_ENABLED` / `SUPPLIER_FULL_ENABLED` / weights — start SIMPLE first, enable FULL after verifying its store independently
- `PAYSTACK_SECRET_KEY`, `PAYSTACK_PUBLIC_KEY`, `PAYSTACK_WEBHOOK_SECRET` — DataGHmart's own Paystack account
- `ADMIN_EMAIL`, `ADMIN_PASSWORD` — Super Admin login provisioned at build time (password never overwritten once set)

Private credentials are server-side only; nothing is exposed via `NEXT_PUBLIC_*`.

## Financial rule (section 4 of the spec)

Paystack records (customer payments received by DataGHmart) and DataMart wallet records
(supplier deposits used for fulfilment) are **separate ledgers**. Money received on Paystack
never automatically funds a DataMart wallet — supplier deposits and reconciliation are
managed manually/via wallet sync under Admin > Wallets.

## Bootstrap (no demo data)

There is **no seed and no demo dataset** in this repository. A fresh deployment starts
completely empty — the way a real platform should. The bootstrap creates only
the real operational configuration:

- **DataMart store registry** — `datamart_simple` + `datamart_full` rows holding
  credential *references* only (`DATAMART_SIMPLE_API_KEY`, …); enablement is read
  from `SUPPLIER_SIMPLE_ENABLED` / `SUPPLIER_FULL_ENABLED`
- **Routing configuration** — SIMPLE only (100%), FULL disabled, fallback off,
  minimum margin GHS 1.00 until you change it under Admin > Routing
- **Super Admin account** from `ADMIN_EMAIL` / `ADMIN_PASSWORD` environment variables
  (re-running never overwrites an existing password; rotate it in the app; when the
  variables are absent the build logs a warning and the login is provisioned later)

Everything else fills from live integrations only:

| Data | Real source |
| --- | --- |
| Product catalogue | Build-time sync + Admin > Suppliers > **Sync catalogue** (live customer-store API) |
| Wallet balances | Admin > Suppliers > **Test connection** / wallet sync (DataMart Store API) |
| Resellers & storefronts | Open self-registration at `/register` |
| Orders & payments | Real customer checkouts on the existing DataGHmart Paystack checkout |
| Webhook events | Signed server-to-server deliveries from DataMart / Paystack |

Sign in at `/login` with the bootstrap `ADMIN_EMAIL` / `ADMIN_PASSWORD`.

## Deployment build pipeline

Every production build (`npm run build` — forced on Vercel via `buildCommand` in
`vercel.json`) runs, in order:

1. `prisma/deploy-sync.mjs` — syncs the PostgreSQL database schema (`prisma db push`)
   when `DATABASE_URL` is set; skipped for local SQLite development. Pooler hosts
   (`*.pooler.supabase.com`) automatically get `pgbouncer=true` to prevent
   prepared-statement collisions (PostgreSQL 42P05).
2. `prisma/bootstrap.mjs` — verifies the store registry + routing config (idempotent
   upserts) and provisions the Super Admin when `ADMIN_EMAIL`/`ADMIN_PASSWORD` exist.
3. `prisma/sync-simple.mjs` — pulls the live customer-store catalogue (with retries)
   into the canonical `Product` + supplier mapping tables, using the live selling prices.

A deployment whose schema cannot be synced fails hard; catalogue-sync failures are
logged loudly but do not block the deploy (re-run via Admin > Suppliers > Sync).

## Local development

```bash
npm install
npm run db:push:sqlite   # generate SQLite schema, push, bootstrap admin (local preview)
npm run dev              # http://localhost:3000
```

Behaviour without live keys (by design, real code paths):

- Admin > Suppliers > **Sync / Test connection** → real API call → "not configured" error
- Checkout > **Pay** → real Paystack initialize → `gateway_unavailable` until keys exist
- Webhooks → signature verification enforced (unsigned/unknown-signature payloads rejected)

## Go-live checklist

1. Configure all environment variables above.
2. The database schema, store registry and catalogue sync run automatically during
   every Vercel/Netlify build. For other hosts run once:
   `npx prisma db push && npm run db:bootstrap`.
3. Admin > Suppliers: **Test connection** + **Sync catalogue** on SIMPLE; verify wallet balance matches your DataMart dashboard.
4. Enable SIMPLE (`SUPPLIER_SIMPLE_ENABLED=true`), keep FULL disabled; run test purchases with Paystack test keys, then switch to live keys.
5. Verify FULL independently (its own key, catalogue, wallet, webhook), then enable it and set the routing weights.
6. Point a scheduler at `POST /api/cron/reconcile` every 5 minutes with `x-cron-secret` (Vercel cron is pre-configured in `vercel.json`; on Netlify use cron-job.org).
7. Register the webhook URLs in your DataMart store dashboard(s) and Paystack:
   - `https://<your-domain>/api/webhooks/datamart/simple` (and `/full`)
   - `https://<your-domain>/api/webhooks/payments/paystack`
8. Rotate the bootstrap `ADMIN_PASSWORD`, `AUTH_SECRET` and `CRON_SECRET`; verify every login against the live database.

See [DEPLOY.md](./DEPLOY.md) for the full Netlify/Vercel deployment walkthrough.
