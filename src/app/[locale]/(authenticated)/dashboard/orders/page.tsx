import { DashboardHeader } from "@/components/dashboard/header";
import { isDbEnabled } from "@/lib/db/enabled";
import { OrdersWorkspace } from "@/components/quotes/orders-workspace";
import { getOrdersForBuyer, getOrdersForDealer } from "@/lib/data/orders";
import {
  getDashboardRole,
  getOrSyncUser,
  getCurrentDealer,
} from "@/lib/data/users";

export const dynamic = "force-dynamic";

/**
 * Orders — where both journeys end up. Sellers run the pipeline; buyers track
 * whatever they reserved or accepted, single car or bulk.
 */
export default async function OrdersPage() {
  const [role, user] = await Promise.all([
    getDashboardRole().catch(() => "buyer" as const),
    getOrSyncUser().catch(() => null),
  ]);
  const isSeller = role === "dealer" || role === "admin";

  const orders = isSeller
    ? await getOrdersForDealer(
        (await getCurrentDealer().catch(() => null))?.id,
        user?.id,
      ).catch(() => [])
    : user
      ? await getOrdersForBuyer(user.id).catch(() => [])
      : [];
  // A private seller is a "buyer" account that also sells its own car. Orders
  // placed on that car used to be invisible to them — the notification said
  // "confirm it from your dashboard" and the dashboard showed nothing.
  const onMyCars =
    !isSeller && user && isDbEnabled()
      ? await getOrdersForDealer(undefined, user.id).catch(() => [])
      : [];

  return (
    <>
      <DashboardHeader
        title={isSeller ? "Orders" : "My orders"}
        subtitle={
          isSeller
            ? "Reservations and accepted quotes — move each one to completion"
            : "Cars you've reserved and bulk quotes you've accepted"
        }
      />
      <main className="p-5 space-y-8">
        {onMyCars.length > 0 && (
          <section>
            <h2 className="text-sm font-semibold text-[#141414]">
              Orders on your cars
            </h2>
            <p className="mt-1 mb-3 text-xs text-muted">
              Buyers who reserved a car you listed — confirm and move each one
              forward.
            </p>
            <OrdersWorkspace orders={onMyCars} audience="seller" />
          </section>
        )}
        {onMyCars.length > 0 && (
          <h2 className="text-sm font-semibold text-[#141414]">
            Cars you&apos;ve ordered
          </h2>
        )}
        <OrdersWorkspace
          orders={orders}
          audience={isSeller ? "seller" : "buyer"}
        />
      </main>
    </>
  );
}
