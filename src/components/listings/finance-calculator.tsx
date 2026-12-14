"use client";

import { Link } from "@/i18n/routing";
import { useState } from "react";
import { Calculator } from "lucide-react";
import { Eyebrow } from "@/components/ui/eyebrow";
import { Button } from "@/components/ui/button";
import { RadialGlow } from "@/components/marketing/radial-glow";
import { CollapsibleSection } from "./collapsible-section";
import { useMarket, useMoney } from "@/components/market/market-provider";

function emiFor(principal: number, years: number, apr: number) {
  const months = years * 12;
  const r = apr / 100 / 12;
  if (r === 0) return Math.round(principal / months);
  return Math.round(
    (principal * r * Math.pow(1 + r, months)) /
      (Math.pow(1 + r, months) - 1),
  );
}

export function FinanceCalculator({
  price,
  locale = "en",
  className,
}: {
  price: number;
  locale?: "en" | "ar";
  className?: string;
}) {
  const money = useMoney();
  const market = useMarket();
  const isUAE = market.code === "AE";
  // UAE-tuned defaults: banks require ~20% down for residents; typical
  // reducing-balance car-loan APR sits ~3.5–5%. Overridable via env without a
  // code change (NEXT_PUBLIC_FINANCE_DEFAULT_APR).
  // Other markets use their own typical rate (India ~9.5%).
  const defaultApr = isUAE
    ? Number(process.env.NEXT_PUBLIC_FINANCE_DEFAULT_APR) || 4.5
    : market.loanApr * 100;
  const [downPct, setDownPct] = useState(20);
  const [termMonths, setTermMonths] = useState(48);
  const [apr, setApr] = useState(defaultApr);

  const down = Math.round((price * downPct) / 100);
  const principal = price - down;
  const emi = emiFor(principal, termMonths / 12, apr);
  const totalPayable = emi * termMonths + down;
  const totalInterest = totalPayable - price;

  return (
    <CollapsibleSection
      icon={<Calculator className="h-4 w-4 text-[#8136B2] flex-shrink-0" />}
      title="Estimate monthly payment"
      summary={`${money(emi, locale)}/mo`}
      className={className}
    >
      <div className="relative">
        <RadialGlow color="gold" size="md" className="-top-20 -right-20 opacity-30" />
        <div className="relative">
          <Eyebrow tone="gold">FINANCE</Eyebrow>

          <div className="mt-4 space-y-4">
            <Slider
              label="Down payment"
              value={`${downPct}% · ${money(down, locale)}`}
              min={0}
              max={60}
              step={5}
              current={downPct}
              onChange={setDownPct}
            />
            <Slider
              label="Term"
              value={`${termMonths} months`}
              min={12}
              max={84}
              step={12}
              current={termMonths}
              onChange={setTermMonths}
            />
            <Slider
              label={`APR (${market.shortName} avg)`}
              value={`${apr.toFixed(1)}%`}
              min={1}
              max={isUAE ? 10 : 20}
              step={0.5}
              current={apr}
              onChange={setApr}
            />
          </div>

          <div className="mt-4 pt-4 border-t border-[#E5E5EA] flex items-center justify-between">
            <div className="text-xs text-secondary">Estimated monthly</div>
            <div className="text-lg font-bold text-[#141414]">
              {money(emi, locale)}/mo
            </div>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-[10px] text-muted">
            <div className="flex justify-between rounded-lg bg-[#F4F4F6] px-2 py-1.5">
              <span>Total interest</span>
              <span className="text-secondary">{money(totalInterest, locale)}</span>
            </div>
            <div className="flex justify-between rounded-lg bg-[#F4F4F6] px-2 py-1.5">
              <span>Total payable</span>
              <span className="text-secondary">{money(totalPayable, locale)}</span>
            </div>
          </div>

          <Button variant="gold_outline" size="md" className="mt-3 w-full" asChild>
            <Link href="/finance">Get pre-approved</Link>
          </Button>
        </div>
      </div>
    </CollapsibleSection>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  current,
  onChange,
}: {
  label: string;
  value: string;
  min: number;
  max: number;
  step: number;
  current: number;
  onChange: (v: number) => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[11px] text-muted">{label}</span>
        <span className="text-xs font-semibold text-[#141414]">{value}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={current}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1 accent-[#141414] cursor-pointer"
      />
    </div>
  );
}
