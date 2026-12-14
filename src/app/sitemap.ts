import type { MetadataRoute } from "next";
import { searchListings } from "@/lib/data/listings";
import { getDealersForMarket } from "@/lib/data/dealers";
import { getHostMarket } from "@/lib/market-active";
import { listMarkets, type Market } from "@/lib/market";

export const dynamic = "force-dynamic";

/**
 * One sitemap per market. On a market's own domain only that market is
 * listed; on a shared host every enabled market is listed under its own
 * origin. Each market is emitted only in its own languages (no /ar for India)
 * and only with the pages that exist there (no /export for India). The old
 * sitemap ran with no market at all, so India was never indexable.
 */
async function entriesFor(market: Market): Promise<MetadataRoute.Sitemap> {
  const base = market.url;
  const staticRoutes = [
    "",
    "/buy",
    "/sell",
    ...(market.features.export ? ["/export", "/export/register"] : []),
    ...(market.features.valuation ? ["/valuation"] : []),
    "/finance",
    "/dealers",
    "/pricing",
    "/about",
    "/contact",
  ];
  const locales = market.locales;
  const [listings, dealers] = await Promise.all([
    searchListings({ perPage: 1000, countryCode: market.code }).then((r) => r.items),
    getDealersForMarket(market.code),
  ]);
  const now = new Date();
  return [
    ...staticRoutes.flatMap((route) =>
      locales.map((locale) => ({
        url: `${base}/${locale}${route}`,
        lastModified: now,
        changeFrequency: "weekly" as const,
        priority: route === "" ? 1 : 0.7,
      })),
    ),
    ...listings.flatMap((l) =>
      locales.map((locale) => ({
        url: `${base}/${locale}/listings/${l.id}/${l.slug}`,
        lastModified: now,
        changeFrequency: "daily" as const,
        priority: 0.6,
      })),
    ),
    ...dealers.flatMap((d) =>
      locales.map((locale) => ({
        url: `${base}/${locale}/dealers/${d.slug}`,
        lastModified: now,
        changeFrequency: "weekly" as const,
        priority: 0.5,
      })),
    ),
  ];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const hostMarket = await getHostMarket();
  const markets = listMarkets().filter(
    (m) => m.enabled && (!hostMarket || m.code === hostMarket),
  );
  return (await Promise.all(markets.map(entriesFor))).flat();
}
