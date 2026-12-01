import "server-only";

import { timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeFourfoldAttributionKey } from "@/lib/attribution";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const FOURFOLD_OUTCOME_RELAY_VERSION = "fourfold-outcomes.v1";
export const FOURFOLD_OUTCOME_RELAY_MAX_LIMIT = 100;
export const FOURFOLD_OUTCOME_RELAY_DEFAULT_LIMIT = 50;
export const FOURFOLD_OUTCOME_RELAY_TOKEN_ENV = "FOURFOLD_OUTCOME_RELAY_SOLARAI_TOKEN";

const FOURFOLD_BRAND = "solarai";
const OUTCOME_TABLE = "fourfold_outcome_relay_events";
const OPAQUE_EVENT_ID_PATTERN = /^[A-Za-z0-9._:-]{8,200}$/;
const ZERO = BigInt(0);
const MAX_PG_INT8 = BigInt("9223372036854775807");

type RelayRow = {
  relay_seq: string | number;
  event_id: string;
  occurred_at: string;
  kind: string;
  attribution_key: string | null;
};

type RepairRow = {
  id: string;
  fourfold_eligible_at: string | null;
  fourfold_attribution_key: string | null;
};

export type FourfoldOutcomeAuth = "ok" | "unconfigured" | "unauthorized";

export function authorizeFourfoldOutcomeRelay(request: Request): FourfoldOutcomeAuth {
  const expected = process.env[FOURFOLD_OUTCOME_RELAY_TOKEN_ENV]?.trim();
  if (!expected) return "unconfigured";

  const authorization = request.headers.get("authorization")?.trim() ?? "";
  if (!authorization.startsWith("Bearer ")) return "unauthorized";
  const actual = authorization.slice("Bearer ".length);
  if (!actual || actual.length !== expected.length) return "unauthorized";

  // Avoid a plain string comparison for the server-only bearer while keeping
  // the value out of logs and response bodies.
  const actualBytes = Buffer.from(actual, "utf8");
  const expectedBytes = Buffer.from(expected, "utf8");
  if (actualBytes.length !== expectedBytes.length) return "unauthorized";
  return timingSafeEqual(actualBytes, expectedBytes) ? "ok" : "unauthorized";
}

export function parseFourfoldOutcomeLimit(value: string | null): number | null {
  if (value === null) return FOURFOLD_OUTCOME_RELAY_DEFAULT_LIMIT;
  if (!/^(?:[1-9]|[1-9][0-9]|100)$/.test(value)) return null;
  return Number(value);
}

export function parseFourfoldOutcomeCursor(value: string | null): bigint | null {
  if (value === null) return ZERO;
  if (!value || value.length > 100 || !value.startsWith("v1_")) return null;

  let decoded: string;
  try {
    decoded = Buffer.from(value.slice(3), "base64url").toString("utf8");
  } catch {
    return null;
  }
  if (!/^relay:[1-9][0-9]*$/.test(decoded)) return null;

  try {
    const sequence = BigInt(decoded.slice("relay:".length));
    return sequence > ZERO && sequence <= MAX_PG_INT8 ? sequence : null;
  } catch {
    return null;
  }
}

export function fourfoldOutcomeCursor(sequence: bigint | string | number): string {
  const value = typeof sequence === "bigint" ? sequence : BigInt(sequence);
  if (value <= ZERO || value > MAX_PG_INT8) throw new Error("Invalid relay sequence.");
  return `v1_${Buffer.from(`relay:${value.toString()}`, "utf8").toString("base64url")}`;
}

export type FourfoldOutcomeInput = {
  eventId: string;
  leadId: string;
  occurredAt: string;
  attributionKey?: string | null;
};

/**
 * Insert the ID-only pull event independently of the best-effort push cursor.
 * A unique event and lead ID make retries safe and preserve one sequence row.
 */
export async function queueFourfoldOutcome(
  supabase: SupabaseClient,
  input: FourfoldOutcomeInput,
) {
  const eventId = input.eventId.trim();
  const leadId = input.leadId.trim();
  const occurredAt = input.occurredAt.trim();
  if (
    !OPAQUE_EVENT_ID_PATTERN.test(eventId) ||
    !leadId ||
    !Number.isFinite(Date.parse(occurredAt))
  ) {
    return false;
  }

  try {
    const { error } = await supabase.from(OUTCOME_TABLE).upsert(
      {
        event_id: eventId,
        brand_key: FOURFOLD_BRAND,
        lead_id: leadId,
        occurred_at: occurredAt,
        kind: "accepted_lead",
        attribution_key: normalizeFourfoldAttributionKey(input.attributionKey),
      },
      { onConflict: "event_id", ignoreDuplicates: true },
    );
    if (error) {
      logOutcomeError("queue", error);
      return false;
    }
    // Advance the pending marker only after the durable ledger row exists.
    // If this update is interrupted, repair simply replays the idempotent
    // upsert and retries the marker, so a small first-page batch cannot starve
    // later eligible rows.
    const marker = await supabase
      .from("leads")
      .update({ fourfold_relay_queued_at: occurredAt })
      .eq("id", leadId)
      .is("fourfold_relay_queued_at", null);
    if (marker.error) logOutcomeError("mark", marker.error);
    return true;
  } catch (error) {
    logOutcomeError("queue", error);
    return false;
  }
}

/**
 * Repair only consultation rows marked by the current handler. The marker is
 * NULL for historical/report-only rows and is never inferred from contact or
 * report fields.
 */
export async function repairFourfoldOutcomes(
  supabase: SupabaseClient,
  limit = FOURFOLD_OUTCOME_RELAY_MAX_LIMIT,
) {
  const { data, error } = await supabase
    .from("leads")
    .select("id, fourfold_eligible_at, fourfold_attribution_key")
    .eq("quote_requested", true)
    .eq("installer_contact_consent", true)
    .not("fourfold_eligible_at", "is", null)
    .is("fourfold_relay_queued_at", null)
    .order("fourfold_eligible_at", { ascending: true })
    .limit(Math.max(1, Math.min(limit, FOURFOLD_OUTCOME_RELAY_MAX_LIMIT)));

  if (error) throw new Error("fourfold_outcome_repair_read_failed");

  let repaired = 0;
  for (const row of (data ?? []) as RepairRow[]) {
    if (
      !row.id ||
      !OPAQUE_EVENT_ID_PATTERN.test(row.id) ||
      !row.fourfold_eligible_at ||
      !Number.isFinite(Date.parse(row.fourfold_eligible_at))
    ) {
      continue;
    }
    if (
      await queueFourfoldOutcome(supabase, {
        eventId: row.id,
        leadId: row.id,
        occurredAt: row.fourfold_eligible_at,
        attributionKey: row.fourfold_attribution_key,
      })
    ) {
      repaired += 1;
    }
  }
  return repaired;
}

export async function readFourfoldOutcomes(
  supabase: SupabaseClient,
  cursor: bigint,
  limit: number,
) {
  const { data, error } = await supabase
    .from(OUTCOME_TABLE)
    .select("relay_seq, event_id, occurred_at, kind, attribution_key")
    .eq("brand_key", FOURFOLD_BRAND)
    .gt("relay_seq", cursor.toString())
    .order("relay_seq", { ascending: true })
    .limit(limit + 1);

  if (error) throw new Error("fourfold_outcome_read_failed");

  const rows = ((data ?? []) as RelayRow[]);
  const hasMore = rows.length > limit;
  const pageRows = rows.slice(0, limit);
  const events = pageRows.map((row) => {
    if (row.kind !== "accepted_lead") throw new Error("Invalid outcome kind.");
    const eventId = row.event_id.trim();
    const occurredAt = new Date(row.occurred_at).toISOString();
    if (!OPAQUE_EVENT_ID_PATTERN.test(eventId) || !Number.isFinite(Date.parse(occurredAt))) {
      throw new Error("Invalid outcome row.");
    }
    const attributionKey = normalizeFourfoldAttributionKey(row.attribution_key);
    return {
      id: eventId,
      time: occurredAt,
      kind: "accepted_lead" as const,
      ...(attributionKey ? { attributionKey } : {}),
    };
  });

  const last = pageRows.at(-1);
  return {
    version: FOURFOLD_OUTCOME_RELAY_VERSION,
    events,
    ...(last ? { nextCursor: fourfoldOutcomeCursor(last.relay_seq) } : {}),
    hasMore,
  };
}

export function getFourfoldOutcomeAdminClient() {
  return getSupabaseAdminClient();
}

function logOutcomeError(operation: string, error: unknown) {
  const message = error instanceof Error ? error.message : "provider_error";
  console.warn("[fourfold-outcomes] relay operation unavailable", {
    operation,
    reason: message.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "_").slice(0, 80) || "unknown",
  });
}
