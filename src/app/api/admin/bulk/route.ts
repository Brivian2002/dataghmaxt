import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { err, ok, readJson, withAuth } from "@/lib/api";
import { normalizeGhanaPhone, detectNetwork, UPSTREAM_NETWORK } from "@/lib/phone";
import { developerDataPackages, developerBulkPurchase, developerVerifyNumberBulk } from "@/lib/datamart";
import { writeAudit } from "@/lib/audit";

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function newBatchReference(): string {
  const bytes = new Uint8Array(6);
  globalThis.crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += REF_ALPHABET[b % REF_ALPHABET.length];
  return `DGH-B-${s}`;
}

const NETWORK_ALIASES: Record<string, string> = {
  MTN: "MTN", YELLO: "MTN", M: "MTN",
  TELECEL: "TELECEL", VOD: "TELECEL", VODAFONE: "TELECEL", T: "TELECEL",
  AIRTELTIGO: "AIRTELTIGO", AT: "AIRTELTIGO", ATL: "AIRTELTIGO", TIGO: "AIRTELTIGO", A: "AIRTELTIGO",
};

interface Row {
  line: number;
  phone: string; // local 0XXXXXXXXX
  canonical: string; // +233...
  network: string; // canonical MTN | TELECEL | AIRTELTIGO
  capacityGb: number;
  priceMinor: number | null;
  error: string | null;
}

function parseCsv(csv: string): { rows: Row[]; parseErrors: string[] } {
  const rows: Row[] = [];
  const parseErrors: string[] = [];
  const lines = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (const [index, line] of lines.entries()) {
    const parts = line.split(/[,;\t]/).map((p) => p.trim());
    if (index === 0 && /phone|number|network|bundle/i.test(line) && !/^\d/.test(parts[0] ?? "")) continue; // header row
    if (parts.length < 2) {
      parseErrors.push(`Line ${index + 1}: expected "phone,network,gb"`);
      continue;
    }
    const phoneRaw = parts[0];
    const canonical = normalizeGhanaPhone(phoneRaw);
    if (!canonical) {
      parseErrors.push(`Line ${index + 1}: "${phoneRaw}" is not a valid Ghana number`);
      continue;
    }
    const networkInput = (parts[1] ?? "").toUpperCase();
    const network = NETWORK_ALIASES[networkInput] ?? detectNetwork(canonical);
    if (!network) {
      parseErrors.push(`Line ${index + 1}: unknown network "${parts[1]}"`);
      continue;
    }
    const capacityGb = Number(parts[2]);
    if (!Number.isFinite(capacityGb) || capacityGb <= 0 || capacityGb > 100) {
      parseErrors.push(`Line ${index + 1}: bundle size "${parts[2]}" must be in GB (e.g. 1, 2, 5)`);
      continue;
    }
    rows.push({ line: index + 1, phone: `0${canonical.slice(4)}`, canonical, network, capacityGb, priceMinor: null, error: null });
  }
  return { rows, parseErrors };
}

/**
 * POST /api/admin/bulk
 *  confirm=false -> preview: parse + price the CSV against the developer
 *                   wallet's data-package pricing + bulk number pre-check.
 *  confirm=true  -> dispatch via documented /bulk-purchase (max 50 per call;
 *                   the client chunks) and record every recipient honestly.
 */
export const POST = withAuth(async (req: NextRequest, { user }) => {
  const body = await readJson<{ csv?: string; confirm?: boolean }>(req);
  const csv = body.csv ?? "";
  if (!csv.trim()) return err("Paste or upload a CSV first", 422, "csv_required");

  const { rows, parseErrors } = parseCsv(csv);
  if (rows.length === 0) {
    return err(parseErrors.slice(0, 5).join(" · ") || "No valid rows found", 422, "no_valid_rows");
  }

  // Price from the developer-account packages (documented /data-packages).
  const packages = await developerDataPackages();
  const priceFor = (network: string, capacityGb: number): number | null => {
    if (!packages.ok || !packages.data) return null;
    const list = (packages.data as Record<string, Array<{ capacity?: number; price?: number }>>)[UPSTREAM_NETWORK[network] ?? network];
    if (!Array.isArray(list)) return null;
    const match = list.find((p) => Math.abs(Number(p.capacity) - capacityGb) < 1e-9);
    return match?.price != null ? Math.round(match.price * 100) : null;
  };
  for (const row of rows) row.priceMinor = priceFor(row.network, row.capacityGb);

  if (body.confirm && rows.some((row) => row.priceMinor == null)) {
    return err("Live DataMart pricing is unavailable for one or more rows. Preview again when all rows show a price before dispatching.", 409, "bulk_pricing_unavailable");
  }

  if (!body.confirm) {
    // Best-effort bulk number pre-check (non-charging; 100 numbers max).
    let verifyNote: string | null = null;
    if (rows.length <= 100) {
      const check = await developerVerifyNumberBulk(rows.map((r) => r.phone)).catch(() => null);
      if (check?.ok && check.data) {
        const summary = (check.data as { summary?: { total?: number; accepted?: number; rejected?: number } }).summary;
        if (summary) verifyNote = `Pre-check: ${summary.accepted ?? "?"} deliverable, ${summary.rejected ?? "?"} rejected of ${summary.total ?? rows.length}`;
      }
    }
    const totalMinor = rows.reduce((a, r) => a + (r.priceMinor ?? 0), 0);
    return ok({
      preview: true,
      rows,
      parseErrors,
      totalMinor,
      priced: rows.every((r) => r.priceMinor != null),
      verifyNote,
      detail: `Parsed ${rows.length} valid row(s)${parseErrors.length ? `, ${parseErrors.length} problem line(s)` : ""}`,
    });
  }

  // Dispatch: chunk into documented 50-order batches.
  const batchRef = newBatchReference();
  const created = await db.bulkOrder.createMany({
    data: rows.map((r) => ({
      batchRef,
      recipient: r.canonical,
      network: UPSTREAM_NETWORK[r.network] ?? r.network,
      capacityGb: r.capacityGb,
      status: "pending",
      priceMinor: r.priceMinor,
    })),
  });
  if (created.count !== rows.length) return err("Could not record the batch - nothing dispatched", 500, "record_failed");

  const stored = await db.bulkOrder.findMany({ where: { batchRef }, orderBy: { createdAt: "asc" } });
  const results: Array<{ phone: string; network: string; capacityGb: number; status: string; orderReference: string | null; note: string | null }> = [];
  let okCount = 0;
  let failCount = 0;

  for (let i = 0; i < rows.length; i += 50) {
    const chunk = rows.slice(i, i + 50);
    const storedChunk = stored.slice(i, i + 50);
    const res = await developerBulkPurchase(chunk.map((r, j) => ({ phoneNumber: r.phone, network: UPSTREAM_NETWORK[r.network] ?? r.network, capacity: r.capacityGb, ref: `${batchRef}-${i + j + 1}` })));
    if (!res.ok) {
      // Honest per-batch failure: keep rows pending for retry.
      for (const s of storedChunk) {
        await db.bulkOrder.update({ where: { id: s.id }, data: { status: "pending", note: res.message ?? res.code ?? "batch rejected" } });
        results.push({ phone: s.recipient, network: s.network, capacityGb: s.capacityGb, status: "pending", orderReference: null, note: res.message ?? res.code });
      }
      continue;
    }
    const data = res.data as { results?: Array<{ ref?: string; status?: string; orderReference?: string; price?: number; phoneNumber?: string }>; summary?: { successful?: number; failed?: number } } | null;
    const perOrder = new Map((data?.results ?? []).map((r) => [String(r.ref ?? r.phoneNumber ?? ""), r]));
    for (const [j, s] of storedChunk.entries()) {
      const refKey = `${batchRef}-${i + j + 1}`;
      const outcome = perOrder.get(refKey) ?? perOrder.get(s.recipient);
      const status = outcome?.status === "queued" || outcome?.status === "completed" ? "queued" : outcome?.status === "failed" ? "failed" : outcome ? "queued" : "pending";
      await db.bulkOrder.update({
        where: { id: s.id },
        data: {
          status,
          orderReference: outcome?.orderReference ?? null,
          priceMinor: outcome?.price != null ? Math.round(outcome.price * 100) : s.priceMinor,
          note: outcome ? null : "no per-order result returned",
        },
      });
      if (status === "failed") failCount += 1; else if (status === "queued") okCount += 1;
      results.push({ phone: s.recipient, network: s.network, capacityGb: s.capacityGb, status, orderReference: outcome?.orderReference ?? null, note: outcome ? null : "no result" });
    }
  }

  await writeAudit({ actorId: user.id, action: "bulk.dispatched", entityType: "bulk_batch", entityId: batchRef, newValue: { rows: rows.length, okCount, failCount } });
  return ok({
    dispatched: true,
    batchRef,
    results,
    detail: `Batch ${batchRef}: ${okCount} queued, ${failCount} failed, ${rows.length - okCount - failCount} pending`,
  }, 201);
}, ["super_admin", "admin"]);
