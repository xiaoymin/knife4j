import {
  binaryBody,
  fileField,
  isFormMedia,
  mediaType,
  multipart,
} from "../request-media";
import { z } from "zod";
import { swaggerClient } from "../client";
import {
  pretty,
  sample,
  schemaExample,
  schemaObject,
  schemaTypes,
  explicitExample,
  parameterSchema,
  parameterExample,
  isRequiredProperty,
  requiredFirst,
  type SchemaDefinition,
  type Entry,
  type Parameter,
  type Spec,
} from "../openapi";
import type { SharedParameter } from "./shared-parameter-store";

const rowSchema = z.object({
  id: z.string(),
  name: z.string(),
  value: z.string(),
  enabled: z.boolean(),
  required: z.boolean().optional(),
  description: z.string(),
  partType: z.string().optional(),
  kind: z.enum(["text", "file"]),
  files: z.custom<File[]>(),
  multiple: z.boolean().optional(),
});
export type DraftRow = z.infer<typeof rowSchema>;
export const draftSchema = z.object({
  query: z.array(rowSchema),
  headers: z.array(rowSchema),
  paths: z.array(z.string()),
  media: z.string(),
  body: z.object({
    raw: z.string(),
    rows: z.array(rowSchema),
    file: z.custom<File>().optional(),
  }),
});
export type Draft = z.infer<typeof draftSchema>;
let sequence = 0;
function asText(value: unknown) {
  if (value === undefined) return "";
  return typeof value === "string" ? value : pretty(value);
}
export function newRow(name = "", value = "", description = ""): DraftRow {
  return {
    id: String(++sequence),
    name,
    value,
    description,
    enabled: true,
    kind: "text",
    files: [],
  };
}
type Content = NonNullable<Entry["op"]["requestBody"]>["content"];
// Only order the initial JSON editor contents. Array indices and later edits keep their order.
function orderJsonFields(
  value: unknown,
  definition?: SchemaDefinition,
  parents: object[] = [],
): unknown {
  if (typeof definition !== "object" || !value || typeof value !== "object")
    return value;
  if (parents.includes(value)) return "[循环引用]";
  const ancestors = [...parents, value];
  if (Array.isArray(value)) {
    const tuple = Array.isArray(definition.prefixItems) ? definition.prefixItems : [];
    return value.map((item, i) =>
      orderJsonFields(item, tuple[i] ?? definition.items, ancestors),
    );
  }
  const props = definition.properties as Record<string, SchemaDefinition> | undefined;
  const entries = requiredFirst(Object.entries(value), ([key]) =>
    isRequiredProperty(definition, key),
  );
  return Object.fromEntries(entries.map(([key, item]) => [
    key, orderJsonFields(item, props?.[key], ancestors),
  ]));
}
export function initialBody(content: Content, media: string): Draft["body"] {
  const item = content[media];
  const example = explicitExample(item);
  if (!isFormMedia(media)) {
    const value =
      example !== undefined
        ? example
        : media.includes("json") && item?.schema !== undefined
          ? sample(item.schema)
          : undefined;
    return {
      raw:
        value === undefined
          ? ""
          : media.includes("json")
            ? pretty(orderJsonFields(value, item?.schema))
            : asText(value),
      rows: [],
    };
  }
  const schema = schemaObject(item?.schema);
  const props = (schema.properties || {}) as Record<
    string,
    SchemaDefinition
  >;
  const examples =
    example && typeof example === "object"
      ? (example as Record<string, unknown>)
      : {};
  const rows = [
    ...new Set([
      ...Object.keys(props).filter(
        (key) => props[key] !== false && !schemaObject(props[key]).readOnly,
      ),
      ...Object.keys(examples),
    ]),
  ].map((name) => {
    const field = schemaObject(props[name]);
    const value =
      examples[name] !== undefined ? examples[name] : schemaExample(field);
    const row = newRow(name, asText(value), String(field.description || ""));
    row.required = isRequiredProperty(schema, name);
    const partType = item?.encoding?.[name]?.contentType;
    if (mediaType(media) === multipart && fileField(field, partType)) {
      if (partType && !/[,\*]/.test(partType)) row.partType = partType;
      row.kind = "file";
      row.multiple = !!field.items;
    }
    row.enabled =
      value !== undefined ||
      row.kind === "file" ||
      row.required;
    return row;
  });
  return { raw: "", rows: requiredFirst(rows, (row) => !!row.required) };
}
function parameterDescription(p: Parameter) {
  return (
    p.description || String(schemaObject(parameterSchema(p)).description ?? "")
  );
}
// Seed structured examples as their actual HTTP key/value pairs, including repeated query keys.
function parameterRows(openapi: string, p: Parameter, value: unknown) {
  if (
    p.content &&
    value !== undefined &&
    Object.keys(p.content)[0]?.includes("json")
  )
    return [newRow(p.name, JSON.stringify(value), parameterDescription(p))];
  if (value === undefined || value === null || typeof value !== "object") {
    return [
      {
        ...newRow(p.name, asText(value), parameterDescription(p)),
        enabled: value !== undefined || !!p.required,
      },
    ];
  }
  const req = swaggerClient().buildRequest({
    spec: {
      openapi,
      paths: {
        "/": {
          get: { operationId: "example", parameters: [p], responses: {} },
        },
      },
    },
    contextUrl: location.href,
    operationId: "example",
    parameters: { [p.in + "." + p.name]: value },
  });
  const pairs =
    p.in === "query"
      ? new URL(req.url, location.href).searchParams
      : Array.from(new Headers(req.headers)).filter(
          ([name]) => name.toLowerCase() === p.name.toLowerCase(),
        );
  return Array.from(pairs, ([name, text]) =>
    newRow(name, text, parameterDescription(p)),
  );
}
function parameterDefaults(
  entry: Entry,
  location: "query" | "header",
  shared: SharedParameter[],
) {
  const sameName = (a: string, b: string) =>
    location === "header" ? a.toLowerCase() === b.toLowerCase() : a === b;
  const declared = entry.params.filter((p) => p.in === location);
  const globals = shared.filter((p) => p.location === location);
  const result: DraftRow[] = declared.flatMap((p) => {
    const matches = globals.filter((g) => sameName(g.name, p.name));
    const rows = matches.length
      ? matches.map((g) => newRow(p.name, g.value, parameterDescription(p)))
      : parameterRows(entry.openapi, p, parameterExample(p)).filter(
          (row) => !globals.some((g) => sameName(g.name, row.name)),
        );
    return rows.map((row) => ({ ...row, required: !!p.required }));
  });
  for (const p of globals) {
    if (!declared.some((d) => sameName(d.name, p.name)))
      result.push(newRow(p.name, p.value));
  }
  if (
    location === "header" &&
    !result.some((row) => sameName(row.name, "Accept"))
  ) {
    const types = Object.entries(entry.op.responses || {})
      .filter(([status]) => /^2/.test(status))
      .flatMap(([, res]) => Object.keys(res.content || {}));
    if (types.length)
      result.push(newRow("Accept", [...new Set(types)].join(", ")));
  }
  return result;
}
export function syncSharedParameters(
  draft: DraftRow[],
  entry: Entry,
  location: "query" | "header",
  before: SharedParameter[],
  after: SharedParameter[],
) {
  const oldRows = parameterDefaults(entry, location, before);
  const newRows = parameterDefaults(entry, location, after);
  const key = (r: DraftRow) =>
    location === "header" ? r.name.toLowerCase() : r.name;
  const result = [...draft];
  // Replace inherited values together so repeated query keys keep their order.
  // A locally edited, disabled, or removed parameter belongs to this draft.
  for (const name of new Set([...oldRows, ...newRows].map(key))) {
    const matches = (r: DraftRow) => key(r) === name;
    const previous = oldRows.filter(matches);
    const next = newRows.filter(matches);
    const sameValues = (rows: DraftRow[]) =>
      previous.length === rows.length &&
      previous.every(
        (r, i) => r.value === rows[i].value && r.enabled === rows[i].enabled,
      );
    if (sameValues(next)) continue;
    const current = draft.filter(matches);
    if (!sameValues(current)) continue;
    const index = result.findIndex(matches);
    const replacements = next.map((row, i) => ({
      ...row,
      id: current[i]?.id ?? row.id,
    }));
    for (let i = result.length - 1; i >= 0; i--)
      if (matches(result[i])) result.splice(i, 1);
    result.splice(index < 0 ? result.length : index, 0, ...replacements);
  }
  return result;
}
export function initialDraft(entry: Entry, shared: SharedParameter[]): Draft {
  const content = entry.op.requestBody?.content || {};
  const media = Object.keys(content)[0] || "";
  return {
    query: parameterDefaults(entry, "query", shared),
    headers: parameterDefaults(entry, "header", shared),
    paths: entry.params
      .filter((p) => p.in === "path")
      .map((p) => asText(parameterExample(p))),
    media,
    body: initialBody(content, media),
  };
}
export function requestTarget(
  entry: Entry,
  spec: Spec,
  server: string,
  source: string,
  values: string[],
) {
  const pathParams = entry.params.filter((p) => p.in === "path");
  const parameters = Object.fromEntries(
    pathParams.map((p, i) => {
      let value: unknown = values[i];
      const schema = schemaObject(parameterSchema(p));
      if (
        schema.properties ||
        schema.items ||
        schemaTypes(schema).some(
          (type) => type === "array" || type === "object",
        )
      ) {
        try {
          value = JSON.parse(values[i]);
        } catch {
          /* A literal value is valid for debugging. */
        }
      }
      return ["path." + p.name, value];
    }),
  );
  // Keep OpenAPI path styles and server variables. Query, headers and body are already wire values.
  const req = swaggerClient().buildRequest({
    spec: {
      ...spec,
      paths: {
        [entry.path]: {
          ...spec.paths[entry.path],
          parameters: [],
          [entry.method]: {
            ...entry.op,
            operationId: "debug",
            parameters: pathParams.map((p) => ({ ...p, required: false })),
            requestBody: undefined,
          },
        },
      },
    },
    contextUrl: source,
    server,
    operationId: "debug",
    parameters,
  });
  return new URL(req.url, source);
}
export const activeRows = (rows: DraftRow[]) =>
  rows.filter((row) => row.enabled && row.name.trim());
export function requestBody(
  draft: Draft,
  schema?: SchemaDefinition,
): BodyInit | undefined {
  if (!draft.media) return undefined;
  if (binaryBody(draft.media, schema)) return draft.body.file;
  if (!isFormMedia(draft.media)) return draft.body.raw;
  const data =
    mediaType(draft.media) === multipart
      ? new FormData()
      : new URLSearchParams();
  for (const row of activeRows(draft.body.rows)) {
    if (row.kind === "file" && data instanceof FormData) {
      for (const file of row.files) {
        const part =
          row.partType && row.partType !== file.type
            ? file.slice(0, file.size, row.partType)
            : file;
        data.append(row.name, part, file.name);
      }
    } else data.append(row.name, row.value);
  }
  return data;
}
