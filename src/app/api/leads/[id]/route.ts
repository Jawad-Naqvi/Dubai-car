import { NextResponse } from "next/server";
import { updateLeadStatus, getLeadOwnership } from "@/lib/data/leads";
import {
  getCurrentDealer,
  getOrSyncUser,
  isAdminAllowed,
  dashboardsOpen,
} from "@/lib/data/users";

const LEAD_STATUSES = ["new", "responded", "won", "lost", "closed"];

/**
 * Only the lead's owner re-tags its status: the dealer it is routed to, the
 * private seller whose car it is about, or an admin. (Private sellers used to
 * get a 403 here — they received enquiries but could not work them.)
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await req.json().catch(() => null);
  if (!body?.status || !LEAD_STATUSES.includes(body.status)) {
    return NextResponse.json({ error: "Unknown status" }, { status: 400 });
  }

  if (!(await isAdminAllowed()) && !dashboardsOpen()) {
    const ownership = await getLeadOwnership(id);
    const dealer = await getCurrentDealer();
    const user = await getOrSyncUser().catch(() => null);
    const owns =
      !!ownership &&
      ((!!dealer && ownership.dealerId === dealer.id) ||
        (!!user && !!ownership.sellerUserId && ownership.sellerUserId === user.id));
    if (!owns) {
      return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    }
  }

  await updateLeadStatus(id, body.status);
  return NextResponse.json({ ok: true });
}
