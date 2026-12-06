import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte, ilike, inArray, lt, or } from "drizzle-orm";
import { z } from "zod";
import { accounts, categories, transactions, users } from "@/db/schema";
import { clampCycleStartDay, getCycleRange } from "@/lib/format";
import {
  computeAccountsSummary,
  createTransactionWithBalance,
  getBillingCycleStartDay,
  isOutflowTransaction,
} from "@/lib/ledger-service";
import { getAuthContext, unauthorizedResponse } from "@/lib/request-context";

export const dynamic = "force-dynamic";

const createSchema = z.object({
  type: z.enum(["expense", "income", "transfer"]),
  amount: z.number().int().positive("金额必须大于 0"),
  categoryId: z.string().nullable().optional(),
  accountId: z.string().min(1, "请选择账户"),
  toAccountId: z.string().nullable().optional(),
  note: z.string().max(200).optional().default(""),
  occurredAt: z.string().optional(),
});

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const { db, ledgerId, ledger } = ctx;
    const { searchParams } = request.nextUrl;
    const month = searchParams.get("month"); // YYYY-MM (cycle start month)
    const startDayParam = searchParams.get("startDay");
    const type = searchParams.get("type");
    const categoryId = searchParams.get("categoryId");
    const accountId = searchParams.get("accountId");
    const q = searchParams.get("q")?.trim();

    const startDay = startDayParam
      ? clampCycleStartDay(Number(startDayParam))
      : await getBillingCycleStartDay(db, ledgerId);

    const monthConditions = [eq(transactions.ledgerId, ledgerId)];
    const conditions = [eq(transactions.ledgerId, ledgerId)];
    if (month && /^\d{4}-\d{2}$/.test(month)) {
      const { start, end } = getCycleRange(month, startDay);
      monthConditions.push(gte(transactions.occurredAt, start));
      monthConditions.push(lt(transactions.occurredAt, end));
      conditions.push(gte(transactions.occurredAt, start));
      conditions.push(lt(transactions.occurredAt, end));
    }
    if (type && ["expense", "income", "transfer"].includes(type)) {
      conditions.push(eq(transactions.type, type));
    }
    if (categoryId) {
      conditions.push(eq(transactions.categoryId, categoryId));
    }
    if (accountId) {
      conditions.push(
        or(eq(transactions.accountId, accountId), eq(transactions.toAccountId, accountId))!
      );
    }
    if (q) {
      conditions.push(ilike(transactions.note, `%${q}%`));
    }

    const [rows, monthRows, allAccounts, allCategories] = await Promise.all([
      db
        .select()
        .from(transactions)
        .where(and(...conditions))
        .orderBy(desc(transactions.occurredAt), desc(transactions.createdAt))
        .limit(500),
      db
        .select({
          type: transactions.type,
          amount: transactions.amount,
          toAccountId: transactions.toAccountId,
        })
        .from(transactions)
        .where(and(...monthConditions)),
      db.select().from(accounts).where(eq(accounts.ledgerId, ledgerId)),
      db.select().from(categories).where(eq(categories.ledgerId, ledgerId)),
    ]);

    const creatorIds = Array.from(
      new Set(rows.map((r) => r.createdByUserId).filter((id): id is string => Boolean(id)))
    );
    const creatorRows =
      ledger.isShared && creatorIds.length > 0
        ? await db
            .select({ id: users.id, displayName: users.displayName })
            .from(users)
            .where(inArray(users.id, creatorIds))
        : [];
    const creatorMap = new Map(creatorRows.map((u) => [u.id, u.displayName]));

    const accMap = new Map(allAccounts.map((a) => [a.id, a]));
    const catMap = new Map(allCategories.map((c) => [c.id, c]));

    let totalExpense = 0;
    let totalIncome = 0;
    for (const r of monthRows) {
      if (isOutflowTransaction(r)) totalExpense += r.amount;
      if (r.type === "income") totalIncome += r.amount;
    }

    const enriched = rows.map((r) => {
      const cat = r.categoryId ? catMap.get(r.categoryId) : null;
      const acc = accMap.get(r.accountId);
      const toAcc = r.toAccountId ? accMap.get(r.toAccountId) : null;
      return {
        ...r,
        categoryName:
          cat?.name ??
          (r.type === "transfer" ? (r.toAccountId ? "账户互转" : "转账给他人") : "未分类"),
        categoryIcon: cat?.icon ?? (r.type === "transfer" ? "arrow-left-right" : "tag"),
        categoryColor: cat?.color ?? (r.type === "transfer" ? "#0EA5E9" : "#64748B"),
        accountName: acc?.name ?? "未知账户",
        accountColor: acc?.color ?? "#64748B",
        toAccountName: toAcc?.name ?? null,
        createdByName: r.createdByUserId ? (creatorMap.get(r.createdByUserId) ?? null) : null,
      };
    });

    const { totalAssets, totalLiabilities, netWorth } = computeAccountsSummary(allAccounts);

    return NextResponse.json({
      transactions: enriched,
      summary: {
        totalExpense,
        totalIncome,
        balance: totalIncome - totalExpense,
        netWorth,
        totalAssets,
        totalLiabilities,
        count: enriched.length,
      },
    });
  } catch (err) {
    console.error("GET /api/transactions error:", err);
    return NextResponse.json({ error: "加载账单失败" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const body = await request.json();
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "参数校验失败" },
        { status: 400 }
      );
    }

    const result = await createTransactionWithBalance(
      {
        ...parsed.data,
        ledgerId: ctx.ledgerId,
        createdByUserId: ctx.userId,
        occurredAt: parsed.data.occurredAt ? new Date(parsed.data.occurredAt) : new Date(),
      },
      ctx.db
    );

    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "创建账单失败";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
