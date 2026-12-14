import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { listings, dealers } from "@/lib/db/schema";

/**
 * How many listings a dealer may have featured at once, by plan. Matches the
 * plan copy ("5 promoted listings" on Gold; Platinum gets top placement).
 * TODO(client): confirm the Platinum allowance.
 */
const FEATURED_SLOTS: Record<string, number> = {
  free: 0,
  silver: 0,
  gold: 5,
  platinum: 15,
};
import { updateListingStatus, deleteListing } from "@/lib/data/dashboard";
import { updateListing, publishDraft } from "@/lib/data/listing-write";
import { getOrSyncUser, getCurrentDealer, isAdminAllowed, dashboardsOpen } from "@/lib/data/users";
import { isDbEnabled } from "@/lib/db/enabled";
import { demoStore } from "@/lib/data/demo-store";

/**
 * Authorise a mutation on listing `id`: the listing's owner (private seller
 * or the dealer it belongs to), an admin, or open-testing mode. Mirrors the
 * ownership check in `price/route.ts` — this route previously had none at
 * all, so any request could edit or delete any listing.
 */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function canMutateListing(id: string): Promise<boolean> {
  // In database mode every listing id is a UUID; anything else cannot exist,
  // and passing it to Postgres used to surface as a 500.
  if (isDbEnabled() && !UUID_RE.test(id)) return false;
  if (await isAdminAllowed()) return true;
  if (dashboardsOpen()) return true;
  const user = await getOrSyncUser();
  if (!user) return false;

  if (!isDbEnabled()) {
    const listing = demoStore().newListings.find((l) => l.id === id);
    return !!listing && listing.ownerUserId === user.id;
  }

  const [row] = await db
    .select({ dealerId: listings.dealerId, sellerId: listings.sellerId })
    .from(listings)
    .where(eq(listings.id, id))
    .limit(1);
  if (!row) return false;
  const dealer = await getCurrentDealer();
  return (
    (!!row.sellerId && row.sellerId === user.id) ||
    (!!row.dealerId && !!dealer && row.dealerId === dealer.id)
  );
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!(await canMutateListing(id))) {
    return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  if (!body) return new NextResponse("Invalid JSON", { status: 400 });

  // Taking a draft live runs the identity gate that saving deliberately skips.
  if (body.action === "publish") {
    const user = await getOrSyncUser().catch(() => null);
    if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
    try {
      const result = await publishDraft(id, user);
      return NextResponse.json(result);
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Could not publish" },
        { status: 422 },
      );
    }
  }

  // A seller may move their OWN listing between the states that are theirs to
  // set — never into "active" unless it has already been approved once. This
  // used to pass body.status straight through, so the owner of a pending,
  // rejected or unpaid-draft listing could publish it with one request and
  // skip moderation, the listing fee and the identity check entirely.
  let status: string | undefined =
    typeof body.status === "string" ? body.status : undefined;
  if (status && isDbEnabled() && !(await isAdminAllowed())) {
    const [cur] = await db
      .select({ status: listings.status, publishedAt: listings.publishedAt })
      .from(listings)
      .where(eq(listings.id, id))
      .limit(1);
    if (!cur) return new NextResponse("Not found", { status: 404 });
    const wasLive = !!cur.publishedAt;
    const OWNER_MOVES: Record<string, string[]> = {
      active: ["reserved", "sold", "archived"],
      reserved: ["active", "sold", "archived"],
      sold: wasLive ? ["active", "archived"] : ["archived"],
      archived: wasLive ? ["active"] : [],
      draft: ["archived"],
      pending_review: ["archived"],
      rejected: ["archived"],
    };
    if (status === cur.status) status = undefined;
    else if (!(OWNER_MOVES[cur.status] ?? []).includes(status)) {
      return NextResponse.json(
        {
          error:
            status === "active"
              ? "This listing has to be approved before it can go live."
              : "That change isn't available for this listing.",
        },
        { status: 409 },
      );
    }
  }

  // Featuring is a paid placement that comes with the dealer's plan. It used
  // to be a free, unlimited toggle for anyone who owned a listing — including
  // private sellers and listings that were not even live.
  let isFeatured: boolean | undefined =
    typeof body.isFeatured === "boolean" ? body.isFeatured : undefined;
  if (isFeatured === true && isDbEnabled() && !(await isAdminAllowed())) {
    const [l] = await db
      .select({
        dealerId: listings.dealerId,
        status: listings.status,
        isFeatured: listings.isFeatured,
      })
      .from(listings)
      .where(eq(listings.id, id))
      .limit(1);
    if (!l) return new NextResponse("Not found", { status: 404 });
    if (l.isFeatured) {
      isFeatured = undefined; // already featured
    } else {
      if (!l.dealerId) {
        return NextResponse.json(
          { error: "Featured placement is available on dealer plans." },
          { status: 403 },
        );
      }
      if (l.status !== "active") {
        return NextResponse.json(
          { error: "Only a live listing can be featured." },
          { status: 409 },
        );
      }
      const [d] = await db
        .select({ tier: dealers.subscriptionTier })
        .from(dealers)
        .where(eq(dealers.id, l.dealerId))
        .limit(1);
      const slots = FEATURED_SLOTS[d?.tier ?? "free"] ?? 0;
      const [{ n: used }] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(listings)
        .where(and(eq(listings.dealerId, l.dealerId), eq(listings.isFeatured, true)));
      if (used >= slots) {
        return NextResponse.json(
          {
            error:
              slots === 0
                ? "Featured listings are included from the Gold plan. Upgrade to feature this car."
                : `Your plan includes ${slots} featured listings and all are in use. Unfeature one or upgrade your plan.`,
          },
          { status: 402 },
        );
      }
    }
  }

  await updateListingStatus(id, { status, isFeatured });
  return NextResponse.json({ ok: true });
}

/**
 * PUT /api/listings/[id] — full self-service edit of a listing by its owner
 * (private seller or the dealer it belongs to). updateListing re-checks
 * ownership, records price history on a price change, and refreshes the deal
 * rating. Distinct from PATCH, which only flips status/featured.
 */
export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const user = await getOrSyncUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  if (isDbEnabled() && !UUID_RE.test(id)) {
    return NextResponse.json({ error: "Listing not found" }, { status: 404 });
  }
  const body = await req.json().catch(() => null);
  if (!body) return new NextResponse("Invalid JSON", { status: 400 });
  try {
    const res = await updateListing(id, body, user);
    if (!res.ok) {
      return NextResponse.json(
        { error: res.error },
        { status: res.error === "Not allowed" ? 403 : 400 },
      );
    }
    return NextResponse.json(res);
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Invalid input" },
      { status: 400 },
    );
  }
}

export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!(await canMutateListing(id))) {
    return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  }
  await deleteListing(id);
  return NextResponse.json({ ok: true });
}
