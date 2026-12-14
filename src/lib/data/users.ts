import "server-only";
import { cache } from "react";
import { auth } from "@clerk/nextjs/server";
import { getClerkUser, patchClerkMetadata } from "@/lib/clerk-user";
import { eq, and, ne } from "drizzle-orm";
import { db } from "@/lib/db";
import { users, dealers, type User } from "@/lib/db/schema";
import { isDbEnabled } from "@/lib/db/enabled";
import { isMarketCode, type MarketCode } from "@/lib/market";
import { getCookieMarket } from "@/lib/market-active";

export type Role = "buyer" | "dealer" | "b2b_importer" | "admin";

/**
 * Normalise an Emirates ID to a canonical form (digits only) so "784-1990-
 * 1234567-1", "784 1990 1234567 1" and "78419901234567 1" all compare equal
 * and the uniqueness rule can't be bypassed by reformatting.
 */
export function normalizeEmiratesId(raw: string, market: string = "AE"): string {
  // UAE: Emirates ID is numeric. Other markets' identity numbers (e.g. an
  // Indian PAN, "ABCDE1234F") are alphanumeric — keep letters, drop separators.
  if (market === "AE") return (raw || "").replace(/\D/g, "");
  return (raw || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * True when this Emirates ID is already on another account (any role). Used to
 * enforce "one Emirates ID = one account" at submit time, in addition to the DB
 * unique index (the index is the hard guarantee; this gives a friendly error).
 */
export async function emiratesIdInUse(
  emiratesIdNumber: string,
  exceptUserId?: string,
): Promise<boolean> {
  if (!isDbEnabled()) return false;
  // Callers pass an already market-normalised value; this pass only strips
  // separators so it is safe for both numeric and alphanumeric documents.
  const normalized = (emiratesIdNumber || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!normalized) return false;
  const where = exceptUserId
    ? and(eq(users.emiratesIdNumber, normalized), ne(users.id, exceptUserId))
    : eq(users.emiratesIdNumber, normalized);
  const rows = await db.select({ id: users.id }).from(users).where(where).limit(1);
  return !!rows[0];
}

/**
 * The signed-in account's role.
 *
 * Fast path: the session token (when the Clerk instance is configured to put
 * `metadata` in it). Otherwise it is resolved by getOrSyncUser — database
 * first, with Clerk consulted through a short cache — so this never makes a
 * Clerk call per request and never throws when Clerk is rate-limiting.
 */
export async function getCurrentRole(): Promise<Role> {
  const { userId, sessionClaims } = await auth();
  if (!userId) return "buyer";
  const claimed = (sessionClaims?.metadata as { role?: Role } | undefined)?.role;
  if (claimed) return claimed;
  const user = await getOrSyncUser().catch(() => null);
  return user?.role ?? "buyer";
}

/**
 * True when dashboards are intentionally opened for local testing.
 *
 * HARD-DISABLED IN PRODUCTION. This flag switches off ownership checks across
 * listings, leads, replies and the admin API; left reachable in a deployed
 * build it lets an anonymous request delete listings, reprice cars, post into
 * strangers' message threads and read dealers' identity documents. A testing
 * convenience must not be one environment variable away from disabling the
 * authorization model, so the production check is not overridable.
 */
export function dashboardsOpen(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  return !isDbEnabled() || process.env.OPEN_DASHBOARDS === "true";
}

/**
 * Admin guard for API routes.
 *
 * Note what this deliberately no longer does: it does not treat "no database"
 * or the open-dashboards flag as proof of admin. Demo mode should show demo
 * data, not hand out moderation, dealer approval and user-role editing.
 */
export async function isAdminAllowed(): Promise<boolean> {
  if ((await getCurrentRole()) === "admin") return true;
  // Local development convenience only — never in a production build.
  if (process.env.NODE_ENV !== "production" && dashboardsOpen()) return true;
  return false;
}

export interface CurrentUser {
  id: string;
  clerkId: string;
  email: string;
  name: string;
  role: Role;
  imageUrl?: string;
  /** Canonical (digits-only) Emirates ID number, or null if not yet verified. */
  emiratesIdNumber?: string | null;
  /** True once the user has submitted their Emirates ID (identity on file). */
  idVerified: boolean;
  /** The one market this account belongs to (see ensureHomeMarket). */
  homeMarket: MarketCode;
}

/**
 * HOME MARKET — every account belongs to exactly one market.
 *
 * The two storefronts (UAE, India) share one login system but must behave as
 * two separate products: a person who signs up on the India site is an India
 * user, sees India data in INR, and lands back in India every time they sign
 * in, on any device. The market is stored on the Clerk user
 * (`publicMetadata.market`) so it travels with the session rather than with a
 * browser cookie.
 *
 * It is stamped once, the first time we see the user:
 *   - a dealer's market is their dealership's country (authoritative);
 *   - otherwise it is the market they were browsing when they signed up.
 * It is never changed afterwards by anything a visitor can do.
 */
export async function ensureHomeMarket(
  clerkId: string,
  /** Market already on the account (session token / Clerk), if known. */
  known: unknown,
  internalUserId?: string,
): Promise<MarketCode> {
  if (isMarketCode(known)) return known;

  let market: MarketCode | null = null;
  if (internalUserId && isDbEnabled()) {
    try {
      const d = await db
        .select({ countryCode: dealers.countryCode })
        .from(dealers)
        .where(eq(dealers.userId, internalUserId))
        .limit(1);
      if (isMarketCode(d[0]?.countryCode)) market = d[0].countryCode;
    } catch {
      // Fall through to the browsing market.
    }
  }
  market = market ?? (await getCookieMarket()) ?? "AE";

  try {
    await patchClerkMetadata(clerkId, { market });
  } catch {
    // Not fatal: the database copy below is what the app reads; Clerk is
    // brought in step on a later request.
  }
  return market;
}

/**
 * Returns the internal user row for the signed-in Clerk user, creating it on
 * first sight (the webhook also does this in production, but this guarantees a
 * row exists for any authed action). Returns null when signed out. In demo
 * mode (no DB) it returns a lightweight identity derived from Clerk.
 */
export const getOrSyncUser = cache(async (): Promise<CurrentUser | null> => {
  // Who is signed in comes from the session token — verified locally, no
  // network call. (Deduplicated per request by cache().)
  const { userId, sessionClaims } = await auth();
  if (!userId) return null;
  const claims = (sessionClaims?.metadata ?? undefined) as
    | { role?: Role; market?: string }
    | undefined;

  if (!isDbEnabled()) {
    // Demo mode (no database): a lightweight identity straight from Clerk.
    const cu = await getClerkUser(userId);
    if (!cu) return null;
    return {
      id: `demo-${cu.id}`,
      clerkId: cu.id,
      email: cu.email,
      name: cu.name,
      role: ((claims?.role ?? cu.meta.role ?? "buyer") as Role),
      imageUrl: cu.imageUrl,
      emiratesIdNumber: null,
      idVerified: false,
      homeMarket: await ensureHomeMarket(cu.id, claims?.market ?? cu.meta.market),
    };
  }

  let row: User | undefined = (
    await db.select().from(users).where(eq(users.clerkId, userId)).limit(1)
  )[0];

  // Clerk is needed (a) to create the row the first time an account is seen,
  // and (b) when the token carries no metadata, to learn about role / market
  // changes made in the Clerk dashboard. Both go through a 60-second cache
  // that serves the last known value if Clerk is unavailable.
  const needsClerk = !row || claims === undefined || !isMarketCode(row.homeMarket);
  const cu = needsClerk ? await getClerkUser(userId) : null;

  if (!row) {
    // First sight and Clerk can't tell us who this is right now: treat the
    // request as signed-out rather than crash; the next request will succeed.
    if (!cu) return null;
    const [created] = await db
      .insert(users)
      .values({
        clerkId: userId,
        email: cu.email,
        name: cu.name,
        imageUrl: cu.imageUrl,
        role: (cu.meta.role ?? "buyer") as Role,
      })
      .onConflictDoNothing()
      .returning();
    row =
      created ??
      (await db.select().from(users).where(eq(users.clerkId, userId)).limit(1))[0];
    if (!row) return null;
  }

  // ---- Home market: the database copy is what the app reads. ----
  let homeMarket: MarketCode;
  if (isMarketCode(row.homeMarket)) {
    homeMarket = row.homeMarket;
  } else {
    homeMarket = await ensureHomeMarket(
      userId,
      claims?.market ?? cu?.meta.market,
      row.id,
    );
    await db
      .update(users)
      .set({ homeMarket })
      .where(eq(users.id, row.id))
      .catch(() => {});
  }

  // ---- Role ----
  // Clerk is the authority for ADMIN (it can be revoked there, and must take
  // effect): an account is admin only while Clerk says so. If Clerk cannot be
  // reached and we have no cached answer, that fails closed (not admin).
  // Dealer / importer roles are granted by this app and live in the database.
  const clerkRole = claims?.role ?? (cu?.meta.role as Role | undefined);
  let role: Role;
  if (clerkRole === "admin") role = "admin";
  else if (row.role === "admin") role = clerkRole ?? "buyer";
  else if (row.role !== "buyer") role = row.role;
  else role = clerkRole ?? "buyer";

  return {
    id: row.id,
    clerkId: row.clerkId,
    email: row.email,
    name: row.name ?? cu?.name ?? "User",
    role,
    imageUrl: row.imageUrl ?? cu?.imageUrl ?? undefined,
    emiratesIdNumber: row.emiratesIdNumber ?? null,
    idVerified: !!row.emiratesIdNumber,
    homeMarket,
  };
});

export type SidebarRole =
  | "dealer"
  | "buyer"
  | "b2b"
  | "admin"
  | "forwarder";

/**
 * Which dashboard a signed-in user sees. Resolves from the real Clerk/DB role
 * so every login opens its own area:
 *   dealer → seller dashboard, b2b_importer → export desk, buyer → buyer hub.
 * In open-demo mode with no signed-in user, defaults to the dealer view so the
 * showcase still renders real data.
 */
export async function getDashboardRole(): Promise<SidebarRole> {
  const user = await getOrSyncUser();
  if (!user) return "dealer";
  if (user.role === "admin") return "admin";

  // Freight partners exist only as an organization membership (there is no
  // "forwarder" value on users.role), so resolve the workspace from the org.
  // Imported lazily to avoid a cycle: orgs.ts depends on this module.
  try {
    const { getOrgsForUser } = await import("@/lib/data/orgs");
    const orgs = await getOrgsForUser(user.id);
    if (orgs.some((o) => o.type === "forwarder")) return "forwarder";
  } catch {
    // Fall through to the role-based answer.
  }

  if (user.role === "b2b_importer") return "b2b";
  if (user.role === "dealer") return "dealer";
  return "buyer";
}

/** The dealer record owned by the current user, if any. */
export async function getCurrentDealer() {
  if (!isDbEnabled()) return null;
  const u = await getOrSyncUser();
  if (!u) return null;
  const rows = await db
    .select()
    .from(dealers)
    .where(eq(dealers.userId, u.id))
    .limit(1);
  return rows[0] ?? null;
}

/**
 * The signed-in user's own dealer record, or null. Strictly per-user — there
 * is NO fallback to a shared/seeded dealer. A dealer-role user without their
 * own record must see an empty "finish your setup" state, never another
 * dealer's inventory. (A previous demo fallback to "the first seeded dealer"
 * caused cross-dealer inventory leakage and has been removed.)
 */
export async function getEffectiveDealer() {
  if (!isDbEnabled()) return null;
  return getCurrentDealer();
}
