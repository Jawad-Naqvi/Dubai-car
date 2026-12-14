import { redirect } from "next/navigation";
import { resolvePostAuthPath } from "@/lib/data/onboarding";

/**
 * The single front door's landing strip.
 *
 * Every account — buyer, dealer, freight forwarder, admin — signs in at the
 * same /sign-in page. This is the one place that decides where they go next,
 * based on the organization they belong to rather than on anything the visitor
 * could have put in a URL. New accounts land on /welcome to say what they're
 * here to do.
 *
 * It goes via /api/market/sync so the browser's market cookie is set to the
 * account's home market before the destination renders: an India account
 * always lands in India (INR, India data), whatever storefront or device the
 * sign-in started from.
 */
export default async function PostAuthPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const next = await resolvePostAuthPath(locale);
  redirect(`/api/market/sync?next=${encodeURIComponent(next)}`);
}
