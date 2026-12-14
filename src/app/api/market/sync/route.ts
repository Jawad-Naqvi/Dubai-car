import { NextResponse } from "next/server";
import { getOrSyncUser } from "@/lib/data/users";
import { MARKET_COOKIE } from "@/lib/market";

/**
 * Aligns the browser's market cookie with the signed-in account's HOME market.
 *
 * The cookie is what client components read to pick currency, brand and
 * regions; the account's home market is the authority. They can disagree after
 * signing in on a new device, after an OAuth round-trip, or when someone signs
 * in from the other country's storefront — which is how an India user used to
 * "land in Dubai". This endpoint is the one place that corrects it.
 *
 *   GET  ?next=/en/dashboard  → set cookie, redirect (used by /post-auth)
 *   POST                       → set cookie, return { market } (client guard)
 */
const ONE_YEAR = 60 * 60 * 24 * 365;

function setMarketCookie(res: NextResponse, market: string) {
  res.cookies.set(MARKET_COOKIE, market, {
    path: "/",
    maxAge: ONE_YEAR,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
  });
}

/** Only same-site relative paths — never an open redirect. */
function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) {
    return "/";
  }
  return raw;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  let next = safeNext(url.searchParams.get("next"));
  const user = await getOrSyncUser().catch(() => null);
  const res = NextResponse.redirect(new URL(next, url.origin));
  if (user) {
    // India is English-only: never leave an India account on an /ar URL.
    if (user.homeMarket === "IN" && /^\/ar(\/|$)/.test(next)) {
      next = next.replace(/^\/ar/, "/en");
      const fixed = NextResponse.redirect(new URL(next, url.origin));
      setMarketCookie(fixed, user.homeMarket);
      return fixed;
    }
    setMarketCookie(res, user.homeMarket);
  }
  return res;
}

export async function POST() {
  const user = await getOrSyncUser().catch(() => null);
  if (!user) return NextResponse.json({ market: null });
  const res = NextResponse.json({ market: user.homeMarket });
  setMarketCookie(res, user.homeMarket);
  return res;
}
