export function publicEstimateInvite(origin: string, referralCode: unknown): string {
  // Start at the public home page, never the receipt URL, signed PDF or address.
  const url = new URL("/", origin);
  if (typeof referralCode === "string" && /^[A-Z0-9_-]{7,8}$/i.test(referralCode)) {
    url.searchParams.set("ref", referralCode.toUpperCase());
  }
  return url.toString();
}
