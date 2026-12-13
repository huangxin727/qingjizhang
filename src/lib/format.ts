export function centsToYuan(cents: number): string {
  const value = (cents / 100).toFixed(2);
  return value;
}

export function formatMoney(cents: number, showSign = false): string {
  const abs = Math.abs(cents / 100);
  const formatted = abs.toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (cents < 0) return `-${formatted}`;
  if (showSign && cents > 0) return `+${formatted}`;
  return formatted;
}

export function yuanToCents(input: string | number): number {
  const num = typeof input === "number" ? input : Number(String(input).replace(/,/g, "").trim());
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function clampCycleStartDay(day: number): number {
  if (!Number.isFinite(day)) return 1;
  return Math.max(1, Math.min(28, Math.floor(day)));
}

export function getCurrentMonth(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

/**
 * Returns the billing cycle key ("YYYY-MM" of the cycle's starting month) for a given date.
 * Example: startDay = 10 -> Dec 6 belongs to "2026-11" (Nov 10 - Dec 9); Dec 10 belongs to "2026-12" (Dec 10 - Jan 9).
 */
export function getCycleKeyForDate(date = new Date(), startDay = 1): string {
  const d = clampCycleStartDay(startDay);
  if (d === 1 || date.getDate() >= d) {
    return getCurrentMonth(date);
  }
  const prev = new Date(date.getFullYear(), date.getMonth() - 1, 1);
  return getCurrentMonth(prev);
}

export function getCycleRange(
  cycleKey: string,
  startDay = 1
): { start: Date; end: Date; daysInCycle: number; label: string; shortLabel: string } {
  const d = clampCycleStartDay(startDay);
  const [yStr, mStr] = cycleKey.split("-");
  const year = Number(yStr);
  const monthIndex = Number(mStr) - 1;
  const start = new Date(year, monthIndex, d, 0, 0, 0, 0);
  const end = new Date(year, monthIndex + 1, d, 0, 0, 0, 0);
  const daysInCycle = Math.max(1, Math.round((end.getTime() - start.getTime()) / 86400000));

  if (d === 1) {
    return {
      start,
      end,
      daysInCycle,
      label: `${year}年${monthIndex + 1}月`,
      shortLabel: `${year}年${monthIndex + 1}月`,
    };
  }

  const displayEnd = new Date(end.getTime() - 86400000);
  const pad = (n: number) => String(n).padStart(2, "0");
  const sM = pad(start.getMonth() + 1);
  const sD = pad(start.getDate());
  const eM = pad(displayEnd.getMonth() + 1);
  const eD = pad(displayEnd.getDate());
  const currentYear = new Date().getFullYear();
  const shortLabel = `${sM}.${sD} – ${eM}.${eD}`;
  const label =
    start.getFullYear() !== currentYear || displayEnd.getFullYear() !== start.getFullYear()
      ? `${start.getFullYear()}.${sM}.${sD} – ${eM}.${eD}`
      : shortLabel;

  return { start, end, daysInCycle, label, shortLabel };
}

export function getCurrentDay(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getDayRange(dayStr: string): { start: Date; end: Date; label: string } {
  const [y, m, d] = dayStr.split("-").map(Number);
  const year = Number.isFinite(y) ? y : new Date().getFullYear();
  const monthIndex = Number.isFinite(m) ? m - 1 : new Date().getMonth();
  const day = Number.isFinite(d) ? d : new Date().getDate();
  const start = new Date(year, monthIndex, day, 0, 0, 0, 0);
  const end = new Date(year, monthIndex, day + 1, 0, 0, 0, 0);
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const now = new Date();
  const todayStr = getCurrentDay(now);
  const label =
    dayStr === todayStr
      ? `今天 ${monthIndex + 1}月${day}日 ${weekdays[start.getDay()]}`
      : year === now.getFullYear()
      ? `${monthIndex + 1}月${day}日 ${weekdays[start.getDay()]}`
      : `${year}年${monthIndex + 1}月${day}日`;
  return { start, end, label };
}

export function getMonthRange(monthStr: string): { start: Date; end: Date; daysInMonth: number } {
  const { start, end, daysInCycle } = getCycleRange(monthStr, 1);
  return { start, end, daysInMonth: daysInCycle };
}

export function getYearRange(yearStr: string): { start: Date; end: Date } {
  const year = Number(yearStr);
  return {
    start: new Date(year, 0, 1, 0, 0, 0, 0),
    end: new Date(year + 1, 0, 1, 0, 0, 0, 0),
  };
}

export function formatDateGroup(isoStr: string): string {
  const d = new Date(isoStr);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((today.getTime() - target.getTime()) / (1000 * 60 * 60 * 24));

  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];
  const m = d.getMonth() + 1;
  const day = d.getDate();
  const wk = weekdays[d.getDay()];

  if (diffDays === 0) return `今天 ${m}月${day}日 ${wk}`;
  if (diffDays === 1) return `昨天 ${m}月${day}日 ${wk}`;
  return `${m}月${day}日 ${wk}`;
}

export function formatTimeShort(isoStr: string): string {
  const d = new Date(isoStr);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export function generateId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function evaluateAmountExpression(expr: string): number {
  const cleaned = expr.replace(/[^0-9.+\-]/g, "");
  if (!cleaned) return 0;
  // Split by + and - while preserving signs
  const tokens = cleaned.match(/[+\-]?[^+\-]+/g);
  if (!tokens) return 0;
  let total = 0;
  for (const token of tokens) {
    const val = parseFloat(token);
    if (Number.isFinite(val)) {
      total += val;
    }
  }
  return Math.max(0, Math.round(total * 100) / 100);
}
