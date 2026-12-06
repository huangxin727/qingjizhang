import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import { accounts, budgets, categories, transactions } from "@/db/schema";
import { getMonthRange } from "@/lib/format";
import { serializeTransactionsToCsv } from "@/lib/ledger-service";
import { getAuthContext, unauthorizedResponse } from "@/lib/request-context";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const { db, ledgerId } = ctx;
    const { searchParams } = request.nextUrl;
    const format = searchParams.get("format") === "json" ? "json" : "csv";
    const month = searchParams.get("month");

    const conditions = [eq(transactions.ledgerId, ledgerId)];
    if (month && /^\d{4}-\d{2}$/.test(month)) {
      const { start, end } = getMonthRange(month);
      conditions.push(gte(transactions.occurredAt, start));
      conditions.push(lt(transactions.occurredAt, end));
    }

    const [txRows, accRows, catRows, budgetRows] = await Promise.all([
      db
        .select()
        .from(transactions)
        .where(and(...conditions))
        .orderBy(desc(transactions.occurredAt)),
      db.select().from(accounts).where(eq(accounts.ledgerId, ledgerId)),
      db.select().from(categories).where(eq(categories.ledgerId, ledgerId)),
      db.select().from(budgets).where(eq(budgets.ledgerId, ledgerId)),
    ]);

    const suffix = month || new Date().toISOString().slice(0, 10);

    if (format === "json") {
      const payload = {
        exportedAt: new Date().toISOString(),
        version: 2,
        ledgerName: ctx.ledger.name,
        accounts: accRows,
        categories: catRows,
        budgets: budgetRows,
        transactions: txRows,
      };
      return new NextResponse(JSON.stringify(payload, null, 2), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="jizhang-backup-${suffix}.json"`,
        },
      });
    }

    const accMap = new Map(accRows.map((a) => [a.id, a.name]));
    const catMap = new Map(catRows.map((c) => [c.id, c.name]));

    const csv = serializeTransactionsToCsv(
      txRows.map((r) => ({
        occurredAt: r.occurredAt,
        type: r.type,
        amount: r.amount,
        categoryName: r.categoryId ? (catMap.get(r.categoryId) ?? "") : "",
        accountName: accMap.get(r.accountId) ?? "",
        toAccountName: r.toAccountId ? (accMap.get(r.toAccountId) ?? "") : "",
        note: r.note,
      }))
    );

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="jizhang-${suffix}.csv"`,
      },
    });
  } catch (err) {
    console.error("GET /api/export error:", err);
    return NextResponse.json({ error: "导出失败" }, { status: 500 });
  }
}
