import type { Block, Endpoint, Guide } from "./guide";

function literal(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/([\\`*_[\]#|])/g, "\\$1");
}
function fence(text: string) {
  return "`".repeat(
    (text.match(/`+/g) || []).reduce(
      (max, run) => Math.max(max, run.length + 1),
      3,
    ),
  );
}
function code(language: string, text: string) {
  const line = fence(text);
  return line + language + "\n" + text + "\n" + line;
}
function inline(text: string) {
  const mark = (text.match(/`+/g) || []).reduce(
    (a, b) => Math.max(a, b.length + 1),
    1,
  );
  const delimiter = "`".repeat(mark);
  const value = text.replace(/\s*\n\s*/g, " ");
  const pad = /^[` ]|[` ]$/.test(value) ? " " : "";
  return delimiter + pad + value + pad + delimiter;
}
function heading(level: number, title: string) {
  return (
    "#".repeat(Math.min(6, level)) +
    " " +
    literal(title.replace(/\s*\n\s*/g, " "))
  );
}
function section(block: Block, level: number) {
  switch (block.kind) {
    case "heading":
      return heading(level + block.level, block.text);
    case "text":
      return literal(block.text);
    case "code":
      return code(block.language, block.text);
    case "fields":
      return block.rows
        .map((r) => {
          const indent = "  ".repeat(r.depth);
          const meta = [r.type && inline(r.type), r.status]
            .filter(Boolean)
            .join(" · ");
          const label = inline(r.name) + (meta ? " — " + meta : "");
          const lines = [r.description, ...r.notes]
            .filter(Boolean)
            .flatMap((s) => literal(s).split(/\r?\n/));
          return indent + "- " + [label, ...lines].join("  \n" + indent + "  ");
        })
        .join("\n");
  }
}
export function endpointMarkdown(
  endpoint: Endpoint,
  level = 1,
  context = "",
  routeLanguage = "http",
) {
  return [
    heading(level, endpoint.title),
    literal(context),
    code(routeLanguage, endpoint.route),
    literal(endpoint.description),
    ...endpoint.blocks.map((b) => section(b, level)),
  ]
    .filter(Boolean)
    .join("\n\n");
}
export function guideMarkdown(guide: Guide) {
  const parts = [
    heading(1, guide.title),
    literal(guide.version),
    literal(guide.description),
  ];
  for (const group of guide.groups) {
    parts.push(
      heading(2, group.title),
      ...group.endpoints.map((e) => endpointMarkdown(e, 3)),
    );
  }
  return parts.filter(Boolean).join("\n\n") + "\n";
}
