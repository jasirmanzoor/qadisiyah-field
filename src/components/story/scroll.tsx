import { createContext, useContext, useEffect, useRef, type RefObject } from "react";

/**
 * The shell pins <html> and <body> (that is what keeps iOS still when the
 * keyboard opens), so pages scroll inside <main>. Everything scroll-driven in
 * the story listens to that element through this context, never to window.
 */
export const ScrollerContext = createContext<RefObject<HTMLDivElement | null> | null>(null);

export function useScroller() {
  const ref = useContext(ScrollerContext);
  if (!ref) throw new Error("useScroller needs a ScrollerContext");
  return ref;
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const ease = (v: number) => {
  const x = clamp01(v);
  return x * x * (3 - 2 * x);
};
/** Eased progress of `v` through the window [a, b]. */
export const span = (v: number, a: number, b: number) => ease((v - a) / (b - a));

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Calls `onProgress` with 0..1 while `target` travels through the scroller:
 * 0 when its top meets the top of the view, 1 when its bottom meets the bottom.
 * Runs once per frame at most, only when the scroller actually moved.
 */
export function useSectionProgress(target: RefObject<HTMLElement | null>, onProgress: (p: number, viewH: number) => void) {
  const scroller = useScroller();
  const cb = useRef(onProgress);
  cb.current = onProgress;
  useEffect(() => {
    const root = scroller.current;
    const el = target.current;
    if (!root || !el) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const top = el.getBoundingClientRect().top - root.getBoundingClientRect().top;
      const run = el.offsetHeight - root.clientHeight;
      cb.current(run > 0 ? clamp01(-top / run) : clamp01(1 - (top + el.offsetHeight) / (root.clientHeight + el.offsetHeight)), root.clientHeight);
    };
    const queue = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    root.addEventListener("scroll", queue, { passive: true });
    const ro = new ResizeObserver(queue);
    ro.observe(root);
    ro.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      root.removeEventListener("scroll", queue);
      ro.disconnect();
    };
  }, [scroller, target]);
}

/** Runs a render loop only while `target` is near the view and the tab is visible. */
export function useVisibleLoop(target: RefObject<HTMLElement | null>, tick: (now: number, dt: number) => void) {
  const scroller = useScroller();
  const cb = useRef(tick);
  cb.current = tick;
  useEffect(() => {
    const el = target.current;
    if (!el) return;
    let frame = 0;
    let last = 0;
    const loop = (now: number) => {
      cb.current(now / 1000, last ? Math.min(0.05, (now - last) / 1000) : 0.016);
      last = now;
      frame = requestAnimationFrame(loop);
    };
    const io = new IntersectionObserver(
      ([entry]) => {
        cancelAnimationFrame(frame);
        last = 0;
        if (entry?.isIntersecting) frame = requestAnimationFrame(loop);
      },
      { root: scroller.current, rootMargin: "10% 0px" },
    );
    io.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      io.disconnect();
    };
  }, [scroller, target]);
}
