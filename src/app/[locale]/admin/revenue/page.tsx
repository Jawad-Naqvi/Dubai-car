import { DashboardHeader } from "@/components/dashboard/header";
import { Eyebrow } from "@/components/ui/eyebrow";
import { formatMoneyFor } from "@/lib/market";
import { getActiveMarket } from "@/lib/market-active";
import { getRevenueData } from "@/lib/data/admin";

export default async function AdminRevenuePage() {
  // Revenue is per market and in that market's currency (data/admin.ts).
  const market = await getActiveMarket();
  const formatAED = (n: number) => formatMoneyFor(n, market.code);
  const revenue = await getRevenueData();
  const mrr = revenue.totalMRR;
  const activeSubs = revenue.subscriptionSplit.reduce((s, r) => s + r.count, 0);
  const arpu = activeSubs > 0 ? Math.round(mrr / activeSubs) : 0;

  return (
    <>
      <DashboardHeader title="Revenue" subtitle={`Across all monetisation streams · ${market.name}`} />

      <main className="p-5 space-y-4">
<p className="rounded-xl border border-[#E5E5EA] bg-white px-4 py-2.5 text-[11px] text-muted">
          {market.flag} {market.name} only, in {market.currency}. Switch country to see
          the other market — figures are never combined across currencies.
        </p>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: "MRR", value: formatAED(mrr) },
            { label: "ARR (annualised)", value: formatAED(mrr * 12) },
            { label: "Active subscriptions", value: String(activeSubs) },
            { label: "ARPU", value: formatAED(arpu) },
          ].map((k) => (
            <div key={k.label} className="min-w-0 rounded-2xl bg-white shadow-card border border-[#E5E5EA] p-4 sm:p-5">
              <div className="text-base font-bold text-[#141414] break-words">{k.value}</div>
              <div className="text-xs text-muted mt-2">{k.label}</div>
            </div>
          ))}
        </div>

        {/* The "MRR trend" chart that stood here was not data: it drew a fixed
            60%→100% ramp of today's MRR under hard-coded month names. Removed
            until revenue is recorded per month and a real series exists. */}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="rounded-2xl bg-white shadow-card border border-[#E5E5EA] p-4">
            <Eyebrow tone="emerald">SUBSCRIPTION SPLIT</Eyebrow>
            <div className="mt-5 space-y-3">
              {revenue.subscriptionSplit.map((row) => (
                <div
                  key={row.tier}
                  className="flex items-center justify-between py-3 border-b border-[#E5E5EA] last:border-0"
                >
                  <div>
                    <div className="font-semibold text-xs text-[#141414]">{row.tier}</div>
                    <div className="text-xs text-muted">
                      {row.count} {row.count === 1 ? "dealer" : "dealers"}
                    </div>
                  </div>
                  <div className="font-bold text-[#141414]">{formatAED(row.mrr)}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-white shadow-card border border-[#E5E5EA] p-4">
            <Eyebrow tone="gold">REVENUE STREAMS</Eyebrow>
            <div className="mt-5 space-y-3">
              {revenue.streams.map((s) => {
                const maxAmt = Math.max(1, ...revenue.streams.map((x) => x.amount));
                return (
                  <div key={s.label}>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="font-semibold text-[#141414]">{s.label}</span>
                      <span className="text-[#8136B2]">{formatAED(s.amount)}</span>
                    </div>
                    <div className="h-2 rounded-full bg-[#F4F4F6] overflow-hidden">
                      <div
                        className="h-full bg-[#8136B2]"
                        style={{ width: `${Math.round((s.amount / maxAmt) * 100)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
