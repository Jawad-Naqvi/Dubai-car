import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { savedListings, listings } from "@/lib/db/schema";
import { isDbEnabled } from "@/lib/db/enabled";
import { getActiveMarketCode } from "@/lib/market-active";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Listing ids the user has saved in the ACTIVE market, newest first. Saved
 * cars are scoped per market (via the listing's country): a car saved on the
 * UAE site never shows up on the India site and vice versa.
 */
export async function getSavedIds(userId: string): Promise<string[]> {
  if (!isDbEnabled()) return [];
  const market = await getActiveMarketCode();
  const rows = await db
    .select({ listingId: savedListings.listingId })
    .from(savedListings)
    .innerJoin(listings, eq(listings.id, savedListings.listingId))
    .where(
      and(
        eq(savedListings.userId, userId),
        eq(listings.countryCode, market),
      ),
    )
    .orderBy(desc(savedListings.createdAt));
  return rows.map((r) => r.listingId);
}

/** Save a listing for a user (idempotent). Ignores non-UUID (mock) ids. */
export async function saveListing(
  userId: string,
  listingId: string,
): Promise<void> {
  if (!isDbEnabled() || !UUID_RE.test(listingId)) return;
  // Only cars from the market the user is in can be saved there.
  if (!(await idsInActiveMarket([listingId])).length) return;
  await db
    .insert(savedListings)
    .values({ userId, listingId })
    .onConflictDoNothing();
}

/** The subset of ids that are real listings in the active market. */
async function idsInActiveMarket(ids: string[]): Promise<string[]> {
  if (ids.length === 0) return [];
  const market = await getActiveMarketCode();
  const rows = await db
    .select({ id: listings.id })
    .from(listings)
    .where(and(inArray(listings.id, ids), eq(listings.countryCode, market)));
  const ok = new Set(rows.map((r) => r.id));
  return ids.filter((id) => ok.has(id));
}

/** Remove a saved listing for a user. */
export async function unsaveListing(
  userId: string,
  listingId: string,
): Promise<void> {
  if (!isDbEnabled()) return;
  await db
    .delete(savedListings)
    .where(
      and(
        eq(savedListings.userId, userId),
        eq(savedListings.listingId, listingId),
      ),
    );
}

/**
 * Merge a set of ids (e.g. from a signed-out browser's localStorage) into the
 * user's account on first login. Only real UUID ids are persisted.
 */
export async function mergeSaved(
  userId: string,
  listingIds: string[],
): Promise<void> {
  if (!isDbEnabled()) return;
  const ids = await idsInActiveMarket(
    [...new Set(listingIds)].filter((id) => UUID_RE.test(id)),
  );
  if (ids.length === 0) return;
  await db
    .insert(savedListings)
    .values(ids.map((listingId) => ({ userId, listingId })))
    .onConflictDoNothing();
}

/** Filter a list of ids down to the ones this user has saved (for card state). */
export async function filterSavedIds(
  userId: string,
  listingIds: string[],
): Promise<string[]> {
  if (!isDbEnabled() || listingIds.length === 0) return [];
  const rows = await db
    .select({ listingId: savedListings.listingId })
    .from(savedListings)
    .where(
      and(
        eq(savedListings.userId, userId),
        inArray(savedListings.listingId, listingIds),
      ),
    );
  return rows.map((r) => r.listingId);
}
