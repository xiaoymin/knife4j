import { useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowDownLeft, Braces, Code2, ListTree, Terminal } from "lucide-react";
import { DocumentCopyActions, ReferenceHeader } from "../doc/reference-header";
import { Copy, ExampleCard } from "../doc/reference-examples";
import { SchemaView } from "../doc/schema";
import { pretty, sample, type Schema } from "../openapi";
import { type Entry, type Group } from "./api";
import { entryMarkdown } from "./entry-markdown";
import { NativeWorkbench } from "./native-workbench";

const methods = {
  tools: "tools/call",
  prompts: "prompts/get",
  resources: "resources/read",
  templates: "resources/read",
};
export const categories = {
  tools: "Tool",
  prompts: "Prompt",
  resources: "Resource",
  templates: "Template",
};

export function Detail({
  entry,
  group,
  debug: canDebug,
  active,
}: {
  entry: Entry;
  group: Group;
  debug: boolean;
  active: boolean;
}) {
  const t = useTranslations();
  const [debug, setDebug] = useState(false);
  const [opened, setOpened] = useState(false);
  const { item, kind, server } = entry;
  const templateArgs = Array.from(
    item.uriTemplate?.matchAll(/\{([^}]+)\}/g) ?? [],
    ([, name]) => ({ name, required: true, description: undefined }),
  );
  const args = item.arguments ?? templateArgs;
  const schema: Schema =
    typeof item.inputSchema === "object"
      ? item.inputSchema
      : {
          type: "object",
          properties: Object.fromEntries(
            args.map((a) => [
              a.name,
              { type: "string", description: a.description },
            ]),
          ),
          required: args.filter((a) => a.required).map((a) => a.name),
        };
  const initial = sample(schema) ?? {};
  const target = item.uriTemplate || item.uri || item.name;
  const method = methods[kind];
  const params =
    kind === "templates" || kind === "resources"
      ? {
          uri: target.replace(/\{([^}]+)\}/g, (_, key: string) =>
            encodeURIComponent(
              String((initial as Record<string, unknown>)[key] ?? ""),
            ),
          ),
        }
      : { name: item.name, arguments: initial };
  const request = pretty({ jsonrpc: "2.0", id: 1, method, params });
  const outputExample =
    item.outputSchema === undefined
      ? undefined
      : (pretty(sample(item.outputSchema, "response")) ?? "null");
  const protocol = group.servers.find((s) => s.id === server)?.protocolVersion;
  return (
    <div className="doc-canvas">
      <article className={debug ? "debug-detail" : "reference-detail"}>
        <ReferenceHeader
          group={group.name}
          category={server}
          title={item.title || item.name}
          description={item.description}
          actions={
            <DocumentCopyActions
              markdown={() =>
                entryMarkdown(
                  entry,
                  group.name,
                  protocol,
                  method + " · " + target,
                  item.inputSchema ?? schema,
                  request,
                  outputExample,
                  t,
                )
              }
            />
          }
          debug={debug}
          canDebug={canDebug}
          onDebugChange={(next) => {
            if (next) setOpened(true);
            setDebug(next);
          }}
        >
          <div className="route">
            <span className="method">{categories[kind]}</span>
            <code>{target}</code>
            <span className="api-version">{protocol}</span>
            <Copy text={target} />
          </div>
        </ReferenceHeader>
        {canDebug && opened && (
          <div hidden={!debug}>
            <NativeWorkbench
              active={active && debug}
              entry={entry}
              group={group.id}
              method={method}
              target={target}
              schema={schema}
              initial={pretty(initial)}
            />
          </div>
        )}
        {!debug && (
          <>
            <div className="request-doc">
              <h2 className="section-heading">
                <ListTree />
                {t("params")}
              </h2>
              {kind === "resources" ? (
                <p>{t("noParams")}</p>
              ) : (
                <section className="field-card">
                  <h3>{t("mcp.input")}</h3>
                  <SchemaView schema={item.inputSchema ?? schema} />
                </section>
              )}
              {kind === "tools" && (
                <>
                  <h2 className="section-heading">
                    <ArrowDownLeft />
                    {t("responses")}
                  </h2>
                  <section className="field-card">
                    <h3>{t("mcp.output")}</h3>
                    {item.outputSchema !== undefined ? (
                      <SchemaView schema={item.outputSchema} />
                    ) : (
                      <p className="field-example">{t("mcp.undeclared")}</p>
                    )}
                  </section>
                </>
              )}
              {item.mimeType && (
                <p className="media-type">Content-Type · {item.mimeType}</p>
              )}
              <details className="schema-disclosure">
                <summary>{t("mcp.definition")}</summary>
                <Copy text={pretty(item)} />
                <pre>{pretty(item)}</pre>
              </details>
            </div>
            <aside className="reference-examples" aria-label={t("example")}>
              <h2 className="section-heading">
                <Code2 />
                {t("usageExamples")}
              </h2>
              <ExampleCard
                icon={Terminal}
                title={method}
                text={request}
                request
              />
              {outputExample !== undefined && (
                <ExampleCard
                  icon={Braces}
                  title={t("mcp.output")}
                  note={t("generatedExample")}
                  text={outputExample}
                />
              )}
            </aside>
          </>
        )}
      </article>
    </div>
  );
}
