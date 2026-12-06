import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
} from "drizzle-orm/pg-core";

export const DEFAULT_LEDGER_ID = "ldg_default";

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  username: text("username").notNull().unique(),
  displayName: text("display_name").notNull(),
  passwordHash: text("password_hash").notNull(),
  shortcutToken: text("shortcut_token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const ledgers = pgTable("ledgers", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  isShared: boolean("is_shared").notNull().default(false),
  inviteCode: text("invite_code").notNull().unique(),
  ownerId: text("owner_id").notNull(),
  billingCycleStartDay: integer("billing_cycle_start_day").notNull().default(10),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const ledgerMembers = pgTable("ledger_members", {
  id: text("id").primaryKey(),
  ledgerId: text("ledger_id")
    .notNull()
    .references(() => ledgers.id, { onDelete: "cascade" }),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  role: text("role").notNull().default("member"), // 'owner' | 'member'
  joinedAt: timestamp("joined_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  ledgerId: text("ledger_id").notNull().default(DEFAULT_LEDGER_ID),
  name: text("name").notNull(),
  type: text("type").notNull(), // 'wechat' | 'alipay' | 'bank' | 'cash' | 'credit' | 'other'
  balance: integer("balance").notNull().default(0), // stored in cents (分)
  icon: text("icon").notNull().default("wallet"),
  color: text("color").notNull().default("#0F766E"),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const categories = pgTable("categories", {
  id: text("id").primaryKey(),
  ledgerId: text("ledger_id").notNull().default(DEFAULT_LEDGER_ID),
  name: text("name").notNull(),
  type: text("type").notNull(), // 'expense' | 'income'
  icon: text("icon").notNull().default("tag"),
  color: text("color").notNull().default("#0F766E"),
  sortOrder: integer("sort_order").notNull().default(0),
  isSystem: boolean("is_system").notNull().default(false),
});

export const transactions = pgTable("transactions", {
  id: text("id").primaryKey(),
  ledgerId: text("ledger_id").notNull().default(DEFAULT_LEDGER_ID),
  createdByUserId: text("created_by_user_id"),
  type: text("type").notNull(), // 'expense' | 'income' | 'transfer'
  amount: integer("amount").notNull(), // positive integer in cents (分)
  categoryId: text("category_id").references(() => categories.id, {
    onDelete: "set null",
  }),
  accountId: text("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "cascade" }),
  toAccountId: text("to_account_id").references(() => accounts.id, {
    onDelete: "set null",
  }),
  note: text("note").notNull().default(""),
  occurredAt: timestamp("occurred_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const budgets = pgTable("budgets", {
  id: text("id").primaryKey(),
  ledgerId: text("ledger_id").notNull().default(DEFAULT_LEDGER_ID),
  month: text("month").notNull(), // 'YYYY-MM' or 'default'
  categoryId: text("category_id").references(() => categories.id, {
    onDelete: "cascade",
  }),
  amount: integer("amount").notNull(), // stored in cents (分)
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Ledger = typeof ledgers.$inferSelect;
export type NewLedger = typeof ledgers.$inferInsert;
export type LedgerMember = typeof ledgerMembers.$inferSelect;
export type Account = typeof accounts.$inferSelect;
export type NewAccount = typeof accounts.$inferInsert;
export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;
export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;
export type Budget = typeof budgets.$inferSelect;
export type NewBudget = typeof budgets.$inferInsert;
export type AppSetting = typeof appSettings.$inferSelect;
