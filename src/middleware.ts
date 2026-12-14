import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import createIntlMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";
import { NextResponse } from "next/server";
import { isDbEnabled } from "./lib/db/enabled";
import {
  MARKET_COOKIE,
  getMarket,
  isMarketCode,
  marketForHost,
} from "./lib/market";

const handleI18nRouting = createIntlMiddleware(routing);

/**
 * ONE FRONT DOOR.
 *
 * There is a single sign-in page for every kind of account. Buyers, dealers,
 * freight forwarders and platform admins all authenticate through Clerk at
 * /sign-in; what differs afterwards is only where /post-auth sends them and
 * what their organization is allowed to do.
 *
 * This replaces a second, parallel login: /admin-login accepted a 4-digit PIN
 * (defaulting to "1234") and set a static `dxb_admin` cookie whose expected
 * value defaulted to the literal string "dxb-admin". Anyone could set that
 * cookie by hand and read the whole admin console — the user table, dealer KYC
 * status and revenue — with no account at all. Admin is now a role on a real
 * signed-in identity, granted by invitation, and revocable.
 */

// Local-only convenience. Never loosens anything in a production build.
const DEV_OPEN =
  process.env.NODE_ENV !== "production" &&
  (!isDbEnabled() || process.env.OPEN_DASHBOARDS === "true");

const isProtectedRoute = createRouteMatcher([
  "/(.*)/dashboard(.*)",
  "/dashboard(.*)",
  "/(.*)/admin(.*)",
  "/admin(.*)",
]);

const isAdminRoute = createRouteMatcher(["/(.*)/admin(.*)", "/admin(.*)"]);

export default clerkMiddleware(async (auth, req) => {
  const { pathname } = req.nextUrl;

  // API routes: Clerk context is available (so auth() works in handlers),
  // but they must NOT pass through next-intl locale routing.
  if (pathname.startsWith("/api")) {
    return NextResponse.next();
  }

  const locale = pathname.split("/")[1] || "en";

  // ---- Market isolation -------------------------------------------------
  // An account belongs to one market (publicMetadata.market, carried in the
  // session token). If the browser's market cookie disagrees, correct it here
  // — before anything renders — so a signed-in user never sees the other
  // country's storefront. Signed-out visitors keep whatever they selected.
  if (req.method === "GET") {
    const cookieMarket = req.cookies.get(MARKET_COOKIE)?.value;
    const { sessionClaims } = await auth();
    const meta = sessionClaims?.metadata as
      | { market?: unknown; role?: unknown }
      | undefined;
    // Platform admins oversee both markets and are not pinned to one.
    const home = meta?.role === "admin" ? undefined : meta?.market;
    // On a market's own domain the domain decides (and the cookie is kept in
    // step with it, because client components read the cookie).
    const hostMarket = marketForHost(
      req.headers.get("x-forwarded-host") ?? req.headers.get("host"),
    );
    const pinned = isMarketCode(home) ? home : hostMarket;
    const effective = pinned ?? (isMarketCode(cookieMarket) ? cookieMarket : null);

    let target: URL | null = null;
    // A market only exists in its own languages (India is English-only), so an
    // /ar URL in the India market would render UAE Arabic copy.
    if (
      effective &&
      (routing.locales as readonly string[]).includes(locale) &&
      !getMarket(effective).locales.includes(locale)
    ) {
      target = new URL(req.url);
      target.pathname = pathname.replace(
        /^\/[a-z]{2}(?=\/|$)/,
        `/${getMarket(effective).locales[0]}`,
      );
    }
    const cookieWrong = !!pinned && cookieMarket !== pinned;
    if (target || cookieWrong) {
      const res = NextResponse.redirect(target ?? new URL(req.url));
      if (cookieWrong && pinned) {
        res.cookies.set(MARKET_COOKIE, pinned, {
          path: "/",
          maxAge: 60 * 60 * 24 * 365,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
        });
      }
      return res;
    }
  }

  if (isProtectedRoute(req) && !DEV_OPEN) {
    const { userId, sessionClaims, redirectToSignIn } = await auth();

    // Not signed in: everyone goes to the same sign-in page.
    if (!userId) {
      return redirectToSignIn({ returnBackUrl: req.url });
    }

    // Signed in but not an admin: /admin/* is simply not their area. Send them
    // to their own dashboard rather than a login prompt they cannot satisfy.
    if (isAdminRoute(req)) {
      // Only decide here when the session token actually carries metadata.
      // If the Clerk instance is not configured to include it, the token says
      // nothing about the role; the admin layout then makes the authoritative
      // check server-side (and every admin API checks again on its own).
      const claims = sessionClaims?.metadata as { role?: string } | undefined;
      if (claims !== undefined && claims.role !== "admin") {
        return NextResponse.redirect(new URL(`/${locale}/dashboard`, req.url));
      }
    }
  }

  return handleI18nRouting(req);
});

export const config = {
  matcher: [
    // Run on everything except Next internals and static files…
    "/((?!_next|_vercel|.*\\..*).*)",
    "/",
    // …and explicitly include API routes so auth() has Clerk context.
    "/(api|trpc)(.*)",
  ],
};
