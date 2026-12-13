import {
  Table,
  TableBody,
  TableRow,
  TableHead,
  TableHeader,
  TableCell,
} from "@/components/ui/table";
import dynamic from "next/dynamic";
import { useEffect, useState, useMemo } from "react";
import { useTranslations } from "next-intl";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import DOMPurify from "dompurify";
import { Download, Inbox, Trash2, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OptionSelect } from "./option-select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Copy } from "./reference-examples";
import {
  clearHistory,
  listHistory,
  readHistory,
  type Exchange,
  type HeaderPairs,
} from "./debug-history";
export const SourceEditor = dynamic(() => import("./source-editor"), {
  ssr: false,
});

export function formatJson(text: string) {
  JSON.parse(text);
  // Preserve numeric literals and escaped strings exactly as received.
  const tokens =
    text.match(/"(?:\\.|[^"\\])*"|[{}\[\],:]|[^\s{}\[\],:]+/g) || [];
  let depth = 0;
  const newline = () => "\n" + "  ".repeat(depth);
  return tokens
    .map((token, i) => {
      if (token === "{" || token === "[") {
        depth++;
        return token + (["}", "]"].includes(tokens[i + 1]) ? "" : newline());
      }
      if (token === "}" || token === "]") {
        depth--;
        return (["{", "["].includes(tokens[i - 1]) ? "" : newline()) + token;
      }
      if (token === ",") return "," + newline();
      if (token === ":") return ": ";
      return token;
    })
    .join("");
}
function size(bytes: number) {
  return bytes < 1024
    ? bytes + " B"
    : bytes < 1048576
      ? (bytes / 1024).toFixed(1) + " KiB"
      : (bytes / 1048576).toFixed(2) + " MiB";
}
function HeaderTable({ headers }: { headers: HeaderPairs }) {
  const t = useTranslations();
  return (
    <div className="wire-header-wrap">
      <Table className="wire-headers">
        <TableHeader>
          <TableRow>
            <TableHead>{t("name")}</TableHead>
            <TableHead>{t("value")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {headers.map(([k, v]) => (
            <TableRow key={k}>
              <TableCell>{k}</TableCell>
              <TableCell>{v}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
const formats = [
  "JSON",
  "HTML",
  "XML",
  "JavaScript",
  "Raw",
  "Hex",
  "Base64",
] as const;
type Format = (typeof formats)[number];
function detect(blob: Blob): Format {
  const type = blob.type.toLowerCase();
  if (type.includes("json")) return "JSON";
  if (type.includes("html")) return "HTML";
  if (type.includes("xml")) return "XML";
  if (type.includes("javascript")) return "JavaScript";
  return /^(image|video|audio)\/|octet-stream|application\/(pdf|zip)/.test(type)
    ? "Hex"
    : "Raw";
}
async function representation(payload: Blob, format: Format) {
  if (format === "Hex" || format === "Base64") {
    const bytes = new Uint8Array(await payload.arrayBuffer());
    if (format === "Hex") {
      const lines = [];
      for (let pos = 0; pos < bytes.length; pos += 16)
        lines.push(
          pos.toString(16).padStart(8, "0") +
            "  " +
            Array.from(bytes.subarray(pos, pos + 16), (v) =>
              v.toString(16).padStart(2, "0"),
            ).join(" "),
        );
      return lines.join("\n");
    }
    const chunks = [];
    for (let i = 0; i < bytes.length; i += 0x6000)
      chunks.push(btoa(String.fromCharCode(...bytes.subarray(i, i + 0x6000))));
    return chunks.join("");
  }
  const text = await payload.text();
  if (format === "JSON")
    try {
      return formatJson(text);
    } catch {
      /* Show malformed JSON verbatim. */
    }
  return text;
}
function HtmlPreview({ text }: { text: string }) {
  const t = useTranslations();
  const html = useMemo(
    () =>
      "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'\"><style>body{font:14px system-ui;overflow-wrap:anywhere;color:#26272b}table,th,td{border:1px solid #ccc;border-collapse:collapse;padding:5px}</style>" +
      DOMPurify.sanitize(text, {
        ALLOWED_TAGS: [
          "section",
          "article",
          "main",
          "div",
          "span",
          "p",
          "br",
          "pre",
          "code",
          "strong",
          "em",
          "h1",
          "h2",
          "h3",
          "h4",
          "blockquote",
          "ul",
          "ol",
          "li",
          "table",
          "thead",
          "tbody",
          "tr",
          "th",
          "td",
          "hr",
          "b",
          "i",
        ],
        ALLOWED_ATTR: ["colspan", "rowspan"],
      }),
    [text],
  );
  return (
    <iframe
      title={t("htmlPreview")}
      className="html-preview"
      sandbox=""
      referrerPolicy="no-referrer"
      srcDoc={html}
    />
  );
}
function download(exchange: Exchange) {
  const disposition =
    exchange.headers.find(([key]) => key === "content-disposition")?.[1] || "";
  let name =
    disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1] ||
    disposition
      .match(/filename="([^"]+)"|filename=([^;]+)/i)
      ?.slice(1)
      .find(Boolean);
  if (name) {
    try {
      name = decodeURIComponent(name);
    } catch {}
  }
  const ext =
    (
      { JSON: "json", HTML: "html", XML: "xml", JavaScript: "js" } as Record<
        string,
        string
      >
    )[detect(exchange.payload)] ||
    (exchange.payload.type.startsWith("text/") ? "txt" : "bin");
  const url = URL.createObjectURL(exchange.payload);
  const a = document.createElement("a");
  a.href = url;
  a.download = (name || "response." + ext).replace(/[\\/:*?"<>|]/g, "_");
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function Payload({ exchange }: { exchange: Exchange }) {
  const t = useTranslations(),
    [format, setFormat] = useState<Format>(() => detect(exchange.payload)),
    [preview, setPreview] = useState(false);
  const [view, setView] = useState<{
    value: string;
    blob: Blob;
    format: Format;
  }>();
  useEffect(() => {
    let current = true;
    representation(exchange.payload, format).then((value) => {
      if (current) setView({ value, blob: exchange.payload, format });
    });
    return () => {
      current = false;
    };
  }, [exchange.payload, format]);
  const text =
    view?.blob === exchange.payload && view.format === format ? view.value : "";
  return (
    <div className="payload-view">
      <div className="payload-tools">
        <OptionSelect
          label={t("responseFormat")}
          value={format}
          options={formats}
          onChange={(v) => setFormat(v as Format)}
        />
        {format === "HTML" && (
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={preview}
            onClick={() => setPreview((v) => !v)}
          >
            {t("previewHtml")}
          </Button>
        )}
        <span className="ml-auto" />
        <Copy text={text} label={t("copyResponse")} />
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={t("downloadResponse")}
          title={t("downloadResponse")}
          onClick={() => download(exchange)}
        >
          <Download />
        </Button>
      </div>
      {exchange.error && <p role="alert">{exchange.error}</p>}
      {exchange.payload.size === 0 ? (
        <p className="pane-note">{t("emptyBody")}</p>
      ) : preview && format === "HTML" ? (
        <HtmlPreview text={text} />
      ) : (
        <SourceEditor
          language={format.toLowerCase()}
          label={t("serverResponse")}
          value={text}
        />
      )}
    </div>
  );
}
function TimelineDetails({ id }: { id: number }) {
  const t = useTranslations();
  const query = useQuery({
    queryKey: ["exchange", id],
    queryFn: async () => (await readHistory(id)) ?? null,
  });
  const x = query.data;
  if (!x) return <p>{query.error?.message || t("loading")}</p>;
  return (
    <Tabs defaultValue="request" className="timeline-details">
      <TabsList variant="line">
        {["request", "response", "network"].map((k) => (
          <TabsTrigger key={k} value={k}>
            {t("trace" + k)}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="request">
        <code>
          {x.method} {x.url}
        </code>
        <HeaderTable headers={x.requestHeaders} />
        {x.requestBody && <pre>{x.requestBody}</pre>}
      </TabsContent>
      <TabsContent value="response">
        <HeaderTable headers={x.headers} />
        <Payload exchange={x} />
      </TabsContent>
      <TabsContent value="network">
        <HeaderTable
          headers={[
            [t("startedAt"), new Date(x.started).toLocaleString()],
            [t("elapsed"), x.elapsed + " ms"],
            ...(x.headersAt === undefined
              ? []
              : [[t("headersAt"), x.headersAt + " ms"] as [string, string]]),
            [t("responseSize"), size(x.payload.size)],
            ["URL", x.responseUrl || x.url],
          ]}
        />
      </TabsContent>
    </Tabs>
  );
}
function Timeline({ scope }: { scope: string }) {
  const t = useTranslations(),
    client = useQueryClient(),
    [selected, select] = useState<number>();
  const key = ["debug-timeline", scope];
  const records = useQuery({
    queryKey: key,
    queryFn: () => listHistory(scope),
  });
  const clear = useMutation({
    mutationFn: () => clearHistory(scope),
    onSuccess: () => {
      select(undefined);
      client.invalidateQueries({ queryKey: key });
    },
  });
  return (
    <div className="timeline-list">
      <div className="timeline-tools">
        <span>
          {records.data?.length ?? 0} {t("recordUnit")}
        </span>
        <Button
          variant="ghost"
          size="sm"
          disabled={!records.data?.length || clear.isPending}
          onClick={() => clear.mutate()}
        >
          <Trash2 />
          {t("clearTimeline")}
        </Button>
      </div>
      {(records.error || clear.error) && (
        <p role="alert">{(records.error || clear.error)?.message}</p>
      )}
      {records.data?.map((r) => (
        <div key={r.id}>
          <button
            type="button"
            className="trace-summary"
            aria-expanded={selected === r.id}
            onClick={() => select(selected === r.id ? undefined : r.id)}
          >
            <ChevronRight />
            <b>{r.status || "ERR"}</b>
            <span>{r.method}</span>
            <code title={r.url}>{r.url}</code>
            <time title={new Date(r.started).toLocaleString()}>
              {new Date(r.started).toLocaleTimeString()}
            </time>
          </button>
          {selected === r.id && <TimelineDetails id={r.id} />}
        </div>
      ))}
    </div>
  );
}
export function ResponseView({
  scope,
  exchange,
  pending,
  problem,
}: {
  scope: string;
  exchange?: Exchange;
  pending: boolean;
  problem?: string;
}) {
  const t = useTranslations();
  return (
    <Tabs defaultValue="response" className="console-pane">
      <div className="pane-bar">
        <TabsList
          variant="line"
          className="console-tabs"
          aria-label={t("serverResponse")}
        >
          <TabsTrigger value="response">Response</TabsTrigger>
          <TabsTrigger value="headers">
            Headers {exchange && <sup>{exchange.headers.length}</sup>}
          </TabsTrigger>
          <TabsTrigger value="timeline">Timeline</TabsTrigger>
        </TabsList>
        {exchange && (
          <div className="response-stats">
            <strong
              data-success={exchange.status >= 200 && exchange.status < 400}
            >
              {exchange.status || "ERR"} {exchange.statusText}
            </strong>
            <span>{exchange.elapsed} ms</span>
            <span>{size(exchange.payload.size)}</span>
          </div>
        )}
      </div>
      {problem && <p role="alert">{problem}</p>}
      <TabsContent value="response" className="console-content">
        {exchange ? (
          <Payload key={exchange.started} exchange={exchange} />
        ) : (
          <div className="response-empty">
            <Inbox />
            <p>{pending ? t("sending") : t("awaitResponse")}</p>
          </div>
        )}
      </TabsContent>
      <TabsContent value="headers" className="console-content">
        <HeaderTable headers={exchange?.headers || []} />
      </TabsContent>
      <TabsContent value="timeline" className="console-content">
        <Timeline scope={scope} />
      </TabsContent>
    </Tabs>
  );
}
