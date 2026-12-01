import { NextResponse } from "next/server";
import {
  authorizeFourfoldOutcomeRelay,
  getFourfoldOutcomeAdminClient,
  parseFourfoldOutcomeCursor,
  parseFourfoldOutcomeLimit,
  readFourfoldOutcomes,
  repairFourfoldOutcomes,
} from "@/lib/fourfold-outcomes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const auth = authorizeFourfoldOutcomeRelay(request);
  if (auth === "unconfigured") {
    return NextResponse.json(
      { error: "Outcome relay is not configured." },
      { status: 503, headers: NO_STORE },
    );
  }
  if (auth !== "ok") {
    return NextResponse.json(
      { error: "Unauthorized." },
      {
        status: 401,
        headers: { ...NO_STORE, "WWW-Authenticate": "Bearer" },
      },
    );
  }

  const url = new URL(request.url);
  const cursor = parseFourfoldOutcomeCursor(url.searchParams.get("cursor"));
  const limit = parseFourfoldOutcomeLimit(url.searchParams.get("limit"));
  if (cursor === null || limit === null) {
    return NextResponse.json(
      { error: "Invalid cursor or limit." },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    const supabase = getFourfoldOutcomeAdminClient();
    await repairFourfoldOutcomes(supabase, limit);
    const page = await readFourfoldOutcomes(supabase, cursor, limit);
    return NextResponse.json(page, { status: 200, headers: NO_STORE });
  } catch {
    return NextResponse.json(
      { error: "Outcome relay is temporarily unavailable." },
      { status: 503, headers: NO_STORE },
    );
  }
}
