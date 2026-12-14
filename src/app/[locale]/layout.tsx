import type { Metadata } from "next";
import "../globals.css";
import { DM_Sans, Tajawal } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { routing } from "@/i18n/routing";
import { brand } from "@/lib/brand";
import { Toaster } from "sonner";
import { NativeBridge } from "@/components/native/native-bridge";
import { MarketProvider } from "@/components/market/market-provider";
import { getActiveMarketCode } from "@/lib/market-active";
import { getMarket } from "@/lib/market";

/**
 * Self-hosted fonts via next/font — no render-blocking request to Google's CDN,
 * fonts are inlined/preloaded and served same-origin, and there's no layout
 * shift (display: swap + size-adjust handled automatically).
 */
const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
});
const tajawal = Tajawal({
  subsets: ["arabic"],
  weight: ["400", "500", "700", "800"],
  variable: "--font-tajawal",
  display: "swap",
});

/**
 * Every page under a locale is rendered PER REQUEST.
 *
 * The market (UAE / India) comes from the visitor's cookie and session, so no
 * page can be prerendered once and shared. This layout used to export
 * `generateStaticParams`, which made Next treat the tree as static: the layout
 * was rendered without the request's cookies, the market silently fell back to
 * the UAE, and India visitors were sent UAE HTML (brand, makes, currency in
 * every client component) that only corrected itself after JavaScript loaded —
 * a visible flash of the wrong country plus React hydration errors.
 */
export const dynamic = "force-dynamic";

const uaeMetadata: Metadata = {
  title: {
    default: `${brand.name} — Dubai's Yard-Forward Automotive Marketplace`,
    template: `%s · ${brand.name}`,
  },
  description:
    "Buy, sell, and export cars in the UAE on a single operating system. Verified dealers, AI-powered search, and end-to-end B2B export workflows.",
};

/** Browser title + description follow the market; UAE is returned unchanged. */
export async function generateMetadata(): Promise<Metadata> {
  const market = getMarket(await getActiveMarketCode());
  if (market.code === "AE") return uaeMetadata;
  return {
    title: {
      default: `${market.brandName} — ${market.tagline}`,
      template: `%s · ${market.brandName}`,
    },
    description: market.tagline,
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!routing.locales.includes(locale as "en" | "ar")) notFound();
  setRequestLocale(locale);

  const messages = await getMessages();
  const marketCode = await getActiveMarketCode();
  const isRTL = locale === "ar";

  return (
    <html
      lang={locale}
      dir={isRTL ? "rtl" : "ltr"}
      className={`${dmSans.variable} ${tajawal.variable}`}
      suppressHydrationWarning
    >
      <body
        className="bg-page text-[#1A1A1A] antialiased"
        style={{
          fontFamily: isRTL
            ? "var(--font-tajawal), var(--font-dm-sans), ui-sans-serif, system-ui, sans-serif"
            : "var(--font-dm-sans), var(--font-tajawal), ui-sans-serif, system-ui, sans-serif",
        }}
      >
        {/* `dynamic`: resolve the session on the SERVER and hand it to the
            client as initial state. Without it every client component that
            asks "is someone signed in?" (header, account menu, country
            switcher) rendered the signed-out variant on the server and flipped
            after Clerk loaded in the browser — a visible flash, and, when
            Clerk finished loading mid-hydration, a React hydration error.
            Every page is already rendered per request, so this costs nothing. */}
        <ClerkProvider
          dynamic
          appearance={{
            variables: {
              colorPrimary: "#141414",
              colorBackground: "#FFFFFF",
              colorInputBackground: "#FFFFFF",
              colorInputText: "#141414",
              colorText: "#141414",
              borderRadius: "1rem",
            },
          }}
        >
          <NextIntlClientProvider messages={messages}>
            <MarketProvider code={marketCode}>
              <NativeBridge />
              {children}
            <Toaster
              theme="light"
              position="top-center"
              toastOptions={{
                style: {
                  background: "#FFFFFF",
                  border: "1px solid #E5E5EA",
                  color: "#1A1A1A",
                },
              }}
            />
            </MarketProvider>
          </NextIntlClientProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}
