import type { ReactNode } from "react";
import {
  BookOpen,
  FolderOpen,
  ChevronRight,
  Play,
  Link2,
  FileText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTranslations } from "next-intl";

import { Copy } from "./reference-examples";

export function DocumentCopyActions({ markdown }: { markdown: () => string }) {
  const t = useTranslations();
  return (
    <div className="flex flex-wrap items-center text-muted-foreground">
      <Copy
        icon={Link2}
        label={t("copyDocLink")}
        showLabel
        text={() => {
          const url = new URL(window.location.href);
          url.username = "";
          url.password = "";
          return url.href;
        }}
      />
      <Copy
        icon={FileText}
        label={t("copyMarkdown")}
        text={markdown}
        showLabel
      />
    </div>
  );
}

export function ReferenceHeader({
  group,
  category,
  title,
  description,
  actions,
  children,
  debug,
  canDebug = true,
  onDebugChange,
}: {
  group: string;
  category: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  debug: boolean;
  canDebug?: boolean;
  onDebugChange: (debug: boolean) => void;
}) {
  const t = useTranslations();
  return (
    <header className="reference-intro">
      <div className="operation-heading">
        <div className="doc-context">
          <FolderOpen />
          <span>{group}</span>
          <ChevronRight />
          <span>{category}</span>
        </div>
        {canDebug && (
          <div className="view-switch" role="group" aria-label={t("workbench")}>
            <Button
              size="sm"
              variant="ghost"
              type="button"
              aria-pressed={!debug}
              onClick={() => onDebugChange(false)}
            >
              <BookOpen />
              {t("docs")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              type="button"
              aria-pressed={debug}
              onClick={() => onDebugChange(true)}
            >
              <Play />
              {t("debug")}
            </Button>
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h1>{title}</h1>
        {actions}
      </div>
      {description && <p className="doc-intro">{description}</p>}
      {!debug && children}
    </header>
  );
}
