import { useEffect, useRef, useState } from "react";
import { Check, Clipboard, Terminal, Braces, Code2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { OptionSelect } from "./option-select";
import { type Entry, type Spec } from "../openapi";
import { requestCode, responseExample } from "./example-code";

export function Copy({
  text,
  label,
  showLabel = false,
  icon: Icon = Clipboard,
}: {
  text: string | (() => string);
  label?: string;
  showLabel?: boolean;
  icon?: typeof Clipboard;
}) {
  const t = useTranslations();
  const [copied, setCopied] = useState(false);
  const ref = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(ref.current), []);
  async function copy() {
    const value = typeof text === "function" ? text() : text;
    let ok = false;
    try {
      await navigator.clipboard.writeText(value);
      ok = true;
    } catch {
      const el = document.createElement("textarea");
      el.value = value;
      el.style.position = "fixed";
      el.style.opacity = "0";
      const previous = document.activeElement;
      document.body.append(el);
      el.select();
      ok = document.execCommand("copy");
      el.remove();
      if (previous instanceof HTMLElement)
        previous.focus({ preventScroll: true });
    }
    if (ok) {
      setCopied(true);
      clearTimeout(ref.current);
      ref.current = setTimeout(() => setCopied(false), 1800);
    }
  }
  return (
    <Button
      type="button"
      size={showLabel ? "sm" : "icon-xs"}
      variant="ghost"
      aria-label={copied ? t("copied") : label || t("copyCode")}
      title={copied ? t("copied") : label || t("copyCode")}
      onClick={copy}
    >
      {copied ? <Check /> : <Icon />}
      {showLabel && (copied ? t("copied") : label)}
    </Button>
  );
}
function ExampleCode({ text }: { text: string }) {
  return (
    <pre tabIndex={0}>
      <code>
        {text
          .split(
            /("(?:\\.|[^"\\])*"\s*:|"(?:\\.|[^"\\])*"|'[^'\n]*'|--[\w-]+)/g,
          )
          .map((s, i) => (
            <span
              key={i}
              className={
                i % 2
                  ? s.endsWith(":") || s.startsWith("--")
                    ? "token-key"
                    : "token-string"
                  : undefined
              }
            >
              {s}
            </span>
          ))}
      </code>
    </pre>
  );
}
export function ExampleCard({
  icon: Icon,
  title,
  note,
  text,
  request,
  children,
}: {
  icon: typeof Terminal;
  title: string;
  note?: string;
  text: string;
  request?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <section
      className={request ? "reference-code request-sample" : "reference-code"}
    >
      <header>
        <Icon />
        <strong>{title}</strong>
        {note && <small>{note}</small>}
        {children}
        <Copy text={text} />
      </header>
      <ExampleCode text={text} />
    </section>
  );
}
export function ReferenceExamples({
  entry,
  status,
  responseMedia,
  spec,
  source,
  server,
}: {
  entry: Entry;
  status: string;
  responseMedia?: string;
  spec: Spec;
  source: string;
  server: string;
}) {
  const t = useTranslations();
  const types = Object.keys(entry.op.requestBody?.content || {});
  const [mime, setMime] = useState(types[0] || "");
  const content =
    responseMedia && entry.op.responses?.[status]?.content?.[responseMedia];
  const request = requestCode(entry, spec, source, server, mime);
  const example =
    content && responseMedia
      ? responseExample(content, responseMedia)
      : undefined;
  return (
    <aside className="reference-examples" aria-label={t("example")}>
      <h2 className="section-heading">
        <Code2 />
        {t("usageExamples")}
      </h2>
      <ExampleCard icon={Terminal} title="cURL" text={request} request>
        {types.length > 1 && (
          <OptionSelect
            label={t("body")}
            value={mime}
            onChange={setMime}
            options={types}
          />
        )}
      </ExampleCard>
      {example?.text !== undefined && (
        <ExampleCard
          icon={Braces}
          title={status}
          note={t(example.generated ? "generatedExample" : "responsePreview")}
          text={example.text}
        />
      )}
    </aside>
  );
}
