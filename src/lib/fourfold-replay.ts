import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  sendFourfoldConversion,
  type FourfoldConversionResult,
} from "@/lib/fourfold-attribution";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

const FOURFOLD_BRAND = "solarai";
const OPAQUE_EVENT_ID_PATTERN = /^[A-Za-z0-9._:-]{8,200}$/;
const MAX_REPLAY_ROWS = 100;
const CLAIM_LEASE_MS = 2 * 60 * 1000;
const BASE_RETRY_DELAY_MS = 15 * 1000;
const MAX_RETRY_DELAY_MS = 60 * 60 * 1000;

type ReplayRow = {
  id: string;
  fourfold_event_id: string | null;
  fourfold_occurred_at: string | null;
  fourfold_attribution_key: string | null;
  fourfold_forwarded_at: string | null;
  fourfold_attempt_count: number | null;
  fourfold_next_attempt_at: string | null;
  fourfold_claimed_at: string | null;
};

type RepairRow = {
  id: string;
  fourfold_eligible_at: string | null;
  fourfold_attribution_key: string | null;
};

type QueueInput = {
  eventId: string;
  occurredAt: string;
  eligibleAt?: string | null;
  attributionKey?: string | null;
  leadId: string;
};

type MarkInput = {
  supabase?: SupabaseClient;
  leadId: string;
  result: FourfoldConversionResult;
  attemptCount?: number;
  now?: Date;
};

export type FourfoldReplaySummary = {
  repaired: number;
  scanned: number;
  claimed: number;
  sent: number;
  retrying: number;
  disabled: number;
};

/**
 * Store only the Fourfold conversion cursor on the accepted consultation row. This is
 * deliberately separate from the lead payload: no contact, property, bill,
 * report, consent, or form fields are read by the replay worker.
 */
export async function queueFourfoldConversion(
  supabase: SupabaseClient,
  input: QueueInput
) {
  const eventId = input.eventId.trim();
  const occurredAt = input.occurredAt.trim();

  if (!OPAQUE_EVENT_ID_PATTERN.test(eventId) || !Number.isFinite(Date.parse(occurredAt))) {
    return false;
  }

  const { error } = await supabase
    .from("leads")
    .update({
      fourfold_brand: FOURFOLD_BRAND,
      fourfold_event_id: eventId,
      fourfold_occurred_at: occurredAt,
      fourfold_eligible_at: input.eligibleAt ?? occurredAt,
      fourfold_attribution_key: input.attributionKey ?? null,
      fourfold_forwarded_at: null,
      fourfold_attempt_count: 0,
      fourfold_next_attempt_at: occurredAt,
      fourfold_last_error: null,
      fourfold_claimed_at: null,
    })
    .eq("id", input.leadId);

  if (error) {
    logReplayError("queue", error);
    return false;
  }

  return true;
}

/**
 * Record one immediate or replay attempt without allowing Fourfold outages to
 * change the accepted lead response. The update contains no lead PII.
 */
export async function markFourfoldConversionAttempt(input: MarkInput) {
  const now = input.now ?? new Date();
  const update: Record<string, string | number | null> = {
    fourfold_claimed_at: null,
  };

  if (input.attemptCount !== undefined) {
    update.fourfold_attempt_count = input.attemptCount;
  }

  if (input.result.status === "sent") {
    update.fourfold_forwarded_at = now.toISOString();
    update.fourfold_next_attempt_at = null;
    update.fourfold_last_error = null;
  } else if (input.result.status === "disabled") {
    update.fourfold_next_attempt_at = new Date(
      now.getTime() + 60 * 60 * 1000
    ).toISOString();
    update.fourfold_last_error = "disabled";
    update.fourfold_forwarded_at = null;
  } else {
    const attemptCount = Math.max(1, input.attemptCount ?? 1);
    const delay = Math.min(
      MAX_RETRY_DELAY_MS,
      BASE_RETRY_DELAY_MS * 2 ** Math.min(8, attemptCount - 1)
    );
    update.fourfold_next_attempt_at = new Date(
      now.getTime() + delay
    ).toISOString();
    update.fourfold_last_error = safeReason(input.result.reason);
    update.fourfold_forwarded_at = null;
  }

  return updateFourfoldCursor(input.supabase, input.leadId, update);
}

/**
 * Replay due ID-only cursors. The scheduled route owns authentication; this
 * function assumes it is called from a server-only worker.
 */
export async function processFourfoldReplay(options?: {
  limit?: number;
  now?: Date;
}) {
  const supabase = getSupabaseAdminClient();
  const now = options?.now ?? new Date();
  const limit = Math.max(1, Math.min(options?.limit ?? 25, MAX_REPLAY_ROWS));
  const staleClaimBefore = new Date(now.getTime() - CLAIM_LEASE_MS).toISOString();
  const nowIso = now.toISOString();

  const repaired = await repairMissingFourfoldCursors(supabase, limit);
  const { data, error } = await supabase
    .from("leads")
    .select(
      "id, fourfold_event_id, fourfold_occurred_at, fourfold_attribution_key, fourfold_forwarded_at, fourfold_attempt_count, fourfold_next_attempt_at, fourfold_claimed_at"
    )
    .not("fourfold_event_id", "is", null)
    .is("fourfold_forwarded_at", null)
    .or(`fourfold_next_attempt_at.is.null,fourfold_next_attempt_at.lte.${nowIso}`)
    .or(`fourfold_claimed_at.is.null,fourfold_claimed_at.lt.${staleClaimBefore}`)
    .order("fourfold_occurred_at", { ascending: true })
    .limit(limit);

  if (error) {
    throw new Error("fourfold_replay_read_failed");
  }

  const rows = (data ?? []) as ReplayRow[];
  const summary: FourfoldReplaySummary = {
    repaired,
    scanned: rows.length,
    claimed: 0,
    sent: 0,
    retrying: 0,
    disabled: 0,
  };

  for (const row of rows) {
    if (
      !row.id ||
      !row.fourfold_event_id ||
      !OPAQUE_EVENT_ID_PATTERN.test(row.fourfold_event_id) ||
      !row.fourfold_occurred_at
    ) {
      continue;
    }

    const attemptCount = Math.max(0, Number(row.fourfold_attempt_count ?? 0)) + 1;
    const claimed = await claimFourfoldCursor(
      supabase,
      row.id,
      nowIso,
      staleClaimBefore,
      attemptCount
    );

    if (!claimed) {
      continue;
    }

    summary.claimed += 1;
    const result = await sendFourfoldConversion({
      eventId: row.fourfold_event_id,
      timestamp: row.fourfold_occurred_at,
      utmId: row.fourfold_attribution_key,
    });
    await markFourfoldConversionAttempt({
      supabase,
      leadId: row.id,
      result,
      attemptCount,
      now,
    });

    if (result.status === "sent") summary.sent += 1;
    else if (result.status === "disabled") summary.disabled += 1;
    else summary.retrying += 1;
  }

  return summary;
}

/**
 * Repair only rows marked by the current handler at explicit consultation
 * opt-in time. The marker is written with the lead insert, so this safely
 * recovers a cursor if the later REST update was interrupted without pulling
 * historic report-only leads into Fourfold.
 */
async function repairMissingFourfoldCursors(
  supabase: SupabaseClient,
  limit: number,
) {
  const { data, error } = await supabase
    .from("leads")
    .select("id, fourfold_eligible_at, fourfold_attribution_key")
    .eq("quote_requested", true)
    .eq("installer_contact_consent", true)
    .not("fourfold_eligible_at", "is", null)
    .is("fourfold_event_id", null)
    .order("fourfold_eligible_at", { ascending: true })
    .limit(limit);

  if (error) throw new Error("fourfold_repair_read_failed");

  let repaired = 0;
  for (const row of (data ?? []) as RepairRow[]) {
    if (
      !row.id ||
      !OPAQUE_EVENT_ID_PATTERN.test(row.id) ||
      !row.fourfold_eligible_at
    ) {
      continue;
    }

    const { data: claimed, error: updateError } = await supabase
      .from("leads")
      .update({
        fourfold_brand: FOURFOLD_BRAND,
        fourfold_event_id: row.id,
        fourfold_occurred_at: row.fourfold_eligible_at,
        fourfold_attribution_key: row.fourfold_attribution_key,
        fourfold_forwarded_at: null,
        fourfold_attempt_count: 0,
        fourfold_next_attempt_at: row.fourfold_eligible_at,
        fourfold_last_error: null,
        fourfold_claimed_at: null,
      })
      .eq("id", row.id)
      .eq("quote_requested", true)
      .eq("installer_contact_consent", true)
      .is("fourfold_event_id", null)
      .select("id")
      .maybeSingle();

    if (updateError) {
      logReplayError("repair", updateError);
      continue;
    }
    if (claimed) repaired += 1;
  }

  return repaired;
}

async function claimFourfoldCursor(
  supabase: SupabaseClient,
  leadId: string,
  nowIso: string,
  staleClaimBefore: string,
  attemptCount: number
) {
  let query = supabase
    .from("leads")
    .update({
      fourfold_claimed_at: nowIso,
      fourfold_attempt_count: attemptCount,
    })
    .eq("id", leadId)
    .is("fourfold_forwarded_at", null);
  query = query.or(
    `fourfold_claimed_at.is.null,fourfold_claimed_at.lt.${staleClaimBefore}`
  );

  const { data, error } = await query.select("id").maybeSingle();
  if (error) {
    logReplayError("claim", error);
    return false;
  }

  return Boolean(data);
}

async function updateFourfoldCursor(
  providedSupabase: SupabaseClient | undefined,
  leadId: string,
  update: Record<string, string | number | null>
) {
  try {
    const supabase = providedSupabase ?? getSupabaseAdminClient();
    const { error } = await supabase
      .from("leads")
      .update(update)
      .eq("id", leadId);

    if (error) {
      logReplayError("mark", error);
      return false;
    }

    return true;
  } catch (error) {
    logReplayError("mark", error);
    return false;
  }
}

function logReplayError(operation: string, error: unknown) {
  const message = error instanceof Error ? error.message : "provider_error";
  console.warn("[fourfold-replay] cursor update unavailable", {
    operation,
    reason: safeReason(message),
  });
}

function safeReason(value: string) {
  const normalized = value.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_");
  return normalized.slice(0, 80) || "unknown";
}
