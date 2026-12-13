import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useTranslations } from "next-intl";
import { SidebarProvider, useSidebar } from "@/components/ui/sidebar";

const minWidth = 208;
const maxWidth = 360;
const defaultWidth = 288;
const clamp = (value: number) => Math.min(maxWidth, Math.max(minWidth, value));
const storageKey = () => "knife4j:sidebar-width:" + location.pathname;

export function ResizableSidebarLayout({ children }: { children: ReactNode }) {
  const [width, setWidth] = useState(defaultWidth);
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(storageKey()));
      if (saved >= minWidth && saved <= maxWidth) setWidth(saved);
    } catch {
      // Browser storage is optional for layout preferences.
    }
  }, []);

  function resize(next: number, save = false) {
    const value = clamp(Math.round(next));
    setWidth(value);
    if (save) {
      try {
        localStorage.setItem(storageKey(), String(value));
      } catch {
        // The current page still uses the chosen width.
      }
    }
  }
  return (
    <SidebarProvider
      className="h-dvh min-h-0 overflow-hidden"
      style={{ "--sidebar-width": width + "px" } as CSSProperties}
    >
      {children}
      <WidthHandle width={width} resize={resize} />
    </SidebarProvider>
  );
}

function WidthHandle({
  width,
  resize,
}: {
  width: number;
  resize: (value: number, save?: boolean) => void;
}) {
  const { open, isMobile } = useSidebar();
  const t = useTranslations();
  const drag = useRef<{ offset: number; initial: number } | null>(null);
  if (!open || isMobile) return null;
  return (
    <div
      className="sidebar-resizer"
      role="separator"
      tabIndex={0}
      aria-orientation="vertical"
      aria-controls="api-navigation"
      aria-label={t("resizeNavigation")}
      aria-valuemin={minWidth}
      aria-valuemax={maxWidth}
      aria-valuenow={width}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        drag.current = { offset: event.clientX - width, initial: width };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (
          drag.current &&
          event.currentTarget.hasPointerCapture(event.pointerId)
        )
          resize(event.clientX - drag.current.offset);
      }}
      onPointerUp={(event) => {
        if (
          drag.current &&
          event.currentTarget.hasPointerCapture(event.pointerId)
        ) {
          resize(event.clientX - drag.current.offset, true);
          drag.current = null;
        }
      }}
      onLostPointerCapture={() => {
        if (drag.current) resize(drag.current.initial);
        drag.current = null;
      }}
      onKeyDown={(event) => {
        const keys: Record<string, number> = {
          ArrowLeft: width - 8,
          ArrowRight: width + 8,
          Home: minWidth,
          End: maxWidth,
        };
        if (!(event.key in keys)) return;
        event.preventDefault();
        resize(keys[event.key], true);
      }}
    >
      <span className="sidebar-resizer-hint" aria-hidden="true">
        {t("dragNavigation")}
      </span>
    </div>
  );
}
