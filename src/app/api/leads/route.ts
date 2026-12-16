import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { createLead, LeadError } from "@/lib/data/leads";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { getOrSyncUser } from "@/lib/data/users";
import { ownsListing, OWN_LISTING_ERROR } from "@/lib/data/ownership";

export async function POST(req: Request) {
  // Open to guests, so it must be rate-limited or it is a free spam relay to
  // every seller's inbox and WhatsApp.
  const rl = rateLimit(`leads:${clientIp(req)}`, 12, 10 * 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Too many enquiries — please try again in a few minutes." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }
  const { userId } = await auth();
  const body = await req.json().catch(() => null);
  if (!body) return new NextResponse("Invalid JSON", { status: 400 });

  if (!body.buyerName || (!body.buyerPhone && !body.buyerEmail)) {
    return NextResponse.json(
      { error: "Name and a phone or email are required." },
      { status: 422 },
    );
  }

  // Resolve the internal buyer record if the visitor is signed in.
  let buyerId: string | undefined;
  if (userId) {
    const u = await getOrSyncUser();
    buyerId = u?.id;
  }

  // You can't enquire on your own car — it would create a lead and a
  // conversation with yourself.
  if (await ownsListing(body.listingId, buyerId)) {
    return NextResponse.json({ error: OWN_LISTING_ERROR }, { status: 409 });
  }

  const ALLOWED_TYPES = [
    "inquiry",
    "contact_unlock",
    "test_drive",
    "export_inquiry",
    "finance_preapproval",
  ];
  const type = ALLOWED_TYPES.includes(body.type) ? body.type : "inquiry";

  let id: string;
  let sellerContact: { phone: string } | undefined;
  try {
    ({ id, sellerContact } = await createLead({
    listingId: typeof body.listingId === "string" ? body.listingId : undefined,
    buyerId,
    type,
    buyerName: body.buyerName,
    buyerEmail: body.buyerEmail,
    buyerPhone: body.buyerPhone,
    message: body.message,
    destinationCountry: body.destinationCountry,
    quantity: body.quantity,
    shippingPreference: body.shippingPreference,
    }));
  } catch (e) {
    if (e instanceof LeadError) {
      return NextResponse.json({ error: e.message }, { status: 409 });
    }
    console.error("createLead failed", e);
    return NextResponse.json(
      { error: "We couldn't send your enquiry. Please try again." },
      { status: 500 },
    );
  }

  return NextResponse.json(
    { id, status: "new", ...(sellerContact ? { sellerContact } : {}) },
    { status: 201 },
  );
}
