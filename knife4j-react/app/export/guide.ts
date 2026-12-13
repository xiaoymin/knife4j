import {
  explicitExample,
  operations,
  parameterExample,
  parameterSchema,
  pretty,
  schemaExample,
  schemaObject,
  type Entry,
  type Media,
  type Parameter,
  type Schema,
  type SchemaUse,
  type Spec,
} from "../openapi";
import {
  children,
  constraintRules,
  typeName,
  type Field,
} from "../doc/schema-fields";
import { requestCode, responseExample } from "../doc/example-code";

export type Translate = (
  key: string,
  values?: Record<string, string>,
) => string;
export type FieldRow = {
  name: string;
  depth: number;
  type: string;
  status: string;
  description: string;
  notes: string[];
};
export type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "text"; text: string }
  | { kind: "code"; language: string; text: string }
  | { kind: "fields"; rows: FieldRow[] };
export type Endpoint = {
  id: string;
  title: string;
  route: string;
  description: string;
  blocks: Block[];
};
export type Guide = {
  title: string;
  version: string;
  description: string;
  groups: { id: string; title: string; endpoints: Endpoint[] }[];
};
const display = (v: unknown) => (typeof v === "string" ? v : pretty(v));

export function describeFields(
  fields: Field[],
  use: SchemaUse | undefined,
  t: Translate,
): FieldRow[] {
  const rows: FieldRow[] = [];
  const visit = (field: Field, parents: Schema[]) => {
    const s = schemaObject(field.schema);
    const recursive = parents.includes(s);
    const example =
      field.example !== undefined ? field.example : schemaExample(s);
    const nested = recursive ? [] : children(s, example, use);
    const notes = constraintRules(s).map(([key, v]) =>
      [t("constraint." + key), v === undefined ? "" : String(v)]
        .filter(Boolean)
        .join(" "),
    );
    if (Array.isArray(s.enum))
      notes.push(t("enumValues") + " " + s.enum.map(display).join(", "));
    if (s.default !== undefined)
      notes.push(t("defaultValue") + " " + display(s.default));
    if (
      example !== undefined &&
      !nested.length &&
      !recursive &&
      (s.default === undefined || example !== s.default)
    )
      notes.push(t("example") + " " + display(example));
    if (recursive) notes.push(t("recursiveRef"));
    if (typeof s.$ref === "string")
      notes.push(t("schemaReference") + " " + s.$ref.split("/").at(-1));
    rows.push({
      name: field.name,
      depth: parents.length,
      type: typeName(field.schema),
      status:
        field.required === undefined
          ? ""
          : t(field.required ? "required" : "optional"),
      description: field.description || String(s.description ?? ""),
      notes,
    });
    for (const child of nested) visit(child, [...parents, s]);
  };
  fields.forEach((field) => visit(field, []));
  return rows;
}

function parameterField(
  name: string,
  p: Omit<Parameter, "name" | "in">,
): Field {
  return {
    name,
    schema: parameterSchema(p) ?? {},
    required: p.required,
    description: p.description,
    example: parameterExample(p),
  };
}

export function endpointGuide(
  entry: Entry,
  spec: Spec,
  source: string,
  server: string,
  t: Translate,
  id = "operation",
): Endpoint {
  const { op, method, path, params } = entry;
  const blocks: Block[] = [];
  const heading = (level: number, text: string) =>
    blocks.push({ kind: "heading", level, text });
  const text = (value?: string) => {
    if (value) blocks.push({ kind: "text", text: value });
  };
  const code = (language: string, value: string) =>
    blocks.push({ kind: "code", language, text: value });
  const fields = (list: Field[], use: SchemaUse) =>
    blocks.push({ kind: "fields", rows: describeFields(list, use, t) });
  function mediaFields(item: Media, use: SchemaUse) {
    if (item.schema === undefined) return;
    const example = explicitExample(item);
    const obj = schemaObject(item.schema);
    // Keep container constraints (e.g. minItems) alongside the child fields.
    const nested = children(obj, example, use);
    if (
      nested.length &&
      !constraintRules(obj).length &&
      !obj.description &&
      obj.default === undefined &&
      !obj.enum &&
      !obj.nullable &&
      !Array.isArray(obj.type)
    )
      fields(nested, use);
    else
      fields(
        [
          {
            name: t(use === "request" ? "body" : "responseSchema"),
            schema: item.schema,
            example,
          },
        ],
        use,
      );
  }
  function examples(item: Media, mime: string, use: SchemaUse) {
    const language = mime.includes("json")
      ? "json"
      : mime.includes("xml")
        ? "xml"
        : "text";
    const named = Object.entries(item.examples || {}).filter(
      ([, e]) => e.value !== undefined,
    );
    if (item.example === undefined && named.length) {
      for (const [name, e] of named) {
        text(t("example") + " · " + name);
        code(language, responseExample({ example: e.value }, mime).text);
      }
    } else if (use === "response" || item.example !== undefined) {
      const example = responseExample(item, mime);
      if (example.text !== undefined) {
        text(t(example.generated ? "generatedExample" : "example"));
        code(language, example.text);
      }
    }
  }
  text(t("server") + " · " + server);
  if (op.operationId && op.operationId !== op.summary)
    text("operationId · " + op.operationId);
  if (op.tags?.length) text(t("apiTags") + " · " + op.tags.join(", "));
  const requirements = op.security ?? spec.security;
  if (requirements?.length) {
    heading(1, t("authorization"));
    for (const requirement of requirements) {
      const parts = Object.entries(requirement).map(([key, scopes]) => {
        const s = spec.components?.securitySchemes?.[key];
        return [
          key,
          s?.scheme || s?.type,
          s?.in && [s.in, s.name].filter(Boolean).join(" "),
          scopes.join(", "),
          s?.description,
        ]
          .filter(Boolean)
          .join(" · ");
      });
      text(parts.join(" + ") || t("anonymousAccess"));
    }
  }
  heading(1, t("params"));
  for (const location of ["path", "query", "header", "cookie"]) {
    const group = params.filter((p) => p.in === location);
    if (!group.length) continue;
    heading(
      2,
      t("parameterGroup", {
        name: location[0].toUpperCase() + location.slice(1),
      }),
    );
    fields(
      group.map((p) => ({
        ...parameterField(p.name, p),
        required: location === "path" || !!p.required,
      })),
      "request",
    );
  }
  const requestTypes = Object.entries(op.requestBody?.content || {});
  for (const [mime, item] of requestTypes) {
    heading(
      2,
      [t("body"), mime, op.requestBody?.required && t("required")]
        .filter(Boolean)
        .join(" · "),
    );
    text(op.requestBody?.description);
    mediaFields(item, "request");
    examples(item, mime, "request");
  }
  if (!params.length && !requestTypes.length) text(t("noParams"));
  heading(1, t("responses"));
  for (const [status, response] of Object.entries(op.responses || {})) {
    if (!/^(?:[1-5](?:[0-9]{2}|XX)|default)$/.test(status)) continue;
    heading(2, status);
    text(response.description);
    const headers = Object.entries(response.headers || {});
    if (headers.length) {
      heading(3, t("responseHeaders"));
      fields(
        headers.map(([name, p]) => parameterField(name, p)),
        "response",
      );
    }
    const types = Object.entries(response.content || {});
    if (!types.length) text(t("emptyBody"));
    for (const [mime, item] of types) {
      heading(3, mime);
      mediaFields(item, "response");
      examples(item, mime, "response");
    }
  }
  heading(1, t("usageExamples"));
  for (const mime of requestTypes.length
    ? requestTypes.map(([mime]) => mime)
    : [""]) {
    text(["cURL", mime].filter(Boolean).join(" · "));
    code("bash", requestCode(entry, spec, source, server, mime));
  }
  return {
    id,
    title: op.summary || op.operationId || path,
    route: method.toUpperCase() + " " + path,
    description: op.description || "",
    blocks,
  };
}

export function buildGuide(spec: Spec, source: string, t: Translate): Guide {
  const groups = new Map<string, Guide["groups"][number]>();
  for (const [i, entry] of operations(spec).entries()) {
    const tag = entry.op.tags?.[0] || t("other");
    let group = groups.get(tag);
    if (!group) {
      group = { id: "group_" + (groups.size + 1), title: tag, endpoints: [] };
      groups.set(tag, group);
    }
    const server =
      (entry.op.servers ?? spec.paths[entry.path].servers ?? spec.servers)?.[0]
        ?.url || "/";
    group.endpoints.push(
      endpointGuide(entry, spec, source, server, t, "api_" + (i + 1)),
    );
  }
  return {
    title: spec.info.title || "Knife4j",
    version: spec.info.version,
    description: spec.info.description || "",
    groups: [...groups.values()],
  };
}
