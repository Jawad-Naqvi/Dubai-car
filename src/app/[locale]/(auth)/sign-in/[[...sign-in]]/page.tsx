import { SignIn } from "@clerk/nextjs";
import { Link } from "@/i18n/routing";
import { AuthShell, clerkAuthAppearance } from "@/components/auth/auth-shell";
import { MarketBrandName } from "@/components/market/market-brand-name";
import { getActiveMarket } from "@/lib/market-active";

export default async function SignInPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const market = await getActiveMarket();
  return (
    <AuthShell
      eyebrow="A wise choice"
      quoteLines={["Drive", "Everything", "You Want"]}
      quoteSub={
        market.features.export
          ? "Verified cars, trusted dealers, and worldwide export. Trust the process — enjoy the drive."
          : `Verified cars and trusted dealers across ${market.name}. Trust the process — enjoy the drive.`
      }
      title="Welcome Back"
      subtitle="Enter your email and password to access your account"
      footer={
        <div className="flex flex-col items-center gap-3">
          <span>
            New to <MarketBrandName />?{" "}
            <Link
              href="/sign-up"
              className="font-bold text-[#141414] hover:text-[#6B21A8] transition-colors"
            >
              Create an account
            </Link>
          </span>
        </div>
      }
    >
      {/* Login is a single form — the account already knows its role. The
          buyer/seller choice lives on sign-up (the "Create an account" link). */}
      <SignIn appearance={clerkAuthAppearance} fallbackRedirectUrl={`/${locale}/post-auth`} />
    </AuthShell>
  );
}
