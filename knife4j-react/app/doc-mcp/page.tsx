"use client";

import { useState, useEffect, useRef } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueries,
} from "@tanstack/react-query";
import { NextIntlClientProvider, useTranslations } from "next-intl";
import { ThemeProvider } from "next-themes";
import {
  Workflow,
  Search,
  Folder,
  FolderOpen,
  FileCode2,
  RefreshCw,
  X,
  Unplug,
  BookOpenText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsContent, TabsTrigger } from "@/components/ui/tabs";
import {
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarFooter,
  SidebarInset,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenu,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { ResizableSidebarLayout } from "../doc/resizable-sidebar";
import { DocumentTabStrip } from "../doc/document-tab-strip";
import { GroupPicker } from "../doc/group-picker";
import { ClearSearchButton } from "../doc/clear-search-button";
import { ManagementMenu } from "../doc/management-menu";
import { navigateMcp, useMcpRoute } from "./document-route";
import { Chat } from "./playground";
import {
  Accordion,
  AccordionTrigger,
  AccordionItem,
  AccordionContent,
} from "@/components/ui/accordion";
import { Separator } from "@/components/ui/separator";
import { Detail, categories } from "./detail";
import {
  api,
  kinds,
  type Entry,
  type Config,
  type Listing,
  type Group,
} from "./api";
import zh from "../../messages/zh-CN.json";
import en from "../../messages/en-US.json";

const folders = ["tools", "prompts", "resources"] as const;
function Explorer({
  config,
  group,
  route,
  locale,
  changeLocale,
}: {
  config: Config;
  group: Group;
  route: ReturnType<typeof useMcpRoute>;
  locale: string;
  changeLocale: (l: string) => void;
}) {
  const t = useTranslations(),
    { setOpenMobile } = useSidebar();
  const [search, filter] = useState(""),
    [expanded, expand] = useState<string[]>(["tools"]),
    [opened, setOpened] = useState<string[]>([]);
  const searchInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const lists = useQueries({
    queries: kinds.map((kind) => ({
      queryKey: ["mcp", group.id, kind],
      queryFn: () => api<Listing[]>("groups/" + group.id + "/" + kind),
      enabled:
        !!search ||
        route.kind === kind ||
        expanded.includes(kind === "templates" ? "resources" : kind),
    })),
  });
  const capabilities = useQuery({
    queryKey: ["mcp", group.id, "capabilities"],
    queryFn: () => api<Listing[]>("groups/" + group.id + "/capabilities"),
  });
  function choose(entry: Entry) {
    navigateMcp(group.id, entry);
    setOpenMobile(false);
  }
  const entries = kinds.flatMap((kind, i) =>
    (lists[i].data ?? []).flatMap((list) =>
      list.items.map((item) => ({
        kind,
        item,
        server: list.serverId,
        key: JSON.stringify([
          kind,
          list.serverId,
          item.uriTemplate ?? item.uri ?? item.name,
        ]),
      })),
    ),
  );
  const selected = entries.find((e) => e.key === route.key);
  const currentKey = selected?.key;
  const active =
    currentKey ??
    (!route.key && !route.invalid && config.playground ? "play" : "");
  const folder = selected?.kind === "templates" ? "resources" : selected?.kind;
  useEffect(() => {
    if (!currentKey || !folder) return;
    setOpened((prev) =>
      prev.includes(currentKey) ? prev : [...prev, currentKey],
    );
    expand((prev) => (prev.includes(folder) ? prev : [...prev, folder]));
  }, [currentKey, folder]);
  const keys =
    currentKey && !opened.includes(currentKey)
      ? [...opened, currentKey]
      : opened;
  const byKey = new Map(entries.map((e) => [e.key, e]));
  const tabs = keys.flatMap((key) => byKey.get(key) ?? []);
  function activate(key: string) {
    navigateMcp(group.id, byKey.get(key));
  }
  const openTabs = [
    ...(config.playground
      ? [{ key: "play", label: "Playground", icon: Workflow, kind: "" }]
      : []),
    ...tabs.map((e) => ({
      key: e.key,
      label: e.item.title || e.item.name,
      icon: FileCode2,
      kind: categories[e.kind],
    })),
  ];
  useEffect(() => {
    document.title = group.name + " · Knife4j MCP";
  }, [group.name]);
  return (
    <>
      <Sidebar>
        <SidebarHeader className="gap-0 p-0">
          <div className="flex h-11 items-center gap-2 border-b px-3">
            <div className="brand-icon">
              <BookOpenText size={19} aria-hidden />
            </div>
            <fieldset className="min-w-0 flex-1" disabled={busy}>
              <GroupPicker
                groups={config.groups.map((g) => ({ name: g.name, url: g.id }))}
                url={group.id}
                onSelect={(id) => {
                  if (!busy) navigateMcp(id);
                }}
              />
            </fieldset>
          </div>
          <div className="relative mx-3 mt-3 mb-2">
            <Search className="absolute top-1/2 left-2.5 z-10 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchInput}
              className="bg-card pr-8 pl-8"
              value={search}
              aria-label={t("mcp.search")}
              placeholder={t("mcp.search")}
              onChange={(e) => filter(e.target.value)}
            />
            {search && (
              <ClearSearchButton
                label={t("clearOperationSearch")}
                onClear={() => {
                  filter("");
                  searchInput.current?.focus();
                }}
              />
            )}
          </div>
        </SidebarHeader>
        <SidebarContent className="px-3 py-2" id="api-navigation">
          {config.playground && (
            <SidebarMenuButton
              isActive={active === "play"}
              className="endpoint-link"
              onClick={() => {
                activate("play");
                setOpenMobile(false);
              }}
            >
              <Workflow />
              Playground
            </SidebarMenuButton>
          )}
          <div className="nav-caption pt-2">
            <span>{t("mcp.catalog")}</span>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={t("mcp.refresh")}
              onClick={async () => {
                await api("groups/" + group.id + "/refresh", {});
                capabilities.refetch();
                lists.forEach((q) => q.refetch());
              }}
            >
              <RefreshCw />
            </Button>
          </div>
          <Accordion
            type="multiple"
            className="catalog-folders"
            value={search ? [...folders] : expanded}
            onValueChange={expand}
          >
            {folders.map((folder, i) => {
              const data = entries.filter(
                (e) =>
                  (e.kind === folder ||
                    (folder === "resources" && e.kind === "templates")) &&
                  [
                    e.item.title,
                    e.item.name,
                    e.item.uriTemplate,
                    e.item.uri,
                    e.item.description,
                  ].some((s) =>
                    s?.toLowerCase().includes(search.toLowerCase()),
                  ),
              );
              const queries =
                folder === "resources" ? [lists[i], lists[3]] : [lists[i]];
              return (
                <AccordionItem key={folder} value={folder} className="border-0">
                  <AccordionTrigger className="catalog-folder">
                    <Folder className="folder-closed" />
                    <FolderOpen className="folder-open" />
                    <span className="min-w-0 flex-1 truncate capitalize">
                      {folder}
                    </span>
                    {queries.every((q) => q.data) && (
                      <span className="folder-count">{data.length}</span>
                    )}
                  </AccordionTrigger>
                  <AccordionContent className="pb-1">
                    <SidebarMenu>
                      {data.map((e) => (
                        <SidebarMenuItem key={e.key}>
                          <SidebarMenuButton
                            isActive={e.key === active}
                            className="endpoint-link"
                            onClick={() => choose(e)}
                            title={e.item.name}
                          >
                            <span className="method">{categories[e.kind]}</span>
                            <span className="truncate">
                              {e.item.title || e.item.name}
                            </span>
                            {group.servers.length > 1 && (
                              <small>{e.server}</small>
                            )}
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      ))}
                    </SidebarMenu>
                    {queries.map((q, j) => (
                      <div className="text-xs text-muted-foreground" key={j}>
                        {q.isFetching
                          ? t("loading")
                          : (q.error?.message ??
                            q.data
                              ?.filter((s) => s.status !== "ok")
                              .map((s) => (
                                <p key={s.serverId}>
                                  {s.serverId} · {t("mcp." + s.status)}
                                </p>
                              )))}
                      </div>
                    ))}
                    {!data.length &&
                      queries.every(
                        (q) =>
                          q.isSuccess && q.data.every((s) => s.status === "ok"),
                      ) && (
                        <p className="p-2 text-xs text-muted-foreground">
                          {t("mcp.empty")}
                        </p>
                      )}
                  </AccordionContent>
                </AccordionItem>
              );
            })}
          </Accordion>
          <details className="mt-auto p-2 text-xs text-muted-foreground">
            <summary>{t("mcp.capabilities")}</summary>
            {capabilities.data?.map((s) => (
              <p key={s.serverId}>
                {s.serverId} ·{" "}
                {s.status === "ok"
                  ? Object.keys(s.items[0] || {}).join(", ")
                  : t("mcp.discovery_error")}
              </p>
            ))}
          </details>
        </SidebarContent>
        <SidebarFooter className="border-t p-2">
          <ManagementMenu locale={locale} changeLocale={changeLocale} />
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-h-0 min-w-0 overflow-hidden bg-background">
        <Tabs
          value={active}
          onValueChange={activate}
          className="min-h-0 flex-1 gap-0"
        >
          <header className="workspace-bar">
            <SidebarTrigger />
            <Separator orientation="vertical" className="mx-1 h-4!" />
            {!!openTabs.length && (
              <DocumentTabStrip active={active}>
                <TabsList
                  variant="line"
                  className="opened-tabs"
                  aria-label={t("openedDocs")}
                >
                  {openTabs.map(({ key, label, icon: Icon, kind }) => (
                    <div
                      className="opened-tab"
                      data-current={key === active}
                      key={key}
                    >
                      <TabsTrigger value={key} title={label}>
                        <Icon />
                        <span className="truncate">{label}</span>
                        {kind && <span className="method">{kind}</span>}
                      </TabsTrigger>
                      {key !== "play" && (
                        <Button
                          size="icon-xs"
                          variant="ghost"
                          className="tab-close"
                          aria-label={t("close") + " " + label}
                          onClick={() => {
                            setOpened((prev) => prev.filter((k) => k !== key));
                            if (active === key)
                              activate(
                                openTabs.filter((e) => e.key !== key).at(-1)
                                  ?.key || "",
                              );
                          }}
                        >
                          <X />
                        </Button>
                      )}
                    </div>
                  ))}
                </TabsList>
              </DocumentTabStrip>
            )}
          </header>
          {config.playground && (
            <TabsContent forceMount value="play" className="document-scroll">
              <Chat group={group.id} name={group.name} busyChanged={setBusy} />
            </TabsContent>
          )}
          {tabs.map((e) => (
            <TabsContent
              forceMount
              value={e.key}
              className="document-scroll"
              key={e.key}
            >
              <Detail entry={e} group={group} debug={config.debug} active={active === e.key} />
            </TabsContent>
          ))}
          {!active && (
            <p role="status" className="p-6 text-muted-foreground">
              {t(
                route.kind && lists[kinds.indexOf(route.kind)].isPending
                  ? "loading"
                  : route.key || route.invalid
                    ? "linkUnavailable"
                    : "chooseDoc",
              )}
            </p>
          )}
        </Tabs>
      </SidebarInset>
    </>
  );
}
function Workspace({
  locale,
  changeLocale,
}: {
  locale: string;
  changeLocale: (l: string) => void;
}) {
  const t = useTranslations();
  const route = useMcpRoute();
  const config = useQuery({
    queryKey: ["mcp-config"],
    queryFn: () => api<Config>("groups"),
  });
  const selected = route.group
    ? config.data?.groups.find((g) => g.id === route.group)
    : config.data?.groups[0];
  if (!config.data || !selected)
    return (
      <main className="m-auto grid justify-items-center gap-3">
        <Unplug />
        <p>
          {config.error?.message ||
            (config.isLoading
              ? t("loading")
              : t(route.group ? "linkUnavailable" : "mcp.noGroups"))}
        </p>
        {config.data?.groups[0] && route.group ? (
          <Button
            variant="outline"
            onClick={() => navigateMcp(config.data.groups[0].id)}
          >
            {t("group")}
          </Button>
        ) : (
          <Button variant="outline" onClick={() => config.refetch()}>
            {t("retry")}
          </Button>
        )}
      </main>
    );
  return (
    <Explorer
      key={selected.id}
      group={selected}
      route={route}
      config={config.data}
      locale={locale}
      changeLocale={changeLocale}
    />
  );
}
export default function Page() {
  const [client] = useState(
      () =>
        new QueryClient({
          defaultOptions: {
            queries: {
              retry: false,
              staleTime: 60000,
              refetchOnWindowFocus: false,
            },
          },
        }),
    ),
    [locale, setLocale] = useState("zh-CN");
  return (
    <NextIntlClientProvider
      locale={locale}
      timeZone="UTC"
      messages={locale === "zh-CN" ? zh : en}
    >
      <QueryClientProvider client={client}>
        <ThemeProvider attribute="class" defaultTheme="system">
          <ResizableSidebarLayout>
            <Workspace
              locale={locale}
              changeLocale={(l) => {
                setLocale(l);
                document.documentElement.lang = l;
              }}
            />
          </ResizableSidebarLayout>
        </ThemeProvider>
      </QueryClientProvider>
    </NextIntlClientProvider>
  );
}
