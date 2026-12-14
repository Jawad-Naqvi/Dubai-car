import { setRequestLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/routing";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { mockListings } from "@/lib/mock-data";
import { formatAED } from "@/lib/utils";
import { formatMoney } from "@/lib/market";
import { getActiveMarket } from "@/lib/market-active";
import { searchListings } from "@/lib/data/listings";
import { isDbEnabled } from "@/lib/db/enabled";
import { carImageUrl } from "@/lib/car-images";
import { Reveal } from "@/components/marketing/home/reveal";
import { HomeSearchTabs } from "@/components/marketing/home-search-tabs";
import { PromoCard } from "@/components/marketing/home/promo-card";
import { WhyAccordion } from "@/components/marketing/home/why-accordion";
import { TopCarousel, type TopCar } from "@/components/marketing/home/top-carousel";
import { Testimonials, type Testimonial } from "@/components/marketing/home/testimonials";
import { ArrowUpRight, BadgeCheck, Ship, ShieldCheck, Star, Tag } from "lucide-react";
import { formatKm } from "@/lib/utils";

type Promo = { label: string; cta: string; href: string };
type Value = { title: string; desc: string; cta: string; href: string };

/**
 * India home copy. India is English-only, so this lives here rather than in
 * the message catalogues (the UAE copy stays in messages/*.json, untouched).
 * No export / GCC / emirate wording, and no statistics we can't back up.
 */
const IN_COPY = {
  hero: {
    title: "Verified used cars from trusted sellers across India",
    contact: "Browse cars",
  },
  promos: [
    { label: "Dealer plans to grow your showroom", cta: "View Plans", href: "/pricing" },
    { label: "SUVs, sedans and hatchbacks from verified sellers", cta: "Browse", href: "/buy" },
    { label: "Sell your car \u2014 list it in minutes", cta: "Start", href: "/sell" },
  ] as Promo[],
  topSelling: {
    title: "Latest cars from sellers near you",
    note: "Browse cars listed by dealers and private sellers across India, compare prices in rupees and contact the seller directly.",
  },
  whyBadge: "Verified sellers",
  why: {
    desc: "We want buying a used car to be simple and transparent: clear prices, verified sellers and the details you need up front.",
    items: [
      {
        q: "Verified sellers",
        a: "Sellers complete identity verification, and dealers add their business documents, so you know who you are dealing with.",
      },
      {
        q: "Transparent pricing",
        a: "Every listing shows the asking price in rupees alongside the year, kilometres driven and key specifications.",
      },
      {
        q: "Wide choice",
        a: "From first-car hatchbacks to family SUVs and premium sedans, listed in cities across India.",
      },
      {
        q: "Buy with confidence",
        a: "Message the seller, ask your questions and arrange a viewing before you commit. Always complete the RC transfer when you buy.",
      },
    ],
  },
  values: [
    {
      title: "Verified sellers",
      desc: "Listings come from sellers who have completed identity verification.",
      cta: "See More",
      href: "/buy",
    },
    {
      title: "Sell your car",
      desc: "Create a listing in minutes and hear directly from interested buyers.",
      cta: "See More",
      href: "/sell",
    },
    {
      title: "Car finance",
      desc: "Estimate your monthly EMI before you decide on a car.",
      cta: "See More",
      href: "/finance",
    },
  ] as Value[],
  offer: { line1: "Sell", line2: "Your Car", href: "/sell" },
  collection: {
    title: "Popular SUVs for every budget",
    desc: "Compact, mid-size and full-size SUVs from sellers across India.",
  },
  all: {
    title: "Latest cars",
    desc: "Recently listed by dealers and private sellers.",
    categories: ["SUV", "Sedan", "Hatchback"],
  },
  empty: "No cars are listed here yet. Check back soon, or be the first to list yours.",
};

const TINTS = [
  "bg-[#F3EDF9]",
  "bg-[#CFE3F3]",
  "bg-[#DFEDE0]",
  "bg-[#E6E1F2]",
  "bg-[#F3EDF9]",
  "bg-[#F4F4F6]",
];

function artParams(a: { make: string; model: string; year?: number; imageUrl?: string }) {
  return { make: a.make, model: a.model, year: a.year, fallbackUrl: a.imageUrl };
}

export default async function LandingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const loc = locale === "ar" ? "ar" : "en";

  // UAE keeps its curated copy from the message catalogue. Other markets get
  // their own copy and their own live listings in their own currency (never
  // UAE cars priced in AED, never export wording).
  const market = await getActiveMarket();
  const isUAE = market.code === "AE";

  const promos: Promo[] = isUAE ? (t.raw("hero.promos") as Promo[]) : IN_COPY.promos;
  const whyItems = isUAE
    ? (t.raw("why.items") as { q: string; a: string }[])
    : IN_COPY.why.items;
  const values: Value[] = isUAE ? (t.raw("values") as Value[]) : IN_COPY.values;
  const categories = isUAE
    ? (t.raw("all.categories") as string[])
    : IN_COPY.all.categories;
  const categoryValues = isUAE
    ? ["SUV", "Sedan", "Coupe", "Pickup"]
    : IN_COPY.all.categories;
  const clients = isUAE ? (t.raw("clients.items") as Testimonial[]) : [];

  // The mock showcase is only for demo mode. With a real database the mock ids
  // (L-004 …) don't exist, so every card would link to a 404 — use real rows.
  const useMocks = isUAE && !isDbEnabled();
  const marketCars = useMocks
    ? mockListings
    : (await searchListings({ countryCode: market.code, perPage: 8 })).items;
  const price = (n: number) => (isUAE ? formatAED(n, loc) : formatMoney(n, market));

  /* Decorative art — resolved through the car-image provider chain (IMAGIN.studio
     render when configured, else a stored photo). UAE keeps its showcase models;
     other markets use their own live cars, falling back to a local model. */
  type Art = { make: string; model: string; year?: number; imageUrl?: string; id?: string };
  const uaeArt = (match: (l: (typeof mockListings)[number]) => boolean, i: number): Art =>
    mockListings.find(match) ?? mockListings[i];
  const localArt = (i: number, make: string, model: string): Art =>
    marketCars[i] ?? { make, model };

  const promoSources: Art[] = isUAE
    ? [
        uaeArt((l) => l.model.includes("G63"), 1),
        uaeArt((l) => l.model.includes("Land Cruiser"), 0),
        uaeArt((l) => l.model.includes("Hilux"), 2),
      ]
    : [
        localArt(0, "Hyundai", "Creta"),
        localArt(1, "Maruti Suzuki", "Swift"),
        localArt(2, "Tata", "Nexon"),
      ];
  const promoImages = promoSources.map((l) =>
    carImageUrl({ make: l.make, model: l.model, year: l.year, angle: "01", fallbackUrl: l.imageUrl }),
  );
  // The save-heart needs a listing that really exists in this market.
  const promoListingId = (i: number) =>
    useMocks ? promoSources[i]?.id : isUAE ? undefined : marketCars[i]?.id;

  const topCars: TopCar[] = marketCars.slice(0, 8).map((l, i) => ({
    id: l.id,
    slug: l.slug,
    name: `${l.make} ${l.model}`,
    priceLabel: price(l.priceAED),
    detail: `${l.year} · ${formatKm(l.kms, locale as "en" | "ar")} · ${l.emirate}`,
    image: carImageUrl({ make: l.make, model: l.model, year: l.year, fallbackUrl: l.imageUrl }),
    tint: TINTS[i % TINTS.length],
  }));

  const gridCars = useMocks ? mockListings.slice(2, 8) : marketCars.slice(0, 6);

  const whyImage = isUAE
    ? carImageUrl({
        make: "Land Rover",
        model: "Range Rover",
        angle: "09",
        fallbackUrl: mockListings.find((l) => l.make === "Land Rover")?.imageUrl,
      })
    : carImageUrl({ ...artParams(localArt(3, "Mahindra", "XUV700")), angle: "09" });
  const offerSource: Art = isUAE
    ? uaeArt((l) => l.model.includes("Patrol"), 3)
    : localArt(4, "Toyota", "Fortuner");
  const collectionSource: Art = isUAE
    ? uaeArt((l) => l.make === "Lexus", 4)
    : localArt(5, "Kia", "Seltos");

  const heroTitle = isUAE
    ? `${t("hero.titlePre")} ${t("hero.titleHighlight")} ${t("hero.titlePost")}`
    : IN_COPY.hero.title;
  const offerLine1 = isUAE ? t("offer.line1") : IN_COPY.offer.line1;
  const offerLine2 = isUAE ? t("offer.line2") : IN_COPY.offer.line2;
  const collectionTitle = isUAE ? t("collection.title") : IN_COPY.collection.title;

  return (
    <>
      {/* ================ HERO — grey band, search column left (cars.com) ================ */}
      <section className="bg-[#F4F4F6] border-b border-[#E5E5EA]">
        <div className="mx-auto max-w-7xl px-4 lg:px-6 py-10 lg:py-14">
          <div className="grid grid-cols-1 lg:grid-cols-[430px_1fr] gap-10 lg:gap-16 items-start">
            {/* Search column */}
            <div>
              <Reveal>
                <h1 className="text-3xl sm:text-4xl lg:text-[40px] leading-[1.1] tracking-tight font-extrabold text-[#141414]">
                  {heroTitle}
                </h1>
              </Reveal>

              {/* Shop / Sell switcher — buyers search, sellers get a valuation */}
              <Reveal delay={0.15} className="mt-6">
                <HomeSearchTabs />
              </Reveal>
            </div>

            {/* Hero art */}
            <Reveal delay={0.2} className="relative hidden lg:block self-stretch min-h-[430px]">
              <div className="absolute inset-0 rounded-lg overflow-hidden bg-[#E6E1F2]">
                <Image
                  src={promoImages[0]}
                  alt={promos[0]?.label ?? "Featured car"}
                  fill
                  sizes="(max-width: 1024px) 0px, 60vw"
                  className="object-cover"
                  priority
                />
              </div>
              <div className="absolute bottom-4 right-4">
                <Button asChild variant="dark" size="sm" className="rounded-full">
                  <Link href="/buy">{isUAE ? t("hero.contact") : IN_COPY.hero.contact}</Link>
                </Button>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ================ PROMO CARDS ================ */}
      <section className="relative pt-10 lg:pt-12">
        <div className="mx-auto max-w-7xl px-4 lg:px-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {promos.map((p, i) => (
              <PromoCard
                key={p.href}
                image={promoImages[i]}
                label={p.label}
                cta={p.cta}
                href={p.href}
                alt={p.label}
                listingId={promoListingId(i)}
                delay={0.1 + i * 0.12}
              />
            ))}
          </div>

          {/* Featured divider */}
          <Reveal className="mt-12 flex items-center gap-4">
            <div className="h-px flex-1 bg-[#141414]/15" />
            <span className="inline-flex items-center rounded-full border border-[#141414]/20 px-4 py-1.5 text-xs font-semibold text-[#141414]">
              {t("featuredWork")}
            </span>
            <Link
              href="/buy"
              aria-label="Browse inventory"
              className="h-9 w-9 rounded-full border border-[#141414]/20 flex items-center justify-center text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
            >
              <ArrowUpRight className="h-4 w-4 rtl-flip" />
            </Link>
          </Reveal>
        </div>
      </section>

      {/* ================ TOP SELLING ================ */}
      <section className="relative pt-16 lg:pt-20">
        <div className="mx-auto max-w-7xl px-4 lg:px-6">
          <Reveal>
            <Link
              href="/buy"
              className="inline-flex items-center rounded-full border border-[#141414]/20 px-4 py-1.5 text-xs font-semibold text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
            >
              {t("topSelling.chip")}
            </Link>
          </Reveal>
          <div className="mt-5 grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-8 items-end">
            <Reveal delay={0.05}>
              <h2 className="text-3xl sm:text-4xl lg:text-[44px] leading-[1.1] tracking-tight font-bold text-[#141414] max-w-xl">
                {isUAE ? t("topSelling.title") : IN_COPY.topSelling.title}
              </h2>
            </Reveal>
            <Reveal delay={0.15}>
              <p className="text-xs text-secondary leading-relaxed">{isUAE ? t("topSelling.note") : IN_COPY.topSelling.note}</p>
              <Button asChild variant="gold" size="md" className="mt-4">
                <Link href="/buy">{t("topSelling.cta")}</Link>
              </Button>
            </Reveal>
          </div>

          {topCars.length > 0 && (
            <Reveal delay={0.1} className="mt-8">
              <TopCarousel cars={topCars} />
            </Reveal>
          )}
        </div>
      </section>

      {/* ================ WHY CHOOSE US ================ */}
      <section className="relative pt-12 lg:pt-16">
        <div className="mx-auto max-w-7xl px-4 lg:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Reveal className="relative min-h-[320px] lg:min-h-[460px] rounded-2xl overflow-hidden bg-[#CFE3F3]">
              <Image
                src={whyImage}
                alt={isUAE ? "Verified inspection" : IN_COPY.whyBadge}
                fill
                sizes="(max-width: 1024px) 100vw, 50vw"
                className="object-cover"
              />
              <div className="absolute bottom-4 left-4 inline-flex items-center gap-2 rounded-full bg-white/95 backdrop-blur px-4 py-2 text-xs font-semibold text-[#141414] shadow-card">
                <BadgeCheck className="h-4 w-4 text-[#8136B2]" />
                {isUAE ? "200-point inspection" : IN_COPY.whyBadge}
              </div>
            </Reveal>

            <Reveal delay={0.12} className="rounded-2xl bg-white shadow-card p-6 lg:p-10">
              <h2 className="text-2xl lg:text-3xl font-bold tracking-tight text-[#141414]">
                {t("why.title")}
              </h2>
              <p className="mt-3 text-xs lg:text-sm text-secondary leading-relaxed max-w-md">
                {isUAE ? t("why.desc") : IN_COPY.why.desc}
              </p>
              <div className="mt-6">
                <WhyAccordion items={whyItems} />
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* ================ VALUE PROPS + OFFER TILE ================ */}
      <section className="relative pt-12 lg:pt-16">
        <div className="mx-auto max-w-7xl px-4 lg:px-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {values.map((v, i) => (
              <Reveal
                key={v.title}
                delay={i * 0.1}
                className={`rounded-2xl p-6 flex flex-col ${
                  i === 0 ? "bg-[#F3EDF9]" : "bg-white shadow-card"
                }`}
              >
                <div className="h-9 w-9 rounded-full bg-[#141414] text-white flex items-center justify-center mb-4">
                  {i === 0 ? (
                    <BadgeCheck className="h-4 w-4" />
                  ) : i === 1 ? (
                    isUAE ? <Ship className="h-4 w-4" /> : <Tag className="h-4 w-4" />
                  ) : (
                    <ShieldCheck className="h-4 w-4" />
                  )}
                </div>
                <h3 className="text-base font-bold text-[#141414] leading-snug">{v.title}</h3>
                <p className="mt-2 text-xs text-secondary leading-relaxed flex-1">{v.desc}</p>
                <Button asChild variant="gold_outline" size="sm" className="mt-5 self-start">
                  <Link href={v.href}>{v.cta}</Link>
                </Button>
              </Reveal>
            ))}

            {/* Offer tile with starburst */}
            <Reveal
              delay={0.3}
              className="relative rounded-2xl overflow-hidden min-h-[220px] bg-[#C6CD87]"
            >
              <Image
                src={carImageUrl(artParams(offerSource))}
                alt={`${offerLine1} ${offerLine2}`}
                fill
                sizes="(max-width: 768px) 100vw, 25vw"
                className="object-cover opacity-90"
              />
              <div className="absolute inset-0 bg-[#141414]/35" />
              {isUAE && (
                <div className="absolute top-4 right-4 starburst h-16 w-16 bg-[#F04E23] text-white flex items-center justify-center text-[10px] font-extrabold text-center leading-tight animate-spin-slow">
                  {t("offer.discount")}
                </div>
              )}
              <div className="absolute bottom-5 left-5 text-white">
                <div className="text-2xl font-extrabold leading-tight">{offerLine1}</div>
                <div className="text-2xl font-light leading-tight">{offerLine2}</div>
              </div>
              <Link
                href={isUAE ? "/export" : IN_COPY.offer.href}
                aria-label={`${offerLine1} ${offerLine2}`}
                className="absolute inset-0"
              />
            </Reveal>
          </div>
        </div>
      </section>

      {/* ================ COLLECTION BANNER ================ */}
      <section className="relative pt-12 lg:pt-16">
        <div className="mx-auto max-w-7xl px-4 lg:px-6">
          <Reveal className="relative rounded-[2rem] bg-[#F3EDF9] overflow-hidden">
            <div className="grid grid-cols-1 lg:grid-cols-2 items-center">
              <div className="p-8 lg:p-14">
                <h2 className="text-3xl lg:text-[44px] leading-[1.1] font-bold tracking-tight text-[#141414] max-w-sm">
                  {collectionTitle}
                </h2>
                <p className="mt-4 text-xs lg:text-sm text-secondary max-w-xs leading-relaxed">
                  {isUAE ? t("collection.desc") : IN_COPY.collection.desc}
                </p>
                <Button asChild variant="gold" size="lg" className="mt-6">
                  <Link href="/buy?bodyType=SUV">{t("collection.cta")}</Link>
                </Button>
              </div>
              <div className="relative h-64 lg:h-[420px]">
                <div className="absolute right-8 top-1/2 -translate-y-1/2 h-48 w-48 lg:h-80 lg:w-80 rounded-full bg-[#CFE3F3]" />
                <div className="absolute inset-4 lg:inset-8 animate-float-slow">
                  <Image
                    src={carImageUrl(artParams(collectionSource))}
                    alt={collectionTitle}
                    fill
                    sizes="(max-width: 1024px) 100vw, 50vw"
                    className="object-cover rounded-2xl shadow-card-hover"
                  />
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ================ ALL CARS GRID ================ */}
      <section className="relative pt-12 lg:pt-16">
        <div className="mx-auto max-w-7xl px-4 lg:px-6">
          <Reveal>
            <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-[#141414]">
              {isUAE ? t("all.title") : IN_COPY.all.title}
            </h2>
            <p className="mt-2 text-xs text-secondary max-w-sm leading-relaxed">
              {isUAE ? t("all.desc") : IN_COPY.all.desc}
            </p>
          </Reveal>

          <Reveal delay={0.1} className="mt-6 flex flex-wrap gap-2">
            {categories.map((cat, i) => (
              <Link
                key={cat}
                href={`/buy?bodyType=${encodeURIComponent(categoryValues[i] ?? cat)}`}
                className="inline-flex items-center rounded-full border border-[#141414]/20 px-4 py-1.5 text-xs font-semibold text-[#141414] hover:bg-[#141414] hover:text-white transition-colors"
              >
                {cat}
              </Link>
            ))}
          </Reveal>

          {gridCars.length === 0 && (
            <div className="mt-8 rounded-2xl border border-dashed border-[#D9D9E0] bg-white p-8 text-center">
              <p className="text-sm text-secondary">{IN_COPY.empty}</p>
              <Button asChild variant="gold" size="md" className="mt-4">
                <Link href="/sell">List your car</Link>
              </Button>
            </div>
          )}

          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {gridCars.map((l, i) => (
              <Reveal key={l.id} delay={(i % 3) * 0.08}>
                <Link href={`/listings/${l.id}/${l.slug}`} className="group block">
                  <div
                    className={`relative aspect-[4/3] rounded-2xl overflow-hidden ${TINTS[(i + 1) % TINTS.length]}`}
                  >
                    <Image
                      src={carImageUrl({
                        make: l.make,
                        model: l.model,
                        year: l.year,
                        fallbackUrl: l.imageUrl,
                      })}
                      alt={`${l.year} ${l.make} ${l.model}`}
                      fill
                      sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      className="object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#141414] truncate">
                        {l.year} {l.make} {l.model}
                      </div>
                      <div className="mt-1 text-[11px] text-secondary truncate">
                        {formatKm(l.kms, locale as "en" | "ar")} · {l.emirate}
                      </div>
                    </div>
                    <div className="text-sm font-bold text-[#141414] whitespace-nowrap">
                      {price(l.priceAED)}
                    </div>
                  </div>
                </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ================ TESTIMONIALS ================ */}
      {/* Only shown where we have testimonials for this market. */}
      {clients.length > 0 && (
      <section className="relative pt-12 lg:pt-16 pb-8">
        <div className="mx-auto max-w-4xl px-4 lg:px-6">
          <Reveal>
            <h2 className="text-3xl lg:text-4xl font-bold tracking-tight text-[#141414] text-center">
              {t("clients.title")}
            </h2>
          </Reveal>
          <Reveal delay={0.1} className="mt-8">
            <Testimonials items={clients} />
          </Reveal>
        </div>
      </section>
      )}
    </>
  );
}
