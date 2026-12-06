import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ledgers } from "@/db/schema";
import { clampCycleStartDay } from "@/lib/format";
import { getAuthContext, unauthorizedResponse } from "@/lib/request-context";

export const dynamic = "force-dynamic";

const updateSettingsSchema = z.object({
  billingCycleStartDay: z.number().int().min(1).max(28),
});

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  return NextResponse.json({
    billingCycleStartDay: clampCycleStartDay(ctx.ledger.billingCycleStartDay),
    ledgerId: ctx.ledger.id,
    ledgerName: ctx.ledger.name,
    isShared: ctx.ledger.isShared,
  });
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const body = await request.json();
    const parsed = updateSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "发薪日需在 1 到 28 号之间" }, { status: 400 });
    }
    const day = clampCycleStartDay(parsed.data.billingCycleStartDay);
    await ctx.db
      .update(ledgers)
      .set({ billingCycleStartDay: day })
      .where(eq(ledgers.id, ctx.ledgerId));

    return NextResponse.json({ ok: true, billingCycleStartDay: day });
  } catch (err) {
    console.error("POST /api/settings error:", err);
    return NextResponse.json({ error: "保存设置失败" }, { status: 500 });
  }
}
