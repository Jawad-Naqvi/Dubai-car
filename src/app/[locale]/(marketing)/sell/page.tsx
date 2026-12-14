import { setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/routing";
import { Button } from "@/components/ui/button";
import { Eyebrow } from "@/components/ui/eyebrow";
import { BentoCard, BentoTitle, BentoDesc } from "@/components/marketing/bento-card";
import { RadialGlow } from "@/components/marketing/radial-glow";
import { QuickStartCard } from "@/components/sell/quick-start-card";
import { Reveal } from "@/components/marketing/home/reveal";
import { getActiveMarket } from "@/lib/market-active";
import {
  Camera,
  Sparkles,
  TrendingUp,
  Wallet,
  Clock,
  Users,
  ArrowRight,
  Upload,
  FileSignature,
  CheckCircle2,
} from "lucide-react";

const stepsFor = (brandName: string, isUAE: boolean) => [
  { icon: Camera, title: "Add photos & details", desc: "Take 6+ photos. Fill make, model, year, kms, condition." },
  isUAE
    ? { icon: Sparkles, title: "We suggest a price", desc: "Our AI valuation shows a fair market range based on similar listings." }
    : { icon: Sparkles, title: "Set your price", desc: "Check similar cars listed in your city and set a fair asking price." },
  { icon: Upload, title: "Publish", desc: `Listing goes live across ${brandName} search + email alerts.` },
  isUAE
    ? { icon: FileSignature, title: "Sell or export", desc: "Receive WhatsApp leads. Close the deal or pass to an exporter." }
    : { icon: FileSignature, title: "Sell", desc: "Hear from interested buyers, agree a price and complete the RC transfer." },
];

export default async function SellPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  // UAE copy is unchanged. Other markets get neutral copy — the UAE stats
  // ("19 days", "2M+ buyers") aren't claims we can make there yet.
  const market = await getActiveMarket();
  const isUAE = market.code === "AE";
  const steps = stepsFor(market.brandName, isUAE);
  const stats = [
    { label: "19 days", desc: "Average time to sell" },
    { label: "Free", desc: "First 3 listings" },
    { label: "2M+", desc: "Active buyers" },
  ].filter((s) => isUAE || s.label === "Free");

  return (
    <>
      <section className="relative pt-12 pb-24 overflow-hidden">
        <RadialGlow color="gold" size="xl" className="-top-40 -left-40 opacity-30" />
        <div className="relative mx-auto max-w-7xl px-6 lg:px-6">
          <div className="relative rounded-2xl bg-[#F4F4F6] border border-[#E5E5EA] px-5 py-8 lg:px-10 lg:py-12 overflow-hidden">
            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-6 items-center">
              <div>
                <Eyebrow tone="gold">LIST YOUR CAR</Eyebrow>
                <h1 className="mt-6 text-3xl lg:text-5xl font-light tracking-tight leading-[1.05]">
                  {isUAE ? (
                    <>
                      Sell your car in Dubai — typically{" "}
                      <span className="font-extrabold">within 19 days</span>.
                    </>
                  ) : (
                    <>
                      Sell your car <span className="font-extrabold">across {market.name}</span>.
                    </>
                  )}
                </h1>
                <p className="mt-6 text-sm text-secondary max-w-xl leading-relaxed">
                  {isUAE
                    ? "Free listings. Reach 2M+ buyers across the UAE. WhatsApp leads delivered straight to your phone."
                    : `Free listings. Reach buyers across ${market.name}. Leads delivered straight to your phone.`}
                </p>
                <div className="mt-10 flex flex-wrap gap-3">
                  <Button asChild variant="gold" size="xl">
                    <Link href="/sell/new">
                      Start listing
                      <ArrowRight className="h-4 w-4 rtl-flip" />
                    </Link>
                  </Button>
                  {market.features.valuation && (
                    <Button asChild variant="ghost" size="xl">
                      <Link href="/valuation">Get a free valuation</Link>
                    </Button>
                  )}
                </div>

                <p className="mt-4 text-xs text-secondary">
                  {isUAE ? "Run a yard or dealership?" : "Run a dealership?"}{" "}
                  <Link
                    href="/sell/become-seller"
                    className="font-semibold text-[#141414] underline underline-offset-2 hover:text-[#6B21A8]"
                  >
                    Open a seller account
                  </Link>{" "}
                  for inventory tools, lead inbox, and analytics.
                </p>

                <div className="mt-10 flex flex-wrap gap-6">
                  {stats.map((s) => (
                    <div key={s.label}>
                      <div className="text-2xl font-extrabold tracking-tight text-[#141414]">
                        {s.label}
                      </div>
                      <div className="text-xs text-secondary mt-1">{s.desc}</div>
                    </div>
                  ))}
                </div>
              </div>

              <QuickStartCard />
            </div>
          </div>
        </div>
      </section>

      <section className="py-10">
        <Reveal className="mx-auto max-w-7xl px-6 lg:px-6">
          <div className="max-w-3xl">
            <Eyebrow tone="emerald">HOW IT WORKS</Eyebrow>
            <h2 className="mt-4 text-2xl lg:text-3xl font-bold tracking-tight leading-[1.1]">
              Four steps. About 5 minutes.
            </h2>
          </div>

          <div className="mt-14 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {steps.map((s, i) => (
              <div
                key={s.title}
                className="rounded-2xl bg-white border border-[#E5E5EA] shadow-card p-5 relative overflow-hidden hover:shadow-card-hover hover:border-[#D8D4C6] transition-all"
              >
                <div className="text-2xl font-extrabold text-[#141414]/10 absolute top-4 right-4">
                  0{i + 1}
                </div>
                <s.icon className="h-7 w-7 text-[#8136B2] mb-4" />
                <h3 className="font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm text-secondary leading-relaxed">
                  {s.desc}
                </p>
              </div>
            ))}
          </div>
        </Reveal>
      </section>

      <section className="py-10">
        <Reveal className="mx-auto max-w-7xl px-6 lg:px-6">
          <div className="grid grid-cols-12 gap-5 auto-rows-[220px]">
            <BentoCard variant="gold" className="col-span-12 md:col-span-7 row-span-2">
              <Wallet className="h-7 w-7 text-white mb-5" />
              <BentoTitle className="text-white">
                {isUAE
                  ? "Fair valuations powered by 26,000+ active listings."
                  : "Price it right from the start."}
              </BentoTitle>
              <p className="mt-4 text-white/80 max-w-md">
                {isUAE
                  ? "We compare your car against every similar model on the market right now — and show you the price range that gets a deal closed quickly."
                  : "Browse similar cars on the marketplace before you list, so your asking price is in line with what buyers are seeing."}
              </p>
            </BentoCard>
            <BentoCard variant="dark" className="col-span-12 md:col-span-5">
              <Users className="h-7 w-7 text-[#8136B2] mb-4" />
              <BentoTitle className="text-sm">
                {isUAE ? "Direct WhatsApp leads — no spam." : "Buyers contact you directly."}
              </BentoTitle>
              <BentoDesc className="text-sm mt-2">
                {isUAE
                  ? "Only serious buyers can unlock your phone. Lead fees deter spam."
                  : "Enquiries from interested buyers come straight to you — no middlemen."}
              </BentoDesc>
            </BentoCard>
            <BentoCard variant="emerald" className="col-span-12 md:col-span-5">
              <Clock className="h-7 w-7 text-[#8136B2] mb-4" />
              <BentoTitle className="text-sm">
                {isUAE ? "Most cars sell within 19 days." : "Stand out with a featured listing."}
              </BentoTitle>
              <p className="mt-2 text-sm text-secondary">
                {isUAE
                  ? "Featured listings sell 2.3× faster than standard."
                  : "Featured listings get more prominent placement in search results."}
              </p>
            </BentoCard>
          </div>
        </Reveal>
      </section>
    </>
  );
}
