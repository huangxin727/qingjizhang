import { NextRequest, NextResponse } from "next/server";
import { and, asc, desc, eq, gte, lt } from "drizzle-orm";
import { accounts, categories, transactions } from "@/db/schema";
import {
  clampCycleStartDay,
  getCurrentDay,
  getCycleKeyForDate,
  getCycleRange,
  getDayRange,
  getYearRange,
} from "@/lib/format";
import {
  computeAccountsSummary,
  getBillingCycleStartDay,
  getDailyBudgetCategoryIds,
  isExternalTransfer,
  isOutflowTransaction,
  isTransactionInDailyBudget,
} from "@/lib/ledger-service";
import { getAuthContext, unauthorizedResponse } from "@/lib/request-context";

export const dynamic = "force-dynamic";

interface DrilldownItem {
  id: string;
  amount: number;
  note: string;
  accountName: string;
  occurredAt: string;
}

interface CategoryAgg {
  amount: number;
  count: number;
  items: DrilldownItem[];
}

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const { db, ledgerId } = ctx;
    const { searchParams } = request.nextUrl;
    const rawPeriod = searchParams.get("period");
    const period: "day" | "month" | "year" =
      rawPeriod === "day" ? "day" : rawPeriod === "year" ? "year" : "month";
    const startDayParam = searchParams.get("startDay");
    const startDay = startDayParam
      ? clampCycleStartDay(Number(startDayParam))
      : await getBillingCycleStartDay(db, ledgerId);

    const value =
      searchParams.get("value") ||
      (period === "day"
        ? getCurrentDay(new Date())
        : period === "year"
        ? String(new Date().getFullYear())
        : getCycleKeyForDate(new Date(), startDay));
    const txType = searchParams.get("type") === "income" ? "income" : "expense";

    const range =
      period === "day"
        ? getDayRange(value)
        : period === "year"
        ? getYearRange(value)
        : getCycleRange(value, startDay);

    const [rows, allCategories, allAccounts, dailyBudgetCategoryIds] = await Promise.all([
      db
        .select()
        .from(transactions)
        .where(
          and(
            eq(transactions.ledgerId, ledgerId),
            gte(transactions.occurredAt, range.start),
            lt(transactions.occurredAt, range.end)
          )
        )
        .orderBy(desc(transactions.occurredAt), desc(transactions.createdAt)),
      db.select().from(categories).where(eq(categories.ledgerId, ledgerId)),
      db
        .select()
        .from(accounts)
        .where(eq(accounts.ledgerId, ledgerId))
        .orderBy(asc(accounts.createdAt)),
      getDailyBudgetCategoryIds(db, ledgerId),
    ]);

    const catMap = new Map(allCategories.map((c) => [c.id, c]));
    const accMap = new Map(allAccounts.map((a) => [a.id, a]));

    let totalExpense = 0;
    let totalDailyExpense = 0;
    let totalIncome = 0;
    let expenseCount = 0;
    let dailyExpenseCount = 0;
    let incomeCount = 0;
    let maxExpense: {
      amount: number;
      categoryName: string;
      note: string;
      occurredAt: string;
    } | null = null;

    const expenseCatAgg = new Map<string, CategoryAgg>();
    const dailyExpenseCatAgg = new Map<string, CategoryAgg>();
    const incomeCatAgg = new Map<string, CategoryAgg>();
    const accountFlowMap = new Map<
      string,
      { inflow: number; outflow: number; count: number }
    >();

    // Trend buckets
    const trendMap = new Map<
      string,
      { label: string; expense: number; dailyExpense: number; income: number }
    >();

    if (period === "day") {
      for (let h = 0; h < 24; h++) {
        const key = String(h).padStart(2, "0");
        trendMap.set(key, { label: `${h}时`, expense: 0, dailyExpense: 0, income: 0 });
      }
    } else if (period === "month") {
      const { start, daysInCycle } = getCycleRange(value, startDay);
      for (let i = 0; i < daysInCycle; i++) {
        const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
        const key = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(
          cur.getDate()
        ).padStart(2, "0")}`;
        trendMap.set(key, { label: `${cur.getDate()}日`, expense: 0, dailyExpense: 0, income: 0 });
      }
    } else {
      for (let m = 1; m <= 12; m++) {
        const key = String(m).padStart(2, "0");
        trendMap.set(key, { label: `${m}月`, expense: 0, dailyExpense: 0, income: 0 });
      }
    }

    const addAccountFlow = (accountId: string, deltaIn: number, deltaOut: number) => {
      const prev = accountFlowMap.get(accountId) ?? { inflow: 0, outflow: 0, count: 0 };
      prev.inflow += deltaIn;
      prev.outflow += deltaOut;
      prev.count += 1;
      accountFlowMap.set(accountId, prev);
    };

    for (const r of rows) {
      const accName = accMap.get(r.accountId)?.name ?? "未知账户";
      const occurredIso =
        r.occurredAt instanceof Date ? r.occurredAt.toISOString() : String(r.occurredAt);

      // Account flow tracks all movements including internal transfers
      if (r.type === "income") {
        addAccountFlow(r.accountId, r.amount, 0);
      } else if (r.type === "expense") {
        addAccountFlow(r.accountId, 0, r.amount);
      } else if (r.type === "transfer") {
        addAccountFlow(r.accountId, 0, r.amount);
        if (r.toAccountId) {
          addAccountFlow(r.toAccountId, r.amount, 0);
        }
      }

      // Skip internal transfers between own accounts for P&L stats
      if (r.type === "transfer" && r.toAccountId) continue;

      const dt = new Date(r.occurredAt);
      const bucketKey =
        period === "day"
          ? String(dt.getHours()).padStart(2, "0")
          : period === "month"
          ? `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(
              dt.getDate()
            ).padStart(2, "0")}`
          : String(dt.getMonth() + 1).padStart(2, "0");
      const bucket = trendMap.get(bucketKey);

      const isOutflow = isOutflowTransaction(r);
      if (isOutflow) {
        totalExpense += r.amount;
        expenseCount += 1;
        if (bucket) bucket.expense += r.amount;

        const cid = isExternalTransfer(r)
          ? "__external_transfer__"
          : (r.categoryId ?? "__uncategorized__");
        const catName =
          cid === "__external_transfer__"
            ? "转账给他人"
            : (catMap.get(cid)?.name ?? "未分类");

        if (!maxExpense || r.amount > maxExpense.amount) {
          maxExpense = {
            amount: r.amount,
            categoryName: catName,
            note: r.note || catName,
            occurredAt: occurredIso,
          };
        }

        const agg = expenseCatAgg.get(cid) ?? { amount: 0, count: 0, items: [] };
        agg.amount += r.amount;
        agg.count += 1;
        if (agg.items.length < 50) {
          agg.items.push({
            id: r.id,
            amount: r.amount,
            note: r.note || catName,
            accountName: accName,
            occurredAt: occurredIso,
          });
        }
        expenseCatAgg.set(cid, agg);

        // Daily budget expense (filtered by ledger's configured dailyBudgetCategoryIds;
        // defaults to all pure expense categories excluding external transfers when unset)
        if (isTransactionInDailyBudget(r, dailyBudgetCategoryIds)) {
          totalDailyExpense += r.amount;
          dailyExpenseCount += 1;
          if (bucket) bucket.dailyExpense += r.amount;
          const dAgg = dailyExpenseCatAgg.get(cid) ?? { amount: 0, count: 0, items: [] };
          dAgg.amount += r.amount;
          dAgg.count += 1;
          if (dAgg.items.length < 50) {
            dAgg.items.push({
              id: r.id,
              amount: r.amount,
              note: r.note || catName,
              accountName: accName,
              occurredAt: occurredIso,
            });
          }
          dailyExpenseCatAgg.set(cid, dAgg);
        }
      } else if (r.type === "income") {
        totalIncome += r.amount;
        incomeCount += 1;
        if (bucket) bucket.income += r.amount;

        const cid = r.categoryId ?? "__uncategorized__";
        const catName = catMap.get(cid)?.name ?? "未分类";
        const agg = incomeCatAgg.get(cid) ?? { amount: 0, count: 0, items: [] };
        agg.amount += r.amount;
        agg.count += 1;
        if (agg.items.length < 50) {
          agg.items.push({
            id: r.id,
            amount: r.amount,
            note: r.note || catName,
            accountName: accName,
            occurredAt: occurredIso,
          });
        }
        incomeCatAgg.set(cid, agg);
      }
    }

    const buildBreakdown = (aggMap: Map<string, CategoryAgg>, total: number) =>
      Array.from(aggMap.entries())
        .map(([cid, agg]) => {
          if (cid === "__external_transfer__") {
            return {
              categoryId: cid,
              name: "转账给他人",
              icon: "arrow-left-right",
              color: "#1D4ED8",
              amount: agg.amount,
              count: agg.count,
              percent: total > 0 ? Math.round((agg.amount / total) * 1000) / 10 : 0,
              items: agg.items,
            };
          }
          const cat = catMap.get(cid);
          return {
            categoryId: cid,
            name: cat?.name ?? "未分类",
            icon: cat?.icon ?? "tag",
            color: cat?.color ?? "#64748B",
            amount: agg.amount,
            count: agg.count,
            percent: total > 0 ? Math.round((agg.amount / total) * 1000) / 10 : 0,
            items: agg.items,
          };
        })
        .sort((a, b) => b.amount - a.amount);

    const expenseBreakdown = buildBreakdown(expenseCatAgg, totalExpense);
    const dailyExpenseBreakdown = buildBreakdown(dailyExpenseCatAgg, totalDailyExpense);
    const incomeBreakdown = buildBreakdown(incomeCatAgg, totalIncome);
    const categoryBreakdown =
      txType === "income"
        ? incomeBreakdown
        : searchParams.get("type") === "daily"
        ? dailyExpenseBreakdown
        : expenseBreakdown;

    // Account flow breakdown for the period
    const accountBreakdown = allAccounts
      .map((acc) => {
        const flow = accountFlowMap.get(acc.id) ?? { inflow: 0, outflow: 0, count: 0 };
        return {
          accountId: acc.id,
          name: acc.name,
          type: acc.type,
          icon: acc.icon,
          balance: acc.balance,
          inflow: flow.inflow,
          outflow: flow.outflow,
          net: flow.inflow - flow.outflow,
          count: flow.count,
        };
      })
      .sort((a, b) => b.outflow + b.inflow - (a.outflow + a.inflow));

    // Asset & Liability distribution
    const assetSummary = computeAccountsSummary(allAccounts);
    const positiveAssetTotal = allAccounts.reduce((sum, acc) => {
      if (acc.balance > 0) return sum + acc.balance;
      return sum;
    }, 0);

    const assetBreakdown = allAccounts
      .filter((acc) => acc.type !== "credit" || acc.balance > 0)
      .map((acc) => ({
        accountId: acc.id,
        name: acc.name,
        type: acc.type,
        icon: acc.icon,
        balance: acc.balance,
        percent:
          positiveAssetTotal > 0 && acc.balance > 0
            ? Math.round((acc.balance / positiveAssetTotal) * 1000) / 10
            : 0,
      }))
      .sort((a, b) => b.balance - a.balance);

    const liabilityBreakdown = allAccounts
      .filter((acc) => acc.type === "credit" && acc.balance < 0)
      .map((acc) => {
        const debt = Math.abs(acc.balance);
        return {
          accountId: acc.id,
          name: acc.name,
          type: acc.type,
          icon: acc.icon,
          debt,
          percent:
            assetSummary.totalLiabilities > 0
              ? Math.round((debt / assetSummary.totalLiabilities) * 1000) / 10
              : 0,
        };
      })
      .sort((a, b) => b.debt - a.debt);

    const now = new Date();
    let elapsedDays = 1;
    if (period === "day") {
      elapsedDays = 1;
    } else if (period === "month") {
      const { start, daysInCycle } = getCycleRange(value, startDay);
      const isCurrentCycle = value === getCycleKeyForDate(now, startDay);
      elapsedDays = isCurrentCycle
        ? Math.max(1, Math.floor((now.getTime() - start.getTime()) / 86400000) + 1)
        : daysInCycle;
    } else {
      const isCurrentYear = String(now.getFullYear()) === value;
      elapsedDays = isCurrentYear
        ? Math.max(
            1,
            Math.ceil((now.getTime() - new Date(now.getFullYear(), 0, 1).getTime()) / 86400000)
          )
        : 365;
    }

    const balance = totalIncome - totalExpense;
    const savingsRate =
      totalIncome > 0 ? Math.round((balance / totalIncome) * 1000) / 10 : null;

    return NextResponse.json({
      period,
      value,
      dailyBudgetCategoryIds,
      summary: {
        totalExpense,
        totalDailyExpense,
        totalIncome,
        balance,
        dailyAverageExpense: Math.round(totalExpense / elapsedDays),
        dailyAverageDailyExpense: Math.round(totalDailyExpense / elapsedDays),
        savingsRate,
        txCount: rows.length,
        expenseCount,
        dailyExpenseCount,
        incomeCount,
        maxExpense,
      },
      categoryBreakdown,
      expenseBreakdown,
      dailyExpenseBreakdown,
      incomeBreakdown,
      accountBreakdown,
      assetSummary,
      assetBreakdown,
      liabilityBreakdown,
      trend: Array.from(trendMap.values()).map((item) => ({
        label: item.label,
        expense: Number((item.expense / 100).toFixed(2)),
        dailyExpense: Number((item.dailyExpense / 100).toFixed(2)),
        income: Number((item.income / 100).toFixed(2)),
        balance: Number(((item.income - item.expense) / 100).toFixed(2)),
      })),
    });
  } catch (err) {
    console.error("GET /api/stats error:", err);
    return NextResponse.json({ error: "加载统计失败" }, { status: 500 });
  }
}
