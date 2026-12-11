"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useReducedMotion } from "@/hooks/use-reduced-motion";

let scrollTriggerConfigured = false;

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
  if (!scrollTriggerConfigured) {
    ScrollTrigger.config({ ignoreMobileResize: true });
    scrollTriggerConfigured = true;
  }
}

interface SmoothScrollContextValue {
  scrollToTarget: (target: number | string | HTMLElement, offset?: number) => void;
}

const SmoothScrollContext = createContext<SmoothScrollContextValue>({
  scrollToTarget: () => {},
});

export function useSmoothScroll() {
  return useContext(SmoothScrollContext);
}

interface SmoothScrollProviderProps {
  children: ReactNode;
}

export function SmoothScrollProvider({ children }: SmoothScrollProviderProps) {
  const prefersReducedMotion = useReducedMotion();
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    if (prefersReducedMotion) {
      lenisRef.current?.destroy();
      lenisRef.current = null;
      ScrollTrigger.refresh();
      return;
    }

    const lenis = new Lenis({
      duration: 1.12,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      touchMultiplier: 1.35,
    });

    lenisRef.current = lenis;
    lenis.on("scroll", ScrollTrigger.update);

    const tick = (timeSeconds: number) => {
      lenis.raf(timeSeconds * 1000);
    };

    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    ScrollTrigger.refresh();

    return () => {
      gsap.ticker.remove(tick);
      lenis.off("scroll", ScrollTrigger.update);
      lenis.destroy();
      if (lenisRef.current === lenis) {
        lenisRef.current = null;
      }
    };
  }, [prefersReducedMotion]);

  const scrollToTarget = useCallback(
    (target: number | string | HTMLElement, offset = -84) => {
      if (typeof window === "undefined") {
        return;
      }

      if (typeof target === "number") {
        const y = Math.max(0, target);
        if (lenisRef.current && !prefersReducedMotion) {
          lenisRef.current.scrollTo(y, { duration: 1.0 });
          return;
        }
        window.scrollTo({
          top: y,
          behavior: prefersReducedMotion ? "auto" : "smooth",
        });
        return;
      }

      const element =
        typeof target === "string" ? document.querySelector<HTMLElement>(target) : target;

      if (!element) {
        return;
      }

      if (lenisRef.current && !prefersReducedMotion) {
        lenisRef.current.scrollTo(element, {
          offset,
          duration: 1.05,
        });
        return;
      }

      const top = element.getBoundingClientRect().top + window.scrollY + offset;
      window.scrollTo({
        top: Math.max(0, top),
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
    },
    [prefersReducedMotion],
  );

  const contextValue = useMemo(
    () => ({
      scrollToTarget,
    }),
    [scrollToTarget],
  );

  return (
    <SmoothScrollContext.Provider value={contextValue}>
      {children}
    </SmoothScrollContext.Provider>
  );
}
