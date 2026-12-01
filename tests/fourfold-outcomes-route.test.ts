import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { type TestContext } from "node:test";

const TOKEN = "solar-outcome-relay-test-token";
const FIRST = {
  relay_seq: "1",
  event_id: "123e4567-e89b-12d3-a456-426614174000",
  occurred_at: "2026-11-26T20:00:00.000Z",
  kind: "accepted_lead",
  attribution_key: "bio-solarai-threads-0123456789abcdef",
};
const SECOND = {
  relay_seq: "2",
  event_id: "223e4567-e89b-12d3-a456-426614174000",
  occurred_at: "2026-11-26T20:00:00.000Z",
  kind: "accepted_lead",
  attribution_key: null,
};

let getOutcomes: typeof import("../src/app/api/fourfold/outcomes/route").GET | undefined;

async function loadRoute() {
  getOutcomes ??= (await import("../src/app/api/fourfold/outcomes/route")).GET;
  return getOutcomes;
}

function configureEnvironment(t: TestContext) {
  const keys = [
    "FOURFOLD_OUTCOME_RELAY_SOLARAI_TOKEN",
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
  ] as const;
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  Object.assign(process.env, {
    FOURFOLD_OUTCOME_RELAY_SOLARAI_TOKEN: TOKEN,
    SUPABASE_URL: "http://127.0.0.1:9",
    SUPABASE_SERVICE_ROLE_KEY: "sandbox-service-role-key",
  });
  t.after(() => {
    for (const key of keys) {
      const value = previous[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

function relayRequest(url = "https://solartelligence.com/api/fourfold/outcomes", token = TOKEN) {
  return new Request(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

type FetchOptions = {
  relayRows?: Array<typeof FIRST | typeof SECOND>;
  repairRows?: Array<Record<string, unknown>>;
};

function installSupabaseFetch(t: TestContext, options: FetchOptions = {}) {
  const calls: Array<{ url: URL; method: string; body?: string }> = [];
  const relayRows = options.relayRows ?? [];
  const repairRows = options.repairRows ?? [];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const method = init?.method ?? "GET";
    const body = init?.body === undefined ? undefined : String(init.body);
    calls.push({ url, method, body });
    assert.equal(url.origin, "http://127.0.0.1:9");

    if (url.pathname === "/rest/v1/leads" && method === "GET") {
      assert.equal(url.searchParams.get("select"), "id,fourfold_eligible_at,fourfold_attribution_key");
      assert.equal(url.searchParams.get("quote_requested"), "eq.true");
      assert.equal(url.searchParams.get("installer_contact_consent"), "eq.true");
      assert.equal(url.searchParams.get("fourfold_eligible_at"), "not.is.null");
      assert.equal(url.searchParams.get("fourfold_relay_queued_at"), "is.null");
      return Response.json(repairRows);
    }
    if (url.pathname === "/rest/v1/leads" && method === "PATCH") {
      assert.match(body ?? "", /fourfold_relay_queued_at/);
      return new Response(null, { status: 204 });
    }
    if (url.pathname === "/rest/v1/fourfold_outcome_relay_events" && method === "POST") {
      return Response.json([], { status: 201 });
    }
    if (url.pathname === "/rest/v1/fourfold_outcome_relay_events" && method === "GET") {
      const cursor = url.searchParams.get("relay_seq") ?? "gt.0";
      const threshold = Number(cursor.slice(3));
      return Response.json(relayRows.filter((row) => Number(row.relay_seq) > threshold));
    }
    assert.fail(`Unexpected Supabase request: ${method} ${url.pathname}`);
  });
  return calls;
}

test("the solar outcome route rejects missing or wrong relay credentials", async (t) => {
  configureEnvironment(t);
  const GET = await loadRoute();
  const calls = installSupabaseFetch(t);

  const missing = await GET(relayRequest("https://solartelligence.com/api/fourfold/outcomes", ""));
  assert.equal(missing.status, 401);
  const wrong = await GET(relayRequest("https://solartelligence.com/api/fourfold/outcomes", "wrong-token"));
  assert.equal(wrong.status, 401);
  assert.equal(calls.length, 0);
});

test("report-only and historic fixtures remain absent from a fresh relay", async (t) => {
  configureEnvironment(t);
  const GET = await loadRoute();
  const calls = installSupabaseFetch(t);
  const response = await GET(relayRequest());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    version: "fourfold-outcomes.v1",
    events: [],
    hasMore: false,
  });
  const leadRead = calls.find((call) => call.url.pathname === "/rest/v1/leads");
  assert.ok(leadRead);
  assert.equal(leadRead.url.searchParams.get("quote_requested"), "eq.true");
  assert.equal(leadRead.url.searchParams.get("installer_contact_consent"), "eq.true");
  assert.equal(leadRead.url.searchParams.get("fourfold_eligible_at"), "not.is.null");
});

test("an explicit bio-tagged consultation is relayable without lead fields", async (t) => {
  configureEnvironment(t);
  const GET = await loadRoute();
  const calls = installSupabaseFetch(t, {
    // This fixture represents the only row written by the current handler.
    // A report-only/historic row has no fourfold_eligible_at marker and is not
    // returned by the mocked filtered query.
    repairRows: [{ id: FIRST.event_id, fourfold_eligible_at: FIRST.occurred_at, fourfold_attribution_key: FIRST.attribution_key }],
    relayRows: [FIRST],
  });

  const response = await GET(relayRequest());
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.deepEqual(body.events, [{
    id: FIRST.event_id,
    time: FIRST.occurred_at,
    kind: "accepted_lead",
    attributionKey: FIRST.attribution_key,
  }]);
  assert.deepEqual(Object.keys(body.events[0]).sort(), ["attributionKey", "id", "kind", "time"]);
  assert.doesNotMatch(JSON.stringify(body), /name|email|phone|address|lead_id/i);
  assert.equal(calls.filter((call) => call.method === "POST").length, 1);
});

test("identity cursors preserve same-time ordering and make concurrent/replayed reads identical", async (t) => {
  configureEnvironment(t);
  const GET = await loadRoute();
  installSupabaseFetch(t, { relayRows: [FIRST, SECOND] });

  const [one, two] = await Promise.all([
    GET(relayRequest("https://solartelligence.com/api/fourfold/outcomes?limit=1")),
    GET(relayRequest("https://solartelligence.com/api/fourfold/outcomes?limit=1")),
  ]);
  const oneBody = await one.json();
  const twoBody = await two.json();
  assert.deepEqual(twoBody, oneBody);
  assert.equal(oneBody.events[0].id, FIRST.event_id);
  assert.equal(oneBody.events[0].time, SECOND.occurred_at);
  assert.equal(oneBody.hasMore, true);

  const repeated = await GET(relayRequest("https://solartelligence.com/api/fourfold/outcomes?limit=1"));
  assert.deepEqual(await repeated.json(), oneBody);

  const next = await GET(relayRequest(
    `https://solartelligence.com/api/fourfold/outcomes?cursor=${encodeURIComponent(oneBody.nextCursor)}&limit=1`,
  ));
  const nextBody = await next.json();
  assert.equal(nextBody.events[0].id, SECOND.event_id);
  assert.equal(nextBody.events[0].time, SECOND.occurred_at);
  assert.equal(nextBody.hasMore, false);
});

test("the migration keeps the relay private under RLS", () => {
  const sql = readFileSync("supabase/20261126_fourfold_conversion.sql", "utf8");
  assert.match(sql, /create table if not exists public\.fourfold_outcome_relay_events/i);
  assert.match(sql, /alter table public\.fourfold_outcome_relay_events enable row level security/i);
  assert.match(sql, /revoke all on table public\.fourfold_outcome_relay_events from public, anon, authenticated/i);
  assert.match(sql, /pg_advisory_xact_lock\(748293470301::bigint\)/i);
  assert.match(sql, /leads_fourfold_relay_repair_idx/i);
  assert.match(sql, /bio-solarai-\(threads\|instagram\|facebook\|x\)/i);
});
