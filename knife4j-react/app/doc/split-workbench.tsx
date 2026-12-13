import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Group, Panel, Separator, usePanelRef } from "react-resizable-panels";
import { ChevronRight, GripVertical } from "lucide-react";
import { useTranslations } from "next-intl";

export function SplitWorkbench({
  request,
  response,
}: {
  request: ReactNode;
  response: ReactNode;
}) {
  const t = useTranslations();
  const id = useId();
  const host = useRef<HTMLDivElement>(null),
    panel = usePanelRef();
  const [compact, setCompact] = useState(false),
    [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const obs = new ResizeObserver(([e]) => {
      if (e.contentRect.width) setCompact(e.contentRect.width < 640);
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return (
    <div className="split-host" ref={host} data-compact={compact}>
      <Group
        orientation={compact ? "vertical" : "horizontal"}
        className="debug-split"
      >
        <Panel
          id={id + "-request"}
          panelRef={panel}
          defaultSize="48%"
          minSize={compact ? "145px" : "230px"}
          collapsible
          collapsedSize="32px"
          onResize={(s) => {
            if (s.inPixels > 0) setCollapsed(s.inPixels <= 33);
          }}
        >
          {collapsed && (
            <button
              type="button"
              className="expand-request"
              title={t("expandRequest")}
              aria-label={t("expandRequest")}
              onClick={() => panel.current?.expand()}
            >
              <ChevronRight />
              Request
            </button>
          )}
          <div className="split-inner" hidden={collapsed}>
            {request}
          </div>
        </Panel>
        <Separator
          className="workbench-divider"
          aria-label={t("resizePanes")}
          onDoubleClick={() =>
            panel.current?.isCollapsed()
              ? panel.current.expand()
              : panel.current?.collapse()
          }
        >
          <GripVertical />
        </Separator>
        <Panel
          id={id + "-response"}
          minSize={compact ? "150px" : "230px"}
          defaultSize="52%"
        >
          <div className="split-inner">{response}</div>
        </Panel>
      </Group>
    </div>
  );
}
