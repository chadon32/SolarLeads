import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";

test("the public activity count only includes saved, non-test requests and never reveals exact small counts", async t => {
  const env = {
    SUPABASE_URL: "http://127.0.0.1:9",
    SUPABASE_SERVICE_ROLE_KEY: "activity-only-test-fixture",
    MAINTENANCE_MODE: "false",
  };
  const previous = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  let count: number | null = null;
  const reads: { method?: string; url: URL }[] = [];
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.pathname.endsWith("/rpc/enforce_request_rate_limit")) {
      return Response.json([{ allowed: true, current_count: 1 }]);
    }
    reads.push({ method: init?.method, url });
    if (count === null) return new Response(null, { status: 400 });
    return new Response(null, { headers: { "content-range": "*/" + count } });
  });

  const { GET } = await import("../src/app/api/neighborhood/route");
  for (const [total, published] of [[null, null], [0, null], [9, null], [10, 10], [48, 40]] as const) {
    count = total;
    const response = await GET(new NextRequest("http://localhost/api/neighborhood"));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { totalEstimateCount: published });
  }

  assert.equal(reads.length, 5);
  for (const { method, url } of reads) {
    assert.equal(url.origin, env.SUPABASE_URL);
    assert.equal(url.pathname, "/rest/v1/leads");
    assert.equal(method, "HEAD");
    assert.equal(url.searchParams.get("select"), "id");
    assert.equal(url.searchParams.get("report_snapshot"), "not.is.null");
    const statuses = url.searchParams.get("status") ?? "";
    assert.match(statuses, /^in\.\(/);
    assert.match(statuses, /New/);
    assert.match(statuses, /Quote Requested/);
    assert.doesNotMatch(statuses, /test/i);
  }
});
