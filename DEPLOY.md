# Deploying DataGHmart

This is a **full-stack Next.js 15 app** (SSR + API routes + Prisma + real Paystack +
real DataMart Store API integrations). It needs a Node.js host — it will NOT run on
static-only hosting. Recommended free tiers:

| Host | Free tier | Notes |
|------|-----------|-------|
| **Netlify** | ✅ | `netlify.toml` included — import from Git works out of the box |
| **Vercel** | ✅ | `vercel.json` included. On the connected Hobby plan, scheduled cron runs at most once per day. |
| **Render / Railway** | ✅ / trial | Build `npm run build`, Start `npm run start` |

## Step 0 — Free PostgreSQL database

Create one `DATABASE_URL`:

- **Supabase** (recommended): supabase.com → New project → Settings → Database → Connection string (URI)
- **Neon**: neon.tech → New project → copy the pooled connection string

URLs from both providers already include `sslmode=require` — leave `DATABASE_SSL` empty.

## Step 1 — Get the code into GitHub (manual upload)

You received `dataghmart.zip` containing the complete site. Upload it to
`github.com/Brivian2002/dataghmaxt` (or a fresh repo):

```bash
unzip dataghmart.zip -d dataghmart && cd dataghmart
git init -b main
git remote add origin https://github.com/Brivian2002/dataghmaxt.git
git fetch origin main && git reset --soft origin/main   # keep existing history
git add -A && git commit -m "DataGHmart - live DataMart SIMPLE+FULL + Paystack"
git push -u origin main
```

Use a GitHub Personal Access Token as the password when prompted
(github.com → Settings → Developer settings → Tokens).

## Step 2 — Netlify (import from Git)

1. app.netlify.com → **Add new site → Import an existing project** → pick the repo.
2. Netlify reads `netlify.toml` automatically (build `npm run build`, Next.js plugin, Node 20). Change nothing.
3. **Site configuration → Environment variables** — add (see `.env.example` for the annotated list):

   | Key | Value |
   |-----|-------|
   | `DATABASE_URL` | your Supabase/Neon connection string |
   | `DATABASE_SSL` | *(empty on Supabase/Neon; `true` only if your DB URL lacks `sslmode`)* |
   | `AUTH_SECRET` | output of `openssl rand -hex 32` |
   | `APP_BASE_URL` | `https://<your-site>.netlify.app` |
   | `ADMIN_EMAIL` | your Super Admin login email (for `db:bootstrap`) |
   | `ADMIN_PASSWORD` | your Super Admin password, min 8 chars (for `db:bootstrap`) |
   | `CRON_SECRET` | output of `openssl rand -hex 16` |
   | `DATAMART_API_BASE_URL` | official DataMart Store API host |
   | `DATAMART_SIMPLE_API_KEY` | DataGHmart SIMPLE store API key |
   | `DATAMART_SIMPLE_WEBHOOK_SECRET` | SIMPLE store webhook secret |
   | `DATAMART_FULL_API_KEY` | SwiftBundle GH FULL store API key |
   | `DATAMART_FULL_WEBHOOK_SECRET` | FULL store webhook secret |
   | `SUPPLIER_SIMPLE_ENABLED` | `true` |
   | `SUPPLIER_FULL_ENABLED` | `false` (enable only after verifying FULL independently) |
   | `SUPPLIER_SIMPLE_WEIGHT` / `SUPPLIER_FULL_WEIGHT` | `50` / `50` |
   | `PAYSTACK_SECRET_KEY` | your Paystack secret key |
   | `PAYSTACK_PUBLIC_KEY` | your Paystack public key |
   | `PAYSTACK_WEBHOOK_SECRET` | your Paystack webhook secret |

4. **Deploy site.** Each build runs the full deployment pipeline automatically:
   `prisma db push` (schema sync, `prisma/deploy-sync.mjs`) → bootstrap (store
   registry + routing + Super Admin) → live catalogue sync → `next build`.
   Schema sync does not use `--accept-data-loss`; if Prisma detects a change
   requiring data loss, or cannot synchronize the schema, the deployment stops
   instead of risking existing users, reseller records, or transaction history.
5. Manual alternative for hosts without build-time env injection, from your machine
   with the same `DATABASE_URL` in `.env`:

   ```bash
   npm install && npx prisma db push && npm run db:bootstrap
   ```

   The bootstrap creates only the real operational config: your Super Admin
   (`ADMIN_EMAIL`/`ADMIN_PASSWORD`), the two DataMart store registry rows and the
   default routing config. No demo data exists — catalogue, wallets, orders and
   storefronts fill exclusively from live integrations (sign in at `/login`).

6. Live at `https://<your-site>.netlify.app` — storefront `/`, reseller `/reseller`,
   admin `/admin`, reseller storefronts `/<username>`.

## Step 3 — Webhooks & cron (required for live payments)

- **Paystack dashboard** → Webhooks URL: `https://<your-domain>/api/webhooks/payments/paystack`
- **DataMart store dashboard(s)** → register, per store:
  - `https://<your-domain>/api/webhooks/datamart/simple`
  - `https://<your-domain>/api/webhooks/datamart/full`
- **Reconcile job**: Vercel runs it via `vercel.json` (the connected Hobby plan allows one run per day, not every five minutes). Signed payment webhooks and checkout-return verification handle immediate Paystack events. On Netlify, create a job at
  cron-job.org → GET at your desired interval → `https://<your-domain>/api/cron/reconcile`
  with header `x-cron-secret: <your CRON_SECRET>`.

## Step 4 — Controlled launch (per spec phases)

1. **SIMPLE first**: set its key, run Admin > Suppliers > Test connection + Sync catalogue,
   confirm the wallet balance matches your DataMart dashboard, enable it, keep FULL disabled.
2. Make a real test purchase with Paystack **test keys**; verify the order reaches the
   SIMPLE store and the webhook marks it completed.
3. **FULL independently**: same verification with its own key/catalogue/wallet/webhook.
4. Enable FULL, then set the routing split (50/50, 60/40, 70/30) in Admin > Routing.
5. Switch Paystack to live keys, rotate the bootstrap `ADMIN_PASSWORD`, `AUTH_SECRET`/`CRON_SECRET`.

> Free-tier note: Supabase/Neon/Netlify free tiers can idle; the first request after idle
> may take a few seconds. For high-frequency commercial fulfilment upgrade the DB plan.
