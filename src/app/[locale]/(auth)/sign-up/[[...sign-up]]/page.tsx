import { SignUp } from "@clerk/nextjs";
import { Link } from "@/i18n/routing";
import { AuthShell, clerkAuthAppearance } from "@/components/auth/auth-shell";
import { RoleChoiceCards } from "@/components/auth/role-choice-cards";
import { getActiveMarket } from "@/lib/market-active";

const ROLE_REDIRECT: Record<string, string> = {
  // Both account types complete identity verification right after signup:
  //  - Individual → government ID verification (required before selling)
  //  - Dealer     → government ID + business document onboarding
  //  (which documents is per-market: see Market.idDoc / businessDocLabel)
  // (Legacy "buyer"/"seller" aliases kept so old links keep working.)
  individual: "/verify-identity",
  dealer: "/sell/become-seller",
  buyer: "/verify-identity",
  seller: "/sell/become-seller",
};

export default async function SignUpPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ role?: string }>;
}) {
  const { role } = await searchParams;
  const { locale } = await params;
  // Keep the visitor's language: without the prefix the app first tried the
  // un-prefixed path, failed, and fell back to a full reload in English.
  const redirectUrl =
    role && ROLE_REDIRECT[role] ? `/${locale}${ROLE_REDIRECT[role]}` : undefined;
  const market = await getActiveMarket();
  const isUAE = market.code === "AE";

  return (
    <AuthShell
      eyebrow="Start your journey"
      quoteLines={
        isUAE ? ["Buy. Sell.", "Export.", "One Place."] : ["Buy. Sell.", "Finance.", "One Place."]
      }
      quoteSub={
        isUAE
          ? "Join Dubai's yard-forward marketplace — buyers, dealers, and importers on a single platform."
          : `Join ${market.brandName} — buyers, dealers and private sellers across ${market.name} on a single platform.`
      }
      title="Create Account"
      subtitle={
        redirectUrl
          ? "A few details and you're on the road"
          : "First, tell us why you're here"
      }
      footer={
        <span>
          Already have an account?{" "}
          <Link
            href="/sign-in"
            className="font-bold text-[#141414] hover:text-[#6B21A8] transition-colors"
          >
            Sign In
          </Link>
        </span>
      }
    >
      {redirectUrl ? (
        <SignUp appearance={clerkAuthAppearance} forceRedirectUrl={redirectUrl} />
      ) : (
        <RoleChoiceCards />
      )}
    </AuthShell>
  );
}
