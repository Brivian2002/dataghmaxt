# DataGHmart migration source notes

Checked on 2026-12-14.

## Legacy public original page (historical, not the current customer source)
URL: https://www.datamartgh.shop/mtnup2u

Observed (public rendered page): DataMart-branded MTN Data Bundles page; an initial "Price Update" announcement dialog with a "Got it" dismiss button; a separate December promo notice stating promo prices run until 31 December and prices may return to normal on 1 January; bundle-size cards; two selector tabs labeled "Data Bundles" and "MTN MashUp"; verification/how-to-buy/delivery notes; existing footer, WhatsApp/community links, account, profile, referral and transaction links.

The older `datamartgh.shop/mtnup2u` page showed MTN 1GB GH₵3.99 and 2GB GH₵8.00 at inspection. Those are historical observations for a different storefront and must not be used for the current CheapData shop.

## Public products API currently used by the new app
URL pattern: https://api.datamartgh.shop/api/v1/agent-stores/stores/brivian-ltd/products

Read-only unauthenticated request returns the current customer store's product rows (`_id`, `network`, `capacity`, `sellingPrice`, `guestSellingPrice`, `wasPrice`, `isOnSale`, `isActive`, `inStock`). The current source implementation reads it with `cache: "no-store"`, uses the published customer price and former price, and filters availability. The verified customer page prices and the live response match; the previous claim that these differed compared against the wrong legacy storefront and is superseded by the current-shop correction below.

## Existing dashboard
User-provided URL: https://www.datamartgh.shop/store/developer
My Browser connector is present in this task's session config but disabled. The public browser view cannot inspect authenticated dashboard data. Do not guess external admin redirects or claim authenticated inspection until My Browser is enabled and connected.

## Additional verified feeds and existing-site destinations

Public feeds rechecked on 2026-12-14:
- The separate `https://api.datamartgh.shop/api/system-settings/public-pricing` is for an older pricing surface and returns different values; it is not the CheapData customer-shop source.
- The generic `https://api.datamartgh.shop/api/combo/packages` returned GH₵13 / GH₵23 for the opening MashUp packages, unlike the current customer page. The old `/api/pack-890/package` is likewise not part of the current CheapData catalogue. Neither endpoint should power this storefront.
- The rendered original storefront has three tabs: Data Bundles, MTN MashUp, and 890MB Pack. Its user-verification notice and delivery/terms notes are also visible.
- The older DataMart sign-in and account URLs belong to a different storefront and are superseded by the CheapData routes listed below.
- The user-provided `/store/developer` remains a separately labeled admin dashboard handoff and was not inspected while authenticated.

Environment limitation: the local Python client returned HTTP 403 for the pricing endpoint, but Node's server-side `fetch` (the runtime used by the Next.js app) returned HTTP 200 for the customer-pricing, MashUp, and 890MB endpoints on this check. Storefront code must fail closed if it cannot obtain a current published price rather than displaying a stale database snapshot. Verify the same requests from the deployed Vercel runtime before public launch.

## User-corrected source of truth: customer-facing CheapData shop

The user clarified on 2026-12-14 that pricing and purchase flow must follow the customer-facing store people actually use, not the agent dashboard or the older `datamartgh.shop/mtnup2u` page. Verified public pages:
- Main shop: `https://www.cheapdata.shop/shop/brivian-ltd`
- Standard catalogue: `https://www.cheapdata.shop/shop/brivian-ltd/products`
- MashUp: `https://www.cheapdata.shop/shop/brivian-ltd/mashup`

The customer-visible standard catalogue showed MTN 1GB GH₵4.89 (former GH₵5.00), MTN 2GB GH₵9.50 (former GH₵10.00), and subsequent prices. Its announcement says the promotion ends 31 December 2026, and advises first-time recipients to start with 1GB.

The customer-visible MashUp page showed 12 packages, beginning at GH₵12.50 (511MB, 176 MTN mins, 22 other-network mins, 45 SMS) and GH₵22.50 (1015MB, 353 MTN mins, 88 other-network mins, 88 SMS), all valid 30 days. The generic endpoint `https://api.datamartgh.shop/api/combo/packages` returns GH₵13.00 / GH₵23.00 instead and is therefore the wrong source for this customer-facing page. The exact matching feed is `https://api.datamartgh.shop/api/v1/agent-stores/stores/brivian-ltd/mashup`; response `data.available:true`, `data.products` has 12 items and `sellingPrice` values matching the public page.

The MashUp response's `title`/`comboCost` can show the nominal combo cost (for example, title `MTN MashUp ₵10`) rather than the customer amount. Use `sellingPrice` for the displayed amount and label options by data size to avoid presenting cost as retail price. Standard bundle purchase IDs are the `_id` field from the customer store products feed.

The standard catalogue API `https://api.datamartgh.shop/api/v1/agent-stores/stores/brivian-ltd/products` returns the same public customer price displayed on `/shop/brivian-ltd/products`; a YELLO 1GB row had `sellingPrice:4.89`, `wasPrice:5`, `isActive:true`, `inStock:true`. Use this live store feed, not the separate global `/api/system-settings/public-pricing` table (which returns a different GH₵3.99 MTN 1GB price for a different older storefront).

Current public customer routes from the CheapData shop footer: `/shop/brivian-ltd/join` (reseller sign-up), `/shop/brivian-ltd/agent-login` (reseller login), `/shop/brivian-ltd/orders/search` (track order), `/shop/brivian-ltd/products` (prices), and `/shop/brivian-ltd/mashup` (MashUp). The normal purchase API in the new app currently creates the purchase through the existing store's `/purchase/initialize` endpoint, which returns a Paystack authorization URL; it remains a server-side handoff to that established merchant payment flow. Standard checkout uses the customer feed's current product ID and fails if the live price no longer matches the quoted amount.

This current CheapData source section supersedes any historical observations above. Standard products and MashUp are read fresh with `cache: "no-store"`; quotes use the same current standard product price, and checkout rechecks that price before creating a provider-hosted payment authorization.
