import { notFound } from "next/navigation";
import { getActiveMarket } from "@/lib/market-active";

/**
 * B2B export / freight is a per-market product (UAE only today). Gating at the
 * layout covers every route under /export — including the client-rendered
 * /export/register form — so a market without it gets a 404, not UAE copy.
 */
export default async function ExportLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const market = await getActiveMarket();
  if (!market.features.export) notFound();
  return <>{children}</>;
}
