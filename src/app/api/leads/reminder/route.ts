import { NextResponse } from "next/server";
import { z } from "zod";
import { payloadTooLargeResponse, readJsonWithLimit } from "@/lib/abuse-protection";
import { requireDashboardAuth } from "@/lib/dashboard-auth";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

const instant = z.string().datetime({ offset: true }).nullable();
const reminder = z.object({ leadId: z.string().uuid(), at: instant, expected: instant }).strict();

export async function PATCH(request: Request) {
  const denied = requireDashboardAuth(request);
  if (denied) return denied;
  try {
    const limit = await enforceRateLimit({ request, route: "api:leads:reminder", limit: 30, windowMs: 60_000 });
    if (!limit.allowed) return NextResponse.json({ message: "Too many reminder changes. Try again shortly." }, { status: 429 });
    const body = await readJsonWithLimit(request, 4096);
    if (!body.ok && body.reason === "too_large") return payloadTooLargeResponse("The reminder update is too large.");
    const parsed = reminder.safeParse(body.ok ? body.data : null);
    if (!parsed.success || (parsed.data.at !== null && !(Date.parse(parsed.data.at) > Date.now()))) {
      return NextResponse.json({ message: "Choose a future reminder time or clear the existing reminder." }, { status: 400 });
    }
    const { leadId, at, expected } = parsed.data;
    let update = getSupabaseAdminClient().from("leads").update({ next_follow_up_at: at, updated_at: new Date().toISOString() })
      .eq("id", leadId).eq("installer_contact_consent", true)
      .in("status", ["New", "Contacted", "Quote Requested", "new", "contacted", "quote-requested", "quoted"]);
    update = expected === null ? update.is("next_follow_up_at", null) : update.eq("next_follow_up_at", expected);
    const { data, error } = await update.select("id, next_follow_up_at, updated_at").maybeSingle();
    if (error && error.code !== "PGRST116") throw error;
    if (!data) return NextResponse.json({ message: "This lead or reminder changed. Refresh the dashboard before trying again." }, { status: 409 });
    return NextResponse.json({ id: data.id, at: data.next_follow_up_at, updatedAt: data.updated_at });
  } catch {
    return NextResponse.json({ message: "Could not save the reminder. Refresh to check the saved time before retrying." }, { status: 503 });
  }
}
