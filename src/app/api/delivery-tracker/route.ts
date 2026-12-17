import { NextResponse } from "next/server";
import { developerDeliveryTracker } from "@/lib/datamart";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await developerDeliveryTracker();
  if (!result.ok) {
    return NextResponse.json(
      { error: result.code === "dev_api_not_configured" ? "Live delivery tracking is being configured." : "Live delivery tracking is temporarily unavailable." },
      { status: result.httpStatus && result.httpStatus >= 400 ? result.httpStatus : 503 },
    );
  }
  return NextResponse.json({ status: "success", data: result.data }, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
