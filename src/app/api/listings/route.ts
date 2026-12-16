import { NextResponse } from "next/server";
import {
  searchListings,
  getListingsByIds,
  isPublicListing,
} from "@/lib/data/listings";
import { parseFromURL } from "@/lib/data/search-params";
import { createListing } from "@/lib/data/listing-write";
import { getOrSyncUser } from "@/lib/data/users";
import { rateLimit, clientIp } from "@/lib/rate-limit";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const idsParam = url.searchParams.get("ids");
  if (idsParam) {
    const ids = idsParam.split(",").map((s) => s.trim()).filter(Boolean);
    // Public endpoint: only listings the public may see (the detail page has
    // the same gate; an owner previews their own draft there, not here).
    const items = (await getListingsByIds(ids)).filter(isPublicListing);
    return NextResponse.json({ items, total: items.length });
  }
  const result = await searchListings(parseFromURL(url.searchParams));
  return NextResponse.json({ items: result.items, total: result.total });
}

export async function POST(req: Request) {
  // Listing now requires a verified account (Emirates ID on file) — sign-in is
  // mandatory. Rate-limited per IP so it can't be used to spam the marketplace.
  const body = await req.json().catch(() => null);
  if (!body) return new NextResponse("Invalid JSON", { status: 400 });

  const user = await getOrSyncUser().catch(() => null);
  if (!user) {
    // Anonymous callers can't list at all; throttle the attempts per IP.
    const anon = rateLimit(`listings-anon:${clientIp(req)}`, 20, 60 * 60_000);
    return NextResponse.json(
      { error: "Please sign in and verify your identity to list a car." },
      { status: anon.ok ? 401 : 429 },
    );
  }

  // Throttle per ACCOUNT, not per IP. The old limit was 8 requests an hour per
  // IP address, counting drafts and failed attempts — a dealer adding stock
  // (or several staff behind one office connection) was locked out after a
  // handful of cars. Dealers get room to load inventory; individuals less.
  const limit = user.role === "dealer" || user.role === "admin" ? 120 : 20;
  const rl = rateLimit(`listings:${user.id}`, limit, 60 * 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: "You've added a lot of listings in the last hour — please try again a little later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }

  // A draft is private to its owner, so it skips the Emirates-ID gate — a
  // seller can park work in progress while their ID is still being verified.
  const asDraft = body.saveAsDraft === true;

  try {
    const created = await createListing(body, user, { asDraft });
    return NextResponse.json(created, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create listing";
    return NextResponse.json({ error: message }, { status: 422 });
  }
}
