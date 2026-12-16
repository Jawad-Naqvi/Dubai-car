import { DashboardHeader } from "@/components/dashboard/header";
import { Eyebrow } from "@/components/ui/eyebrow";
import { formatMoneyFor } from "@/lib/market";
import { getActiveMarket } from "@/lib/market-active";
import { searchListings } from "@/lib/data/listings";
import {
  getAdminDealers,
  getAdminUsers,
  getModerationQueue,
  getRevenueData,
} from "@/lib/data/admin";
import { getAllLeadsForAdmin } from "@/lib/data/leads";
import {
  Users,
  Building2,
  Car,
  TrendingUp,
  ShieldAlert,
  Ship,
} from "lucide-react";

const FLAGS: Record<string, string> = {
  Nigeria: "🇳🇬",
  Kenya: "🇰🇪",
  Ghana: "🇬🇭",
  Tanzania: "🇹🇿",
  Pakistan: "🇵🇰",
  "South Africa": "🇿🇦",
  Zambia: "🇿🇲",
};

export default async function AdminOverview() {
  // The whole console is scoped to the admin's selected market (data/admin.ts).
  const market = await getActiveMarket();
  const formatAED = (n: number) => formatMoneyFor(n, market.code);
  const [listingRes, dealers, users, queue, revenue, leads] = await Promise.all([
    searchListings({ perPage: 1 }),
    getAdminDealers(),
    getAdminUsers(),
    getModerationQueue(),
    getRevenueData(),
    getAllLeadsForAdmin(),
  ]);

  const pendingDealers = dealers.filter((d) => !d.isVerified).length;
  const buyers = users.filter((u) => u.role === "buyer").length;

  const kpis = [
    { icon: Car, label: "Active listings", value: listingRes.total.toLocaleString(), sub: `${queue.length} pending review` },
    { icon: Building2, label: "Dealers", value: String(dealers.length), sub: `${pendingDealers} unverified` },
    { icon: Users, label: "Users", value: users.length.toLocaleString(), sub: `${buyers} buyers` },
    { icon: TrendingUp, label: "MRR", value: formatAED(revenue.totalMRR), sub: `subscriptions + fees · ${market.shortName}` },
  ];

  const exportLeads = leads.filter((l) => l.type === "export_inquiry" && l.destinationCountry);
  const destTally = new Map<string, number>();
  for (const l of exportLeads) {
    const c = l.destinationCountry!;
    destTally.set(c, (destTally.get(c) ?? 0) + (1));
  }
  const destinations = Array.from(destTally.entries())
    .map(([country, count]) => ({ country, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const maxStream = Math.max(1, ...revenue.streams.map((s) => s.amount));

  const alerts = [
    queue.length > 0 && {
      tone: "warn" as const,
      text: `${queue.length} listing${queue.length === 1 ? "" : "s"} pending review`,
    },
    pendingDealers > 0 && {
      tone: "info" as const,
      text: `${pendingDealers} dealer${pendingDealers === 1 ? "" : "s"} awaiting verification`,
    },
  ].filter(Boolean) as { tone: "warn" | "info" | "danger"; text: string }[];

  return (
    <>
      <DashboardHeader title="Admin overview" subtitle="Platform health" />

      <main className="p-5 space-y-4">
        {alerts.length > 0 && (
          <div className="space-y-2">
            {alerts.map((a, i) => (
              <div
                key={i}
                className={
                  a.tone === "danger"
                    ? "rounded-2xl bg-[#DC2626]/10 border border-[#DC2626]/30 px-5 py-3 flex items-center gap-3"
                    : a.tone === "warn"
                      ? "rounded-2xl bg-[#8136B2]/10 border border-[#8136B2]/25 px-5 py-3 flex items-center gap-3"
                      : "rounded-2xl bg-white shadow-card border border-[#E5E5EA] px-5 py-3 flex items-center gap-3"
                }
              >
                <ShieldAlert
                  className={
                    a.tone === "danger"
                      ? "h-4 w-4 text-[#DC2626]"
                      : a.tone === "warn"
                        ? "h-4 w-4 text-[#6B21A8]"
                        : "h-4 w-4 text-[#8136B2]"
                  }
                />
                <span className="text-xs">{a.text}</span>
              </div>
            ))}
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {kpis.map((k) => (
            <div key={k.label} className="rounded-2xl bg-white shadow-card border border-[#E5E5EA] p-5 hover:shadow-card-hover transition-shadow">
              <k.icon className="h-5 w-5 text-[#8136B2]" />
              <div className="mt-4 text-base font-bold text-[#141414]">{k.value}</div>
              <div className="text-xs text-muted mt-1">{k.label}</div>
              <div className="text-[10px] text-[#8136B2] mt-1">{k.sub}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white shadow-card border border-[#E5E5EA] p-4">
            <Eyebrow tone="gold">REVENUE BY STREAM</Eyebrow>
            <h3 className="mt-3 text-xs font-semibold text-[#141414]">This period · {market.shortName}</h3>
            <div className="mt-5 space-y-3">
              {revenue.streams.map((row) => (
                <div key={row.label}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-secondary">{row.label}</span>
                    <span className="font-semibold text-[#141414]">{formatAED(row.amount)}</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-[#F4F4F6] overflow-hidden">
                    <div
                      className="h-full bg-[#8136B2]"
                      style={{ width: `${Math.round((row.amount / maxStream) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Export is a per-market product area — no card where it doesn't exist. */}
          {market.features.export && (
          <div className="rounded-2xl bg-white shadow-card border border-[#E5E5EA] p-4">
            <Eyebrow tone="emerald">TOP EXPORT DESTINATIONS</Eyebrow>
            <h3 className="mt-3 text-xs font-semibold text-[#141414]">From export inquiries</h3>
            {destinations.length === 0 ? (
              <p className="mt-5 text-xs text-muted">
                No export inquiries yet. They appear here as buyers submit them.
              </p>
            ) : (
              <div className="mt-5 space-y-3">
                {destinations.map((row, i) => (
                  <div
                    key={row.country}
                    className="flex items-center justify-between py-2 border-b border-[#E5E5EA] last:border-0"
                  >
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-muted w-6">#{i + 1}</span>
                      <Ship className="h-4 w-4 text-[#8136B2]" />
                      <span className="text-xs text-[#141414]">
                        {row.country} {FLAGS[row.country] ?? ""}
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-[#141414]">
                      {row.count} {row.count === 1 ? "inquiry" : "inquiries"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
          )}
        </div>
      </main>
    </>
  );
}
