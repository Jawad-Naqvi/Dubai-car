import "server-only";
import { cookies, headers } from "next/headers";
import { unstable_rethrow } from "next/navigation";
import { cache } from "react";
import { auth } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { isDbEnabled } from "@/lib/db/enabled";
import { getClerkUser } from "@/lib/clerk-user";
import {
  DEFAULT_MARKET,
  MARKET_COOKIE,
  getMarket,
  isMarketCode,
  marketForHost,
  type Market,
  type MarketCode,
} from "./market";

/**
 * The signed-in user's HOME market, from the Clerk session token, or null when
 * signed out / not yet stamped / the token does not carry metadata.
 *
 * An account belongs to exactly one market (see `ensureHomeMarket` in
 * data/users.ts). When the session says which, it wins over the cookie: the
 * cookie is client-settable, the session is not.
 */
export const getSessionHomeMarket = cache(
  async (): Promise<MarketCode | null> => {
    try {
      const { userId, sessionClaims } = await auth();
      if (!userId) return null;
      const meta = sessionClaims?.metadata as
        | { market?: unknown; role?: unknown }
        | undefined;
      // Platform admins oversee both markets: they are not pinned, and work in
      // whichever market they have selected (the cookie).
      if (meta?.role === "admin") return null;
      if (isMarketCode(meta?.market)) return meta.market;

      // The session token only carries metadata when the Clerk instance is
      // configured to include it. Otherwise use Clerk's record through a
      // short cache (never a call per request)…
      const cu = await getClerkUser(userId);
      if (cu) {
        if (cu.meta.role === "admin") return null;
        if (isMarketCode(cu.meta.market)) return cu.meta.market;
      }
      // …and if Clerk is unavailable or the account is not stamped there yet,
      // our own database, which records every account's market.
      if (isDbEnabled()) {
        const [row] = await db
          .select({ homeMarket: users.homeMarket })
          .from(users)
          .where(eq(users.clerkId, userId))
          .limit(1);
        if (isMarketCode(row?.homeMarket)) return row.homeMarket;
      }
      return null;
    } catch (e) {
      // Never swallow Next's "this route is dynamic" signal — doing so is how
      // a page gets prerendered with the default market baked in.
      unstable_rethrow(e);
      // auth() throws where Clerk middleware did not run (static assets, build).
      return null;
    }
  },
);

/** The market cookie as sent by the browser, or null when absent/invalid. */
export async function getCookieMarket(): Promise<MarketCode | null> {
  try {
    const store = await cookies();
    const raw = store.get(MARKET_COOKIE)?.value;
    return isMarketCode(raw) ? raw : null;
  } catch (e) {
    unstable_rethrow(e);
    // cookies() can throw outside a request scope (e.g. a cron or webhook).
    return null;
  }
}

/**
 * The market for the current request.
 *
 *   1. signed-in user's home market (session) — accounts are pinned to one;
 *   2. the domain, when the market has its own (see marketForHost);
 *   3. the selector cookie;
 *   4. the default (UAE), so a request with no explicit choice behaves exactly
 *      as the UAE-only site always has.
 */
export async function getActiveMarketCode(): Promise<MarketCode> {
  return (
    (await getSessionHomeMarket()) ??
    (await getHostMarket()) ??
    (await getCookieMarket()) ??
    DEFAULT_MARKET
  );
}

/** The market this request's DOMAIN belongs to, if it is a market domain. */
export async function getHostMarket(): Promise<MarketCode | null> {
  try {
    const h = await headers();
    return marketForHost(h.get("x-forwarded-host") ?? h.get("host"));
  } catch (e) {
    unstable_rethrow(e);
    return null;
  }
}

/** Full market config for the current request. */
export async function getActiveMarket(): Promise<Market> {
  return getMarket(await getActiveMarketCode());
}
