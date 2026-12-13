import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import {
  Boxes,
  ChevronsUpDown,
  Download,
  Info,
  Languages,
  Settings,
  SlidersHorizontal,
  SunMoon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { SidebarMenuButton } from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useMutation } from "@tanstack/react-query";
import { AboutKnife4j } from "./about-knife4j";
import { resolveDocument, type LoadedDocument } from "../openapi";

export function ManagementMenu({
  document,
  locale,
  changeLocale,
  openModels,
  openShared,
}: {
  document?: LoadedDocument;
  locale: string;
  changeLocale: (locale: string) => void;
  openModels?: () => void;
  openShared?: () => void;
}) {
  const t = useTranslations();
  const download = useMutation({
    mutationFn: async (format: "word" | "html" | "download") => {
      if (!document) return;
      const [spec, exporters] = await Promise.all([
        resolveDocument(document),
        import("../export"),
      ]);
      const save = {
        word: exporters.downloadWord,
        html: exporters.downloadHtml,
        download: exporters.downloadMarkdown,
      };
      save[format](spec, t, document.source, locale);
    },
  });
  const { theme, setTheme } = useTheme();
  const [aboutOpen, setAboutOpen] = useState(false);
  const [mode, setMode] = useState<"closed" | "hover" | "pinned">("closed");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  function enter(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    clearTimeout(timer.current);
    timer.current = setTimeout(
      () => setMode((current) => (current === "closed" ? "hover" : current)),
      120,
    );
  }
  function leave(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    clearTimeout(timer.current);
    timer.current = setTimeout(
      () => setMode((current) => (current === "hover" ? "closed" : current)),
      220,
    );
  }
  function stopTimer() {
    clearTimeout(timer.current);
  }
  function submenu(
    label: string,
    icon: ReactNode,
    children: ReactNode,
    disabled = false,
  ) {
    return (
      <DropdownMenuSub>
        <DropdownMenuSubTrigger disabled={disabled}>
          {icon}
          {label}
        </DropdownMenuSubTrigger>
        <DropdownMenuPortal>
          <DropdownMenuSubContent
            className="management-submenu"
            collisionPadding={6}
            onPointerEnter={stopTimer}
            onPointerLeave={leave}
          >
            {children}
          </DropdownMenuSubContent>
        </DropdownMenuPortal>
      </DropdownMenuSub>
    );
  }
  return (
    <DropdownMenu
      modal={false}
      open={mode !== "closed"}
      onOpenChange={(next) => {
        stopTimer();
        setMode(next ? "pinned" : "closed");
      }}
    >
      <DropdownMenuTrigger asChild>
        <SidebarMenuButton
          ref={trigger}
          className="management-trigger"
          onPointerEnter={enter}
          onPointerLeave={leave}
          onPointerDown={(event) => {
            if (mode === "hover" && event.button === 0) {
              event.preventDefault();
              stopTimer();
              setMode("pinned");
            }
          }}
        >
          <span className="management-symbol">
            <Settings />
          </span>
          <span>{t("settings")}</span>
          <ChevronsUpDown className="ml-auto text-muted-foreground" />
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="start"
        sideOffset={6}
        collisionPadding={6}
        className="management-popup"
        onCloseAutoFocus={(event) => {
          if (aboutOpen) event.preventDefault();
        }}
        onPointerEnter={stopTimer}
        onPointerLeave={leave}
        onKeyDownCapture={() =>
          setMode((current) => (current === "hover" ? "pinned" : current))
        }
        onInteractOutside={(event) => {
          if (trigger.current?.contains(event.target as Node))
            event.preventDefault();
        }}
      >
        <DropdownMenuItem onSelect={() => setAboutOpen(true)}>
          <Info />
          {t("aboutKnife4j")}
        </DropdownMenuItem>
        {openModels && (
          <>
            <DropdownMenuItem disabled={!document} onSelect={openModels}>
              <Boxes />
              {t("models")}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!document} onSelect={openShared}>
              <SlidersHorizontal />
              {t("globalParams")}
            </DropdownMenuItem>
            {submenu(
              t("export"),
              <Download />,
              document && (
                <>
                  <DropdownMenuItem asChild>
                    <a href={document.source} download="openapi.json">
                      OpenAPI JSON
                    </a>
                  </DropdownMenuItem>
                  {(["word", "html", "download"] as const).map((label) => (
                    <DropdownMenuItem
                      key={label}
                      disabled={download.isPending}
                      onSelect={() => download.mutate(label)}
                    >
                      {t(label)}
                    </DropdownMenuItem>
                  ))}
                </>
              ),
              !document,
            )}
          </>
        )}
        <DropdownMenuSeparator />
        {submenu(
          t("theme"),
          <SunMoon />,
          <DropdownMenuRadioGroup
            value={theme ?? "system"}
            onValueChange={setTheme}
          >
            {["light", "dark", "system"].map((value) => (
              <DropdownMenuRadioItem key={value} value={value}>
                {t(value)}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>,
        )}
        {submenu(
          t("language"),
          <Languages />,
          <DropdownMenuRadioGroup value={locale} onValueChange={changeLocale}>
            <DropdownMenuRadioItem value="zh-CN">
              简体中文
            </DropdownMenuRadioItem>
            <DropdownMenuRadioItem value="en-US">English</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>,
        )}
      </DropdownMenuContent>
      {download.isError && <p role="alert">{download.error.message}</p>}
      <AboutKnife4j
        open={aboutOpen}
        onOpenChange={setAboutOpen}
        onCloseFocus={() => trigger.current?.focus()}
      />
    </DropdownMenu>
  );
}
