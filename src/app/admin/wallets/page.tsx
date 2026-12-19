import { db } from "@/lib/db";
import { AdminWalletLive } from "@/components/admin-wallet-live";

export const metadata = { title: "Supplier Wallets" };

export default async function AdminWalletsPage() {
  const suppliers = await db.supplier.findMany({ orderBy: { createdAt: "asc" } });
  const wallets = await Promise.all(suppliers.map(async (supplier) => {
    const snapshots = await db.walletSnapshot.findMany({
      where: { supplierId: supplier.id },
      orderBy: { capturedAt: "desc" },
      take: 12,
    });
    const serialize = (snapshot: (typeof snapshots)[number]) => ({
      id: snapshot.id,
      depositMinor: snapshot.depositMinor,
      earningsAvailableMinor: snapshot.earningsAvailableMinor,
      earningsPendingMinor: snapshot.earningsPendingMinor,
      capturedAt: snapshot.capturedAt.toISOString(),
    });
    return {
      id: supplier.id,
      displayName: supplier.displayName,
      internalCode: supplier.internalCode,
      storeType: supplier.storeType,
      healthStatus: supplier.healthStatus,
      enabled: supplier.enabled,
      latest: snapshots[0] ? serialize(snapshots[0]) : null,
      history: snapshots.map(serialize),
    };
  }));

  return (
    <AdminWalletLive initialWallets={wallets} />
  );
}
