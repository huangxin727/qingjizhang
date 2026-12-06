import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { accounts, categories } from "@/db/schema";
import { createTransactionWithBalance, parseCsvTransactions } from "@/lib/ledger-service";
import { getAuthContext, unauthorizedResponse } from "@/lib/request-context";

export async function POST(request: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx) return unauthorizedResponse();

  try {
    const body = await request.json();
    const format = body?.format === "json" ? "json" : "csv";
    const content = String(body?.content ?? "");

    if (!content.trim()) {
      return NextResponse.json({ error: "导入内容不能为空" }, { status: 400 });
    }

    const { db, ledgerId, userId } = ctx;
    const [allAccounts, allCategories] = await Promise.all([
      db.select().from(accounts).where(eq(accounts.ledgerId, ledgerId)),
      db.select().from(categories).where(eq(categories.ledgerId, ledgerId)),
    ]);

    const defaultAccount = allAccounts.find((a) => a.isDefault) ?? allAccounts[0];
    if (!defaultAccount) {
      return NextResponse.json({ error: "当前账本没有可用账户" }, { status: 400 });
    }

    const accByName = new Map(allAccounts.map((a) => [a.name, a]));
    const accById = new Map(allAccounts.map((a) => [a.id, a]));
    const catByName = new Map(allCategories.map((c) => [`${c.type}:${c.name}`, c]));
    const catById = new Map(allCategories.map((c) => [c.id, c]));

    let imported = 0;
    let skipped = 0;

    if (format === "json") {
      const parsed = JSON.parse(content);
      const txList = Array.isArray(parsed) ? parsed : parsed?.transactions;
      if (!Array.isArray(txList)) {
        return NextResponse.json(
          { error: "JSON 格式不正确，未找到 transactions 数组" },
          { status: 400 }
        );
      }
      for (const item of txList) {
        const type = item.type === "income" || item.type === "transfer" ? item.type : "expense";
        const amount = Number(item.amount);
        if (!Number.isFinite(amount) || amount <= 0) {
          skipped++;
          continue;
        }
        const account =
          accById.get(item.accountId) ?? accByName.get(item.accountName) ?? defaultAccount;
        const toAccount = item.toAccountId
          ? accById.get(item.toAccountId)
          : item.toAccountName
          ? accByName.get(item.toAccountName)
          : undefined;
        if (type === "transfer" && toAccount && toAccount.id === account.id) {
          skipped++;
          continue;
        }
        const cat =
          (item.categoryId ? catById.get(item.categoryId) : undefined) ??
          (item.categoryName ? catByName.get(`${type}:${item.categoryName}`) : undefined);

        await createTransactionWithBalance(
          {
            ledgerId,
            createdByUserId: userId,
            type,
            amount: Math.round(amount),
            categoryId: type === "transfer" ? null : (cat?.id ?? null),
            accountId: account.id,
            toAccountId: type === "transfer" ? (toAccount?.id ?? null) : null,
            note: String(item.note ?? ""),
            occurredAt: item.occurredAt ? new Date(item.occurredAt) : new Date(),
          },
          db
        );
        imported++;
      }
    } else {
      const rows = parseCsvTransactions(content);
      for (const row of rows) {
        const account = accByName.get(row.accountName) ?? defaultAccount;
        const toAccount = row.toAccountName ? accByName.get(row.toAccountName) : undefined;
        if (row.type === "transfer" && toAccount && toAccount.id === account.id) {
          skipped++;
          continue;
        }
        const cat =
          catByName.get(`${row.type}:${row.categoryName}`) ??
          allCategories.find((c) => c.type === row.type && c.name === row.categoryName);

        await createTransactionWithBalance(
          {
            ledgerId,
            createdByUserId: userId,
            type: row.type,
            amount: row.amountCents,
            categoryId: row.type === "transfer" ? null : (cat?.id ?? null),
            accountId: account.id,
            toAccountId: row.type === "transfer" ? (toAccount?.id ?? null) : null,
            note: row.note,
            occurredAt: row.occurredAt,
          },
          db
        );
        imported++;
      }
    }

    return NextResponse.json({ ok: true, imported, skipped });
  } catch (err) {
    console.error("POST /api/import error:", err);
    return NextResponse.json({ error: "导入解析失败，请检查文件格式" }, { status: 400 });
  }
}
