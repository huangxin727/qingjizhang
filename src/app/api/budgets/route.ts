import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { budgets } from "@/db/schema";
import { clampCycleStartDay, generateId, getCycleKeyForDate } from "@/lib/format";
import { getBillingCycleStartDay, getMonthlyBudgetSummary } from "@/lib/ledger-service";
import { getAuthContext, unauthorizedResponse } from "@/lib/request-context";

export const dynamic = "force-dynamic";

const upsertBudgetSchema = z.object({
  month: z.string().default("default"), // 'YYYY-MM' or 'default'
  categoryId: z.string().nullable().optional().default(null),
  amount: z.number().int().min(0, "预算不能为负数"),
});

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const startDayParam = request.nextUrl.searchParams.get("startDay");
    const startDay = startDayParam
      ? clampCycleStartDay(Number(startDayParam))
      : await getBillingCycleStartDay(ctx.db, ctx.ledgerId);
    const month =
      request.nextUrl.searchParams.get("month") || getCycleKeyForDate(new Date(), startDay);
    const summary = await getMonthlyBudgetSummary(ctx.db, month, startDay, ctx.ledgerId);
    return NextResponse.json(summary);
  } catch (err) {
    console.error("GET /api/budgets error:", err);
    return NextResponse.json({ error: "加载预算失败" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const body = await request.json();
    const parsed = upsertBudgetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "参数错误" },
        { status: 400 }
      );
    }

    const { month, categoryId, amount } = parsed.data;

    const existing = await ctx.db
      .select()
      .from(budgets)
      .where(
        and(
          eq(budgets.ledgerId, ctx.ledgerId),
          eq(budgets.month, month),
          categoryId ? eq(budgets.categoryId, categoryId) : isNull(budgets.categoryId)
        )
      )
      .limit(1);

    if (amount === 0) {
      if (existing[0]) {
        await ctx.db.delete(budgets).where(eq(budgets.id, existing[0].id));
      }
      return NextResponse.json({ ok: true, deleted: true });
    }

    if (existing[0]) {
      const [updated] = await ctx.db
        .update(budgets)
        .set({ amount, updatedAt: new Date() })
        .where(eq(budgets.id, existing[0].id))
        .returning();
      return NextResponse.json({ budget: updated });
    }

    const [created] = await ctx.db
      .insert(budgets)
      .values({
        id: generateId("bdg"),
        ledgerId: ctx.ledgerId,
        month,
        categoryId: categoryId ?? null,
        amount,
        updatedAt: new Date(),
      })
      .returning();

    return NextResponse.json({ budget: created }, { status: 201 });
  } catch (err) {
    console.error("POST /api/budgets error:", err);
    return NextResponse.json({ error: "保存预算失败" }, { status: 500 });
  }
}
