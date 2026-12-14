import { AccountButton } from "./account-button";
import { HeaderActions } from "./header-actions";

export function DashboardHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <header className="border-b border-[#E5E5EA] bg-white sticky top-14 lg:top-0 z-20">
      {/* top-14 on mobile: sit BELOW the 56px dashboard bar instead of sliding
          under it (both were sticky at top:0 with the same z-index). */}
      <div className="px-5 lg:px-8 py-4 lg:py-5 flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-sm font-bold tracking-tight truncate">{title}</h1>
          {subtitle && (
            <p className="text-xs text-muted truncate">{subtitle}</p>
          )}
        </div>
        <div className="flex items-center gap-3">
          <HeaderActions />
          <AccountButton />
        </div>
      </div>
    </header>
  );
}
