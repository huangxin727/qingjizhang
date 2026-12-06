"use client";

import {
  Utensils,
  Car,
  ShoppingBag,
  Package,
  Home,
  Gamepad2,
  HeartPulse,
  BookOpen,
  Gift,
  MoreHorizontal,
  Briefcase,
  Award,
  Laptop,
  TrendingUp,
  RotateCcw,
  PlusCircle,
  MessageCircle,
  Smartphone,
  Landmark,
  Banknote,
  CreditCard,
  Wallet,
  ArrowLeftRight,
  Tag,
  Coffee,
  Plane,
  Shirt,
  Dumbbell,
  Music,
  Zap,
  type LucideIcon,
} from "lucide-react";

const ICON_MAP: Record<string, LucideIcon> = {
  utensils: Utensils,
  car: Car,
  "shopping-bag": ShoppingBag,
  package: Package,
  home: Home,
  "gamepad-2": Gamepad2,
  "heart-pulse": HeartPulse,
  "book-open": BookOpen,
  gift: Gift,
  "more-horizontal": MoreHorizontal,
  briefcase: Briefcase,
  award: Award,
  laptop: Laptop,
  "trending-up": TrendingUp,
  "rotate-ccw": RotateCcw,
  "plus-circle": PlusCircle,
  "message-circle": MessageCircle,
  smartphone: Smartphone,
  landmark: Landmark,
  banknote: Banknote,
  "credit-card": CreditCard,
  wallet: Wallet,
  "arrow-left-right": ArrowLeftRight,
  tag: Tag,
  coffee: Coffee,
  plane: Plane,
  shirt: Shirt,
  dumbbell: Dumbbell,
  music: Music,
  zap: Zap,
};

/**
 * Refined semantic pastel tints per icon so expense, income, transfer, and account
 * categories are distinguishable at a glance while keeping the clean archival aesthetic.
 */
const ICON_TINT_MAP: Record<string, string> = {
  // Expense categories
  utensils: "bg-amber-50 text-amber-700 border-amber-200/70",
  coffee: "bg-amber-50 text-amber-700 border-amber-200/70",
  car: "bg-sky-50 text-sky-700 border-sky-200/70",
  plane: "bg-sky-50 text-sky-700 border-sky-200/70",
  "shopping-bag": "bg-rose-50 text-rose-700 border-rose-200/70",
  shirt: "bg-rose-50 text-rose-700 border-rose-200/70",
  package: "bg-orange-50 text-orange-700 border-orange-200/70",
  home: "bg-teal-50 text-teal-700 border-teal-200/70",
  zap: "bg-teal-50 text-teal-700 border-teal-200/70",
  "gamepad-2": "bg-violet-50 text-violet-700 border-violet-200/70",
  music: "bg-violet-50 text-violet-700 border-violet-200/70",
  dumbbell: "bg-violet-50 text-violet-700 border-violet-200/70",
  "heart-pulse": "bg-red-50 text-red-700 border-red-200/70",
  "book-open": "bg-indigo-50 text-indigo-700 border-indigo-200/70",
  gift: "bg-pink-50 text-pink-700 border-pink-200/70",

  // Income categories
  briefcase: "bg-emerald-50 text-emerald-700 border-emerald-200/70",
  award: "bg-emerald-50 text-emerald-700 border-emerald-200/70",
  laptop: "bg-emerald-50 text-emerald-700 border-emerald-200/70",
  "trending-up": "bg-emerald-50 text-emerald-700 border-emerald-200/70",
  "rotate-ccw": "bg-emerald-50 text-emerald-700 border-emerald-200/70",
  "plus-circle": "bg-emerald-50 text-emerald-700 border-emerald-200/70",

  // Transfers & Accounts
  "arrow-left-right": "bg-blue-50 text-blue-700 border-blue-200/70",
  "message-circle": "bg-emerald-50 text-emerald-700 border-emerald-200/70",
  smartphone: "bg-blue-50 text-blue-700 border-blue-200/70",
  landmark: "bg-slate-100 text-slate-700 border-slate-200/80",
  banknote: "bg-amber-50 text-amber-700 border-amber-200/70",
  "credit-card": "bg-rose-50 text-rose-700 border-rose-200/70",
  wallet: "bg-stone-panel text-ink border-hairline",
};

export const AVAILABLE_ICONS = Object.keys(ICON_MAP);

export function IconBadge({
  icon,
  tone = "neutral",
  size = "md",
  active = false,
}: {
  icon: string;
  color?: string;
  tone?: "neutral" | "income" | "transfer" | "accent";
  size?: "sm" | "md" | "lg";
  active?: boolean;
}) {
  const Icon = ICON_MAP[icon] ?? Tag;
  const boxClass =
    size === "sm"
      ? "w-8 h-8 rounded-lg"
      : size === "lg"
      ? "w-10 h-10 rounded-xl"
      : "w-9 h-9 rounded-xl";
  const iconSize = size === "sm" ? 15 : size === "lg" ? 19 : 17;

  const semanticTint = ICON_TINT_MAP[icon];
  const toneClass = active
    ? "bg-ink text-paper border-ink"
    : tone === "income"
    ? "bg-emerald-50 text-emerald-700 border-emerald-200/70"
    : tone === "transfer"
    ? "bg-blue-50 text-blue-700 border-blue-200/70"
    : tone === "accent"
    ? "bg-cobalt-soft text-cobalt border-blue-200/70"
    : semanticTint ?? "bg-stone-panel text-ink-muted border-hairline";

  return (
    <div
      className={`${boxClass} ${toneClass} border flex items-center justify-center shrink-0 transition-colors duration-150`}
    >
      <Icon size={iconSize} strokeWidth={1.85} />
    </div>
  );
}
