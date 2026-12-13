"use client";

import { useRef, type TouchEventHandler } from "react";

interface HorizontalSwipeOptions {
  onSwipeLeft?: () => void;
  onSwipeRight?: () => void;
  threshold?: number;
  disabled?: boolean;
}

/**
 * Lightweight touch-swipe hook tailored for mobile PWA sub-page switching:
 * - Preserves iOS Safari left-edge back gesture (ignores touches starting at x < 24px)
 * - Prevents accidental triggers during vertical scrolling (requires |dx| > |dy| * 1.4)
 * - Ignores touches inside form inputs or elements marked with data-no-swipe="true"
 */
export function useHorizontalSwipe({
  onSwipeLeft,
  onSwipeRight,
  threshold = 56,
  disabled = false,
}: HorizontalSwipeOptions): {
  onTouchStart: TouchEventHandler<HTMLElement>;
  onTouchEnd: TouchEventHandler<HTMLElement>;
} {
  const startRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const onTouchStart: TouchEventHandler<HTMLElement> = (e) => {
    if (disabled || e.touches.length !== 1) {
      startRef.current = null;
      return;
    }

    const target = e.target as HTMLElement | null;
    if (
      target &&
      target.closest('input, textarea, select, [data-no-swipe="true"]')
    ) {
      startRef.current = null;
      return;
    }

    const touch = e.touches[0];
    // Preserve iOS system left-edge swipe-back gesture
    if (touch.clientX < 24) {
      startRef.current = null;
      return;
    }

    startRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
    };
  };

  const onTouchEnd: TouchEventHandler<HTMLElement> = (e) => {
    const start = startRef.current;
    startRef.current = null;
    if (!start || disabled || e.changedTouches.length === 0) return;

    const touch = e.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    const dt = Date.now() - start.time;

    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (absX < threshold) return;
    if (absX <= absY * 1.4) return;
    if (dt > 650 && absX < 96) return;

    if (dx < 0) {
      onSwipeLeft?.();
    } else {
      onSwipeRight?.();
    }
  };

  return { onTouchStart, onTouchEnd };
}
