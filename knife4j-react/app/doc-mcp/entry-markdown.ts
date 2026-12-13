import { describeFields, type Block, type Translate } from "../export/guide";
import { endpointMarkdown } from "../export/markdown";
import type { SchemaDefinition } from "../openapi";
import type { Entry } from "./api";

export function entryMarkdown(
  entry: Entry,
  group: string,
  protocol: string | undefined,
  route: string,
  input: SchemaDefinition,
  request: string,
  outputExample: string | undefined,
  t: Translate,
) {
  const { item, server, kind } = entry;
  const blocks: Block[] = [];
  function section(title: string, schema: SchemaDefinition | undefined) {
    blocks.push({ kind: "heading", level: 1, text: title });
    if (schema === undefined)
      blocks.push({ kind: "text", text: t("mcp.undeclared") });
    else
      blocks.push({
        kind: "fields",
        rows: describeFields([{ name: title, schema }], undefined, t),
      });
  }
  if (kind === "resources" || (kind === "prompts" && !item.arguments?.length)) {
    blocks.push(
      { kind: "heading", level: 1, text: t("mcp.input") },
      { kind: "text", text: t("noParams") },
    );
  } else {
    section(t("mcp.input"), input);
  }
  if (kind === "tools") section(t("mcp.output"), item.outputSchema);
  if (item.mimeType)
    blocks.push({ kind: "text", text: "Content-Type · " + item.mimeType });
  blocks.push(
    { kind: "heading", level: 1, text: t("usageExamples") },
    { kind: "code", language: "json", text: request },
  );
  if (outputExample !== undefined)
    blocks.push(
      { kind: "heading", level: 2, text: t("generatedExample") },
      { kind: "code", language: "json", text: outputExample },
    );
  return endpointMarkdown(
    {
      id: entry.key,
      title: item.title || item.name,
      description: item.description || "",
      route,
      blocks,
    },
    1,
    [group, server, protocol].filter(Boolean).join(" · "),
    "text",
  );
}
