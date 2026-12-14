import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { ZodError } from "zod";
import {
  acceptQuote,
  declineQuote,
  getQuoteById,
  getQuoteParty,
  respondToQuote,
  markQuoteUnderReview,
} from "@/lib/data/quotes";
import { getOrSyncUser, getCurrentDealer } from "@/lib/data/users";

/** The caller's side of this quote, or null when they are not a party to it. */
async function partyFor(id: string) {
  const user = await getOrSyncUser().catch(() => null);
  if (!user) return { user: null, party: null } as const;
  const dealer = await getCurrentDealer().catch(() => null);
  const party = await getQuoteParty(id, {
    userId: user.id,
    role: user.role,
    dealerId: dealer?.id,
  });
  return { user, party } as const;
}

/**
 * PATCH /api/quotes/[id] — drive the quote lifecycle.
 *
 * body.action:
 *   "respond"  (seller) → price the request        requested/under_review → responded
 *   "accept"   (buyer)  → accept + create an order responded              → accepted
 *   "decline"  (either) → withdraw or decline      any open state          → withdrawn/declined
 *   "review"   (seller) → mark as opened           requested              → under_review
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) return new NextResponse("Unauthorized", { status: 401 });
  const { id } = await params;
  const { user, party } = await partyFor(id);
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  // Not a party to this quote: same answer as "does not exist".
  if (!party) return new NextResponse("Not found", { status: 404 });
  const isSellerSide = party === "seller" || party === "admin";

  const body = await req.json().catch(() => ({}));
  const action = body.action as string | undefined;
  const FORBIDDEN = NextResponse.json(
    { error: "You can't do that on this quote." },
    { status: 403 },
  );

  try {
    switch (action) {
      case "respond": {
        if (!isSellerSide) return FORBIDDEN;
        const quote = await respondToQuote(id, body);
        if (!quote) return new NextResponse("Not found", { status: 404 });
        return NextResponse.json({ quote });
      }
      case "accept": {
        if (party !== "buyer") return FORBIDDEN;
        const result = await acceptQuote(id, user.id);
        if (!result) return new NextResponse("Not found", { status: 404 });
        return NextResponse.json({
          quote: result.quote,
          orderReference: result.orderReference,
        });
      }
      case "decline": {
        // Which side declines is decided by who the caller IS, not by a
        // field in the request body.
        const by = isSellerSide ? "seller" : "buyer";
        const quote = await declineQuote(id, by, body.reason);
        if (!quote) return new NextResponse("Not found", { status: 404 });
        return NextResponse.json({ quote });
      }
      case "review": {
        if (!isSellerSide) return FORBIDDEN;
        await markQuoteUnderReview(id);
        return NextResponse.json({ ok: true });
      }
      default:
        return NextResponse.json({ error: "Unknown action" }, { status: 400 });
    }
  } catch (e) {
    if (e instanceof ZodError) {
      return NextResponse.json(
        { error: e.issues[0]?.message ?? "Invalid input" },
        { status: 422 },
      );
    }
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Could not update quote" },
      { status: 400 },
    );
  }
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) return new NextResponse("Unauthorized", { status: 401 });
  const { id } = await params;
  const { party } = await partyFor(id);
  if (!party) return new NextResponse("Not found", { status: 404 });
  const quote = await getQuoteById(id);
  if (!quote) return new NextResponse("Not found", { status: 404 });
  return NextResponse.json({ quote });
}
