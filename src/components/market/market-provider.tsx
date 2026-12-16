"use client";

import { useHydrated } from "@/components/ui/local-time";
import { createContext, useContext, useCallback, useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { useUser } from "@clerk/nextjs";
import { toast } from "sonner";
import {
  formatMoney,
  getMarket,
  isMarketCode,
  DEFAULT_MARKET,
  MARKETS,
  MARKET_COOKIE,
  type Market,
  type MarketCode,
} from "@/lib/market";

const MarketContext = createContext<Market>(MARKETS[DEFAULT_MARKET]);

function readMarketCookie(): MarketCode | null {
  if (typeof document === "undefined") return null;
  const m = document.cookie.match(
    new RegExp(`(?:^|; )${MARKET_COOKIE}=([^;]*)`),
  );
  const v = m ? decodeURIComponent(m[1]) : null;
  return isMarketCode(v) ? v : null;
}

/**
 * Provides the active market to client components. The server passes its best
 * guess (`code`) for the initial render; because the locale layout is statically
 * rendered, that guess is the default market. After mount we read the actual
 * market cookie on the client and correct it — so UAE (no cookie) never changes
 * and India flips to INR without forcing the whole app into dynamic rendering.
 * Using an effect keeps the first client render identical to the server's, so
 * there is no hydration mismatch.
 */
export function MarketProvider({
  code,
  fixed = false,
  children,
}: {
  code: string;
  /** When true, pin to `code` and ignore the cookie (used to force a subtree,
   *  e.g. a listing detail page, into that listing's own market). */
  fixed?: boolean;
  children: React.ReactNode;
}) {
  const [market, setMarket] = useState<Market>(() => getMarket(code));

  useEffect(() => {
    if (fixed) return;
    const cookie = readMarketCookie();
    if (cookie && cookie !== market.code) setMarket(getMarket(cookie));
  }, [market.code, fixed]);

  return (
    <MarketContext.Provider value={fixed ? getMarket(code) : market}>
      {!fixed && <MarketSessionGuard />}
      {children}
    </MarketContext.Provider>
  );
}

function writeMarketCookie(code: MarketCode) {
  const secure = window.location.protocol === "https:" ? "; secure" : "";
  document.cookie = `${MARKET_COOKIE}=${code}; path=/; max-age=${
    60 * 60 * 24 * 365
  }; samesite=lax${secure}`;
}

/** The signed-in account's home market, or null (signed out / not stamped). */
export function useHomeMarket(): MarketCode | null {
  const { isSignedIn, user } = useUser();
  // The user object only exists once Clerk has loaded in the browser, which can
  // happen BEFORE a streamed part of the page hydrates. Answer exactly as the
  // server did until hydration is over, so the two renders always match.
  const hydrated = useHydrated();
  if (!hydrated || !isSignedIn) return null;
  // Platform admins oversee both markets and may switch freely.
  if (user?.publicMetadata?.role === "admin") return null;
  const m = user?.publicMetadata?.market;
  return isMarketCode(m) ? m : null;
}

/**
 * Keeps the browser in the signed-in account's HOME market.
 *
 * An account belongs to one market. If the market cookie disagrees with it —
 * a new device, a sign-in started from the other country's storefront, an
 * in-page login modal that never passes through /post-auth — this corrects the
 * cookie and reloads once, so the user never sees the other market's currency
 * or data while signed in. A brand-new account has no home market yet; the
 * sync endpoint stamps it from the market they signed up in.
 */
function MarketSessionGuard() {
  const { isLoaded, isSignedIn, user } = useUser();
  const locale = useLocale();

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !user) return;
    if (user.publicMetadata?.role === "admin") return; // not pinned
    let cancelled = false;

    const apply = (home: MarketCode) => {
      if (cancelled) return;
      const cookie = readMarketCookie() ?? DEFAULT_MARKET;
      const wrongLocale = !getMarket(home).locales.includes(locale);
      if (cookie === home && !wrongLocale) return;
      // Reload guard: never loop if the cookie cannot be written.
      const key = `dxb:market-sync:${home}`;
      if (sessionStorage.getItem(key) === window.location.pathname) return;
      sessionStorage.setItem(key, window.location.pathname);
      writeMarketCookie(home);
      if (wrongLocale) {
        const lang = getMarket(home).locales[0];
        window.location.replace(
          window.location.pathname.replace(/^\/[a-z]{2}(?=\/|$)/, `/${lang}`) +
            window.location.search,
        );
      } else {
        window.location.reload();
      }
    };

    const stored = user.publicMetadata?.market;
    if (isMarketCode(stored)) {
      apply(stored);
    } else {
      // First sight of this account: let the server stamp its home market.
      fetch("/api/market/sync", { method: "POST" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j && isMarketCode(j.market)) {
            void user.reload().catch(() => {});
            apply(j.market);
          }
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
    };
  }, [isLoaded, isSignedIn, user, locale]);

  return null;
}

export function useMarket(): Market {
  return useContext(MarketContext);
}

/**
 * Switch markets: write the cookie and do a FULL navigation so the whole tree
 * (layout + provider + server-scoped data) re-resolves to the new market. A
 * soft client navigation would not remount the provider, so the market would
 * appear not to change — which is exactly the bug this avoids.
 */
export function useSelectMarket() {
  const locale = useLocale();
  const home = useHomeMarket();
  return useCallback(
    (code: MarketCode, to?: string) => {
      const market = getMarket(code);
      // A signed-in account lives in one market. Switching country while
      // signed in would show another market's cars against this account's
      // (differently-scoped) saved cars, orders and messages.
      if (home && home !== market.code) {
        toast.message(
          `Your account is registered in ${getMarket(home).name}.`,
          {
            description: `Sign out to browse ${market.name}, or create a separate account there.`,
          },
        );
        return;
      }
      writeMarketCookie(market.code);
      const lang = market.locales.includes(locale) ? locale : market.locales[0];
      // Default: stay on the current page (swap the /<locale> prefix) so the
      // user immediately sees the new market in context. `to` overrides it.
      // A listing or dealer page belongs to ONE market, so staying on it after
      // a switch would 404 — go to that market's browse page instead.
      const current = window.location.pathname.replace(/^\/[a-z]{2}(?=\/|$)/, "");
      const marketBound = /^\/(listings|dealers\/[^/]+|export|partners|dashboard|admin)(\/|$)/.test(current);
      const rest = to ?? (marketBound ? "/buy" : current);
      const dest = `/${lang}${rest === "/" ? "" : rest}`;
      // Hard navigation (not the Next router) so the cookie is re-read.
      window.location.assign(dest || `/${lang}`);
    },
    [locale, home],
  );
}

/**
 * Money formatter bound to the active market. For UAE this returns the same
 * string as formatAED; for India it returns INR (₹) with Indian grouping.
 */
export function useMoney() {
  const market = useMarket();
  return useCallback(
    (value: number, locale?: string) => formatMoney(value, market, { locale }),
    [market],
  );
}
