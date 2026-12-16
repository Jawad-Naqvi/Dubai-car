/**
 * MARKET REGISTRY — the country packs the storefront can run as.
 *
 * This is the Kavak-style "select a country" model. Each market defines its own
 * currency, phone code, languages, location vocabulary and brand. UAE is the
 * launch market and the DEFAULT, so when nothing is chosen the whole site
 * behaves exactly as it does today — India is strictly additive on top.
 *
 * This module is isomorphic (no server-only imports) so client and server code
 * can both read market config. Resolving the *active* market from the request
 * lives in `market-active.ts` (server) and the cookie it reads is MARKET_COOKIE.
 */

export type MarketCode = "AE" | "IN";

export interface Market {
  code: MarketCode;
  /** Full country name, e.g. "United Arab Emirates". */
  name: string;
  /** Short label, e.g. "UAE". */
  shortName: string;
  /** Flag emoji for the selector. */
  flag: string;
  /** ISO currency code. */
  currency: string;
  /** Intl locale used for currency/number formatting (grouping rules differ). */
  numberLocale: string;
  /** International dial code. */
  dialCode: string;
  /** UI languages available in this market (first is the default). */
  locales: readonly string[];
  /** Brand name shown in this market. TODO(client): confirm India brand. */
  brandName: string;
  /** What a sub-region is called here (drives filter labels). */
  regionLabel: string;
  /** Lower-case plural of the region word, for "All …" dropdown options. */
  regionPlural: string;
  /** One-line marketing tagline (used for non-UAE markets; UAE keeps its i18n one). */
  tagline: string;
  /** Office address block, one line per entry. */
  addressLines: string[];
  /** Contact email shown in the footer. */
  email: string;
  /** Typical car-loan APR (decimal) for "est. monthly" figures on listings. */
  loanApr: number;
  /** Dealer plan monthly prices, in this market's currency, by tier id. */
  planPrices: Record<"free" | "silver" | "gold" | "platinum", number>;
  /** Performance add-on prices, in this market's currency. */
  addOnPrices: {
    featuredListing: number;
    homepageBannerWeekly: number;
    categorySponsorMonthly: number;
    exportVisibilityMonthly: number;
  };
  /** Whether the market is live. India can ship behind a flag first. */
  enabled: boolean;
  /** Public site origin for this market (emails, canonical URLs). */
  url: string;
  /** Support mailbox shown on legal / billing pages. */
  supportEmail: string;
  /** WhatsApp/phone for the market's own support line, or null if none yet. */
  whatsapp: string | null;
  /** Prefix for human-readable listing references, e.g. "DXB-1A2B3C". */
  refPrefix: string;
  /** Government identity document a seller verifies with in this market. */
  idDoc: {
    /** Full label, e.g. "Emirates ID". */
    label: string;
    /** Example shown as the input placeholder. */
    placeholder: string;
    /** Whether a back-side photo is required. */
    twoSided: boolean;
  };
  /** Business registration document a dealer supplies in this market. */
  businessDocLabel: string;
  /** Lowest asking price accepted for a listing, in this market's currency. */
  minListingPrice: number;
  /** Makes surfaced first in pickers / quick filters for this market. */
  popularMakes: readonly string[];
  /** Which product areas exist in this market. Gate nav, pages and APIs on it. */
  features: {
    /** B2B export, freight forwarding and shipping workflows. */
    export: boolean;
    /** Instant valuation estimate (needs a per-market price model). */
    valuation: boolean;
  };
}

export const MARKETS: Record<MarketCode, Market> = {
  AE: {
    code: "AE",
    name: "United Arab Emirates",
    shortName: "UAE",
    flag: "🇦🇪",
    currency: "AED",
    numberLocale: "en-AE",
    dialCode: "+971",
    locales: ["en", "ar"],
    brandName: "DXB Motors",
    regionLabel: "Emirate",
    regionPlural: "emirates",
    tagline: "Dubai's yard-forward automotive marketplace. Buy, sell, export — one OS.",
    addressLines: ["Jebel Ali Free Zone", "Dubai, United Arab Emirates"],
    email: "hello@dxbmotors.ae",
    loanApr: 0.04,
    planPrices: { free: 0, silver: 299, gold: 699, platinum: 1499 },
    addOnPrices: {
      featuredListing: 49,
      homepageBannerWeekly: 500,
      categorySponsorMonthly: 800,
      exportVisibilityMonthly: 1000,
    },
    enabled: true,
    url: "https://dxbmotors.ae",
    supportEmail: "support@dxbmotors.ae",
    whatsapp: "+971500000000",
    refPrefix: "DXB",
    idDoc: { label: "Emirates ID", placeholder: "784-1990-1234567-1", twoSided: true },
    businessDocLabel: "Trade license",
    minListingPrice: 1000,
    popularMakes: ["Toyota", "Nissan", "Mercedes-Benz", "BMW", "Lexus", "Land Rover", "Porsche", "Audi"],
    features: { export: true, valuation: true },
  },
  IN: {
    code: "IN",
    name: "India",
    shortName: "India",
    flag: "🇮🇳",
    currency: "INR",
    numberLocale: "en-IN",
    dialCode: "+91",
    // English-first launch. Hindi ("hi") is a clean future addition: add the
    // locale to i18n routing + a translated messages/hi.json, then list it here.
    locales: ["en"],
    // TODO(client decision): final India brand name. Placeholder for now.
    brandName: "Motors India",
    regionLabel: "City",
    regionPlural: "cities",
    tagline: "India's trusted used-car marketplace. Buy, sell and finance — one platform.",
    // TODO(client): confirm India office address + contact email.
    addressLines: ["Bandra Kurla Complex", "Mumbai, India"],
    email: "hello@motorsindia.in",
    // TODO(client): confirm with India finance partners (bank car loans ~9–10%).
    loanApr: 0.095,
    // TODO(client): confirm India dealer plan + add-on pricing. Placeholders set
    // at India price points, not an FX conversion of the AED plans.
    planPrices: { free: 0, silver: 2999, gold: 6999, platinum: 14999 },
    addOnPrices: {
      featuredListing: 499,
      homepageBannerWeekly: 4999,
      categorySponsorMonthly: 7999,
      exportVisibilityMonthly: 9999,
    },
    enabled: true,
    // TODO(client): confirm India domain, support mailbox and support number.
    url: "https://motorsindia.in",
    supportEmail: "support@motorsindia.in",
    whatsapp: null,
    refPrefix: "MI",
    // TODO(client + legal): confirm the India identity document. PAN is used
    // as the placeholder because storing Aadhaar numbers carries extra legal
    // obligations (masking / consent) that this app does not implement.
    idDoc: { label: "PAN card", placeholder: "ABCDE1234F", twoSided: false },
    businessDocLabel: "GST certificate",
    minListingPrice: 20000,
    popularMakes: ["Maruti Suzuki", "Hyundai", "Tata", "Mahindra", "Toyota", "Honda", "Kia", "Volkswagen"],
    // Export/freight is a UAE (Jebel Ali) workflow; India has no price model
    // for instant valuation yet.
    features: { export: false, valuation: false },
  },
};

/**
 * Public origin to use in links that leave the app (emails, WhatsApp, payment
 * return URLs, canonical URLs) for a record that belongs to `countryCode`.
 *   1. the market's own host from NEXT_PUBLIC_MARKET_HOSTS ("IN=in.example.com")
 *   2. NEXT_PUBLIC_APP_URL (single shared deployment, staging, localhost)
 *   3. the market's configured `url`
 * so on a two-domain deployment an India email links to the India site.
 */
export function marketSiteUrl(countryCode?: string | null): string {
  const market = getMarket(countryCode);
  for (const pair of (process.env.NEXT_PUBLIC_MARKET_HOSTS ?? "").split(",")) {
    const [code, name] = pair.split("=").map((x) => x.trim());
    if (code === market.code && name) return `https://${name.replace(/\/$/, "")}`;
  }
  return process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || market.url;
}

/** UAE is the default so an unset market leaves the site exactly as it is. */
export const DEFAULT_MARKET: MarketCode = "AE";

/** Cookie the selector sets; `market-active.ts` reads it server-side. */
export const MARKET_COOKIE = "dxb_market";

export function isMarketCode(x: unknown): x is MarketCode {
  return x === "AE" || x === "IN";
}

/** Config for a code, falling back to the default market for anything unknown. */
export function getMarket(code: string | null | undefined): Market {
  return isMarketCode(code) ? MARKETS[code] : MARKETS[DEFAULT_MARKET];
}

/** All markets in selector order (enabled first, default first within that). */
export function listMarkets(): Market[] {
  return Object.values(MARKETS).sort(
    (a, b) =>
      Number(b.enabled) - Number(a.enabled) ||
      (a.code === DEFAULT_MARKET ? -1 : b.code === DEFAULT_MARKET ? 1 : 0),
  );
}

/**
 * Currency-aware money formatter. Existing UAE code keeps using `formatAED`;
 * this is what India (and any market-aware display) uses so the symbol and
 * grouping follow the market — e.g. ₹3,85,000 vs AED 385,000.
 */
export function formatMoney(
  value: number,
  market: Market,
  opts: { locale?: string } = {},
): string {
  // Grouping must follow the MARKET (e.g. en-IN groups in lakhs: ₹13,50,000),
  // not the UI language. Only an Arabic UI swaps to the market's Arabic locale
  // (Arabic-Indic digits) — which only applies to the UAE market.
  const locale =
    opts.locale === "ar" ? `ar-${market.code}` : market.numberLocale;
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: market.currency,
    maximumFractionDigits: 0,
  }).format(value);
}

/** Format an amount in the currency of the market a RECORD belongs to (use the
 *  record's `countryCode`, not the viewer's cookie, for stored prices). */
export function formatMoneyFor(
  value: number,
  countryCode: string | null | undefined,
  opts: { locale?: string } = {},
): string {
  return formatMoney(value, getMarket(countryCode), opts);
}

/** Human-readable listing reference, e.g. "DXB-1A2B3C" / "MI-1A2B3C". */
export function listingRef(id: string, countryCode: string | null | undefined): string {
  return `${getMarket(countryCode).refPrefix}-${id.slice(0, 6).toUpperCase()}`;
}

/**
 * DOMAIN → MARKET. When each market is served from its own domain (e.g.
 * dxbmotors.ae and motorsindia.in pointing at this same app) the domain IS the
 * market: no selector, no cookie to get out of step, and search engines can
 * index both storefronts. Matches each market's `url` host (with or without
 * "www."), plus any overrides in NEXT_PUBLIC_MARKET_HOSTS, e.g.
 *   NEXT_PUBLIC_MARKET_HOSTS="IN=in.example.com,AE=ae.example.com"
 * Returns null on a shared/unknown host (localhost, previews), where the
 * selector cookie decides instead.
 */
export function marketForHost(host: string | null | undefined): MarketCode | null {
  if (!host) return null;
  const h = host.toLowerCase().replace(/:\d+$/, "").replace(/^www\./, "");
  for (const pair of (process.env.NEXT_PUBLIC_MARKET_HOSTS ?? "").split(",")) {
    const [code, name] = pair.split("=").map((x) => x.trim());
    if (isMarketCode(code) && name && name.toLowerCase().replace(/^www\./, "") === h) {
      return code;
    }
  }
  for (const m of Object.values(MARKETS)) {
    try {
      if (new URL(m.url).hostname.replace(/^www\./, "") === h) return m.code;
    } catch {
      /* malformed url in config */
    }
  }
  return null;
}
