import { NextResponse } from "next/server";
import Stripe from "stripe";
import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { dealers, payments, subscriptions, listings } from "@/lib/db/schema";
import { isDbEnabled } from "@/lib/db/enabled";
import { bust } from "@/lib/data/revalidate";
import { getMarket } from "@/lib/market";

export const runtime = "nodejs";

/**
 * Stripe webhook — the ONLY place a plan upgrade actually takes effect.
 * startCheckout() (src/lib/data/payments.ts) just opens a Checkout session;
 * this route verifies Stripe's signature and, on confirmed payment, flips
 * dealers.subscriptionTier and records a real payments row. Idempotent via
 * payments.stripeEventId (unique).
 */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const stripeKey = process.env.STRIPE_SECRET_KEY;
  if (!secret || !stripeKey || !isDbEnabled()) {
    return new NextResponse("Not configured", { status: 404 });
  }

  const sig = req.headers.get("stripe-signature");
  const body = await req.text();
  if (!sig) return new NextResponse("Missing signature", { status: 400 });

  const stripe = new Stripe(stripeKey);
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, secret);
  } catch (e) {
    return new NextResponse(
      `Webhook signature verification failed: ${e instanceof Error ? e.message : "invalid"}`,
      { status: 400 },
    );
  }

  const existing = await db
    .select({ id: payments.id })
    .from(payments)
    .where(eq(payments.stripeEventId, event.id))
    .limit(1);
  if (existing[0]) return NextResponse.json({ ok: true, duplicate: true });

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;

    // Individual per-listing fee: move the paid draft into the review queue.
    if (session.metadata?.type === "listing_fee" && session.metadata?.listingId) {
      const listingId = session.metadata.listingId;
      // Only a still-unpaid draft moves on; a replayed or stale event must not
      // push a rejected/archived listing back into the queue.
      await db
        .update(listings)
        .set({ status: "pending_review" })
        .where(and(eq(listings.id, listingId), eq(listings.status, "draft")));
      // Tie the payment to the seller so it shows in their own billing history.
      const [paidListing] = await db
        .select({ sellerId: listings.sellerId })
        .from(listings)
        .where(eq(listings.id, listingId))
        .limit(1);
      await db.insert(payments).values({
        userId: paidListing?.sellerId ?? undefined,
        amountAED: Math.round((session.amount_total ?? 0) / 100),
        type: "featured_listing",
        gateway: "stripe",
        gatewayRef: session.id,
        stripeEventId: event.id,
        status: "paid",
        metadata: { type: "listing_fee", listingId },
      });
      bust("listings");
      return NextResponse.json({ ok: true });
    }

    const dealerId = session.metadata?.dealerId;
    const tierId = session.metadata?.tier;
    if (dealerId && tierId) {
      // Record what was actually charged, in the dealer's market currency.
      const [paidDealer] = await db
        .select({ countryCode: dealers.countryCode, userId: dealers.userId })
        .from(dealers)
        .where(eq(dealers.id, dealerId))
        .limit(1);
      const planPrice =
        getMarket(paidDealer?.countryCode).planPrices[
          tierId as "silver" | "gold" | "platinum"
        ] ?? 0;
      await db
        .update(dealers)
        .set({
          subscriptionTier: tierId as "silver" | "gold" | "platinum",
          pendingTier: null,
          stripeSubscriptionId:
            typeof session.subscription === "string" ? session.subscription : undefined,
        })
        .where(eq(dealers.id, dealerId));
      await db.insert(subscriptions).values({
        dealerId,
        tier: tierId as "silver" | "gold" | "platinum",
        status: "active",
        stripeSubscriptionId:
          typeof session.subscription === "string" ? session.subscription : undefined,
      });
      await db.insert(payments).values({
        amountAED:
          session.amount_total != null
            ? Math.round(session.amount_total / 100)
            : planPrice,
        userId: paidDealer?.userId,
        type: "subscription",
        gateway: "stripe",
        gatewayRef: session.id,
        stripeEventId: event.id,
        status: "paid",
        metadata: { tier: tierId },
      });
      bust("dealers");
    }
  }

  if (event.type === "customer.subscription.deleted") {
    const sub = event.data.object as Stripe.Subscription;
    const dealerId = sub.metadata?.dealerId;
    if (dealerId) {
      await db
        .update(dealers)
        .set({ subscriptionTier: "free", stripeSubscriptionId: null })
        .where(eq(dealers.id, dealerId));
      bust("dealers");
    }
  }

  return NextResponse.json({ ok: true });
}
