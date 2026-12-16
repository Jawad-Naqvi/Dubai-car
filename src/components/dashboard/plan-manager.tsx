"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Eyebrow } from "@/components/ui/eyebrow";
import { Modal } from "@/components/ui/modal";
import { subscriptionTiers } from "@/lib/brand";
import { useMarket, useMoney } from "@/components/market/market-provider";
import type { Market } from "@/lib/market";
import { Check, Loader2, CreditCard } from "lucide-react";

export function PlanManager({
  currentTier,
  listingsUsed,
  listingQuota,
  gatewayEnabled,
}: {
  currentTier: string;
  listingsUsed: number;
  listingQuota: number;
  gatewayEnabled: boolean;
}) {
  const active = subscriptionTiers.find((t) => t.id === currentTier);
  const router = useRouter();
  const market = useMarket();
  const money = useMoney();
  // The tier table carries AED list prices only; the amount shown must be the
  // ACTIVE market's plan price in its own currency.
  const priceOf = (t: { id: string; monthlyAED: number }) =>
    market.planPrices[t.id as keyof Market["planPrices"]] ?? t.monthlyAED;
  const activePrice = active ? priceOf(active) : 0;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const choose = async (tierId: string) => {
    setBusy(tierId);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier: tierId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      if (data.url) {
        toast.success("Redirecting to secure checkout…");
        window.location.href = data.url;
        return;
      }
      toast.success(`Switched to ${subscriptionTiers.find((t) => t.id === tierId)?.name}`);
      setOpen(false);
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not change plan");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <div className="lg:col-span-2 rounded-2xl bg-bento-dark border border-[#8136B2]/25 shadow-card p-5 relative overflow-hidden grain">
        <Eyebrow tone="gold">CURRENT PLAN</Eyebrow>
        <div className="mt-4 flex items-baseline gap-3 flex-wrap">
          <span className="text-base font-bold">{active?.name ?? "Free"}</span>
          <span className="text-muted">
            {activePrice ? `${money(activePrice)} / month` : "Free"}
          </span>
          <Badge tone="verified">ACTIVE</Badge>
        </div>
        <p className="mt-2 text-xs text-secondary">
          {listingsUsed}/{listingQuota === Infinity ? "∞" : listingQuota} listings used
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button variant="gold" size="md" onClick={() => setOpen(true)}>
            Change plan
          </Button>
        </div>
      </div>

      <Modal
        open={open}
        onOpenChange={setOpen}
        title="Choose your plan"
        description="Switch anytime. Charges are prorated."
        className="max-w-2xl"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {subscriptionTiers.map((t) => {
            const isCurrent = t.id === currentTier;
            const tierPrice = priceOf(t);
            const locked = tierPrice > 0 && !gatewayEnabled;
            return (
              <div
                key={t.id}
                className={`rounded-xl border p-4 ${
                  isCurrent ? "border-[#8136B2]/50 bg-[#8136B2]/10" : "border-[#E5E5EA]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-bold">{t.name}</span>
                  {t.recommended && <Badge tone="featured">POPULAR</Badge>}
                </div>
                <div className="mt-1 text-lg font-bold text-[#141414]">
                  {tierPrice ? money(tierPrice) : "Free"}
                  {tierPrice > 0 && (
                    <span className="text-[10px] text-muted font-normal"> /mo</span>
                  )}
                </div>
                <div className="mt-1 text-[11px] text-muted">
                  {t.listings === Infinity ? "Unlimited" : `Up to ${t.listings}`} listings
                </div>
                <ul className="mt-3 space-y-1">
                  {t.features
                    .filter((f) => market.features.export || !/export/i.test(f))
                    .slice(0, 3)
                    .map((f) => (
                    <li key={f} className="flex items-start gap-1.5 text-[11px] text-secondary">
                      <Check className="h-3 w-3 text-[#8136B2] mt-0.5 flex-shrink-0" />
                      {f}
                    </li>
                  ))}
                </ul>
                <Button
                  variant={isCurrent ? "ghost" : "gold"}
                  size="sm"
                  className="mt-4 w-full"
                  disabled={isCurrent || locked || busy !== null}
                  onClick={() => choose(t.id)}
                  title={locked ? "Payments not yet configured" : undefined}
                >
                  {busy === t.id && <Loader2 className="h-3 w-3 animate-spin" />}
                  {isCurrent
                    ? "Current plan"
                    : locked
                      ? "Payments not yet configured"
                      : `Switch to ${t.name}`}
                </Button>
              </div>
            );
          })}
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-[10px] text-muted">
          <CreditCard className="h-3 w-3" />
          {gatewayEnabled
            ? "Secured by Stripe. Charges are real."
            : "Paid plans are disabled until Stripe is configured — no charge is simulated."}
        </p>
      </Modal>
    </>
  );
}
