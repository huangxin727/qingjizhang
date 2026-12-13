import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ledgers } from "@/db/schema";
import { clampCycleStartDay } from "@/lib/format";
import {
  getDailyBudgetCategoryIds,
  setDailyBudgetCategoryIds,
} from "@/lib/ledger-service";
import { getAuthContext, unauthorizedResponse } from "@/lib/request-context";

export const dynamic = "force-dynamic";

const updateSettingsSchema = z
  .object({
    billingCycleStartDay: z.number().int().min(1).max(28).optional(),
    dailyBudgetCategoryIds: z.array(z.string()).nullable().optional(),
  })
  .refine(
    (d) => d.billingCycleStartDay !== undefined || d.dailyBudgetCategoryIds !== undefined,
    { message: "缺少需要更新的设置项" }
  );

export async function GET() {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  const dailyBudgetCategoryIds = await getDailyBudgetCategoryIds(ctx.db, ctx.ledgerId);

  return NextResponse.json({
    billingCycleStartDay: clampCycleStartDay(ctx.ledger.billingCycleStartDay),
    dailyBudgetCategoryIds,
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
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "参数错误" },
        { status: 400 }
      );
    }

    let day = clampCycleStartDay(ctx.ledger.billingCycleStartDay);
    if (parsed.data.billingCycleStartDay !== undefined) {
      day = clampCycleStartDay(parsed.data.billingCycleStartDay);
      await ctx.db
        .update(ledgers)
        .set({ billingCycleStartDay: day })
        .where(eq(ledgers.id, ctx.ledgerId));
    }

    let dailyBudgetCategoryIds: string[] | null | undefined;
    if (parsed.data.dailyBudgetCategoryIds !== undefined) {
      dailyBudgetCategoryIds = await setDailyBudgetCategoryIds(
        ctx.db,
        ctx.ledgerId,
        parsed.data.dailyBudgetCategoryIds
      );
    } else {
      dailyBudgetCategoryIds = await getDailyBudgetCategoryIds(ctx.db, ctx.ledgerId);
    }

    return NextResponse.json({
      ok: true,
      billingCycleStartDay: day,
      dailyBudgetCategoryIds,
    });
  } catch (err) {
    console.error("POST /api/settings error:", err);
    return NextResponse.json({ error: "保存设置失败" }, { status: 500 });
  }
}
