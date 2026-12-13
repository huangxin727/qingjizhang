import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/db";
import {
  accounts,
  appSettings,
  budgets,
  categories,
  DEFAULT_LEDGER_ID,
  ledgers,
  transactions,
  type Transaction,
} from "@/db/schema";
import {
  generateId,
  getCycleKeyForDate,
  getCycleRange,
  clampCycleStartDay,
  centsToYuan,
  yuanToCents,
} from "./format";

export async function getBillingCycleStartDay(
  db: AppDatabase,
  ledgerId: string = DEFAULT_LEDGER_ID
): Promise<number> {
  try {
    const ledgerRows = await db
      .select({ billingCycleStartDay: ledgers.billingCycleStartDay })
      .from(ledgers)
      .where(eq(ledgers.id, ledgerId))
      .limit(1);
    if (ledgerRows[0]?.billingCycleStartDay) {
      return clampCycleStartDay(ledgerRows[0].billingCycleStartDay);
    }
    const rows = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, "billing_cycle_start_day"))
      .limit(1);
    if (rows[0]?.value) {
      return clampCycleStartDay(Number(rows[0].value));
    }
  } catch {
    // fallback if table doesn't exist yet
  }
  return 10;
}

export type TxType = "expense" | "income" | "transfer";

export interface BudgetAlert {
  scope: "total" | "category";
  categoryName?: string;
  limit: number;
  spent: number;
  percent: number;
  status: "warning" | "exceeded";
}

export interface CreateTransactionInput {
  ledgerId?: string;
  createdByUserId?: string | null;
  type: TxType;
  amount: number; // positive integer in cents
  categoryId?: string | null;
  accountId: string;
  toAccountId?: string | null;
  note?: string;
  occurredAt?: Date;
}

export const EXTERNAL_TRANSFER_CATEGORY_ID = "__external_transfer__";

function dailyBudgetCategoriesKey(ledgerId: string): string {
  return `daily_budget_categories:${ledgerId}`;
}

/**
 * Returns the configured category IDs included in Daily Budget statistics for a ledger.
 * Returns `null` when unset (default: all `type === "expense"` categories, excluding external transfers).
 */
export async function getDailyBudgetCategoryIds(
  db: AppDatabase,
  ledgerId: string = DEFAULT_LEDGER_ID
): Promise<string[] | null> {
  try {
    const rows = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, dailyBudgetCategoriesKey(ledgerId)))
      .limit(1);
    const raw = rows[0]?.value;
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((id): id is string => typeof id === "string" && id.length > 0);
    }
  } catch {
    // fallback to default
  }
  return null;
}

export async function setDailyBudgetCategoryIds(
  db: AppDatabase,
  ledgerId: string,
  categoryIds: string[] | null
): Promise<string[] | null> {
  const key = dailyBudgetCategoriesKey(ledgerId);
  if (categoryIds === null) {
    await db.delete(appSettings).where(eq(appSettings.key, key));
    return null;
  }
  const unique = Array.from(
    new Set(categoryIds.filter((id): id is string => typeof id === "string" && id.trim().length > 0))
  );
  const serialized = JSON.stringify(unique);
  const existing = await db
    .select({ key: appSettings.key })
    .from(appSettings)
    .where(eq(appSettings.key, key))
    .limit(1);
  if (existing[0]) {
    await db
      .update(appSettings)
      .set({ value: serialized, updatedAt: new Date() })
      .where(eq(appSettings.key, key));
  } else {
    await db.insert(appSettings).values({
      key,
      value: serialized,
      updatedAt: new Date(),
    });
  }
  return unique;
}

export function isTransactionInDailyBudget(
  tx: { type: string; categoryId?: string | null; toAccountId?: string | null },
  dailyBudgetCategoryIds: string[] | null
): boolean {
  if (tx.type === "income") return false;
  if (tx.type === "transfer" && tx.toAccountId) return false;
  if (dailyBudgetCategoryIds === null) {
    return tx.type === "expense";
  }
  if (isExternalTransfer(tx)) {
    return dailyBudgetCategoryIds.includes(EXTERNAL_TRANSFER_CATEGORY_ID);
  }
  if (tx.type === "expense") {
    return dailyBudgetCategoryIds.includes(tx.categoryId ?? "__uncategorized__");
  }
  return false;
}

export function isExternalTransfer(tx: { type: string; toAccountId?: string | null }): boolean {
  return tx.type === "transfer" && !tx.toAccountId;
}

export function isOutflowTransaction(tx: { type: string; toAccountId?: string | null }): boolean {
  return tx.type === "expense" || isExternalTransfer(tx);
}

/**
 * Compute asset/liability/net-worth totals consistently across the entire app.
 * - Credit accounts (`type === "credit"`): negative balance is liability; positive (overpayment) is asset.
 * - Cash/wallet/bank accounts: always summed into `totalAssets` (even if uncalibrated/negative)
 *   so an uncalibrated wallet balance never falsely shows up as debt.
 */
export function computeAccountsSummary(
  list: Array<{ type: string; balance: number }>
): { totalAssets: number; totalLiabilities: number; netWorth: number } {
  let totalAssets = 0;
  let totalLiabilities = 0;

  for (const acc of list) {
    if (acc.type === "credit") {
      if (acc.balance < 0) {
        totalLiabilities += Math.abs(acc.balance);
      } else {
        totalAssets += acc.balance;
      }
    } else {
      totalAssets += acc.balance;
    }
  }

  return {
    totalAssets,
    totalLiabilities,
    netWorth: totalAssets - totalLiabilities,
  };
}

async function adjustAccountBalance(
  db: AppDatabase,
  accountId: string,
  deltaCents: number
) {
  if (deltaCents === 0) return;
  await db
    .update(accounts)
    .set({ balance: sql`${accounts.balance} + ${deltaCents}` })
    .where(eq(accounts.id, accountId));
}

async function applyBalanceEffect(
  db: AppDatabase,
  tx: {
    type: string;
    amount: number;
    accountId: string;
    toAccountId?: string | null;
  },
  direction: 1 | -1
) {
  const amt = tx.amount * direction;
  if (tx.type === "expense") {
    await adjustAccountBalance(db, tx.accountId, -amt);
  } else if (tx.type === "income") {
    await adjustAccountBalance(db, tx.accountId, amt);
  } else if (tx.type === "transfer") {
    await adjustAccountBalance(db, tx.accountId, -amt);
    if (tx.toAccountId) {
      await adjustAccountBalance(db, tx.toAccountId, amt);
    }
  }
}

export async function getMonthlyBudgetSummary(
  db: AppDatabase,
  monthStr: string,
  startDayOverride?: number,
  ledgerId: string = DEFAULT_LEDGER_ID
) {
  const startDay =
    startDayOverride !== undefined
      ? clampCycleStartDay(startDayOverride)
      : await getBillingCycleStartDay(db, ledgerId);
  const { start, end, daysInCycle } = getCycleRange(monthStr, startDay);

  // Fetch budgets, period expenses, external transfers, categories, and daily budget scope in parallel
  const [allBudgets, monthExpenses, externalTransferRows, allCats, dailyBudgetCategoryIds] =
    await Promise.all([
      db
        .select()
        .from(budgets)
        .where(
          and(eq(budgets.ledgerId, ledgerId), sql`${budgets.month} IN (${monthStr}, 'default')`)
        ),
      db
        .select({
          categoryId: transactions.categoryId,
          total: sql<number>`COALESCE(SUM(${transactions.amount}), 0)::int`,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.ledgerId, ledgerId),
            eq(transactions.type, "expense"),
            gte(transactions.occurredAt, start),
            lt(transactions.occurredAt, end)
          )
        )
        .groupBy(transactions.categoryId),
      db
        .select({
          total: sql<number>`COALESCE(SUM(${transactions.amount}), 0)::int`,
        })
        .from(transactions)
        .where(
          and(
            eq(transactions.ledgerId, ledgerId),
            eq(transactions.type, "transfer"),
            sql`${transactions.toAccountId} IS NULL`,
            gte(transactions.occurredAt, start),
            lt(transactions.occurredAt, end)
          )
        ),
      db.select().from(categories).where(eq(categories.ledgerId, ledgerId)),
      getDailyBudgetCategoryIds(db, ledgerId),
    ]);

  // Resolve effective budgets: month-specific overrides 'default'
  const effectiveMap = new Map<string, { id: string; categoryId: string | null; amount: number; month: string }>();
  for (const b of allBudgets) {
    const key = b.categoryId ?? "__TOTAL__";
    const existing = effectiveMap.get(key);
    if (!existing || b.month === monthStr) {
      effectiveMap.set(key, {
        id: b.id,
        categoryId: b.categoryId,
        amount: b.amount,
        month: b.month,
      });
    }
  }

  let totalSpent = 0;
  const spentByCategory = new Map<string, number>();
  for (const row of monthExpenses) {
    const val = Number(row.total) || 0;
    if (row.categoryId) {
      spentByCategory.set(row.categoryId, val);
    }
    if (
      dailyBudgetCategoryIds === null ||
      dailyBudgetCategoryIds.includes(row.categoryId ?? "__uncategorized__")
    ) {
      totalSpent += val;
    }
  }
  if (
    dailyBudgetCategoryIds !== null &&
    dailyBudgetCategoryIds.includes(EXTERNAL_TRANSFER_CATEGORY_ID)
  ) {
    totalSpent += Number(externalTransferRows[0]?.total) || 0;
  }

  const catMap = new Map(allCats.map((c) => [c.id, c]));

  const totalBudgetEntry = effectiveMap.get("__TOTAL__");
  const totalLimit = totalBudgetEntry?.amount ?? 0;

  const now = new Date();
  const isCurrentCycle = getCycleKeyForDate(now, startDay) === monthStr;
  const remainingDays = isCurrentCycle
    ? Math.max(1, Math.ceil((end.getTime() - now.getTime()) / 86400000))
    : daysInCycle;

  const totalRemaining = totalLimit > 0 ? totalLimit - totalSpent : 0;
  const totalPercent = totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 100) : 0;
  const dailyAvailable = totalLimit > 0 ? Math.max(0, Math.floor(totalRemaining / remainingDays)) : 0;

  const categoryBudgets = Array.from(effectiveMap.values())
    .filter((b) => b.categoryId !== null)
    .map((b) => {
      const spent = spentByCategory.get(b.categoryId!) ?? 0;
      const percent = b.amount > 0 ? Math.round((spent / b.amount) * 100) : 0;
      const cat = catMap.get(b.categoryId!);
      return {
        id: b.id,
        categoryId: b.categoryId!,
        categoryName: cat?.name ?? "未分类",
        categoryIcon: cat?.icon ?? "tag",
        categoryColor: cat?.color ?? "#64748B",
        limit: b.amount,
        spent,
        remaining: b.amount - spent,
        percent,
        status: percent > 100 ? "exceeded" : percent >= 80 ? "warning" : "safe",
      };
    })
    .sort((a, b) => b.percent - a.percent);

  return {
    month: monthStr,
    total: {
      limit: totalLimit,
      spent: totalSpent,
      remaining: totalRemaining,
      percent: totalPercent,
      dailyAvailable,
      remainingDays,
      status:
        totalLimit <= 0
          ? "unset"
          : totalPercent > 100
          ? "exceeded"
          : totalPercent >= 80
          ? "warning"
          : "safe",
    },
    categories: categoryBudgets,
  };
}

export async function createTransactionWithBalance(
  input: CreateTransactionInput,
  dbOverride?: AppDatabase
): Promise<{ transaction: Transaction; alerts: BudgetAlert[] }> {
  const db = dbOverride ?? (await getDb());

  if (input.amount <= 0) {
    throw new Error("金额必须大于 0");
  }
  if (input.type === "transfer") {
    if (input.toAccountId && input.toAccountId === input.accountId) {
      throw new Error("转出和转入账户不能相同");
    }
  }

  const id = generateId("tx");
  const occurredAt = input.occurredAt ?? new Date();
  const ledgerId = input.ledgerId ?? DEFAULT_LEDGER_ID;

  const [created] = await db
    .insert(transactions)
    .values({
      id,
      ledgerId,
      createdByUserId: input.createdByUserId ?? null,
      type: input.type,
      amount: Math.round(input.amount),
      categoryId: input.type === "transfer" ? null : (input.categoryId ?? null),
      accountId: input.accountId,
      toAccountId: input.type === "transfer" ? (input.toAccountId ?? null) : null,
      note: (input.note ?? "").trim(),
      occurredAt,
    })
    .returning();

  await applyBalanceEffect(db, created, 1);

  const alerts: BudgetAlert[] = [];
  if (created.type === "expense") {
    const startDay = await getBillingCycleStartDay(db, ledgerId);
    const cycleKey = getCycleKeyForDate(new Date(created.occurredAt), startDay);
    const summary = await getMonthlyBudgetSummary(db, cycleKey, startDay, ledgerId);

    if (summary.total.status === "warning" || summary.total.status === "exceeded") {
      alerts.push({
        scope: "total",
        limit: summary.total.limit,
        spent: summary.total.spent,
        percent: summary.total.percent,
        status: summary.total.status,
      });
    }

    if (created.categoryId) {
      const catBudget = summary.categories.find((c) => c.categoryId === created.categoryId);
      if (catBudget && (catBudget.status === "warning" || catBudget.status === "exceeded")) {
        alerts.push({
          scope: "category",
          categoryName: catBudget.categoryName,
          limit: catBudget.limit,
          spent: catBudget.spent,
          percent: catBudget.percent,
          status: catBudget.status,
        });
      }
    }
  }

  return { transaction: created, alerts };
}

export async function updateTransactionWithBalance(
  id: string,
  input: Partial<CreateTransactionInput>,
  dbOverride?: AppDatabase,
  ledgerId?: string
): Promise<Transaction> {
  const db = dbOverride ?? (await getDb());
  const [existing] = await db
    .select()
    .from(transactions)
    .where(
      ledgerId
        ? and(eq(transactions.id, id), eq(transactions.ledgerId, ledgerId))
        : eq(transactions.id, id)
    )
    .limit(1);

  if (!existing) {
    throw new Error("记录不存在");
  }

  // Reverse old balance effect
  await applyBalanceEffect(db, existing, -1);

  const nextType = input.type ?? (existing.type as TxType);
  const nextAmount = input.amount !== undefined ? Math.round(input.amount) : existing.amount;
  const nextAccountId = input.accountId ?? existing.accountId;
  const nextToAccountId =
    nextType === "transfer"
      ? (input.toAccountId !== undefined ? input.toAccountId : existing.toAccountId)
      : null;
  const nextCategoryId =
    nextType === "transfer"
      ? null
      : (input.categoryId !== undefined ? input.categoryId : existing.categoryId);

  if (nextAmount <= 0) {
    await applyBalanceEffect(db, existing, 1);
    throw new Error("金额必须大于 0");
  }
  if (nextType === "transfer" && nextToAccountId && nextToAccountId === nextAccountId) {
    await applyBalanceEffect(db, existing, 1);
    throw new Error("转出和转入账户不能相同");
  }

  const [updated] = await db
    .update(transactions)
    .set({
      type: nextType,
      amount: nextAmount,
      categoryId: nextCategoryId,
      accountId: nextAccountId,
      toAccountId: nextToAccountId,
      note: input.note !== undefined ? input.note.trim() : existing.note,
      occurredAt: input.occurredAt ?? existing.occurredAt,
    })
    .where(eq(transactions.id, id))
    .returning();

  // Apply new balance effect
  await applyBalanceEffect(db, updated, 1);
  return updated;
}

export async function deleteTransactionWithBalance(
  id: string,
  dbOverride?: AppDatabase,
  ledgerId?: string
): Promise<boolean> {
  const db = dbOverride ?? (await getDb());
  const [existing] = await db
    .select()
    .from(transactions)
    .where(
      ledgerId
        ? and(eq(transactions.id, id), eq(transactions.ledgerId, ledgerId))
        : eq(transactions.id, id)
    )
    .limit(1);

  if (!existing) return false;

  await applyBalanceEffect(db, existing, -1);
  await db.delete(transactions).where(eq(transactions.id, id));
  return true;
}

// --- CSV Serialization & Parsing (UTF-8 BOM for Excel) ---

function escapeCsvCell(value: string): string {
  if (/[",\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export interface EnrichedTxForCsv {
  occurredAt: Date | string;
  type: string;
  amount: number; // cents
  categoryName: string;
  accountName: string;
  toAccountName: string;
  note: string;
}

const TYPE_LABEL_MAP: Record<string, string> = {
  expense: "支出",
  income: "收入",
  transfer: "转账",
};

const LABEL_TYPE_MAP: Record<string, TxType> = {
  支出: "expense",
  expense: "expense",
  收入: "income",
  income: "income",
  转账: "transfer",
  transfer: "transfer",
};

export function serializeTransactionsToCsv(rows: EnrichedTxForCsv[]): string {
  const headers = ["日期时间", "类型", "金额(元)", "分类", "账户", "转入账户", "备注"];
  const lines = [headers.map(escapeCsvCell).join(",")];

  for (const r of rows) {
    const dt = new Date(r.occurredAt);
    const pad = (n: number) => String(n).padStart(2, "0");
    const formattedDate = `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
    const cells = [
      formattedDate,
      TYPE_LABEL_MAP[r.type] ?? r.type,
      centsToYuan(r.amount),
      r.categoryName || "",
      r.accountName || "",
      r.toAccountName || "",
      r.note || "",
    ];
    lines.push(cells.map(escapeCsvCell).join(","));
  }

  return "\uFEFF" + lines.join("\r\n");
}

export interface ParsedCsvRow {
  occurredAt: Date;
  type: TxType;
  amountCents: number;
  categoryName: string;
  accountName: string;
  toAccountName: string;
  note: string;
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ",") {
        result.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
  }
  result.push(current.trim());
  return result;
}

export function parseCsvTransactions(csvText: string): ParsedCsvRow[] {
  const cleaned = csvText.replace(/^\uFEFF/, "").trim();
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length <= 1) return [];

  const rows: ParsedCsvRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    if (cols.length < 3) continue;
    const [dateStr, typeRaw, amountStr, categoryName = "", accountName = "", toAccountName = "", note = ""] = cols;
    const type = LABEL_TYPE_MAP[typeRaw.toLowerCase()] ?? LABEL_TYPE_MAP[typeRaw] ?? "expense";
    const amountCents = Math.abs(yuanToCents(amountStr));
    if (amountCents <= 0) continue;

    const parsedDate = new Date(dateStr.replace(/-/g, "/"));
    const occurredAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

    rows.push({
      occurredAt,
      type,
      amountCents,
      categoryName,
      accountName,
      toAccountName,
      note,
    });
  }
  return rows;
}
