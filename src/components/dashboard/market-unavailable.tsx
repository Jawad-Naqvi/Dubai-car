import { Link } from "@/i18n/routing";
import { DashboardHeader } from "@/components/dashboard/header";
import { Button } from "@/components/ui/button";
import { Globe } from "lucide-react";

/**
 * Friendly empty state for a dashboard area that does not exist in the active
 * market (e.g. export / freight workflows outside the UAE). Rendered instead of
 * the page body so no other market's wording, documents or currency leaks in.
 */
export function MarketUnavailable({
  title,
  feature,
  marketName,
}: {
  /** Page title shown in the dashboard header. */
  title: string;
  /** Lower-case name of the feature, e.g. "export documents". */
  feature: string;
  /** Active market's display name, e.g. "India". */
  marketName: string;
}) {
  return (
    <>
      <DashboardHeader title={title} subtitle={`Not available in ${marketName}`} />
      <main className="p-5 lg:p-8">
        <div className="rounded-2xl bg-white border border-[#E5E5EA] shadow-card p-8 text-center max-w-xl mx-auto">
          <div className="mx-auto h-10 w-10 rounded-xl bg-[#8136B2]/10 flex items-center justify-center">
            <Globe className="h-5 w-5 text-[#8136B2]" />
          </div>
          <h2 className="mt-4 text-sm font-semibold">
            Not available in this market
          </h2>
          <p className="mt-1 text-xs text-secondary">
            {feature.charAt(0).toUpperCase() + feature.slice(1)} aren&apos;t offered
            in {marketName} yet. Everything else in your dashboard works as usual.
          </p>
          <Button asChild variant="gold" size="md" className="mt-5">
            <Link href="/dashboard">Back to dashboard</Link>
          </Button>
        </div>
      </main>
    </>
  );
}
