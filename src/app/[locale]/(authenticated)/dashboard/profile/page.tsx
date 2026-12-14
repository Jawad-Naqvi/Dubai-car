import { DashboardHeader } from "@/components/dashboard/header";
import { ProfileForm } from "@/components/dashboard/profile-form";
import { IdentityDocuments } from "@/components/account/identity-documents";
import { getDealerProfile } from "@/lib/data/dealer-profile";
import { Link } from "@/i18n/routing";

export default async function DealerProfilePage() {
  const profile = await getDealerProfile();
  // No dealership on this account: there is no storefront to edit. Point the
  // user at what they can actually do instead of an empty dealer form.
  if (!profile.id) {
    return (
      <>
        <DashboardHeader title="Profile" subtitle="Your account" />
        <main className="p-5">
          <div className="max-w-xl rounded-2xl bg-white border border-[#E5E5EA] shadow-card p-6">
            <h2 className="text-sm font-bold text-[#141414]">
              You don&apos;t have a dealer storefront
            </h2>
            <p className="mt-2 text-xs text-secondary leading-relaxed">
              A storefront profile is for dealerships. Your name, email and
              identity documents are under Settings. If you sell cars as a
              business, you can apply for a dealer account.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href="/dashboard/settings"
                className="inline-flex h-10 items-center rounded-full bg-[#141414] px-5 text-xs font-semibold text-white"
              >
                Open settings
              </Link>
              <Link
                href="/sell/become-seller"
                className="inline-flex h-10 items-center rounded-full border border-[#E5E5EA] px-5 text-xs font-semibold text-[#141414]"
              >
                Become a dealer
              </Link>
            </div>
          </div>
        </main>
      </>
    );
  }
  return (
    <>
      <DashboardHeader
        title="Dealer profile"
        subtitle="Your public storefront branding & contact details"
      />
      <main className="p-5 space-y-5">
        <ProfileForm profile={profile} />
        <div className="max-w-3xl">
          <IdentityDocuments
            mode="dealer"
            initial={{
              emiratesIdNumber: profile.emiratesIdNumber,
              emiratesIdFrontUrl: profile.emiratesIdFrontUrl,
              emiratesIdBackUrl: profile.emiratesIdBackUrl,
              tradeLicense: profile.tradeLicense,
              tradeLicenseDocUrl: profile.tradeLicenseDocUrl,
            }}
          />
        </div>
      </main>
    </>
  );
}
