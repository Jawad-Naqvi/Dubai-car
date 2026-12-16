import "server-only";
import { patchClerkMetadata } from "@/lib/clerk-user";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { clerkClient } from "@clerk/nextjs/server";
import { db } from "@/lib/db";
import { dealers, users } from "@/lib/db/schema";
import { isDbEnabled } from "@/lib/db/enabled";
import {
  getOrSyncUser,
  getCurrentDealer,
  emiratesIdInUse,
  normalizeEmiratesId,
  type CurrentUser,
} from "./users";
import { bust } from "./revalidate";
import { sendEmail } from "@/lib/notify";
import { getMarket } from "@/lib/market";

export const becomeDealerSchema = z.object({
  businessName: z.string().min(2, "Business name is required"),
  emirate: z.string().min(2, "Location is required"),
  phone: z.string().min(6, "A contact number is required"),
  whatsapp: z.string().optional(),
  tagline: z.string().optional(),
  // Field names are historical; they hold the identity + business documents
  // of the account's market (UAE: Emirates ID + trade license; India: PAN +
  // GST certificate). Per-market rules are enforced in becomeDealer().
  emiratesIdNumber: z.string().min(4, "ID number is required"),
  emiratesIdFrontUrl: z.string().min(1, "A photo of your ID (front) is required"),
  emiratesIdBackUrl: z.string().optional().default(""),
  tradeLicense: z.string().min(2, "Business registration number is required"),
  tradeLicenseDocUrl: z.string().min(1, "Business registration document is required"),
});
export type BecomeDealerInput = z.infer<typeof becomeDealerSchema>;

function slugify(v: string): string {
  return v
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
}

export interface BecomeDealerResult {
  ok: boolean;
  dealerSlug?: string;
  error?: string;
}

/**
 * Submit (or resubmit) a seller/KYC application for the signed-in user.
 *
 * Creates the dealer record with kycStatus "pending" AND promotes the user to
 * the "dealer" role immediately, so they land on the SELLER dashboard (not the
 * buyer hub) right after onboarding. This grants the seller *workspace* (a
 * view) — it does NOT grant the *power* to publish: listings from an unverified
 * dealer are held for review (see createListing's isVerified gate), and an
 * admin must approve KYC before they go live. Seeing the dashboard and being
 * allowed to sell are deliberately separate steps.
 */
export async function becomeDealer(raw: unknown): Promise<BecomeDealerResult> {
  const input = becomeDealerSchema.parse(raw);

  const user = await getOrSyncUser();
  if (!user) return { ok: false, error: "You must be signed in." };
  if (!isDbEnabled()) {
    return {
      ok: false,
      error: "Seller onboarding needs the database configured.",
    };
  }

  // The dealership belongs to the account's home market — never to whatever
  // market cookie the browser happens to carry, and never to a column default.
  const market = getMarket(user.homeMarket);
  if (market.idDoc.twoSided && !input.emiratesIdBackUrl) {
    return { ok: false, error: `${market.idDoc.label} (back) is required.` };
  }

  // One identity document = one account (globally, individuals and dealers).
  const normalizedEid = normalizeEmiratesId(input.emiratesIdNumber, market.code);
  if (market.code === "IN" && !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(normalizedEid)) {
    return { ok: false, error: "Please enter a valid PAN (format ABCDE1234F)." };
  }
  if (await emiratesIdInUse(normalizedEid, user.id)) {
    return {
      ok: false,
      error: `This ${market.idDoc.label} is already registered to another account.`,
    };
  }

  const existing = await getCurrentDealer();
  if (existing) {
    if (existing.kycStatus === "approved") {
      return { ok: true, dealerSlug: existing.slug };
    }
    // Resubmission after rejection, or an in-flight pending update.
    await db
      .update(dealers)
      .set({
        businessName: input.businessName,
        emirate: input.emirate,
        phone: input.phone,
        whatsapp: input.whatsapp || input.phone,
        tagline: input.tagline,
        tradeLicense: input.tradeLicense,
        tradeLicenseDocUrl: input.tradeLicenseDocUrl,
        emiratesIdNumber: input.emiratesIdNumber,
        emiratesIdFrontUrl: input.emiratesIdFrontUrl,
        emiratesIdBackUrl: input.emiratesIdBackUrl,
        kycStatus: "pending",
        kycRejectionReason: null,
        kycSubmittedAt: new Date(),
        kycReviewedAt: null,
      })
      .where(eq(dealers.id, existing.id));
    await promoteToDealer(user);
    await syncUserIdentity(user.id, normalizedEid, input);
    await notifyApplicationReceived(user.email, input.businessName, market.code);
    return { ok: true, dealerSlug: existing.slug };
  }

  // Unique slug (append a short suffix on collision).
  let slug = slugify(input.businessName) || "dealer";
  const clash = await db
    .select({ id: dealers.id })
    .from(dealers)
    .where(eq(dealers.slug, slug))
    .limit(1);
  if (clash[0]) slug = `${slug}-${user.id.slice(0, 4)}`;

  const [dealer] = await db
    .insert(dealers)
    .values({
      userId: user.id,
      slug,
      businessName: input.businessName,
      emirate: input.emirate,
      countryCode: market.code,
      phone: input.phone,
      whatsapp: input.whatsapp || input.phone,
      tradeLicense: input.tradeLicense,
      tradeLicenseDocUrl: input.tradeLicenseDocUrl,
      emiratesIdNumber: input.emiratesIdNumber,
      emiratesIdFrontUrl: input.emiratesIdFrontUrl,
      emiratesIdBackUrl: input.emiratesIdBackUrl,
      tagline: input.tagline,
      subscriptionTier: "free",
      kycStatus: "pending",
      kycSubmittedAt: new Date(),
    })
    .returning({ slug: dealers.slug });

  await promoteToDealer(user);
  await syncUserIdentity(user.id, normalizedEid, input);
  bust("listings");
  await notifyApplicationReceived(user.email, input.businessName, market.code);
  return { ok: true, dealerSlug: dealer?.slug ?? slug };
}

/**
 * Mirror the dealer's Emirates ID onto their users row so the global
 * "one Emirates ID = one account" unique index (users.emiratesIdNumber) also
 * covers dealers, and the identity-verified gate treats them as verified.
 */
async function syncUserIdentity(
  userId: string,
  normalizedEid: string,
  input: BecomeDealerInput,
) {
  await db
    .update(users)
    .set({
      emiratesIdNumber: normalizedEid,
      emiratesIdFrontUrl: input.emiratesIdFrontUrl,
      emiratesIdBackUrl: input.emiratesIdBackUrl,
      idSubmittedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(eq(users.id, userId));
}

/** Promote a user to the "dealer" role in both the DB and Clerk (RBAC source
 *  of truth), so their next dashboard load opens the seller workspace. */
async function promoteToDealer(user: CurrentUser) {
  if (user.role === "dealer") return;
  await db.update(users).set({ role: "dealer" }).where(eq(users.id, user.id));
  try {
    await patchClerkMetadata(user.clerkId, { role: "dealer" });
  } catch {
    // DB role still updated; Clerk metadata reconciles on next sync.
  }
}

async function notifyApplicationReceived(
  email: string,
  businessName: string,
  marketCode: string,
) {
  const m = getMarket(marketCode);
  await sendEmail({
    to: email,
    subject: `We've received your ${m.brandName} seller application`,
    body: `Thanks for applying to sell on ${m.brandName} as "${businessName}". Our team reviews ${m.idDoc.label} and ${/^[A-Z]{2,}/.test(m.businessDocLabel) ? m.businessDocLabel : m.businessDocLabel.toLowerCase()} documents before approving new sellers — you'll get an email as soon as a decision is made, usually within 1-2 business days.`,
    label: "kyc application received",
    countryCode: m.code,
  });
}
