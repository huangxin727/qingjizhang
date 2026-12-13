import { describe, it, expect, beforeAll } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, resetDbSingletonForTest } from "@/db";
import { accounts, budgets } from "@/db/schema";
import {
  evaluateAmountExpression,
  getCycleKeyForDate,
  getCycleRange,
  yuanToCents,
} from "@/lib/format";
import { createSessionToken, parseSessionToken } from "@/lib/auth";
import { hashPassword, verifyPassword } from "@/lib/password";
import {
  computeAccountsSummary,
  createTransactionWithBalance,
  deleteTransactionWithBalance,
  EXTERNAL_TRANSFER_CATEGORY_ID,
  getDailyBudgetCategoryIds,
  getMonthlyBudgetSummary,
  isExternalTransfer,
  isOutflowTransaction,
  isTransactionInDailyBudget,
  parseCsvTransactions,
  serializeTransactionsToCsv,
  setDailyBudgetCategoryIds,
  updateTransactionWithBalance,
} from "@/lib/ledger-service";

describe("Ledger Core Logic & Balance Integrity", () => {
  beforeAll(() => {
    process.env.DATABASE_URL = "";
    process.env.PGLITE_DATA_DIR = "memory://";
    resetDbSingletonForTest();
  });

  it("evaluates keypad arithmetic expressions accurately", () => {
    expect(evaluateAmountExpression("25+12.5")).toBe(37.5);
    expect(evaluateAmountExpression("100-35.2+10.2")).toBe(75);
    expect(yuanToCents("19.99")).toBe(1999);
  });

  it("maintains exact account balances across create, update, transfer, and delete", async () => {
    const db = await getDb();

    // 1. Income +5000.00 to bank
    const inc = await createTransactionWithBalance(
      {
        type: "income",
        amount: 500000,
        categoryId: "cat_salary",
        accountId: "acc_bank",
        note: "发工资",
      },
      db
    );
    let [bank] = await db.select().from(accounts).where(eq(accounts.id, "acc_bank"));
    expect(bank.balance).toBe(500000);

    // 2. Transfer 1000.00 from bank -> wechat
    const tr = await createTransactionWithBalance(
      {
        type: "transfer",
        amount: 100000,
        accountId: "acc_bank",
        toAccountId: "acc_wechat",
        note: "转入零钱",
      },
      db
    );
    [bank] = await db.select().from(accounts).where(eq(accounts.id, "acc_bank"));
    let [wechat] = await db.select().from(accounts).where(eq(accounts.id, "acc_wechat"));
    expect(bank.balance).toBe(400000);
    expect(wechat.balance).toBe(100000);

    // 3. Expense 35.50 from wechat
    const exp = await createTransactionWithBalance(
      {
        type: "expense",
        amount: 3550,
        categoryId: "cat_food",
        accountId: "acc_wechat",
        note: "午饭",
      },
      db
    );
    [wechat] = await db.select().from(accounts).where(eq(accounts.id, "acc_wechat"));
    expect(wechat.balance).toBe(96450);

    // 4. Update expense from 35.50 -> 50.00
    await updateTransactionWithBalance(exp.transaction.id, { amount: 5000 }, db);
    [wechat] = await db.select().from(accounts).where(eq(accounts.id, "acc_wechat"));
    expect(wechat.balance).toBe(95000);

    // 5. Delete transfer -> reverses both accounts
    await deleteTransactionWithBalance(tr.transaction.id, db);
    [bank] = await db.select().from(accounts).where(eq(accounts.id, "acc_bank"));
    [wechat] = await db.select().from(accounts).where(eq(accounts.id, "acc_wechat"));
    expect(bank.balance).toBe(500000);
    expect(wechat.balance).toBe(-5000);

    // Clean up remaining test transactions
    await deleteTransactionWithBalance(exp.transaction.id, db);
    await deleteTransactionWithBalance(inc.transaction.id, db);

    // 6. Transfer to another person (toAccountId = null) -> deducts only source account
    const extTr = await createTransactionWithBalance(
      {
        type: "transfer",
        amount: 20000,
        accountId: "acc_alipay",
        toAccountId: null,
        note: "转给 家人",
      },
      db
    );
    let [alipay] = await db.select().from(accounts).where(eq(accounts.id, "acc_alipay"));
    expect(alipay.balance).toBe(-20000);
    await deleteTransactionWithBalance(extTr.transaction.id, db);
    [alipay] = await db.select().from(accounts).where(eq(accounts.id, "acc_alipay"));
    expect(alipay.balance).toBe(0);
  });

  it("computes payday billing cycles accurately across month and year boundaries", () => {
    // Payday = 10th: Dec 6 belongs to 2026-11 cycle (11.10 – 12.09)
    expect(getCycleKeyForDate(new Date(2026, 11, 6, 12, 0, 0), 10)).toBe("2026-11");
    // On payday itself (Dec 10), switches to 2026-12 cycle (12.10 – 01.09)
    expect(getCycleKeyForDate(new Date(2026, 11, 10, 0, 0, 0), 10)).toBe("2026-12");
    // Cross-year boundary: Jan 5, 2026 belongs to 2025-12 cycle
    expect(getCycleKeyForDate(new Date(2026, 0, 5, 10, 0, 0), 10)).toBe("2025-12");
    // Natural month (startDay = 1)
    expect(getCycleKeyForDate(new Date(2026, 11, 6, 12, 0, 0), 1)).toBe("2026-12");

    const range = getCycleRange("2026-11", 10);
    expect(range.start.getFullYear()).toBe(2026);
    expect(range.start.getMonth()).toBe(10); // Nov (0-indexed)
    expect(range.start.getDate()).toBe(10);
    expect(range.end.getFullYear()).toBe(2026);
    expect(range.end.getMonth()).toBe(11); // Dec (exclusive)
    expect(range.end.getDate()).toBe(10);
    expect(range.daysInCycle).toBe(30);
    expect(range.label).toBe("11.10 – 12.09");

    const naturalRange = getCycleRange("2026-12", 1);
    expect(naturalRange.label).toBe("2026年12月");
    expect(naturalRange.daysInCycle).toBe(31);
  });

  it("computes assets/liabilities and external-transfer outflow accurately", () => {
    // Bank +7000, uncalibrated WeChat -30, Credit 0 -> totalAssets 6970, totalLiabilities 0, netWorth 6970
    const s1 = computeAccountsSummary([
      { type: "bank", balance: 700000 },
      { type: "wechat", balance: -3000 },
      { type: "credit", balance: 0 },
    ]);
    expect(s1.totalAssets).toBe(697000);
    expect(s1.totalLiabilities).toBe(0);
    expect(s1.netWorth).toBe(697000);

    // With credit card debt -500 -> totalAssets 6970, totalLiabilities 500, netWorth 6470
    const s2 = computeAccountsSummary([
      { type: "bank", balance: 700000 },
      { type: "wechat", balance: -3000 },
      { type: "credit", balance: -50000 },
    ]);
    expect(s2.totalAssets).toBe(697000);
    expect(s2.totalLiabilities).toBe(50000);
    expect(s2.netWorth).toBe(647000);

    // External transfer counts as outflow; internal transfer does not
    expect(isExternalTransfer({ type: "transfer", toAccountId: null })).toBe(true);
    expect(isExternalTransfer({ type: "transfer", toAccountId: "acc_wechat" })).toBe(false);
    expect(isOutflowTransaction({ type: "transfer", toAccountId: null })).toBe(true);
    expect(isOutflowTransaction({ type: "transfer", toAccountId: "acc_wechat" })).toBe(false);
    expect(isOutflowTransaction({ type: "expense", toAccountId: null })).toBe(true);
    expect(isOutflowTransaction({ type: "income", toAccountId: null })).toBe(false);
  });

  it("hashes passwords and signs multi-user session tokens securely", async () => {
    const hash = hashPassword("mySecret123");
    expect(hash.startsWith("scrypt:")).toBe(true);
    expect(verifyPassword("mySecret123", hash)).toBe(true);
    expect(verifyPassword("wrongPassword", hash)).toBe(false);

    const token = await createSessionToken("usr_alice", "ldg_shared_1");
    const parsed = await parseSessionToken(token);
    expect(parsed?.uid).toBe("usr_alice");
    expect(parsed?.lid).toBe("ldg_shared_1");

    // Tampered token must fail verification
    expect(await parseSessionToken(`${token}x`)).toBeNull();
  });

  it("triggers budget alerts when spending exceeds 80% and 100%", async () => {
    const db = await getDb();
    const cycleKey = getCycleKeyForDate(new Date(), 10);

    await db.insert(budgets).values({
      id: "bdg_test_total",
      month: "default",
      categoryId: null,
      amount: 10000, // ¥100.00
    });

    const first = await createTransactionWithBalance(
      {
        type: "expense",
        amount: 8500, // ¥85.00 -> 85% warning
        categoryId: "cat_food",
        accountId: "acc_wechat",
        note: "聚餐",
      },
      db
    );
    expect(first.alerts.length).toBe(1);
    expect(first.alerts[0].status).toBe("warning");

    const second = await createTransactionWithBalance(
      {
        type: "expense",
        amount: 2500, // total ¥110.00 -> 110% exceeded
        categoryId: "cat_food",
        accountId: "acc_wechat",
        note: "夜宵",
      },
      db
    );
    expect(second.alerts[0].status).toBe("exceeded");

    const summary = await getMonthlyBudgetSummary(db, cycleKey, 10);
    expect(summary.total.spent).toBe(11000);
    expect(summary.total.status).toBe("exceeded");
  });

  it("round-trips CSV export and import with UTF-8 BOM", () => {
    const csv = serializeTransactionsToCsv([
      {
        occurredAt: new Date("2026-12-05T12:30:00"),
        type: "expense",
        amount: 4250,
        categoryName: "餐饮",
        accountName: "微信零钱",
        toAccountName: "",
        note: "拉面,加蛋",
      },
    ]);
    expect(csv.startsWith("\uFEFF")).toBe(true);

    const parsed = parseCsvTransactions(csv);
    expect(parsed.length).toBe(1);
    expect(parsed[0].type).toBe("expense");
    expect(parsed[0].amountCents).toBe(4250);
    expect(parsed[0].categoryName).toBe("餐饮");
    expect(parsed[0].note).toBe("拉面,加蛋");
  });

  it("filters daily budget stats and monthly total budget by configured categories", async () => {
    const db = await getDb();
    const cycleKey = getCycleKeyForDate(new Date(), 10);

    // Default (null): all expense categories included, external transfers excluded
    expect(await getDailyBudgetCategoryIds(db, "ldg_default")).toBeNull();
    expect(isTransactionInDailyBudget({ type: "expense", categoryId: "cat_food" }, null)).toBe(true);
    expect(isTransactionInDailyBudget({ type: "transfer", toAccountId: null }, null)).toBe(false);
    expect(isTransactionInDailyBudget({ type: "transfer", toAccountId: "acc_bank" }, null)).toBe(false);

    // Custom subset: only cat_transport + external transfer
    const saved = await setDailyBudgetCategoryIds(db, "ldg_default", [
      "cat_transport",
      EXTERNAL_TRANSFER_CATEGORY_ID,
    ]);
    expect(saved).toEqual(["cat_transport", EXTERNAL_TRANSFER_CATEGORY_ID]);
    expect(await getDailyBudgetCategoryIds(db, "ldg_default")).toEqual([
      "cat_transport",
      EXTERNAL_TRANSFER_CATEGORY_ID,
    ]);

    expect(isTransactionInDailyBudget({ type: "expense", categoryId: "cat_food" }, saved)).toBe(false);
    expect(isTransactionInDailyBudget({ type: "expense", categoryId: "cat_transport" }, saved)).toBe(true);
    expect(isTransactionInDailyBudget({ type: "transfer", toAccountId: null }, saved)).toBe(true);
    expect(isTransactionInDailyBudget({ type: "transfer", toAccountId: "acc_bank" }, saved)).toBe(false);

    // Earlier test added ¥110.00 in cat_food; with only cat_transport + external_transfer selected,
    // total monthly budget spent should now exclude cat_food (0)
    const filteredSummary = await getMonthlyBudgetSummary(db, cycleKey, 10, "ldg_default");
    expect(filteredSummary.total.spent).toBe(0);

    // Reset back to default (null)
    await setDailyBudgetCategoryIds(db, "ldg_default", null);
    expect(await getDailyBudgetCategoryIds(db, "ldg_default")).toBeNull();
    const restoredSummary = await getMonthlyBudgetSummary(db, cycleKey, 10, "ldg_default");
    expect(restoredSummary.total.spent).toBe(11000);
  });
});
