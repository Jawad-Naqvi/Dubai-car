import { NextResponse } from "next/server";
import { registerB2BBuyer } from "@/lib/data/b2b";
import { getOrSyncUser } from "@/lib/data/users";
import { rateLimit, clientIp } from "@/lib/rate-limit";
import { getActiveMarket } from "@/lib/market-active";

export async function POST(req: Request) {
  // Open to guests and it creates an account row, so it is throttled per IP.
  const rl = rateLimit(`b2b-register:${clientIp(req)}`, 5, 60 * 60_000);
  if (!rl.ok) {
    return NextResponse.json(
      { error: "Too many registrations — please try again later." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } },
    );
  }
  // Export is a per-market product area (UAE only today).
  const market = await getActiveMarket();
  if (!market.features.export) {
    return NextResponse.json(
      { error: `Export registration is not available in ${market.name}.` },
      { status: 404 },
    );
  }
  const body = await req.json().catch(() => null);
  if (!body) return new NextResponse("Invalid JSON", { status: 400 });

  const user = await getOrSyncUser().catch(() => null);
  try {
    const { id } = await registerB2BBuyer(body, user ?? undefined);
    return NextResponse.json({ id, status: "pending_verification" }, { status: 201 });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Registration failed" },
      { status: 422 },
    );
  }
}
