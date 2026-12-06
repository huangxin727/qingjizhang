import { DEFAULT_LEDGER_ID, type NewAccount, type NewCategory } from "./schema";

export const DEFAULT_ACCOUNTS: NewAccount[] = [
  {
    id: "acc_wechat",
    ledgerId: DEFAULT_LEDGER_ID,
    name: "微信零钱",
    type: "wechat",
    balance: 0,
    icon: "message-circle",
    color: "#07C160",
    isDefault: true,
  },
  {
    id: "acc_alipay",
    ledgerId: DEFAULT_LEDGER_ID,
    name: "支付宝",
    type: "alipay",
    balance: 0,
    icon: "smartphone",
    color: "#1677FF",
    isDefault: false,
  },
  {
    id: "acc_bank",
    ledgerId: DEFAULT_LEDGER_ID,
    name: "银行卡",
    type: "bank",
    balance: 0,
    icon: "landmark",
    color: "#E11D48",
    isDefault: false,
  },
  {
    id: "acc_cash",
    ledgerId: DEFAULT_LEDGER_ID,
    name: "现金",
    type: "cash",
    balance: 0,
    icon: "banknote",
    color: "#D97706",
    isDefault: false,
  },
  {
    id: "acc_credit",
    ledgerId: DEFAULT_LEDGER_ID,
    name: "信用卡",
    type: "credit",
    balance: 0,
    icon: "credit-card",
    color: "#7C3AED",
    isDefault: false,
  },
];

export const DEFAULT_CATEGORIES: NewCategory[] = [
  // Expense categories
  { id: "cat_food", ledgerId: DEFAULT_LEDGER_ID, name: "餐饮", type: "expense", icon: "utensils", color: "#F97316", sortOrder: 1, isSystem: true },
  { id: "cat_transport", ledgerId: DEFAULT_LEDGER_ID, name: "交通", type: "expense", icon: "car", color: "#3B82F6", sortOrder: 2, isSystem: true },
  { id: "cat_shopping", ledgerId: DEFAULT_LEDGER_ID, name: "购物", type: "expense", icon: "shopping-bag", color: "#EC4899", sortOrder: 3, isSystem: true },
  { id: "cat_daily", ledgerId: DEFAULT_LEDGER_ID, name: "日用", type: "expense", icon: "package", color: "#14B8A6", sortOrder: 4, isSystem: true },
  { id: "cat_housing", ledgerId: DEFAULT_LEDGER_ID, name: "居住", type: "expense", icon: "home", color: "#6366F1", sortOrder: 5, isSystem: true },
  { id: "cat_entertainment", ledgerId: DEFAULT_LEDGER_ID, name: "娱乐", type: "expense", icon: "gamepad-2", color: "#A855F7", sortOrder: 6, isSystem: true },
  { id: "cat_medical", ledgerId: DEFAULT_LEDGER_ID, name: "医疗", type: "expense", icon: "heart-pulse", color: "#EF4444", sortOrder: 7, isSystem: true },
  { id: "cat_education", ledgerId: DEFAULT_LEDGER_ID, name: "学习", type: "expense", icon: "book-open", color: "#0EA5E9", sortOrder: 8, isSystem: true },
  { id: "cat_social", ledgerId: DEFAULT_LEDGER_ID, name: "人情", type: "expense", icon: "gift", color: "#F43F5E", sortOrder: 9, isSystem: true },
  { id: "cat_other_exp", ledgerId: DEFAULT_LEDGER_ID, name: "其他支出", type: "expense", icon: "more-horizontal", color: "#64748B", sortOrder: 10, isSystem: true },

  // Income categories
  { id: "cat_salary", ledgerId: DEFAULT_LEDGER_ID, name: "工资", type: "income", icon: "briefcase", color: "#10B981", sortOrder: 1, isSystem: true },
  { id: "cat_bonus", ledgerId: DEFAULT_LEDGER_ID, name: "奖金", type: "income", icon: "award", color: "#F59E0B", sortOrder: 2, isSystem: true },
  { id: "cat_parttime", ledgerId: DEFAULT_LEDGER_ID, name: "兼职", type: "income", icon: "laptop", color: "#06B6D4", sortOrder: 3, isSystem: true },
  { id: "cat_invest", ledgerId: DEFAULT_LEDGER_ID, name: "理财", type: "income", icon: "trending-up", color: "#8B5CF6", sortOrder: 4, isSystem: true },
  { id: "cat_refund", ledgerId: DEFAULT_LEDGER_ID, name: "退款/报销", type: "income", icon: "rotate-ccw", color: "#3B82F6", sortOrder: 5, isSystem: true },
  { id: "cat_other_inc", ledgerId: DEFAULT_LEDGER_ID, name: "其他收入", type: "income", icon: "plus-circle", color: "#64748B", sortOrder: 6, isSystem: true },
];

export function buildDefaultAccountsForLedger(ledgerId: string): NewAccount[] {
  if (ledgerId === DEFAULT_LEDGER_ID) return DEFAULT_ACCOUNTS;
  return DEFAULT_ACCOUNTS.map((acc) => ({
    ...acc,
    id: `${ledgerId}_${acc.id}`,
    ledgerId,
  }));
}

export function buildDefaultCategoriesForLedger(ledgerId: string): NewCategory[] {
  if (ledgerId === DEFAULT_LEDGER_ID) return DEFAULT_CATEGORIES;
  return DEFAULT_CATEGORIES.map((cat) => ({
    ...cat,
    id: `${ledgerId}_${cat.id}`,
    ledgerId,
  }));
}
