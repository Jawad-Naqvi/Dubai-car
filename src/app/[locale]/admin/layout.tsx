import { HydrationSlot } from "@/components/ui/hydration-slot";
import { redirect } from "next/navigation";
import { DashboardSidebar } from "@/components/dashboard/sidebar";
import { isAdminAllowed } from "@/lib/data/users";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  // Authoritative admin gate. Middleware does a fast pre-check when the
  // session token carries the role; this is the check that always runs.
  if (!(await isAdminAllowed())) {
    const { locale } = await params;
    redirect(`/${locale}/dashboard`);
  }
  return (
    // No `overflow-x-hidden` here: it computes overflow-y:auto, making this a
    // scroll container that breaks the sidebar's `position: sticky`.
    <div className="flex flex-col lg:flex-row bg-[#F6F7F9] min-h-screen">
      <DashboardSidebar role="admin" />
      <div className="flex-1 min-w-0">
        <HydrationSlot>{children}</HydrationSlot>
      </div>
    </div>
  );
}
