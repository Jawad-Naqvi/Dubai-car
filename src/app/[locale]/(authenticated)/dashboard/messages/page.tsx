import { DashboardHeader } from "@/components/dashboard/header";
import { ChatInbox } from "@/components/chat/chat-inbox";
import { getActiveMarket } from "@/lib/market-active";

export const dynamic = "force-dynamic";

/**
 * The unified inbox. One place for every conversation this account has — with
 * sellers, with buyers, and with the freight partner once a shipment is
 * booked — instead of a separate list per relationship.
 */
export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ c?: string }>;
}) {
  const { c } = await searchParams;
  const market = await getActiveMarket();

  return (
    <>
      <DashboardHeader
        title="Messages"
        subtitle={
          market.features.export
            ? "Your conversations with sellers, buyers and freight partners"
            : "Your conversations with sellers and buyers"
        }
      />
      <main className="p-5">
        <ChatInbox initialId={c} />
      </main>
    </>
  );
}
