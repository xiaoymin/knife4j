import { OptionSelect } from "./option-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Play, Code2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Controller, useController, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Fragment, useRef, useEffect, useState, useMemo } from "react";
import {
  activeRows,
  syncSharedParameters,
  initialDraft,
  draftSchema,
  initialBody,
  requestBody,
  requestTarget,
  newRow,
  type Draft,
} from "./request-draft";
import {
  binaryBody,
  binaryMedia,
  isFormMedia,
  mediaType,
  multipart,
  urlencoded,
} from "../request-media";
import { OAuthLogin } from "./oauth";
import { DebugFields } from "./debug-fields";
import { SplitWorkbench } from "./split-workbench";
import { SourceEditor, formatJson, ResponseView } from "./response-view";
import { saveExchange, type Exchange } from "./debug-history";
import { Copy } from "./reference-examples";
import type { SharedParameter } from "./shared-parameter-store";
import type { Entry, Spec } from "../openapi";

export type OperationProps = {
  shared: SharedParameter[];
  auth: Record<string, string>;
  setAuth: (a: Record<string, string>) => void;
  entry: Entry;
  spec: Spec;
  source: string;
};
export function Workbench({
  entry,
  spec,
  shared,
  auth,
  setAuth,
  source,
  servers,
  server,
  setServer,
  requestMethod,
  setRequestMethod,
}: OperationProps & {
  servers: { url: string }[];
  server: string;
  setServer: (url: string) => void;
  requestMethod: string;
  setRequestMethod: (method: string) => void;
}) {
  const t = useTranslations();
  const { op, params } = entry;
  const schemes = Object.entries(spec.components?.securitySchemes || {}).filter(
    ([name, s]) =>
      s.in !== "cookie" &&
      (op.security ?? spec.security ?? []).some(
        (requirement) => name in requirement,
      ),
  );
  const content = op.requestBody?.content || {};
  const [defaults] = useState(() => initialDraft(entry, shared));
  const form = useForm<Draft>({
    resolver: zodResolver(draftSchema),
    defaultValues: defaults,
  });
  const previousShared = useRef(shared);
  useEffect(() => {
    if (shared === previousShared.current) return;
    for (const [field, location] of [
      ["query", "query"],
      ["headers", "header"],
    ] as const) {
      form.setValue(
        field,
        syncSharedParameters(
          form.getValues(field),
          entry,
          location,
          previousShared.current,
          shared,
        ),
      );
    }
    previousShared.current = shared;
  }, [entry, form, shared]);
  const { field: bodyField } = useController({
    name: "body",
    control: form.control,
  });
  function patchBody(patch: Partial<Draft["body"]>) {
    bodyField.onChange({ ...bodyField.value, ...patch });
  }
  const media = form.watch("media");
  const bodies = useRef(new Map<string, Draft["body"]>());
  const hasBody = !["GET", "HEAD"].includes(requestMethod);
  function switchMedia(next: string) {
    bodies.current.set(media, form.getValues("body"));
    form.setValue("media", next);
    form.setValue(
      "body",
      bodies.current.get(next) ?? initialBody(content, next),
    );
  }
  const client = useQueryClient();
  const scope = JSON.stringify([source, entry.method, entry.path]);
  const paths = JSON.stringify(form.watch("paths"));
  const endpoint = useMemo(
    () => requestTarget(entry, spec, server, source, JSON.parse(paths)),
    [entry, spec, server, source, paths],
  );
  const [addressBase, setAddressBase] = useState<{
    endpoint: string;
    base: string;
  }>();
  const [addressEdit, setAddressEdit] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const base =
    addressBase?.endpoint === endpoint.href ? addressBase.base : endpoint.href;
  const target = new URL(base);
  const query = form.watch("query"),
    headerRows = form.watch("headers");
  const useAuth = target.origin === endpoint.origin;
  for (const [key, s] of schemes) {
    if (
      useAuth &&
      s.in === "query" &&
      s.name &&
      auth[key] &&
      !query.some((r) => r.name === s.name)
    )
      target.searchParams.set(s.name, auth[key]);
  }
  for (const r of activeRows(query))
    target.searchParams.append(r.name, r.value);
  function commitAddress() {
    if (addressEdit === null) return true;
    if (addressEdit !== target.href) {
      try {
        const parsed = new URL(addressEdit, endpoint);
        if (
          !addressEdit.trim() ||
          !["http:", "https:"].includes(parsed.protocol)
        )
          throw new Error();
        const remaining = [...query];
        const rows = Array.from(parsed.searchParams, ([name, value]) => {
          const idx = remaining.findIndex((r) => r.name === name);
          return idx < 0
            ? newRow(name, value)
            : { ...remaining.splice(idx, 1)[0], value, enabled: true };
        });
        form.setValue("query", [
          ...rows,
          ...remaining.map((r) => ({ ...r, enabled: false })),
        ]);
        parsed.search = "";
        parsed.hash = "";
        setAddressBase({ endpoint: endpoint.href, base: parsed.href });
      } catch {
        setInvalid(true);
        return false;
      }
    }
    setInvalid(false);
    setAddressEdit(null);
    return true;
  }
  const [tab, setTab] = useState(
      hasBody &&
        media &&
        (mediaType(media) === multipart ||
          binaryBody(media, content[media]?.schema) ||
          !activeRows(defaults.query).length)
        ? "body"
        : "params",
    ),
    [showCurl, setShowCurl] = useState(false),
    [bodyError, setBodyError] = useState("");
  const mutation = useMutation({
    mutationFn: async ({ draft, url }: { draft: Draft; url: string }) => {
      const clock = performance.now();
      const record: Exchange = {
        scope,
        started: Date.now(),
        elapsed: 0,
        method: requestMethod,
        url,
        status: 0,
        statusText: "",
        requestHeaders: [],
        requestBody: "",
        headers: [],
        payload: new Blob(),
      };
      let curl = "";
      try {
        const headers = new Headers();
        if (new URL(url).origin === endpoint.origin) {
          for (const [key, s] of schemes) {
            const name = s.type === "apiKey" ? s.name : "Authorization";
            if (
              name &&
              s.in !== "query" &&
              auth[key] &&
              !draft.headers.some(
                (r) => r.name.toLowerCase() === name.toLowerCase(),
              )
            )
              headers.set(name, auth[key]);
          }
        }
        for (const row of activeRows(draft.headers))
          headers.append(row.name, row.value);
        const body = hasBody
          ? requestBody(draft, content[draft.media]?.schema)
          : undefined;
        if (body instanceof FormData) headers.delete("Content-Type");
        else if (
          body !== undefined &&
          draft.media !== "raw" &&
          !headers.has("Content-Type")
        )
          headers.set("Content-Type", draft.media);
        const req = new Request(url, { method: requestMethod, headers, body });
        record.requestHeaders = Array.from(req.headers);
        const quote = (v: string) => "'" + v.replaceAll("'", "'\\''") + "'";
        const args = [
          "curl -X " + requestMethod,
          quote(url),
          ...Array.from(headers, ([k, v]) => "-H " + quote(k + ": " + v)),
        ];
        if (body instanceof FormData) {
          const fields = [];
          for (const [k, v] of body) {
            fields.push([
              k,
              typeof v === "string"
                ? v
                : { name: v.name, type: v.type, size: v.size },
            ]);
            args.push(
              typeof v === "string"
                ? "--form-string " + quote(k + "=" + v)
                : "--form " + quote(k + "=@" + v.name),
            );
          }
          record.requestBody = JSON.stringify(fields, null, 2);
        } else if (body instanceof File) {
          args.push("--data-binary " + quote("@" + body.name));
          record.requestBody = JSON.stringify(
            { name: body.name, type: body.type, size: body.size },
            null,
            2,
          );
        } else if (body !== undefined) {
          record.requestBody = String(body);
          args.push("--data-raw " + quote(record.requestBody));
        }
        curl = args.join(" ");
        const res = await fetch(req);
        record.headersAt = Math.round(performance.now() - clock);
        record.status = res.status;
        record.statusText = res.statusText;
        record.responseUrl = res.url;
        record.headers = Array.from(res.headers);
        record.payload = await res.blob();
      } catch (e) {
        record.error = e instanceof Error ? e.message : String(e);
      }
      record.elapsed = Math.round(performance.now() - clock);
      let historyError = "";
      try {
        await saveExchange(record);
        await client.invalidateQueries({ queryKey: ["debug-timeline", scope] });
      } catch {
        historyError = t("historyFailed");
      }
      return { record, curl, historyError };
    },
  });
  const mediaNames: Record<string, string> = {
    [multipart]: "Multipart Form",
    [urlencoded]: "Form URL Encoded",
    "application/json": "JSON",
    "application/xml": "XML",
    "text/plain": "Text",
    "application/sparql-query": "SPARQL",
    raw: "Raw",
    [binaryMedia]: "File / Binary",
    "": t("noBody"),
  };
  const fields = (name: "query" | "headers", title: string) => (
    <Controller
      control={form.control}
      name={name}
      render={({ field }) => (
        <DebugFields
          title={title}
          rows={field.value}
          onChange={field.onChange}
        />
      )}
    />
  );
  const send = form.handleSubmit((draft) => {
    if (commitAddress())
      mutation.mutate({
        draft,
        url:
          addressEdit === null
            ? target.href
            : new URL(addressEdit, endpoint).href,
      });
  });
  return (
    <div className="console-workbench">
      <form className="console-command" onSubmit={send}>
        <div className="address-bar">
          <OptionSelect
            label={t("httpMethod")}
            value={requestMethod}
            onChange={setRequestMethod}
            className={"method-select " + requestMethod.toLowerCase()}
            options={Array.from(
              new Set([
                entry.method.toUpperCase(),
                "GET",
                "POST",
                "PUT",
                "PATCH",
                "DELETE",
                "HEAD",
                "OPTIONS",
              ]),
            )}
          />
          <Input
            aria-label={t("requestAddress")}
            aria-invalid={invalid}
            value={addressEdit ?? target.href}
            onChange={(e) => {
              setAddressEdit(e.target.value);
              setInvalid(false);
            }}
            onBlur={commitAddress}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                setAddressEdit(null);
                setInvalid(false);
              }
            }}
          />
          {mutation.data?.curl && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="cURL"
              title="cURL"
              aria-expanded={showCurl}
              onClick={() => setShowCurl(!showCurl)}
            >
              <Code2 />
            </Button>
          )}
        </div>
        <Button type="submit" disabled={mutation.isPending}>
          <Play />
          {mutation.isPending ? t("sending") : t("send")}
        </Button>
      </form>
      {invalid && <p role="alert">{t("invalidAddress")}</p>}
      {showCurl && mutation.data?.curl && (
        <div className="sent-curl">
          <pre>{mutation.data.curl}</pre>
          <Copy text={mutation.data.curl} label={t("copyCode")} />
        </div>
      )}
      <SplitWorkbench
        response={
          <ResponseView
            scope={scope}
            pending={mutation.isPending}
            exchange={mutation.data?.record}
            problem={mutation.error?.message || mutation.data?.historyError}
          />
        }
        request={
          <Tabs className="console-pane" value={tab} onValueChange={setTab}>
            <div className="pane-bar">
              <TabsList
                variant="line"
                className="console-tabs"
                aria-label={t("params")}
              >
                <TabsTrigger value="params">
                  Params
                  {activeRows(query).length > 0 && (
                    <sup>{activeRows(query).length}</sup>
                  )}
                </TabsTrigger>
                <TabsTrigger value="body">
                  Body {hasBody && media && <i />}
                </TabsTrigger>
                <TabsTrigger value="headers">
                  Headers{" "}
                  {activeRows(headerRows).length > 0 && (
                    <sup>{activeRows(headerRows).length}</sup>
                  )}
                </TabsTrigger>
              </TabsList>
              {tab === "body" && hasBody && (
                <OptionSelect
                  label={t("body")}
                  value={media || "no-body"}
                  onChange={(next) => {
                    switchMedia(next === "no-body" ? "" : next);
                    setBodyError("");
                  }}
                  options={[
                    ...Object.entries(mediaNames).map(([value, label]) => ({
                      value: value || "no-body",
                      label,
                    })),
                    ...Object.keys(content).filter((m) => !(m in mediaNames)),
                  ]}
                />
              )}
            </div>
            <TabsContent
              className="console-content request-fields"
              value="params"
            >
              {servers.length > 1 && (
                <label>
                  {t("server")}
                  <OptionSelect
                    label={t("server")}
                    value={server}
                    onChange={setServer}
                    options={servers.map((s) => s.url)}
                  />
                </label>
              )}
              {params.some((p) => p.in === "path") && (
                <section className="debug-fields debug-input-section">
                  <h3>Path</h3>
                  <div className="debug-inputs">
                    {params
                      .filter((p) => p.in === "path")
                      .map((p, i) => (
                        <label key={p.name}>
                          {p.name}
                          <Input
                            {...form.register(`paths.${i}`)}
                            placeholder={p.description}
                          />
                        </label>
                      ))}
                  </div>
                </section>
              )}
              {fields("query", "Query")}
            </TabsContent>
            <TabsContent
              className="console-content request-fields"
              value="headers"
            >
              {fields("headers", "Headers")}
              {params.some((p) => p.in === "cookie") && (
                <p className="text-xs text-muted-foreground">
                  Cookie ·{" "}
                  {params
                    .filter((p) => p.in === "cookie")
                    .map((p) => p.name)
                    .join(", ")}{" "}
                  · {t("browserCookie")}
                </p>
              )}
              {schemes.length > 0 && (
                <section className="debug-fields debug-input-section">
                  <h3>Auth</h3>
                  <div className="debug-inputs">
                    {schemes.map(([key, s]) => (
                      <Fragment key={key}>
                        <label>
                          {key} ·{" "}
                          {s.type === "apiKey" ? s.name : "Authorization"}
                          <Input
                            type="password"
                            autoComplete="off"
                            placeholder={
                              s.scheme === "bearer"
                                ? "Bearer <token>"
                                : t("secret")
                            }
                            value={auth[key] || ""}
                            onChange={(e) =>
                              setAuth({ ...auth, [key]: e.target.value })
                            }
                          />
                        </label>
                        {s.flows?.authorizationCode && (
                          <OAuthLogin
                            flow={s.flows.authorizationCode}
                            source={source}
                            onToken={(token) =>
                              setAuth({ ...auth, [key]: token })
                            }
                          />
                        )}
                      </Fragment>
                    ))}
                  </div>
                </section>
              )}
            </TabsContent>
            <TabsContent className="console-content" value="body">
              {!hasBody || !media ? (
                <p className="pane-note">
                  {hasBody
                    ? t("noBody")
                    : t("bodyUnavailable", { method: requestMethod })}
                </p>
              ) : isFormMedia(media) ? (
                <div className="request-fields">
                  <DebugFields
                    title={mediaNames[mediaType(media)] || media}
                    rows={bodyField.value.rows}
                    onChange={(rows) => patchBody({ rows })}
                    allowFiles={mediaType(media) === multipart}
                  />
                </div>
              ) : binaryBody(media, content[media]?.schema) ? (
                <div className="request-fields">
                  <label>
                    {t("fileField")}
                    <Input
                      type="file"
                      onChange={(e) => patchBody({ file: e.target.files?.[0] })}
                    />
                  </label>
                  {bodyField.value.file?.name}
                </div>
              ) : (
                <div className="payload-view">
                  {media.includes("json") && (
                    <div className="payload-tools">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          try {
                            patchBody({ raw: formatJson(bodyField.value.raw) });
                            setBodyError("");
                          } catch {
                            setBodyError(t("invalidJson"));
                          }
                        }}
                      >
                        {t("prettify")}
                      </Button>
                      {bodyError && <span role="alert">{bodyError}</span>}
                    </div>
                  )}
                  <SourceEditor
                    label={t("bodyContent")}
                    language={media}
                    value={bodyField.value.raw}
                    onChange={(raw) => {
                      patchBody({ raw });
                      setBodyError("");
                    }}
                  />
                </div>
              )}
            </TabsContent>
          </Tabs>
        }
      />
    </div>
  );
}
