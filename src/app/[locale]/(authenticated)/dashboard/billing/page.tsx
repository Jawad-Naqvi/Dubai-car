import { DashboardHeader } from "@/components/dashboard/header";
import { Badge } from "@/components/ui/badge";
import { Eyebrow } from "@/components/ui/eyebrow";
import { PlanManager } from "@/components/dashboard/plan-manager";
import { PaymentMethodCard } from "@/components/dashboard/payment-method-card";
import { InvoicesExport } from "@/components/dashboard/invoices-export";
import { formatMoney } from "@/lib/market";
import { getActiveMarket } from "@/lib/market-active";
import { getDealerContext } from "@/lib/data/dashboard";
import { getInvoices, isGatewayEnabled } from "@/lib/data/payments";
import { Receipt } from "lucide-react";
import { redirect } from "@/i18n/routing";
import { getLocale } from "next-intl/server";
import { getDashboardRole } from "@/lib/data/users";
import { Suspense } from "react";
import { PaymentReturnNotice } from "@/components/dashboard/payment-return-notice";

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("en-AE", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default async function BillingPage() {
  // Plans and invoices belong to dealer accounts. A buyer / private seller
  // who opens this address is sent back to their own hub.
  const role = await getDashboardRole().catch(() => "buyer" as const);
  if (role !== "dealer" && role !== "admin") {
    redirect({ href: "/dashboard", locale: await getLocale() });
  }
  const [ctx, invoices, market] = await Promise.all([
    getDealerContext(),
    getInvoices(),
    getActiveMarket(),
  ]);

  return (
    <>
      <DashboardHeader title="Billing" subtitle="Plan, payment method, invoices" />
      <Suspense fallback={null}>
        <PaymentReturnNotice />
      </Suspense>

      <main className="p-5 space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
          <PlanManager
            currentTier={ctx.tier}
            listingsUsed={ctx.listingsUsed}
            listingQuota={ctx.listingQuota}
            gatewayEnabled={isGatewayEnabled()}
          />

          <PaymentMethodCard gatewayEnabled={isGatewayEnabled()} />
        </div>

        {/* Invoices */}
        <div className="rounded-2xl bg-white border border-[#E5E5EA] shadow-card overflow-hidden">
          <div className="flex items-center justify-between p-4 border-b border-[#E5E5EA]">
            <div>
              <Eyebrow tone="gold">INVOICES</Eyebrow>
              <h2 className="mt-2 text-xs font-semibold">Billing history</h2>
            </div>
            <InvoicesExport invoices={invoices} />
          </div>
          {invoices.length === 0 ? (
            <div className="p-8 text-center text-xs text-muted">No invoices yet.</div>
          ) : (
            <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-[#F4F4F6] text-[10px] uppercase tracking-widest text-muted">
                <tr>
                  <th className="text-start p-4 font-medium">Invoice</th>
                  <th className="text-start p-4 font-medium">Description</th>
                  <th className="text-start p-4 font-medium">Date</th>
                  <th className="text-start p-4 font-medium">Amount</th>
                  <th className="text-start p-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id} className="border-t border-[#E5E5EA] hover:bg-[#FFFFFF]">
                    <td className="p-4">
                      <div className="flex items-center gap-2">
                        <Receipt className="h-4 w-4 text-muted" />
                        <span className="text-xs font-mono">{inv.id}</span>
                      </div>
                    </td>
                    <td className="p-4 text-xs text-secondary capitalize">{inv.description}</td>
                    <td className="p-4 text-xs text-secondary">{fmtDate(inv.createdAt)}</td>
                    <td className="p-4 font-semibold">{formatMoney(inv.amountAED, market)}</td>
                    <td className="p-4">
                      <Badge tone="verified">{inv.status.toUpperCase()}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
      </main>
    </>
  );
}
