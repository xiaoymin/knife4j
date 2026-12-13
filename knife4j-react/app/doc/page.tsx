"use client";

import { useTranslations, NextIntlClientProvider } from "next-intl";
import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  type UseQueryResult,
} from "@tanstack/react-query";
import {
  Boxes,
  Search,
  BookOpenText,
  FileCode2,
  LoaderCircle,
  SlidersHorizontal,
  FolderOpen,
  Folder,
  X,
} from "lucide-react";
import { json, loadSpec, operationCatalog } from "../openapi";
import { ManagementMenu } from "./management-menu";
import { OAuthCallback } from "./oauth";
import { ThemeProvider } from "next-themes";
import {
  Accordion,
  AccordionItem,
  AccordionContent,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { GroupPicker, type DocumentGroup } from "./group-picker";
import { ClearSearchButton } from "./clear-search-button";
import {
  Sidebar,
  SidebarHeader,
  SidebarContent,
  SidebarFooter,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarInset,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { navigateDocument, useDocumentRoute } from "./document-route";
import { DocumentTabStrip } from "./document-tab-strip";
import { ResizableSidebarLayout } from "./resizable-sidebar";
import { ModelDetail, OperationDetail } from "./deferred-detail";

import zh from "../../messages/zh-CN.json";
import en from "../../messages/en-US.json";

import { SharedParameters } from "./shared-parameters";

import { useSharedParameters } from "./shared-parameter-store";

async function discover(signal: AbortSignal): Promise<DocumentGroup[]> {
  if (
    process.env.NODE_ENV === "development" &&
    new URLSearchParams(location.search).get("source") === "mock"
  )
    return [{ name: "示例服务", url: "./mock/openapi.json" }];
  const custom =
    new URLSearchParams(location.search).get("configUrl") ||
    (process.env.NODE_ENV === "development"
      ? "/api/ais-docs"
      : "./v3/api-docs/swagger-config");
  try {
    const config = await json(custom, signal);
    if (config.urls?.length) return config.urls;
    if (config.url) return [{ name: "", url: config.url }];
    if (Array.isArray(config.urls)) return [];
  } catch (error) {
    if (
      signal.aborted ||
      process.env.NODE_ENV === "development" ||
      new URLSearchParams(location.search).has("configUrl")
    )
      throw error;
  }
  return [{ name: "", url: "./v3/api-docs" }];
}
async function loadGroup(...args: Parameters<typeof loadSpec>) {
  const document = await loadSpec(...args);
  const entries = operationCatalog({
    openapi: document.spec.openapi,
    paths: document.paths,
  });
  const byKey = new Map(
    entries.map((entry) => [entry.method + entry.path, entry]),
  );
  return { ...document, entries, byKey };
}

const emptyCatalog: ReturnType<typeof operationCatalog> = [];

type WorkspaceProps = {
  locale: string;
  changeLocale: (locale: string) => void;
};
function Workspace(props: WorkspaceProps) {
  const t = useTranslations();
  const route = useDocumentRoute();
  const sharedParameters = useSharedParameters();
  const groups = useQuery({
    queryKey: ["groups"],
    queryFn: ({ signal }) => discover(signal),
  });
  const group = route.group
    ? groups.data?.find((g) => g.url === route.group)
    : groups.data?.[0];
  const url = group?.url || "";
  const doc = useQuery({
    queryKey: ["spec", url, group?.contextPath],
    enabled: !!url,
    // Reuse the downloaded document and its directory while this group is cached.
    staleTime: Infinity,
    structuralSharing: false,
    queryFn: ({ signal }) =>
      loadGroup(url, signal, t("invalidSpec"), group?.contextPath),
  });
  return (
    <DocumentWorkspace
      key={url}
      {...props}
      {...sharedParameters}
      route={route}
      groups={groups}
      doc={doc}
      url={url}
    />
  );
}
function DocumentWorkspace({
  locale,
  changeLocale,
  shared,
  save,
  route,
  groups,
  doc,
  url,
}: WorkspaceProps &
  ReturnType<typeof useSharedParameters> & {
    route: ReturnType<typeof useDocumentRoute>;
    groups: UseQueryResult<DocumentGroup[]>;
    doc: UseQueryResult<Awaited<ReturnType<typeof loadGroup>>>;
    url: string;
  }) {
  const t = useTranslations();
  const [auth, setAuth] = useState<Record<string, string>>({});
  const [expandedTags, setExpandedTags] = useState<string[] | null>(null);
  const [filter, setFilter] = useState("");
  const searchInput = useRef<HTMLInputElement>(null);
  const [opened, setOpened] = useState<string[]>([]);
  const failure = groups.error || doc.error;
  const loading = !failure && (groups.isPending || (!!url && doc.isPending));
  const spec = doc.data?.spec;
  const info = doc.data?.spec.info;
  const title = info?.title?.trim() || "Knife4j";
  const version = info?.version?.trim() || "";
  const pageTitle = [title, version].filter(Boolean).join(" · ");
  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);
  const groupName = groups.data?.find((g) => g.url === url)?.name;

  const entries = doc.data?.entries ?? emptyCatalog;
  const byKey = doc.data?.byKey;
  // A group-only fragment is created by the picker. Commit its directory first,
  // then replace that history entry with a shareable link to its first operation.
  useEffect(() => {
    if (
      route.group === url &&
      route.tab === null &&
      route.hash === location.hash &&
      entries.length
    ) {
      const first = entries[0];
      navigateDocument(url, first.method + first.path, true);
    }
  }, [entries, route.group, route.tab, route.hash, url]);
  const selected = route.tab ?? "";
  const active =
    selected === "models" || selected === "shared" || byKey?.has(selected)
      ? selected
      : "";
  const keys = opened.filter(
    (key) => key === "models" || key === "shared" || byKey?.has(key),
  );
  if (active && !keys.includes(active)) keys.push(active);
  const current = byKey?.get(active);
  const tag = current && (current.op.tags?.[0] || t("other"));
  useEffect(() => {
    if (!spec || !active) return;
    setOpened((previous) =>
      previous.includes(active) ? previous : [...previous, active],
    );
  }, [spec, active]);
  useEffect(() => {
    if (tag)
      setExpandedTags((previous) =>
        previous?.includes(tag) ? previous : [...(previous || []), tag],
      );
  }, [tag, active]);
  function close(key: string) {
    const remaining = keys.filter((k) => k !== key);
    setOpened(remaining);
    if (active === key)
      navigateDocument(
        url,
        remaining[Math.max(0, keys.indexOf(key) - 1)] || "empty",
      );
  }
  const other = t("other");
  const { count, folders } = useMemo(() => {
    const folders = new Map<string, typeof entries>();
    const needle = filter.toLowerCase();
    let count = 0;
    for (const entry of entries) {
      const { method, path, op } = entry;
      if (
        needle &&
        ![method, path, op.summary, op.operationId, ...(op.tags ?? [])]
          .join(" ")
          .toLowerCase()
          .includes(needle)
      )
        continue;
      count++;
      for (const tag of op.tags?.length ? op.tags : [other]) {
        const folder = folders.get(tag);
        if (folder) folder.push(entry);
        else folders.set(tag, [entry]);
      }
    }
    return { count, folders };
  }, [entries, filter, other]);
  const firstTag = folders.keys().next().value;
  const openTags = expandedTags ?? (tag ? [tag] : []);
  const { setOpenMobile } = useSidebar();
  const choose = (next: string) => {
    navigateDocument(url, next);
    setOpenMobile(false);
  };
  return (
    <>
      <Sidebar>
        <SidebarHeader className="gap-0 p-0">
          <div className="flex h-11 items-center gap-2 border-b px-3">
            <div className="brand-icon">
              <BookOpenText size={19} aria-hidden />
            </div>
            <GroupPicker
              groups={groups.data ?? []}
              url={url}
              onSelect={navigateDocument}
            />
          </div>
          <div className="px-3 pt-3 pb-2">
            <div className="relative">
              <Search className="absolute top-1/2 left-2.5 z-10 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={searchInput}
                className="bg-card pr-8 pl-8"
                aria-label={t("search")}
                disabled={!spec}
                placeholder={t("search")}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              {filter && (
                <ClearSearchButton
                  label={t("clearOperationSearch")}
                  onClear={() => {
                    setFilter("");
                    searchInput.current?.focus();
                  }}
                />
              )}
            </div>
          </div>
        </SidebarHeader>
        <SidebarContent id="api-navigation" className="px-3 py-2">
          {loading ? (
            <div className="catalog-loading" aria-hidden>
              {["75%", "60%", "84%", "54%", "68%"].map((width) => (
                <Skeleton key={width} style={{ width }} />
              ))}
            </div>
          ) : (
            <>
              <div className="nav-caption">
                <span>{t("endpoints")}</span>
                <span>{count}</span>
              </div>
              <Accordion
                type="multiple"
                className="catalog-folders"
                key={url + ":" + filter}
                {...(filter
                  ? { defaultValue: firstTag ? [firstTag] : [] }
                  : {
                      value: openTags,
                      onValueChange: setExpandedTags,
                    })}
              >
                {Array.from(folders, ([tag, endpoints]) => (
                  <AccordionItem value={tag} key={tag} className="border-0">
                    <AccordionTrigger className="catalog-folder">
                      <Folder className="folder-closed" />
                      <FolderOpen className="folder-open" />
                      <span className="min-w-0 flex-1 truncate" title={tag}>
                        {tag}
                      </span>
                      <span className="folder-count">{endpoints.length}</span>
                    </AccordionTrigger>
                    {(filter || openTags.includes(tag)) && (
                      <AccordionContent className="pb-1">
                        <SidebarMenu>
                          <EndpointLinks
                            endpoints={endpoints}
                            current={current}
                            choose={choose}
                          />
                        </SidebarMenu>
                      </AccordionContent>
                    )}
                  </AccordionItem>
                ))}
              </Accordion>
              {!count && spec && (
                <p className="p-2 text-sm text-muted-foreground">
                  {t("noMatch")}
                </p>
              )}
            </>
          )}
        </SidebarContent>
        <SidebarFooter className="border-t p-2">
          <ManagementMenu
            document={spec ? doc.data : undefined}
            locale={locale}
            changeLocale={changeLocale}
            openModels={() => choose("models")}
            openShared={() => choose("shared")}
            key={url}
          />
        </SidebarFooter>
      </Sidebar>
      <SidebarInset className="min-h-0 min-w-0 overflow-hidden bg-background">
        <Tabs
          value={active}
          onValueChange={choose}
          className="min-h-0 flex-1 gap-0"
        >
          <header className="workspace-bar">
            <SidebarTrigger />
            <Separator orientation="vertical" className="mx-1 h-4!" />
            {loading && <Skeleton className="h-7 w-36" aria-hidden />}
            {!loading && !!keys.length && (
              <DocumentTabStrip active={active}>
                <TabsList
                  variant="line"
                  className="opened-tabs"
                  aria-label={t("openedDocs")}
                >
                  {keys.map((key) => {
                    const entry = byKey?.get(key);
                    const label =
                      entry?.op.summary ||
                      entry?.path ||
                      t(key === "shared" ? "globalParams" : "models");
                    return (
                      <div
                        className="opened-tab"
                        data-current={active === key}
                        key={key}
                      >
                        <TabsTrigger value={key} title={label}>
                          {entry ? (
                            <FileCode2 className="size-3.5" aria-hidden />
                          ) : key === "shared" ? (
                            <SlidersHorizontal />
                          ) : (
                            <Boxes />
                          )}
                          <span className="truncate">{label}</span>
                          {entry && (
                            <span className={"method " + entry.method}>
                              {entry.method}
                            </span>
                          )}
                        </TabsTrigger>
                        <Button
                          className="tab-close"
                          size="icon-xs"
                          variant="ghost"
                          aria-label={t("close") + " " + label}
                          onClick={() => close(key)}
                        >
                          <X />
                        </Button>
                      </div>
                    );
                  })}
                </TabsList>
              </DocumentTabStrip>
            )}
          </header>
          {failure ? (
            <div role="alert">
              {failure.message}{" "}
              <Button
                variant="outline"
                onClick={() =>
                  groups.error ? groups.refetch() : doc.refetch()
                }
              >
                {t("retry")}
              </Button>
            </div>
          ) : loading ? (
            <div className="workspace-loading" aria-busy="true">
              <div className="loading-outline" aria-hidden>
                <Skeleton className="h-3 w-1/4" />
                <Skeleton className="h-6 w-1/3" />
                <Skeleton className="mt-1 h-8 w-full" />
                <div className="loading-panels">
                  <Skeleton />
                  <Skeleton />
                </div>
              </div>
              <div className="loading-status" role="status">
                <LoaderCircle aria-hidden />
                {groupName
                  ? t("loadingGroup", { group: groupName })
                  : t("loading")}
              </div>
            </div>
          ) : (route.group && !url) ||
            (spec && route.tab && route.tab !== "empty" && !active) ? (
            <p role="status" className="p-6 text-muted-foreground">
              {t("linkUnavailable")}
            </p>
          ) : !spec ? (
            <p className="p-6">{t("empty")}</p>
          ) : (
            <>
              {!keys.length && (
                <p className="p-6 text-muted-foreground">
                  {entries.length ? t("chooseDoc") : t("empty")}
                </p>
              )}
              {keys.map((key) => {
                const entry = byKey?.get(key);
                return (
                  <TabsContent
                    forceMount
                    key={key}
                    value={key}
                    className="document-scroll"
                  >
                    <div className="doc-canvas">
                      {key === "shared" ? (
                        <SharedParameters
                          key={url}
                          initial={shared}
                          save={save}
                        />
                      ) : key === "models" ? (
                        <>
                          <h1>{t("models")}</h1>
                          <Accordion type="multiple" className="model-list">
                            {Object.keys(spec.components?.schemas || {}).map(
                              (name) => (
                                <AccordionItem key={name} value={name}>
                                  <AccordionTrigger>{name}</AccordionTrigger>
                                  <AccordionContent className="h-auto [&_p:not(:last-child)]:mb-0">
                                    <div className="field-card">
                                      {doc.data && (
                                        <ModelDetail
                                          document={doc.data}
                                          revision={doc.dataUpdatedAt}
                                          name={name}
                                        />
                                      )}
                                    </div>
                                  </AccordionContent>
                                </AccordionItem>
                              ),
                            )}
                          </Accordion>
                          {!Object.keys(spec.components?.schemas || {})
                            .length && <p>{t("noModels")}</p>}
                        </>
                      ) : entry && doc.data ? (
                        <OperationDetail
                          key={url + key}
                          shared={shared}
                          auth={auth}
                          setAuth={setAuth}
                          item={entry}
                          document={doc.data}
                          revision={doc.dataUpdatedAt}
                        />
                      ) : (
                        <p>{t("empty")}</p>
                      )}
                    </div>
                  </TabsContent>
                );
              })}
            </>
          )}
        </Tabs>
      </SidebarInset>
    </>
  );
}
function EndpointLinks({
  endpoints,
  current,
  choose,
}: {
  endpoints: ReturnType<typeof operationCatalog>;
  current?: ReturnType<typeof operationCatalog>[number];
  choose: (key: string) => void;
}) {
  return endpoints.map((e) => (
    <SidebarMenuItem key={e.method + e.path}>
      <SidebarMenuButton
        isActive={current === e}
        onClick={() => choose(e.method + e.path)}
        title={e.op.summary || e.path}
        className="endpoint-link"
      >
        <span className={"method " + e.method}>{e.method}</span>
        <span>{e.op.summary || e.path}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  ));
}
export default function Page() {
  const [callback, setCallback] = useState(false);
  const done = useCallback(() => setCallback(true), []);
  const [locale, changeLocale] = useState("zh-CN");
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
  );
  return (
    <QueryClientProvider client={client}>
      <OAuthCallback authorize={done} />
      <NextIntlClientProvider
        locale={locale}
        timeZone="UTC"
        messages={locale === "zh-CN" ? zh : en}
      >
        {!callback && (
          <ThemeProvider attribute="class" defaultTheme="system">
            <ResizableSidebarLayout>
              <Workspace
                locale={locale}
                changeLocale={(l) => {
                  changeLocale(l);
                  document.documentElement.lang = l;
                }}
              />
            </ResizableSidebarLayout>
          </ThemeProvider>
        )}
      </NextIntlClientProvider>
    </QueryClientProvider>
  );
}
