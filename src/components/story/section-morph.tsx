import { useEffect, useRef } from "react";
import { prefersReducedMotion, useScroller, useVisibleLoop } from "./scroll";

/**
 * The seam between two chapters. One cubic edge bends with scroll speed and
 * springs back when the hand stops, so the next section arrives like a sheet
 * with weight. `to` is the colour of the section below.
 */
export function SectionMorph({ from, to, className = "h-[24cqh]" }: { from: string; to: string; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const path = useRef<SVGPathElement>(null);
  const scroller = useScroller();
  const s = useRef({ x: 0, v: 0, target: 0, last: 0, idle: 0, still: false, drawn: "" });

  useEffect(() => {
    s.current.last = scroller.current?.scrollTop ?? 0;
    s.current.still = prefersReducedMotion();
  }, [scroller]);

  useVisibleLoop(host, (now, dt) => {
    const st = s.current;
    const top = scroller.current?.scrollTop ?? 0;
    const delta = top - st.last;
    st.last = top;
    if (Math.abs(delta) > 0.4) {
      const push = Math.max(-1, Math.min(1, (delta / Math.max(dt, 0.008)) / 1100));
      st.target += (push - st.target) * 0.18;
      st.idle = now;
    } else if (now - st.idle > 0.07) {
      st.target = 0;
    }
    // Spring: stiffness 95, damping 14 leaves one visible overshoot.
    for (let i = 0; i < 2; i++) {
      st.v += ((st.target - st.x) * 95 - st.v * 14) * (dt / 2);
      st.x += st.v * (dt / 2);
    }
    const depth = st.still ? 0 : Math.max(-1.1, Math.min(1.1, st.x)) * 96;
    const y = 100 - depth;
    const d = `M0 100 C 300 ${y.toFixed(1)}, 700 ${y.toFixed(1)}, 1000 100 V 203 H 0 Z`;
    if (d !== st.drawn) {
      st.drawn = d;
      path.current?.setAttribute("d", d);
    }
  });

  return (
    <div ref={host} aria-hidden="true" className={`relative z-10 ${className}`} style={{ background: from }}>
      <svg className="absolute inset-x-0 -bottom-px block h-full w-full overflow-visible" viewBox="0 0 1000 200" preserveAspectRatio="none">
        <path ref={path} d="M0 100 H1000 V203 H0 Z" fill={to} />
      </svg>
    </div>
  );
}
