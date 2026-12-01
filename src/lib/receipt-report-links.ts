import { reportReference } from "./report-reference";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Return only app-relative routes. The PDF endpoint still verifies the original
// signature; an old receipt must never mint a fresh link or send its token elsewhere.
export function getReceiptReportLinks(value: unknown) {
  if (typeof value !== "string" || !value) return null;
  let url: URL;
  try {
    url = new URL(value, "https://receipt.invalid");
  } catch {
    return null;
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
  const query = url.searchParams;
  const viewer = /^\/report\/([^/]+)$/.exec(url.pathname);
  const id = viewer?.[1] ?? (url.pathname === "/api/report/pdf" && query.getAll("leadId").length === 1
    ? query.get("leadId") : null);
  const exp = query.get("exp");
  const token = query.get("token");
  if (!id || !uuid.test(id) || query.getAll("exp").length !== 1 || !exp || !/^\d+$/.test(exp)
    || query.getAll("token").length !== 1 || !token || !/^[0-9a-f]{64}$/i.test(token)) return null;
  const expiresAt = Number(exp);
  if (!Number.isSafeInteger(expiresAt) || !Number.isFinite(new Date(expiresAt).getTime())) return null;
  return {
    reference: reportReference(id),
    expiresAt,
    viewer: `/report/${id}?${new URLSearchParams({ exp, token })}`,
    download: `/api/report/pdf?${new URLSearchParams({ leadId: id, raw: "1", download: "1", exp, token })}`,
  };
}
