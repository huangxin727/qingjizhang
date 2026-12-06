"use client";

import { Delete, Check } from "lucide-react";
import { evaluateAmountExpression } from "@/lib/format";

interface AmountKeypadProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  submitting?: boolean;
  submitLabel?: string;
}

export function AmountKeypad({
  value,
  onChange,
  onSubmit,
  submitting = false,
  submitLabel = "完成",
}: AmountKeypadProps) {
  const hasOperator = /[+\-]/.test(value.slice(1));

  const handleKey = (key: string) => {
    if (key === "BACK") {
      onChange(value.slice(0, -1));
      return;
    }
    if (key === "CLEAR") {
      onChange("");
      return;
    }
    if (key === "+" || key === "-") {
      if (!value) return;
      const last = value[value.length - 1];
      if (last === "+" || last === "-" || last === ".") {
        onChange(value.slice(0, -1) + key);
      } else {
        onChange(value + key);
      }
      return;
    }
    if (key === ".") {
      const parts = value.split(/[+\-]/);
      const currentSegment = parts[parts.length - 1] ?? "";
      if (currentSegment.includes(".")) return;
      onChange(currentSegment === "" ? value + "0." : value + ".");
      return;
    }
    const parts = value.split(/[+\-]/);
    const currentSegment = parts[parts.length - 1] ?? "";
    const dotIndex = currentSegment.indexOf(".");
    if (dotIndex !== -1 && currentSegment.length - dotIndex > 2) return;
    if (currentSegment === "0") {
      onChange(value.slice(0, -1) + key);
      return;
    }
    if (value.length >= 16) return;
    onChange(value + key);
  };

  const handlePrimaryAction = () => {
    if (hasOperator) {
      const result = evaluateAmountExpression(value);
      onChange(result > 0 ? String(result) : "");
      return;
    }
    onSubmit();
  };

  const numBtn =
    "h-12 rounded-md bg-paper border border-hairline text-ink text-lg font-medium tabular-nums active:bg-stone-deep transition-colors flex items-center justify-center select-none";
  const opBtn =
    "h-12 rounded-md bg-stone-deep/75 text-ink text-lg font-medium active:bg-stone-deep transition-colors flex items-center justify-center select-none";

  return (
    <div className="grid grid-cols-4 gap-1.5 bg-stone-panel p-2 rounded-lg border border-hairline">
      {["1", "2", "3"].map((k) => (
        <button key={k} type="button" onClick={() => handleKey(k)} className={numBtn}>
          {k}
        </button>
      ))}
      <button
        type="button"
        onClick={() => handleKey("BACK")}
        aria-label="退格"
        className={opBtn}
      >
        <Delete size={18} strokeWidth={1.75} />
      </button>

      {["4", "5", "6"].map((k) => (
        <button key={k} type="button" onClick={() => handleKey(k)} className={numBtn}>
          {k}
        </button>
      ))}
      <button type="button" onClick={() => handleKey("+")} className={opBtn}>
        +
      </button>

      {["7", "8", "9"].map((k) => (
        <button key={k} type="button" onClick={() => handleKey(k)} className={numBtn}>
          {k}
        </button>
      ))}
      <button type="button" onClick={() => handleKey("-")} className={opBtn}>
        −
      </button>

      <button type="button" onClick={() => handleKey(".")} className={numBtn}>
        .
      </button>
      <button type="button" onClick={() => handleKey("0")} className={numBtn}>
        0
      </button>
      <button
        type="button"
        onClick={() => handleKey("CLEAR")}
        className="h-12 rounded-md bg-paper border border-hairline text-ink-muted text-xs font-medium active:bg-stone-deep transition-colors flex items-center justify-center"
      >
        清零
      </button>
      <button
        type="button"
        disabled={submitting}
        onClick={handlePrimaryAction}
        className="h-12 rounded-md bg-cobalt text-paper text-sm font-medium active:opacity-90 disabled:opacity-50 transition-opacity flex items-center justify-center gap-1"
      >
        {hasOperator ? "=" : submitting ? "..." : <><Check size={16} strokeWidth={2} />{submitLabel}</>}
      </button>
    </div>
  );
}
