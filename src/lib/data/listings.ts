import "server-only";
import { unstable_cache } from "next/cache";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  not,
  or,
  sql,
} from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { db } from "@/lib/db";
import {
  listings,
  dealers,
  listingMedia,
  listingViewEvents,
  type Listing,
} from "@/lib/db/schema";
import { isDbEnabled } from "@/lib/db/enabled";
import {
  mockListings,
  type MockListing,
} from "@/lib/mock-data";
import { deriveDrivetrain, computeDealRating } from "@/lib/vehicle-derive";
import type { DealRating } from "@/lib/brand";
import { carImageUrl } from "@/lib/car-images";
import { getActiveMarketCode } from "@/lib/market-active";
import { demoStore } from "./demo-store";

/** Public universe in demo mode: seeded mock cars + approved user-created cars. */
function demoUniverse(): MockListing[] {
  const approved = demoStore().newListings.filter(
    (l) => l.moderationStatus === "active",
  );
  return [...approved, ...mockListings];
}

export type SortKey =
  | "newest"
  | "price_asc"
  | "price_desc"
  | "year_desc"
  | "kms_asc"
  /** cars.com "Best deal" — Great Deal first, then Good, then Fair/unrated. */
  | "deal_desc";

export interface ListingSearchParams {
  q?: string;
  make?: string[];
  model?: string[];
  trim?: string[];
  bodyType?: string[];
  fuel?: string[];
  transmission?: string[];
  drivetrain?: string[];
  /** Computed vs peer pricing: "Great" | "Good" | "Fair" */
  dealRating?: string[];
  regionalSpec?: string[];
  emirate?: string[];
  condition?: string[];
  /** Exterior colour families (substring match against free-text colour). */
  color?: string[];
  interiorColor?: string[];
  cylinders?: number[];
  doors?: number[];
  /** "dealer" | "private" */
  sellerType?: string;
  priceMin?: number;
  priceMax?: number;
  yearMin?: number;
  yearMax?: number;
  kmsMax?: number;
  exportReady?: boolean;
  inspected?: boolean;
  withPhotos?: boolean;
  featured?: boolean;
  dealerSlug?: string;
  dealerId?: string;
  sellerId?: string;
  status?: string;
  /** Only listings created after this instant (used by saved-search alerts). */
  createdAfter?: Date;
  /** Restrict to these listing ids (used by price-drop alert matching). */
  ids?: string[];
  /** Market scope (country code). Defaults to the active market in searchListings. */
  countryCode?: string;
  sort?: SortKey;
  page?: number;
  perPage?: number;
}

export interface ListingSearchResult {
  items: MockListing[];
  total: number;
  page: number;
  perPage: number;
  totalPages: number;
  facets: {
    makes: { value: string; count: number }[];
    models: { value: string; count: number }[];
    trims: { value: string; count: number }[];
    bodyTypes: { value: string; count: number }[];
    emirates: { value: string; count: number }[];
    fuels: { value: string; count: number }[];
    drivetrains: { value: string; count: number }[];
    colors: { value: string; count: number }[];
    conditions: { value: string; count: number }[];
    dealRatings: { value: string; count: number }[];
  };
}

const DEFAULT_PER_PAGE = 12;

/* ------------------------------------------------------------------ */
/* DB row -> MockListing shape (so every existing component just works) */
/* ------------------------------------------------------------------ */

type DbRow = {
  listing: Listing;
  dealerSlug: string | null;
  dealerName: string | null;
  dealerVerified: boolean | null;
  dealerRating: number | null;
  dealerReviews: number | null;
  dealerPhone: string | null;
  dealerWhatsapp: string | null;
  heroUrl: string | null;
};

function rowToView(r: DbRow): MockListing {
  const l = r.listing;
  return {
    id: l.id,
    slug: l.slug,
    make: l.make,
    model: l.model,
    trim: l.trim ?? undefined,
    year: l.year,
    kms: l.kms,
    priceAED: l.priceAED,
    previousPrice:
      l.previousPrice && l.previousPrice > l.priceAED
        ? l.previousPrice
        : undefined,
    bodyType: l.bodyType ?? "—",
    fuel: l.fuel ?? "—",
    transmission: l.transmission ?? "—",
    drivetrain: l.drivetrain ?? undefined,
    dealRating: (l.dealRating as MockListing["dealRating"]) ?? undefined,
    regionalSpec: l.regionalSpec ?? "—",
    exteriorColor: l.colorExterior ?? "—",
    vin: l.vin ?? undefined,
    emirate: l.emirate,
    countryCode: l.countryCode ?? "AE",
    dealer: {
      id: l.dealerId ?? "private",
      slug: r.dealerSlug ?? "private-seller",
      name: r.dealerName ?? "Private Seller",
      isVerified: r.dealerVerified ?? false,
      rating: r.dealerRating ?? 0,
      reviewCount: r.dealerReviews ?? 0,
      phone: r.dealerPhone ?? undefined,
      whatsapp: r.dealerWhatsapp ?? undefined,
    },
    isFeatured: l.isFeatured,
    isInspected: l.isInspected,
    isExportReady: l.isExportReady,
    saleMode: (l.saleMode as MockListing["saleMode"]) ?? "retail",
    bulkMinQty: l.bulkMinQty ?? 2,
    stockQty: l.stockQty ?? 1,
    isNew: l.condition === "New",
    lifecycle: l.status,
    status: (l.status === "reserved" || l.status === "sold"
      ? l.status
      : "active") as MockListing["status"],
    // A listing with no dealer-uploaded photo gets a real (IMAGIN, if
    // configured) or branded-placeholder image — never a generic stock
    // photo, which could show the wrong item entirely (this replaced a
    // hardcoded Unsplash fallback that was showing earbuds on car listings).
    imageUrl:
      r.heroUrl ||
      carImageUrl({ make: l.make, model: l.model, year: l.year }),
    imageUrls: r.heroUrl ? [r.heroUrl] : [],
    description: l.description ?? "",
    features: (l.features as string[] | null) ?? [],
    viewCount: l.viewCount,
    inquiryCount: l.inquiryCount,
    listedAt: (l.publishedAt ?? l.createdAt)?.toISOString(),
  };
}

/* ------------------------------------------------------------------ */
/* Mock-mode filtering (mirrors the DB query semantics 1:1)            */
/* ------------------------------------------------------------------ */

function matchMulti(value: string, selected?: string[]) {
  if (!selected || selected.length === 0) return true;
  return selected.some((s) => s.toLowerCase() === value.toLowerCase());
}

/** Colours are free-text, so match the selected family as a substring. */
function matchColor(value: string | undefined, families?: string[]) {
  if (!families || families.length === 0) return true;
  if (!value) return false;
  const v = value.toLowerCase();
  return families.some((f) => v.includes(f.toLowerCase()));
}

/** Bucket a free-text colour into a known family name for facet counts. */
function colorFamily(value: string | undefined, families: string[]) {
  if (!value) return undefined;
  const v = value.toLowerCase();
  return families.find((f) => v.includes(f.toLowerCase()));
}

const EXTERIOR_COLOR_FAMILIES = [
  "Black",
  "White",
  "Silver",
  "Grey",
  "Blue",
  "Red",
  "Green",
  "Brown",
  "Beige",
  "Gold",
  "Orange",
  "Yellow",
  "Purple",
];

/** New/Used/CPO. Mock rows only carry an isNew flag, so map accordingly. */
function matchCondition(l: MockListing, selected?: string[]) {
  if (!selected || selected.length === 0) return true;
  return selected.some((s) =>
    s === "New" ? l.isNew : !l.isNew,
  );
}

function matchSellerType(l: MockListing, sellerType?: string) {
  if (!sellerType) return true;
  const isPrivate =
    l.dealer.id === "private" || l.dealer.slug === "private-seller";
  return sellerType === "private" ? isPrivate : !isPrivate;
}

/** Deal rating is computed vs the whole public universe; memoize per listing. */
const _dealRatingCache = new WeakMap<MockListing, DealRating | null>();
function dealRatingOf(l: MockListing): DealRating | null {
  const hit = _dealRatingCache.get(l);
  if (hit !== undefined) return hit;
  const r = computeDealRating(l, demoUniverse());
  _dealRatingCache.set(l, r);
  return r;
}

function filterMock(p: ListingSearchParams): MockListing[] {
  let items = demoUniverse().filter((l) => {
    if (p.q) {
      const hay =
        `${l.year} ${l.make} ${l.model} ${l.trim ?? ""} ${l.exteriorColor} ${l.bodyType} ${l.description} ${(l.features ?? []).join(" ")}`.toLowerCase();
      if (!hay.includes(p.q.toLowerCase())) return false;
    }
    if (p.ids?.length && !p.ids.includes(l.id)) return false;
    // Mock/demo listings are all UAE; a non-AE market has none of them.
    if (p.countryCode && p.countryCode !== "AE") return false;
    if (!matchMulti(l.make, p.make)) return false;
    if (!matchMulti(l.model, p.model)) return false;
    if (p.trim?.length && !matchMulti(l.trim ?? "", p.trim)) return false;
    if (!matchMulti(l.bodyType, p.bodyType)) return false;
    if (!matchMulti(l.fuel, p.fuel)) return false;
    if (!matchMulti(l.transmission, p.transmission)) return false;
    if (!matchMulti(deriveDrivetrain(l), p.drivetrain)) return false;
    if (p.dealRating?.length) {
      const r = dealRatingOf(l);
      if (!r || !p.dealRating.includes(r)) return false;
    }
    if (!matchMulti(l.regionalSpec, p.regionalSpec)) return false;
    if (!matchMulti(l.emirate, p.emirate)) return false;
    if (!matchCondition(l, p.condition)) return false;
    if (!matchColor(l.exteriorColor, p.color)) return false;
    if (!matchSellerType(l, p.sellerType)) return false;
    if (p.priceMin != null && l.priceAED < p.priceMin) return false;
    if (p.priceMax != null && l.priceAED > p.priceMax) return false;
    if (p.yearMin != null && l.year < p.yearMin) return false;
    if (p.yearMax != null && l.year > p.yearMax) return false;
    if (p.kmsMax != null && l.kms > p.kmsMax) return false;
    if (p.exportReady && !l.isExportReady) return false;
    if (p.inspected && !l.isInspected) return false;
    if (p.withPhotos && !(l.imageUrl || (l.imageUrls?.length ?? 0) > 0))
      return false;
    if (p.featured && !l.isFeatured) return false;
    if (p.dealerSlug && l.dealer.slug !== p.dealerSlug) return false;
    if (p.dealerId && l.dealer.id !== p.dealerId) return false;
    return true;
  });

  switch (p.sort) {
    case "price_asc":
      items = items.sort((a, b) => a.priceAED - b.priceAED);
      break;
    case "price_desc":
      items = items.sort((a, b) => b.priceAED - a.priceAED);
      break;
    case "year_desc":
      items = items.sort((a, b) => b.year - a.year);
      break;
    case "kms_asc":
      items = items.sort((a, b) => a.kms - b.kms);
      break;
    case "deal_desc": {
      const rank: Record<DealRating, number> = { Great: 0, Good: 1, Fair: 2 };
      items = items.sort((a, b) => {
        const ra = dealRatingOf(a);
        const rb = dealRatingOf(b);
        return (ra ? rank[ra] : 3) - (rb ? rank[rb] : 3);
      });
      break;
    }
    default:
      // "newest" — featured first, then keep declared order
      items = items.sort(
        (a, b) => Number(b.isFeatured) - Number(a.isFeatured),
      );
  }
  return items;
}

function facetCounts(items: MockListing[], key: (l: MockListing) => string) {
  const map = new Map<string, number>();
  for (const l of items) map.set(key(l), (map.get(key(l)) ?? 0) + 1);
  return Array.from(map.entries())
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count);
}

/* ------------------------------------------------------------------ */
/* Public API                                                          */
/* ------------------------------------------------------------------ */

/**
 * Cached search. DB reads are wrapped in the Next.js data cache (tag
 * "listings") so repeat browse hits don't round-trip to the database — writes
 * call revalidateTag("listings") to keep results real-time fresh. Demo mode is
 * already in-memory, so it skips the cache.
 */
const cachedSearch = unstable_cache(
  (p: ListingSearchParams) => runSearchListings(p),
  ["search-listings"],
  { revalidate: 120, tags: ["listings"] },
);

export async function searchListings(
  p: ListingSearchParams = {},
): Promise<ListingSearchResult> {
  // Scope to the active market unless a caller passed an explicit country.
  // Resolved here (outside the cache) so the cache key stays per-country and
  // UAE requests, which resolve to "AE", return exactly what they always have.
  const countryCode = p.countryCode ?? (await getActiveMarketCode());
  const params = { ...p, countryCode };
  if (!isDbEnabled()) return runSearchListings(params);
  return cachedSearch(params);
}

async function runSearchListings(
  p: ListingSearchParams = {},
): Promise<ListingSearchResult> {
  const page = Math.max(1, p.page ?? 1);
  const perPage = p.perPage ?? DEFAULT_PER_PAGE;

  if (!isDbEnabled()) {
    const all = filterMock(p);
    const total = all.length;
    const start = (page - 1) * perPage;
    const items = all
      .slice(start, start + perPage)
      .map((l) => ({ ...l, dealRating: dealRatingOf(l) ?? undefined }));
    return {
      items,
      total,
      page,
      perPage,
      totalPages: Math.max(1, Math.ceil(total / perPage)),
      facets: {
        makes: facetCounts(filterMock({ ...p, make: undefined }), (l) => l.make),
        models: facetCounts(
          filterMock({ ...p, model: undefined }),
          (l) => l.model,
        ),
        trims: facetCounts(
          filterMock({ ...p, trim: undefined }).filter((l) => l.trim),
          (l) => l.trim!,
        ),
        bodyTypes: facetCounts(
          filterMock({ ...p, bodyType: undefined }),
          (l) => l.bodyType,
        ),
        emirates: facetCounts(
          filterMock({ ...p, emirate: undefined }),
          (l) => l.emirate,
        ),
        fuels: facetCounts(filterMock({ ...p, fuel: undefined }), (l) => l.fuel),
        drivetrains: facetCounts(
          filterMock({ ...p, drivetrain: undefined }),
          (l) => deriveDrivetrain(l),
        ),
        colors: facetCounts(
          filterMock({ ...p, color: undefined }).filter((l) =>
            colorFamily(l.exteriorColor, EXTERIOR_COLOR_FAMILIES),
          ),
          (l) => colorFamily(l.exteriorColor, EXTERIOR_COLOR_FAMILIES)!,
        ),
        conditions: facetCounts(
          filterMock({ ...p, condition: undefined }),
          (l) => (l.isNew ? "New" : "Used"),
        ),
        dealRatings: facetCounts(
          filterMock({ ...p, dealRating: undefined }).filter((l) => dealRatingOf(l)),
          (l) => dealRatingOf(l)!,
        ),
      },
    };
  }

  // ---- DB mode ----
  // Resolve a dealer slug to its id so the slug filter works in SQL.
  let resolved = p;
  if (p.dealerSlug && !p.dealerId) {
    const d = await db
      .select({ id: dealers.id })
      .from(dealers)
      .where(eq(dealers.slug, p.dealerSlug))
      .limit(1);
    resolved = { ...p, dealerId: d[0]?.id ?? "00000000-0000-0000-0000-000000000000" };
  }
  const conds = buildConditions(resolved);

  const orderBy = (() => {
    switch (p.sort) {
      case "price_asc":
        return asc(listings.priceAED);
      case "price_desc":
        return desc(listings.priceAED);
      case "year_desc":
        return desc(listings.year);
      case "kms_asc":
        return asc(listings.kms);
      case "deal_desc":
        return sql`case ${listings.dealRating} when 'Great' then 0 when 'Good' then 1 when 'Fair' then 2 else 3 end`;
      default:
        return [desc(listings.isFeatured), desc(listings.publishedAt)];
    }
  })();

  const hero = db.$with("hero").as(
    db
      .select({
        listingId: listingMedia.listingId,
        url: sql<string>`min(${listingMedia.url})`.as("hero_url"),
      })
      .from(listingMedia)
      .where(eq(listingMedia.isHero, true))
      .groupBy(listingMedia.listingId),
  );

  const base = db
    .with(hero)
    .select({
      listing: listings,
      dealerSlug: dealers.slug,
      dealerName: dealers.businessName,
      dealerVerified: dealers.isVerified,
      dealerRating: dealers.rating,
      dealerReviews: dealers.reviewCount,
      dealerPhone: dealers.phone,
      dealerWhatsapp: dealers.whatsapp,
      heroUrl: hero.url,
    })
    .from(listings)
    .leftJoin(dealers, eq(listings.dealerId, dealers.id))
    .leftJoin(hero, eq(hero.listingId, listings.id))
    .where(and(...conds));

  const rows = (await base
    .orderBy(...(Array.isArray(orderBy) ? orderBy : [orderBy]))
    .limit(perPage)
    .offset((page - 1) * perPage)) as DbRow[];

  const countRows = await db
    .select({ c: sql<number>`count(*)::int` })
    .from(listings)
    .where(and(...conds));
  const total = countRows[0]?.c ?? 0;

  /**
   * Each facet is counted with its OWN filter excluded, so picking "Toyota"
   * still shows how many BMWs you'd get if you switched — the way cars.com and
   * every mature faceted search behaves. Counting with the full condition set
   * would collapse each list to just the selected value.
   */
  const facetFor = async (
    key: keyof ListingSearchParams,
    column: PgColumn,
  ): Promise<{ value: string; count: number }[]> => {
    const rows = (await db
      .select({ value: column, count: sql<number>`count(*)::int` })
      .from(listings)
      .where(and(...buildConditions({ ...resolved, [key]: undefined })))
      .groupBy(column)) as { value: string | null; count: number }[];
    return rows
      .filter((r) => Boolean(r.value))
      .map((r) => ({ value: r.value as string, count: r.count }))
      .sort((a, b) => b.count - a.count);
  };

  const [
    makes,
    models,
    trims,
    bodyTypesF,
    emiratesF,
    fuels,
    drivetrainsF,
    colorRows,
    conditionsF,
    dealRatingsF,
  ] = await Promise.all([
    facetFor("make", listings.make),
    facetFor("model", listings.model),
    facetFor("trim", listings.trim),
    facetFor("bodyType", listings.bodyType),
    facetFor("emirate", listings.emirate),
    facetFor("fuel", listings.fuel),
    facetFor("drivetrain", listings.drivetrain),
    facetFor("color", listings.colorExterior),
    facetFor("condition", listings.condition),
    facetFor("dealRating", listings.dealRating),
  ]);

  // Free-text colors ("Nardo Grey") roll up into the swatch families.
  const colorMap = new Map<string, number>();
  for (const r of colorRows) {
    const fam = colorFamily(r.value, EXTERIOR_COLOR_FAMILIES);
    if (fam) colorMap.set(fam, (colorMap.get(fam) ?? 0) + r.count);
  }
  const colors = Array.from(colorMap, ([value, count]) => ({ value, count })).sort(
    (a, b) => b.count - a.count,
  );

  return {
    items: rows.map(rowToView),
    total,
    page,
    perPage,
    totalPages: Math.max(1, Math.ceil(total / perPage)),
    facets: {
      makes,
      models,
      trims,
      bodyTypes: bodyTypesF,
      emirates: emiratesF,
      fuels,
      drivetrains: drivetrainsF,
      colors,
      conditions: conditionsF,
      // Deal rating is denormalised onto listings.deal_rating (set on write +
      // backfill), so it faceted like any other column.
      dealRatings: dealRatingsF,
    },
  };
}

function buildConditions(p: ListingSearchParams) {
  const conds = [];
  conds.push(eq(listings.status, (p.status as Listing["status"]) ?? "active"));
  if (p.countryCode) conds.push(eq(listings.countryCode, p.countryCode));
  if (p.q) {
    const term = `%${p.q}%`;
    conds.push(
      or(
        ilike(listings.make, term),
        ilike(listings.model, term),
        ilike(listings.trim, term),
        ilike(listings.colorExterior, term),
        ilike(listings.bodyType, term),
        ilike(listings.description, term),
        sql`${listings.features}::text ilike ${term}`,
      )!,
    );
  }
  if (p.make?.length) conds.push(inArray(listings.make, p.make));
  // Model values are entered by dealers with inconsistent casing (e.g. "m5" vs
  // "M5"), so match case-insensitively rather than with an exact inArray.
  if (p.model?.length) {
    conds.push(or(...p.model.map((m) => ilike(listings.model, m)))!);
  }
  if (p.trim?.length) conds.push(inArray(listings.trim, p.trim));
  if (p.bodyType?.length) conds.push(inArray(listings.bodyType, p.bodyType));
  if (p.fuel?.length) conds.push(inArray(listings.fuel, p.fuel));
  if (p.transmission?.length)
    conds.push(inArray(listings.transmission, p.transmission));
  if (p.drivetrain?.length)
    conds.push(inArray(listings.drivetrain, p.drivetrain));
  if (p.dealRating?.length)
    conds.push(inArray(listings.dealRating, p.dealRating));
  if (p.regionalSpec?.length)
    conds.push(inArray(listings.regionalSpec, p.regionalSpec));
  if (p.emirate?.length) conds.push(inArray(listings.emirate, p.emirate));
  if (p.condition?.length) conds.push(inArray(listings.condition, p.condition));
  if (p.color?.length) {
    conds.push(
      or(
        ...p.color.map((c) => ilike(listings.colorExterior, `%${c}%`)),
      )!,
    );
  }
  if (p.interiorColor?.length) {
    conds.push(
      or(
        ...p.interiorColor.map((c) => ilike(listings.colorInterior, `%${c}%`)),
      )!,
    );
  }
  if (p.cylinders?.length) conds.push(inArray(listings.cylinders, p.cylinders));
  if (p.doors?.length) conds.push(inArray(listings.doors, p.doors));
  if (p.sellerType === "private") conds.push(isNull(listings.dealerId));
  if (p.sellerType === "dealer") conds.push(not(isNull(listings.dealerId)));
  if (p.withPhotos)
    conds.push(
      exists(
        db
          .select({ x: sql`1` })
          .from(listingMedia)
          .where(eq(listingMedia.listingId, listings.id)),
      ),
    );
  if (p.priceMin != null) conds.push(gte(listings.priceAED, p.priceMin));
  if (p.priceMax != null) conds.push(lte(listings.priceAED, p.priceMax));
  if (p.yearMin != null) conds.push(gte(listings.year, p.yearMin));
  if (p.yearMax != null) conds.push(lte(listings.year, p.yearMax));
  if (p.kmsMax != null) conds.push(lte(listings.kms, p.kmsMax));
  if (p.exportReady) conds.push(eq(listings.isExportReady, true));
  if (p.inspected) conds.push(eq(listings.isInspected, true));
  if (p.featured) conds.push(eq(listings.isFeatured, true));
  if (p.dealerId) conds.push(eq(listings.dealerId, p.dealerId));
  if (p.sellerId) conds.push(eq(listings.sellerId, p.sellerId));
  if (p.createdAfter) conds.push(gte(listings.createdAt, p.createdAfter));
  if (p.ids?.length) conds.push(inArray(listings.id, p.ids));
  return conds;
}

const cachedGetById = unstable_cache(
  (id: string) => runGetListingById(id),
  ["listing-by-id"],
  { revalidate: 120, tags: ["listings"] },
);

/**
 * Postgres ids are UUIDs; seeded mock ids ("L-004") are not. Guarding on this
 * lets mock-linked pages (homepage promos, carousels) resolve from mock data
 * instead of throwing "invalid input syntax for type uuid" when the DB is on.
 */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function mockById(id: string): MockListing | null {
  const found =
    demoStore().newListings.find((l) => l.id === id) ??
    mockListings.find((l) => l.id === id) ??
    null;
  return found
    ? { ...found, dealRating: dealRatingOf(found) ?? undefined }
    : null;
}

export async function getListingById(id: string): Promise<MockListing | null> {
  if (!isDbEnabled() || !UUID_RE.test(id)) return mockById(id);
  return cachedGetById(id);
}

async function runGetListingById(id: string): Promise<MockListing | null> {
  const hero = db.$with("hero").as(
    db
      .select({
        listingId: listingMedia.listingId,
        url: sql<string>`min(${listingMedia.url})`.as("hero_url"),
      })
      .from(listingMedia)
      .where(eq(listingMedia.isHero, true))
      .groupBy(listingMedia.listingId),
  );
  const rows = (await db
    .with(hero)
    .select({
      listing: listings,
      dealerSlug: dealers.slug,
      dealerName: dealers.businessName,
      dealerVerified: dealers.isVerified,
      dealerRating: dealers.rating,
      dealerReviews: dealers.reviewCount,
      dealerPhone: dealers.phone,
      dealerWhatsapp: dealers.whatsapp,
      heroUrl: hero.url,
    })
    .from(listings)
    .leftJoin(dealers, eq(listings.dealerId, dealers.id))
    .leftJoin(hero, eq(hero.listingId, listings.id))
    .where(eq(listings.id, id))
    .limit(1)) as DbRow[];
  return rows[0] ? rowToView(rows[0]) : null;
}

/**
 * Listings by id, restricted to ONE market (the active one unless given).
 *
 * Saved cars, the compare tray and conversation titles all resolve ids through
 * here. Without the market filter an id saved in the UAE renders in India with
 * its AED number formatted as rupees.
 */
export async function getListingsByIds(
  ids: string[],
  opts: { countryCode?: string | null } = {},
): Promise<MockListing[]> {
  if (ids.length === 0) return [];
  // `null` = explicitly unscoped (server-internal callers that format per row).
  const market =
    opts.countryCode === null
      ? null
      : (opts.countryCode ?? (await getActiveMarketCode()));
  const inMarket = (l: MockListing | null | undefined): l is MockListing =>
    !!l && (market === null || (l.countryCode ?? "AE") === market);
  if (!isDbEnabled()) {
    const universe = [...demoStore().newListings, ...mockListings];
    return ids.map((id) => universe.find((l) => l.id === id)).filter(inMarket);
  }
  const byId = await Promise.all(ids.slice(0, 100).map((id) => getListingById(id)));
  return byId.filter(inMarket);
}

/**
 * Whether a listing may be shown to the public. Drafts, listings awaiting
 * moderation, rejected and archived ones are visible only to their owner and
 * to admins — the detail page used to render ANY status for anyone holding
 * the id, which exposed unmoderated and rejected adverts.
 */
export function isPublicListing(l: Pick<MockListing, "lifecycle">): boolean {
  return (
    !l.lifecycle ||
    l.lifecycle === "active" ||
    l.lifecycle === "reserved" ||
    l.lifecycle === "sold"
  );
}

/**
 * The market a listing belongs to, or null when it does not exist. Write paths
 * (enquire, order, quote, save, compare, report) use this to refuse acting on
 * another market's inventory.
 */
export async function getListingCountry(id: string): Promise<string | null> {
  const l = await getListingById(id).catch(() => null);
  return l ? (l.countryCode ?? "AE") : null;
}

/** True when the listing exists and belongs to the request's active market. */
export async function isListingInActiveMarket(id: string): Promise<boolean> {
  const country = await getListingCountry(id);
  return country !== null && country === (await getActiveMarketCode());
}

const cachedMedia = unstable_cache(
  async (id: string) => {
    const media = await db
      .select({ url: listingMedia.url })
      .from(listingMedia)
      .where(eq(listingMedia.listingId, id))
      .orderBy(asc(listingMedia.sortOrder));
    return media.map((m) => m.url);
  },
  ["listing-media"],
  { revalidate: 300, tags: ["listings"] },
);

export async function getListingMedia(id: string): Promise<string[]> {
  if (!isDbEnabled() || !UUID_RE.test(id)) {
    const found = await getListingById(id);
    return found?.imageUrls ?? [];
  }
  return cachedMedia(id);
}

export async function getSimilarListings(
  listing: MockListing,
  limit = 4,
): Promise<MockListing[]> {
  // Similar cars come from the LISTING's market, not the viewer's cookie.
  const countryCode = listing.countryCode ?? "AE";
  const res = await searchListings({
    make: [listing.make],
    perPage: limit + 1,
    countryCode,
  });
  const same = res.items.filter((l) => l.id !== listing.id);
  if (same.length >= limit) return same.slice(0, limit);
  // backfill by body type
  const more = await searchListings({
    bodyType: [listing.bodyType],
    perPage: limit + 4,
    countryCode,
  });
  const merged = [...same];
  for (const m of more.items) {
    if (m.id !== listing.id && !merged.find((x) => x.id === m.id))
      merged.push(m);
    if (merged.length >= limit) break;
  }
  return merged.slice(0, limit);
}

export async function getFeaturedListings(limit = 6): Promise<MockListing[]> {
  const res = await searchListings({ featured: true, perPage: limit });
  if (res.items.length >= limit) return res.items;
  const fill = await searchListings({ perPage: limit });
  const merged = [...res.items];
  for (const l of fill.items) {
    if (!merged.find((x) => x.id === l.id)) merged.push(l);
    if (merged.length >= limit) break;
  }
  return merged.slice(0, limit);
}

export async function incrementViewCount(id: string): Promise<void> {
  if (!isDbEnabled() || !UUID_RE.test(id)) return;
  await db
    .update(listings)
    .set({ viewCount: sql`${listings.viewCount} + 1` })
    .where(eq(listings.id, id));
  // Also record a timestamped event so analytics can answer "views today /
  // last 7 / last 30 days" (the counter above only gives an all-time total).
  try {
    await db.insert(listingViewEvents).values({ listingId: id });
  } catch {
    // A view-event failure must never break the page render.
  }
}
