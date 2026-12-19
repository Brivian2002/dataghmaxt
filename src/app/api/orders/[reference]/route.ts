import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, withPublic } from "@/lib/api";
import { maskPhone } from "@/lib/phone";
import { orderStage, stageProgress, fourStageTracker, type FourStageTrackerView } from "@/lib/state";
import { mashupStage, mashupProgress, refreshMashupFromUpstream } from "@/lib/mashup";
import { refreshPaidOrderStatus } from "@/lib/routing";

/**
 * GET /api/orders/:reference - public order tracking with masked recipient.
 * Serves standard platform orders and MTN MashUp orders (DGH-M- references)
 * with the shared 4-stage tracker view. Live upstream status is refreshed for
 * in-flight MashUp dispatches so the timeline never invents a state.
 */
export const GET = withPublic<{ params: Promise<{ reference: string }> }>(async (_req: NextRequest, { params }) => {
  const { reference } = await params;
  const ref = decodeURIComponent(reference);

  const order = await db.internalOrder.findUnique({
    where: { publicReference: ref },
    include: { actualSupplier: { select: { displayName: true } } },
  });

  if (order) {
    await refreshPaidOrderStatus(ref).catch(() => undefined);
    const fresh = await db.internalOrder.findUnique({
      where: { id: order.id },
      include: { actualSupplier: { select: { displayName: true } } },
    });
    const current = fresh ?? order;
    const stage = orderStage(current.paymentStatus, current.supplierStatus);
    const four: FourStageTrackerView = fourStageTracker(current.paymentStatus, current.supplierStatus);
    return ok({
      reference: current.publicReference,
      sku: current.sku,
      network: current.network,
      capacityGb: current.capacityGb,
      amountMinor: current.sellingPriceMinor,
      currency: current.currency,
      recipient: maskPhone(current.recipient),
      paymentStatus: current.paymentStatus,
      supplierStatus: current.supplierStatus,
      stage,
      progress: stageProgress(stage),
      fourStage: { current: four.step, stages: four.stages, terminal: four.terminal, awaitingPayment: four.awaitingPayment },
      supplierName: current.actualSupplier?.displayName ?? null,
      createdAt: current.createdAt,
      updatedAt: current.updatedAt,
      autoRefresh: !four.terminal,
    });
  }

  const mashup = await db.mashupOrder.findUnique({ where: { publicReference: ref } });
  if (mashup) {
    if (mashup.upstreamRef) await refreshMashupFromUpstream(mashup.publicReference);
    const fresh = await db.mashupOrder.findUnique({ where: { id: mashup.id } });
    if (fresh) {
      const stage = mashupStage(fresh.paymentStatus, fresh.upstreamStatus);
      const progress = mashupProgress(stage);
      const dispatch =
        fresh.upstreamStatus === "completed"
          ? "completed"
          : fresh.upstreamStatus === "upstream_processing"
            ? "supplier_processing"
            : fresh.upstreamStatus === "manual_review" || fresh.upstreamStatus === "failed"
              ? "manual_review"
              : "dispatch_pending";
      const four: FourStageTrackerView = fourStageTracker(fresh.paymentStatus, dispatch);
      return ok({
        reference: fresh.publicReference,
        sku: `MTN-MASHUP-${fresh.dataMb}MB`,
        network: "MTN",
        capacityGb: Number((fresh.dataMb / 1024).toFixed(2)),
        amountMinor: fresh.sellingPriceMinor,
        currency: fresh.currency,
        recipient: maskPhone(fresh.recipient),
        paymentStatus: fresh.paymentStatus,
        supplierStatus: fresh.upstreamStatus,
        stage,
        progress,
        fourStage: { current: four.step, stages: four.stages, terminal: four.terminal, awaitingPayment: four.awaitingPayment },
        supplierName: "DataGHmart",
        bundleSummary: `${fresh.dataMb >= 1024 ? `${(fresh.dataMb / 1024).toFixed(2)} GB` : `${fresh.dataMb} MB`} data · ${fresh.onnetMinutes} MTN mins · ${fresh.offnetMinutes} other-network mins · ${fresh.sms} SMS · ${fresh.validityDays} days`,
        upstreamNote: fresh.upstreamNote?.startsWith("dispatching:") ? null : fresh.upstreamNote,
        createdAt: fresh.createdAt,
        updatedAt: fresh.updatedAt,
        autoRefresh: !four.terminal,
      });
    }
  }

  return err("Order not found", 404);
});
