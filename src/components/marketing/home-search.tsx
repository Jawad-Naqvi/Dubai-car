"use client";

import { useState } from "react";
import { useRouter } from "@/i18n/routing";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMarket } from "@/components/market/market-provider";

const PRICE_WORDS = "under|below|less than|upto|up to|within";
const CURRENCY_AE = "aed|dhs?";
const CURRENCY_IN = "inr|rs\\.?|rupees?|\u20B9";
const UNITS_AE: Record<string, number> = { k: 1e3, m: 1e6 };
const UNITS_IN: Record<string, number> = {
  k: 1e3,
  l: 1e5,
  lac: 1e5,
  lacs: 1e5,
  lakh: 1e5,
  lakhs: 1e5,
  cr: 1e7,
  crore: 1e7,
  crores: 1e7,
};

/**
 * Pull a budget ceiling out of a free-text query and return what is left.
 *   UAE:   "under 50k", "below AED 200,000", "under 1.2m"
 *   India: "under \u20B915 lakh" (1,500,000), "below 8L", "under 1.2 cr" (12,000,000)
 * In India a bare amount with a lakh/crore unit ("Creta 15 lakh") also counts.
 */
export function parseBudget(
  q: string,
  india: boolean,
): { priceMax: number | null; rest: string } {
  const currency = india ? CURRENCY_IN : CURRENCY_AE;
  const units = india ? UNITS_IN : UNITS_AE;
  const unitAlt = Object.keys(units)
    .sort((a, b) => b.length - a.length)
    .join("|");
  const num = "(\\d[\\d,]*(?:\\.\\d+)?)";
  const unit = `(?:\\s*(${unitAlt})(?![a-z]))?`;
  const cur = `(?:(?:${currency})\\s*)?`;

  const toAmount = (raw: string, u?: string) => {
    const mult = u ? units[u.toLowerCase()] : undefined;
    // With a unit the dot is a decimal point ("1.2 cr"); without one it is a
    // thousands separator ("200.000"), as it always has been here.
    const n = mult
      ? Number(raw.replace(/,/g, "")) * mult
      : Number(raw.replace(/[,.]/g, ""));
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  };

  let priceMax: number | null = null;
  let rest = q;

  const prefixed = new RegExp(`(?:${PRICE_WORDS})\\s*${cur}${num}${unit}`, "i");
  const m = rest.match(prefixed);
  if (m) {
    priceMax = toAmount(m[1], m[2]);
    rest = rest.replace(m[0], " ");
  } else if (india) {
    const bare = new RegExp(
      `${cur}${num}\\s*(lakhs?|lacs?|crores?|cr|l)(?![a-z])`,
      "i",
    );
    const b = rest.match(bare);
    if (b) {
      priceMax = toAmount(b[1], b[2]);
      rest = rest.replace(b[0], " ");
    }
  }

  // Drop stray currency words so they don't end up in the keyword search.
  rest = rest
    .replace(new RegExp(`(?:\\b(?:${india ? "inr|rs|rupees?" : "aed|dhs?"})\\b\\.?|\u20B9)`, "gi"), " ")
    .replace(/\s{2,}/g, " ")
    .trim();

  return { priceMax, rest };
}

/**
 * Hero search. Parses a couple of light natural-language hints (price + make)
 * out of the query, the rest becomes a keyword search on /buy.
 */
export function HomeSearch() {
  const t = useTranslations();
  const market = useMarket();
  const router = useRouter();
  const [value, setValue] = useState("");

  const go = () => {
    const q = value.trim();
    if (!q) {
      router.push("/buy");
      return;
    }
    const params = new URLSearchParams();
    const { priceMax, rest } = parseBudget(q, market.code === "IN");
    if (priceMax) params.set("priceMax", String(priceMax));
    let cleaned = rest;
    // Export-ready stock only exists where the market has an export product.
    if (market.features.export) {
      if (/export/i.test(q)) params.set("exportReady", "true");
      cleaned = cleaned.replace(/export(?:\s*ready)?/gi, "");
    }
    cleaned = cleaned.replace(/\s{2,}/g, " ").trim();
    if (cleaned) params.set("q", cleaned);
    router.push(`/buy?${params.toString()}`);
  };

  return (
    <div className="relative flex items-center gap-2 bg-white border border-[#D9D9E0] rounded-full transition-colors focus-within:border-[#8136B2] focus-within:ring-1 focus-within:ring-[#8136B2] p-1 pl-4">
      <Search className="h-4 w-4 text-[#141414] flex-shrink-0" />
      <input
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && go()}
        placeholder={
          market.code === "AE"
            ? t("hero.searchPlaceholder")
            : "Try 'Hyundai Creta under ₹15 lakh'"
        }
        suppressHydrationWarning
        className="flex-1 bg-transparent text-[#141414] placeholder:text-muted text-sm outline-none py-2"
      />
      <Button
        variant="gold"
        size="md"
        className="rounded-full px-5"
        onClick={go}
      >
        {t("common.search")}
      </Button>
    </div>
  );
}
