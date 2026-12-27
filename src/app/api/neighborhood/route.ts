import { NextRequest, NextResponse } from "next/server";
import {
  maintenanceModeResponse,
  rateLimitResponse,
} from "@/lib/abuse-protection";
import { enforceRateLimit } from "@/lib/rate-limit";
import { LEAD_STATUS_OPTIONS } from "@/lib/lead-status";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";

// The public counter measures saved requests, not unique people or completed installs.
const publicStatuses = LEAD_STATUS_OPTIONS
  .filter(({ id }) => id !== "test-lead")
  .flatMap(({ id, label }) => [id, label]);

export async function GET(request: NextRequest) {
  const maintenance = maintenanceModeResponse();
  if (maintenance) return maintenance;

  const limit = await enforceRateLimit({
    request,
    route: "api:neighborhood",
    limit: 60,
    windowMs: 60 * 1000,
  });

  if (!limit.allowed) {
    return rateLimitResponse(
      "Report activity is temporarily limited. Please wait and try again.",
      limit.retryAfterSeconds
    );
  }

  return NextResponse.json({
    totalEstimateCount: await getTotalEstimateCount(),
  });
}

async function getTotalEstimateCount() {
  try {
    const supabase = getSupabaseAdminClient();
    const { count, error } = await supabase
      .from("leads")
      .select("id", { count: "exact", head: true })
      .not("report_snapshot", "is", null)
      .in("status", publicStatuses);

    if (error || count === null || count < 10) {
      return null;
    }

    return Math.floor(count / 10) * 10;
  } catch {
    return null;
  }
}
