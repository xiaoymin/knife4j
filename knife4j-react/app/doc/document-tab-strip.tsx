"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export function DocumentTabStrip({
  active,
  children,
}: {
  active: string;
  children: ReactNode;
}) {
  const t = useTranslations();
  const container = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  useLayoutEffect(() => {
    const strip = viewport.current!;
    const frame = container.current!;
    const list = strip.firstElementChild!;
    function updateEdges() {
      setCanScrollLeft(strip.scrollLeft > 1);
      const remaining = strip.scrollWidth - strip.clientWidth - strip.scrollLeft;
      setCanScrollRight(remaining > 1);
    }
    function measure() {
      // Compare against the width available with both arrow buttons removed.
      setOverflow(Math.round(list.getBoundingClientRect().width) > frame.clientWidth);
      updateEdges();
    }
    measure();
    const observer = new ResizeObserver(measure);
    for (const element of [frame, strip, list]) observer.observe(element);
    strip.addEventListener("scroll", updateEdges, { passive: true });
    return () => {
      strip.removeEventListener("scroll", updateEdges);
      observer.disconnect();
    };
  }, []);

  useLayoutEffect(() => {
    const strip = viewport.current!;
    function revealActive() {
      strip
        .querySelector('.opened-tab[data-current="true"]')
        ?.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
    revealActive();
    const observer = new ResizeObserver(revealActive);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [active]);

  function scrollPage(direction: number) {
    const strip = viewport.current!;
    strip.scrollBy({
      left: direction * strip.clientWidth * 0.8,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }

  return (
    <div ref={container} className="flex min-w-0 flex-1 items-center gap-1">
      {overflow && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="shrink-0"
          aria-label={t("scrollTabsLeft")}
          title={t("scrollTabsLeft")}
          disabled={!canScrollLeft}
          onClick={() => scrollPage(-1)}
        >
          <ChevronLeft />
        </Button>
      )}
      <div ref={viewport} className="document-strip">
        {children}
      </div>
      {overflow && (
        <Button
          variant="ghost"
          size="icon-sm"
          className="shrink-0"
          aria-label={t("scrollTabsRight")}
          title={t("scrollTabsRight")}
          disabled={!canScrollRight}
          onClick={() => scrollPage(1)}
        >
          <ChevronRight />
        </Button>
      )}
    </div>
  );
}
