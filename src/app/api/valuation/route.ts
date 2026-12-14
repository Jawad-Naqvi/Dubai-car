import { NextResponse } from "next/server";
import { valuateAndStore } from "@/lib/data/valuation";
import { getOrSyncUser } from "@/lib/data/users";
import { getActiveMarket } from "@/lib/market-active";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  if (!body?.make || !body?.year) {
    return NextResponse.json(
      { error: "make and year are required" },
      { status: 422 },
    );
  }

  const user = await getOrSyncUser().catch(() => null);

  // The estimate model is a per-market price table; a market without one must
  // not be handed another currency's numbers.
  const market = await getActiveMarket();
  if (!market.features.valuation) {
    return NextResponse.json(
      { error: `Instant valuation is not available in ${market.name} yet.` },
      { status: 404 },
    );
  }

  const result = await valuateAndStore(
    {
      make: String(body.make),
      model: String(body.model ?? ""),
      year: Number(body.year),
      kms: Number(body.kms ?? 0),
      condition: String(body.condition ?? "Used"),
    },
    user?.id,
    market.code,
  );

  return NextResponse.json(result);
}
