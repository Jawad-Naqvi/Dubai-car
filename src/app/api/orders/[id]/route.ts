import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import {
  updateOrderStatus,
  OrderError,
  type OrderStatus,
} from "@/lib/data/orders";
import { getOrSyncUser, getCurrentDealer } from "@/lib/data/users";

const ALLOWED: OrderStatus[] = [
  "pending",
  "confirmed",
  "in_progress",
  "completed",
  "cancelled",
];

/** PATCH /api/orders/[id] — move an order along the pipeline. */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { userId } = await auth();
  if (!userId) return new NextResponse("Unauthorized", { status: 401 });
  const user = await getOrSyncUser().catch(() => null);
  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  const status = body.status as OrderStatus;
  if (!ALLOWED.includes(status)) {
    return NextResponse.json({ error: "Unknown status" }, { status: 400 });
  }
  // Authorization is per ORDER (are you its buyer / seller?), not per role —
  // see updateOrderStatus. Role alone used to let any dealer edit any order.
  const dealer = await getCurrentDealer().catch(() => null);
  try {
    const order = await updateOrderStatus(id, status, {
      userId: user.id,
      role: user.role,
      dealerId: dealer?.id,
    });
    if (!order) return new NextResponse("Not found", { status: 404 });
    return NextResponse.json({ order });
  } catch (e) {
    if (e instanceof OrderError) {
      return NextResponse.json({ error: e.message }, { status: e.status });
    }
    throw e;
  }
}
