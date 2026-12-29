import { useRef } from "react";
import { ScrollerContext } from "@/components/story/scroll";
import { SectionMorph } from "@/components/story/section-morph";
import { cn } from "@/lib/utils";

/** The scrolling frame every tool page shares: a night header that bends into the work below. */
export function PageScroll({
  title,
  sub,
  aside,
  children,
  className,
}: {
  title: string;
  sub?: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  return (
    <ScrollerContext.Provider value={scroller}>
      <div ref={scroller} className="page-scroll min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain bg-bg">
        <header className="bg-(--story-night) text-(--story-pale)">
          <div className="mx-auto flex w-full max-w-4xl flex-wrap items-end justify-between gap-x-6 gap-y-4 px-4 pt-8 pb-1 lg:px-6 lg:pt-14">
            <div className="min-w-0">
              <h1 className="story-title">{title}</h1>
              {sub ? <p className="story-lede mt-2 max-w-[52ch]">{sub}</p> : null}
            </div>
            {aside}
          </div>
        </header>
        <SectionMorph from="var(--story-night)" to="var(--bg)" className="h-20 lg:h-28" />
        <div className={cn("page-body mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 pb-10 lg:px-6", className)}>{children}</div>
      </div>
    </ScrollerContext.Provider>
  );
}
