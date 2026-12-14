import { setRequestLocale } from "next-intl/server";
import { Eyebrow } from "@/components/ui/eyebrow";
import { Button } from "@/components/ui/button";
import { BentoCard, BentoTitle, BentoDesc } from "@/components/marketing/bento-card";
import { RadialGlow, StarField } from "@/components/marketing/radial-glow";
import { Link } from "@/i18n/routing";
import { getActiveMarket } from "@/lib/market-active";
import {
  Building2,
  Globe,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
} from "lucide-react";

const uaePrinciples = [
  { icon: Building2, title: "Yard-forward", desc: "We exist for the yards. Tools, not just classifieds." },
  { icon: ShieldCheck, title: "Trust is the product", desc: "Verification, inspection, and clear paper trails by default." },
  { icon: Globe, title: "Built for export", desc: "B2B-ready from day one — not bolted on." },
  { icon: Sparkles, title: "AI-native", desc: "Natural-language search and AI valuation across every listing." },
  { icon: Users, title: "Bilingual", desc: "Arabic and English are equal citizens, not afterthoughts." },
  { icon: TrendingUp, title: "Tax-efficient", desc: "Operated from a UAE Free Zone. 0% qualifying corporate tax." },
];

/* Non-UAE markets: product principles only — no market-size figures, tax
   claims or competitor comparisons we can't back up there.
   TODO(client): confirm India "About" copy and company facts. */
const neutralPrinciples = [
  { icon: Building2, title: "Built for sellers", desc: "Tools for dealers and private sellers, not just classifieds." },
  { icon: ShieldCheck, title: "Trust is the product", desc: "Seller verification and clear listing details by default." },
  { icon: Sparkles, title: "Easy to search", desc: "Search by make, model, budget and city to find the right car quickly." },
  { icon: Users, title: "Direct contact", desc: "Buyers and sellers talk to each other directly." },
  { icon: TrendingUp, title: "Transparent pricing", desc: "Asking prices shown clearly in local currency on every listing." },
  { icon: Globe, title: "Local first", desc: "Local cities, local currency and local paperwork in every market we serve." },
];

export default async function AboutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const market = await getActiveMarket();
  const isUAE = market.code === "AE";
  const principles = isUAE ? uaePrinciples : neutralPrinciples;

  return (
    <>
      <section className="relative pt-12 pb-24 overflow-hidden">
        <StarField />
        <RadialGlow color="gold" size="xl" className="-top-40 -right-40 opacity-25" />
        <div className="relative mx-auto max-w-7xl px-6 lg:px-6">
          <Eyebrow tone="gold">ABOUT {market.brandName.toUpperCase()}</Eyebrow>
          <h1 className="mt-6 text-3xl lg:text-5xl font-light tracking-tight leading-[1.05] max-w-4xl">
            {isUAE ? (
              <>
                We're building Dubai's{" "}
                <span className="font-extrabold">car operating system</span>.
              </>
            ) : (
              <>
                A simpler way to buy and sell{" "}
                <span className="font-extrabold">used cars in {market.name}</span>.
              </>
            )}
          </h1>
          <p className="mt-8 text-sm text-secondary max-w-2xl leading-relaxed">
            {isUAE
              ? "The UAE used-car market is heading from USD 20 billion in 2024 to USD 35 billion by 2030. The platforms serving it haven't kept up. DXB Motors is the yard-forward, AI-native, export-ready alternative."
              : `${market.brandName} is a marketplace for dealers and private sellers across ${market.name}: verified sellers, clear prices in ${market.currency} and direct contact between buyer and seller.`}
          </p>
        </div>
      </section>

      <section className="py-8">
        <div className="mx-auto max-w-7xl px-6 lg:px-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {principles.map((p) => (
              <div
                key={p.title}
                className="rounded-2xl bg-white border border-[#E5E5EA] shadow-card p-5 hover:border-[#D8D4C6] hover:shadow-card-hover transition-all"
              >
                <div className="h-12 w-12 rounded-full bg-[#F3EDF9] flex items-center justify-center mb-5">
                  <p.icon className="h-5 w-5 text-[#8136B2]" />
                </div>
                <h3 className="font-semibold text-sm">{p.title}</h3>
                <p className="mt-2 text-sm text-secondary leading-relaxed">
                  {p.desc}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="py-10">
        <div className="mx-auto max-w-7xl px-6 lg:px-6">
          <div className="grid grid-cols-12 gap-5 auto-rows-[240px]">
            {isUAE && (
            <>
            <BentoCard variant="gold" className="col-span-12 md:col-span-7 row-span-2">
              <Eyebrow className="bg-white/10 text-white ring-white/30">
                MARKET POSITION
              </Eyebrow>
              <BentoTitle className="text-white mt-6">
                None of the incumbent platforms own both yard-self-service and B2B export.
              </BentoTitle>
              <p className="mt-4 text-white/80 max-w-md">
                Dubizzle is too general. YallaMotor is content-heavy.
                DubiCars lacks export. Kavak is retail. We sit at the intersection
                — purpose-built for the yards and importers Dubai's market
                actually runs on.
              </p>
            </BentoCard>

            <BentoCard variant="dark" className="col-span-12 md:col-span-5">
              <div className="text-3xl font-extrabold tracking-tight text-[#141414]">USD 35B</div>
              <p className="mt-3 text-sm text-secondary">
                UAE used-car market projection by 2030.
                <br />
                <span className="text-muted text-xs">
                  Source: Mordor Intelligence, Nexdigm Research
                </span>
              </p>
            </BentoCard>

            <BentoCard variant="emerald" className="col-span-12 md:col-span-5">
              <div className="text-3xl font-extrabold tracking-tight text-[#141414]">+42%</div>
              <p className="mt-3 text-sm text-secondary">
                Increase in online car demand in the UAE in H1 2025 vs H1 2024.
                <br />
                <span className="text-muted text-xs">Source: DubiCars</span>
              </p>
            </BentoCard>
            </>
            )}

            <BentoCard variant="dark" className="col-span-12">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
                <div>
                  <Eyebrow tone="gold">{isUAE ? "JOIN US" : "GET IN TOUCH"}</Eyebrow>
                  <BentoTitle className="mt-3">
                    {isUAE
                      ? "We're hiring across engineering, sales, and operations."
                      : "Questions, feedback or a partnership idea? We'd like to hear from you."}
                  </BentoTitle>
                </div>
                <Button asChild variant="gold" size="lg">
                  <Link href="/contact">{isUAE ? "See open roles" : "Contact us"}</Link>
                </Button>
              </div>
            </BentoCard>
          </div>
        </div>
      </section>
    </>
  );
}
