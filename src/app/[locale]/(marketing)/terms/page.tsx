import { setRequestLocale } from "next-intl/server";
import type { Metadata } from "next";
import { Eyebrow } from "@/components/ui/eyebrow";
import { getActiveMarket } from "@/lib/market-active";
import type { Market } from "@/lib/market";

export const metadata: Metadata = { title: "Terms of Service" };

/** UAE text is unchanged. Other markets get neutral wording built from the
 *  market registry (brand, currency, address, support mailbox). */
function sectionsFor(market: Market) {
  const isUAE = market.code === "AE";
  const brandName = market.brandName;
  const address = market.addressLines.join(", ");
  // TODO(client): India legal review — the non-UAE wording below is a neutral
  // placeholder and has not been reviewed by counsel.
  return [
    {
      title: "1. The service",
      body: isUAE
        ? `${brandName} is an automotive marketplace connecting buyers, private sellers, dealers, and B2B export buyers in the UAE. We provide the platform; the sale contract for any vehicle is between buyer and seller.`
        : `${brandName} is an automotive marketplace connecting buyers, private sellers and dealers in ${market.name}. We provide the platform; the sale contract for any vehicle is between buyer and seller.`,
    },
    {
      title: "2. Accounts & listings",
      body: `You are responsible for the accuracy of the information in your account and listings. Listings must describe real vehicles you are entitled to sell, with truthful pricing, mileage, and condition. We may moderate, edit, or remove listings that breach these terms.`,
    },
    {
      title: "3. Dealer subscriptions",
      body: `Dealer plans are billed in ${market.currency} per the pricing page. Listing quotas and features depend on your tier. Fees are non-refundable except where required by law.`,
    },
    {
      title: "4. Acceptable use",
      body: `No fraudulent listings, misrepresentation, scraping, or interference with the platform. We may suspend accounts that put buyers, sellers, or the platform at risk.`,
    },
    {
      title: "5. Liability",
      body: isUAE
        ? `Vehicle information is provided by sellers. Verify condition and documentation before purchase — inspection and RTA transfer remain the parties' responsibility. To the maximum extent permitted by UAE law, ${brandName} is not liable for losses arising from transactions between users.`
        : `Vehicle information is provided by sellers. Verify condition and documentation before purchase — inspection and transfer of the registration certificate (RC) remain the parties' responsibility. To the maximum extent permitted by the laws of ${market.name}, ${brandName} is not liable for losses arising from transactions between users.`,
    },
    {
      title: "6. Contact",
      body: `Questions about these terms: ${market.supportEmail}. ${brandName}, ${address}.`,
    },
  ];
}

export default async function TermsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const market = await getActiveMarket();
  const sections = sectionsFor(market);

  return (
    <section className="relative pt-12 pb-24">
      <div className="mx-auto max-w-3xl px-6">
        <Eyebrow tone="gold">LEGAL</Eyebrow>
        <h1 className="mt-6 text-3xl lg:text-5xl font-light tracking-tight leading-[1.05]">
          Terms of <span className="font-extrabold">Service</span>
        </h1>
        <p className="mt-6 text-sm text-secondary">
          The rules for using the {market.brandName} marketplace.
        </p>
        {/* TODO(client): India legal review */}
        <div className="mt-12 space-y-8">
          {sections.map((s) => (
            <div key={s.title}>
              <h2 className="text-sm font-bold tracking-tight">{s.title}</h2>
              <p className="mt-2 text-sm text-secondary leading-relaxed">{s.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
