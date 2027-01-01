import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { getStorefrontCatalogue } from "@/lib/current-store";
import { loadResellerPrices, loadResellerBasePrices, applyResellerPrice } from "@/lib/storefront-pricing";
import { ResellerBulkPurchase } from "@/components/reseller-bulk-purchase";
import { ResellerSiteFooter, ResellerStoreNav } from "@/components/storefront";
import { ThemeToggle } from "@/components/theme-toggle";

export const metadata = { title: "Bulk Bundle Checkout", robots: { index: false, follow: false, googleBot: { index: false, follow: false } } };

export default async function ResellerBulkPurchasePage({ params }: { params: Promise<{ username: string }> }) {
  const { username } = await params;
  const store = await db.reseller.findUnique({
    where: { username: username.toLowerCase() },
    include: { user: { select: { status: true } } },
  });
  if (!store || store.status !== "active" || store.user.status !== "active") notFound();

  const [catalogue, resellerPrices, basePrices] = await Promise.all([
    getStorefrontCatalogue({ resellerId: store.id }),
    loadResellerPrices(store.id),
    loadResellerBasePrices(),
  ]);
  const pricedProducts = catalogue.map((product) => {
    const baseProduct = { ...product, priceMinor: basePrices.get(product.sku) ?? product.priceMinor, originalPriceMinor: null };
    return applyResellerPrice(baseProduct, resellerPrices);
  });
  const storeName = store.storeName ?? `@${store.username}`;

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-40 border-b border-brand-line/70 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
          <Link href={`/${store.username}`} className="min-w-0 truncate text-base font-extrabold tracking-tight text-brand-navy">{storeName}</Link>
          <div className="flex shrink-0 items-center gap-2"><ThemeToggle /><Link href={`/${store.username}`} className="btn-outline btn-sm">Back to store</Link></div>
        </div>
        <div className="mx-auto max-w-6xl px-4 pb-3"><ResellerStoreNav username={store.username} active="products" /></div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:py-10">
        <nav className="text-sm text-brand-muted"><Link href={`/${store.username}`} className="font-semibold text-brand-navy hover:text-brand-goldHover">← {storeName}</Link></nav>
        <div className="mt-5 max-w-3xl">
          <p className="section-eyebrow">Storefront bulk checkout</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-brand-navy sm:text-4xl">Buy bundles for multiple recipients</h1>
          <div className="underline-bar" />
          <p className="mt-4 text-sm leading-relaxed text-brand-muted">Add 2–10 standard data bundles for different Ghana numbers. You will review the verified total and pay once through {storeName}’s secure checkout.</p>
        </div>
        <div className="mt-7">
          <ResellerBulkPurchase products={pricedProducts} resellerCode={store.code} storeName={storeName} />
        </div>
      </main>

      <ResellerSiteFooter storeName={storeName} username={store.username} logoUrl={store.storeLogoUrl} tagline={store.storeTagline} whatsapp={store.storeWhatsApp} supportPhone={store.storeSupportPhone} />
    </div>
  );
}
