import { useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { AlertDialog } from "radix-ui";
import { Inbox, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { OptionSelect } from "../doc/option-select";
import { SplitWorkbench } from "../doc/split-workbench";
import { Copy } from "../doc/reference-examples";
import SourceEditor from "../doc/source-editor";
import {
  pretty,
  requiredFirst,
  isRequiredProperty,
  sample,
  schemaObject,
  type Schema,
  type SchemaDefinition,
} from "../openapi";
import { api, McpApiError, type Entry } from "./api";

function asArguments(raw: string): Record<string, unknown> | undefined {
  try {
    const value = JSON.parse(raw);
    if (value && typeof value === "object" && !Array.isArray(value))
      return value;
  } catch {}
}
const draft = z.object({ raw: z.string().refine((raw) => !!asArguments(raw)) });
type Result = {
  isError?: boolean;
  content?: { type: string; text?: string; data?: string; mimeType?: string }[];
  structuredContent?: unknown;
  messages?: unknown;
  contents?: unknown;
};
export function NativeWorkbench({
  active,
  entry,
  group,
  method,
  target,
  schema,
  initial,
}: {
  active: boolean;
  entry: Entry;
  group: string;
  method: string;
  target: string;
  schema: Schema;
  initial: string;
}) {
  const t = useTranslations();
  const props = requiredFirst(
    Object.entries(
      (schema.properties ?? {}) as Record<string, SchemaDefinition>,
    ),
    ([key]) => isRequiredProperty(schema, key),
  );
  const simple =
    props.length > 0 &&
    props.every(([, def]) =>
      ["string", "integer", "number", "boolean"].includes(
        String(schemaObject(def).type),
      ),
    );
  const [tab, setTab] = useState(simple ? "params" : "json");
  const sendButton = useRef<HTMLButtonElement>(null);
  const form = useForm({
    resolver: zodResolver(draft),
    defaultValues: { raw: initial },
  });
  const raw = form.watch("raw");
  const values = asArguments(raw);
  const run = useMutation({
    mutationFn: ({ raw, confirmed }: { raw: string; confirmed: boolean }) =>
      api<{ durationMs: number; result: Result }>(
        "groups/" + group + "/" + method,
        {
          serverId: entry.server,
          name: entry.item.uri ?? entry.item.name,
          template: entry.item.uriTemplate,
          arguments: JSON.parse(raw),
          confirmed,
        },
      ),
  });
  const needsConfirmation =
    method === "tools/call" && run.variables?.confirmed === false &&
    run.error instanceof McpApiError && run.error.status === 409 &&
    run.error.detail === "Tool confirmation required";
  const failure = needsConfirmation ? null : run.error;
  const result = run.data?.result;
  const rawResult = result ? pretty(result) : "";
  function update(value: string) {
    form.setValue("raw", value, { shouldValidate: form.formState.isSubmitted });
    if (needsConfirmation) run.reset();
  }
  function updateField(name: string, value: unknown) {
    update(pretty({ ...values, [name]: value }));
  }
  return (
    <div className="console-workbench">
      <form
        className="console-command"
        onSubmit={form.handleSubmit(({ raw }) =>
          run.mutate({ raw, confirmed: false }),
        )}
      >
        <div className="address-bar">
          <span className="method">{method}</span>
          <Input readOnly value={target} aria-label={t("requestAddress")} />
          <Copy text={target} />
        </div>
        <Button ref={sendButton} type="submit" disabled={run.isPending}>
          <Play />
          {run.isPending ? t("sending") : t("send")}
        </Button>
      </form>
      <AlertDialog.Root
        open={active && needsConfirmation && run.variables?.raw === raw}
        onOpenChange={(open) => { if (!open) run.reset(); }}
      >
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-50 bg-black/20 backdrop-blur-xs" />
          <AlertDialog.Content
            className="fixed left-1/2 top-1/2 z-50 grid w-[min(26rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 gap-3 rounded-xl border bg-popover p-5 text-popover-foreground shadow-lg"
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              sendButton.current?.focus();
            }}
          >
            <AlertDialog.Title className="text-base font-semibold">
              {t("mcp.confirmToolTitle")}
            </AlertDialog.Title>
            <AlertDialog.Description className="break-words text-sm leading-6 text-muted-foreground">
              {t("mcp.confirmToolDescription", { server: entry.server, tool: target })}
            </AlertDialog.Description>
            <div className="mt-2 flex justify-end gap-2">
              <AlertDialog.Cancel asChild>
                <Button variant="outline" size="sm">{t("mcp.cancel")}</Button>
              </AlertDialog.Cancel>
              <Button
                size="sm"
                clickGuard
                onClick={() => {
                  if (needsConfirmation && run.variables?.raw === raw)
                    run.mutate({ raw: run.variables.raw, confirmed: true });
                }}
              >
                {t("mcp.confirm")}
              </Button>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
      <SplitWorkbench
        request={
          <Tabs className="console-pane" value={tab} onValueChange={setTab}>
            <div className="pane-bar">
              <TabsList
                variant="line"
                className="console-tabs"
                aria-label={t("params")}
              >
                {simple && (
                  <TabsTrigger value="params" disabled={!values}>
                    Params
                  </TabsTrigger>
                )}
                <TabsTrigger value="json">JSON</TabsTrigger>
              </TabsList>
              <div className="flex items-center gap-1">
                <Copy text={raw} />
                <Button
                  size="icon-xs"
                  variant="ghost"
                  aria-label={t("mcp.reset")}
                  title={t("mcp.reset")}
                  onClick={() => {
                    update(initial);
                    run.reset();
                  }}
                >
                  <RotateCcw />
                </Button>
              </div>
            </div>
            {form.formState.errors.raw && (
              <p role="alert">{t("mcp.invalid")}</p>
            )}
            {simple && (
              <TabsContent value="params" className="console-content">
                <div className="request-fields">
                  <section className="debug-fields">
                    <header>
                      <h3>{t("mcp.input")}</h3>
                    </header>
                    <Table className="draft-table">
                      <colgroup>
                        <col className="enabled-column" />
                        <col className="w-1/3" />
                        <col />
                      </colgroup>
                      <TableHeader>
                        <TableRow>
                          <TableHead />
                          <TableHead>{t("name")}</TableHead>
                          <TableHead>{t("value")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {props.map(([name, definition]) => {
                          const def = schemaObject(definition),
                            required = isRequiredProperty(schema, name);
                          const value = values?.[name],
                            choices = Array.isArray(def.enum)
                              ? def.enum
                              : def.type === "boolean"
                                ? [true, false]
                                : undefined;
                          const description =
                            typeof def.description === "string"
                              ? def.description
                              : undefined;
                          return (
                            <TableRow
                              className="draft-row"
                              data-enabled={value !== undefined}
                              key={name}
                            >
                              <TableCell>
                                <Checkbox
                                  aria-label={t("includeParam", { name })}
                                  checked={value !== undefined}
                                  onCheckedChange={(on) =>
                                    updateField(
                                      name,
                                      on ? sample(def) : undefined,
                                    )
                                  }
                                />
                              </TableCell>
                              <TableCell>
                                <span
                                  className="break-all px-1.5 text-[13px]"
                                  title={description}
                                >
                                  {name}
                                  {required && (
                                    <span
                                      className="ml-1 text-destructive"
                                      aria-label={t("required")}
                                    >
                                      *
                                    </span>
                                  )}
                                </span>
                              </TableCell>
                              <TableCell>
                                {choices ? (
                                  <OptionSelect
                                    label={name}
                                    value={JSON.stringify(value) ?? ""}
                                    onChange={(v) =>
                                      updateField(name, JSON.parse(v))
                                    }
                                    options={choices.map((v: unknown) => ({
                                      label: String(v),
                                      value: JSON.stringify(v),
                                    }))}
                                  />
                                ) : (
                                  <Input
                                    type={
                                      def.type === "number" ||
                                      def.type === "integer"
                                        ? "number"
                                        : "text"
                                    }
                                    step={def.type === "integer" ? 1 : "any"}
                                    value={String(value ?? "")}
                                    aria-label={name}
                                    placeholder={description || t("value")}
                                    title={description}
                                    onChange={(e) =>
                                      updateField(
                                        name,
                                        e.target.type === "number"
                                          ? e.target.value === ""
                                            ? undefined
                                            : e.target.valueAsNumber
                                          : e.target.value,
                                      )
                                    }
                                  />
                                )}
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </section>
                </div>
              </TabsContent>
            )}
            <TabsContent value="json" className="console-content">
              <Controller
                control={form.control}
                name="raw"
                render={({ field }) => (
                  <SourceEditor
                    language="json"
                    label={t("mcp.input")}
                    value={field.value}
                    onChange={update}
                  />
                )}
              />
            </TabsContent>
          </Tabs>
        }
        response={
          <Tabs defaultValue="response" className="console-pane">
            <div className="pane-bar">
              <TabsList
                variant="line"
                className="console-tabs"
                aria-label={t("serverResponse")}
              >
                <TabsTrigger value="response">Response</TabsTrigger>
                <TabsTrigger value="raw">Raw JSON</TabsTrigger>
              </TabsList>
              {run.data && (
                <div className="response-stats">
                  <strong data-success={!result?.isError}>
                    {t(result?.isError ? "mcp.failed" : "mcp.success")}
                  </strong>
                  <span>{run.data.durationMs} ms</span>
                </div>
              )}
            </div>
            {failure && <p role="alert">{failure.message}</p>}
            {["response", "raw"].map((view) => (
              <TabsContent key={view} value={view} className="console-content">
                {result ? (
                  <div className="payload-view">
                    <div className="payload-tools">
                      <span className="ml-auto" />
                      <Copy text={rawResult} label={t("copyResponse")} />
                    </div>
                    {view === "raw" ? (
                      <SourceEditor
                        language="json"
                        label="Raw JSON"
                        value={rawResult}
                      />
                    ) : (
                      <div className="p-3">
                        {result.content?.map((c, i) =>
                          c.type === "image" &&
                          /^image\/(png|gif|webp|jpeg)$/.test(
                            c.mimeType || "",
                          ) ? (
                            <img
                              key={i}
                              alt={entry.item.name}
                              className="max-h-64"
                              src={"data:" + c.mimeType + ";base64," + c.data}
                            />
                          ) : (
                            <pre key={i}>{c.text ?? pretty(c)}</pre>
                          ),
                        )}
                        {(result.structuredContent !== undefined ||
                          !result.content?.length) && (
                          <SourceEditor
                            language="json"
                            label={t("mcp.result")}
                            value={pretty(
                              result.structuredContent ??
                                result.messages ??
                                result.contents ??
                                result,
                            )}
                          />
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  !failure && (
                    <div className="response-empty">
                      <Inbox />
                      <p>{run.isPending ? t("sending") : t("awaitResponse")}</p>
                    </div>
                  )
                )}
              </TabsContent>
            ))}
          </Tabs>
        }
      />
    </div>
  );
}
