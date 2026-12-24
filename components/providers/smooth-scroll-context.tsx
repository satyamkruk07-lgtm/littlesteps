"use client";

import { createContext, useContext } from "react";

export interface SmoothScrollContextValue {
  scrollToTarget: (target: number | string | HTMLElement, offset?: number) => void;
}

export function nativeScrollToTarget(
  target: number | string | HTMLElement,
  offset = -84,
) {
  if (typeof window === "undefined") return;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const behavior: ScrollBehavior = reduced ? "auto" : "smooth";

  if (typeof target === "number") {
    window.scrollTo({ top: Math.max(0, target), behavior });
    return;
  }

  const element =
    typeof target === "string" ? document.querySelector<HTMLElement>(target) : target;
  if (!element) return;
  const top = element.getBoundingClientRect().top + window.scrollY + offset;
  window.scrollTo({ top: Math.max(0, top), behavior });
}

export const SmoothScrollContext = createContext<SmoothScrollContextValue>({
  scrollToTarget: nativeScrollToTarget,
});

export function useSmoothScroll() {
  return useContext(SmoothScrollContext);
}
