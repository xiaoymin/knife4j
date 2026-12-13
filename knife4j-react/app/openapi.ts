import { resolveUpload } from "./request-media";

export type Schema = Record<string, unknown>;
export type SchemaDefinition = Schema | boolean;
export function requiredFirst<T>(
  items: Iterable<T>,
  isRequired: (item: T) => boolean,
): T[] {
  const required: T[] = [];
  const optional: T[] = [];
  for (const item of items) {
    (isRequired(item) ? required : optional).push(item);
  }
  return [...required, ...optional];
}

export function isRequiredProperty(schema: Schema, name: string) {
  return Array.isArray(schema.required) && schema.required.includes(name);
}

export function schemaObject(schema?: SchemaDefinition): Schema {
  return schema && typeof schema === "object" ? schema : {};
}
export type Media = {
  encoding?: Record<string, { contentType?: string }>;
  schema?: SchemaDefinition;
  example?: unknown;
  examples?: Record<string, { value?: unknown }>;
};
export type Parameter = {
  content?: Record<string, Media>;
  examples?: Record<string, { value?: unknown }>;
  example?: unknown;
  name: string;
  in: string;
  required?: boolean;
  description?: string;
  schema?: SchemaDefinition;
};
export type Operation = {
  security?: Record<string, string[]>[];
  servers?: { url: string }[];
  summary?: string;
  description?: string;
  operationId?: string;
  tags?: string[];
  parameters?: Parameter[];
  requestBody?: {
    description?: string;
    required?: boolean;
    content: Record<string, Media>;
  };
  responses: Record<
    string,
    {
      description?: string;
      headers?: Record<string, Omit<Parameter, "in" | "name">>;
      content?: Record<string, Media>;
    }
  >;
};
const methods = [
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
  "trace",
  "query",
] as const;
type Method = (typeof methods)[number];
type PathItem = Partial<Record<(typeof methods)[number], Operation>> & {
  $ref?: string;
  parameters?: Parameter[];
  servers?: { url: string }[];
};
export type Spec = {
  jsonSchemaDialect?: string;
  security?: Record<string, string[]>[];
  openapi: string;
  info: { title: string; version: string; description?: string };
  paths: Record<string, PathItem>;
  components?: {
    schemas?: Record<string, SchemaDefinition>;
    securitySchemes?: Record<
      string,
      {
        type: string;
        flows?: { authorizationCode?: import("./doc/oauth").CodeFlow };
        description?: string;
        scheme?: string;
        name?: string;
        in?: string;
      }
    >;
  };
  servers?: { url: string }[];
};
export type Entry = {
  openapi: string;
  method: string;
  path: string;
  op: Operation;
  params: Parameter[];
};
export async function json(url: string, signal?: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok)
    throw new Error(response.status + " " + response.statusText);
  return response.json();
}
async function readDocument(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok)
    throw new Error(response.status + " " + response.statusText);
  const source = response.url || url;
  if (/[/+]json(?:;|$)/i.test(response.headers.get("content-type") || "")) {
    return { source, body: await response.json() };
  }
  const { swaggerClient } = await import("./client");
  const { body } = await swaggerClient().serializeRes(response, source, {
    loadSpec: true,
  });
  return { source, body };
}

export async function loadSpec(
  url: string,
  signal: AbortSignal,
  invalidSpec: string,
  gatewayContext?: string,
) {
  const requestedUrl = new URL(url, location.href).href;
  const { source, body: raw } = await readDocument(requestedUrl, signal);
  if (
    !raw ||
    typeof raw !== "object" ||
    !("openapi" in raw) ||
    typeof raw.openapi !== "string" ||
    !/^3\.[012]\.(?:0|[1-9]\d*)$/.test(raw.openapi) ||
    !(raw.openapi.startsWith("3.0.")
      ? "paths" in raw
      : "paths" in raw || "components" in raw || "webhooks" in raw)
  ) {
    throw new Error(invalidSpec);
  }
  const document = raw as Spec;
  const spec: Spec = {
    ...document,
    paths: document.paths ?? {},
    info: {
      ...document.info,
      title:
        typeof document.info?.title === "string" ? document.info.title : "",
      version: String(document.info?.version ?? ""),
    },
  };
  // A referenced Path Item can define the methods and tags needed for the menu.
  const paths = { ...spec.paths };
  const documents = new Map([[source, { source, body: raw }]]);
  for (const [path, item] of Object.entries(paths)) {
    let ref = item?.$ref;
    let base = source;
    const seen = new Set<string>();
    while (ref) {
      const target = new URL(ref, base);
      if (seen.has(target.href)) throw new Error(invalidSpec + ": " + ref);
      seen.add(target.href);
      const pointer = decodeURIComponent(target.hash.slice(1));
      target.hash = "";
      let resource = documents.get(target.href);
      if (!resource) {
        resource = await readDocument(target.href, signal);
        documents.set(target.href, resource);
      }
      let value = resource.body;
      if (pointer && !pointer.startsWith("/"))
        throw new Error(invalidSpec + ": " + ref);
      for (const segment of pointer.split("/").slice(1)) {
        const key = segment.replaceAll("~1", "/").replaceAll("~0", "~");
        value = value && Object.hasOwn(value, key) ? value[key] : undefined;
      }
      if (!value || typeof value !== "object")
        throw new Error(invalidSpec + ": " + ref);
      const { $ref: next, ...fields } = value;
      paths[path] = { ...fields, ...paths[path] };
      ref = next;
      base = resource.source;
    }
  }
  return { spec, paths, source, gatewayContext };
}
export type LoadedDocument = Awaited<ReturnType<typeof loadSpec>>;

async function resolveBranch(spec: Spec, source: string, path?: string[]) {
  const { swaggerClient } = await import("./client");
  const result = await swaggerClient().resolve({
    spec,
    url: source,
    pathDiscriminator: path,
    skipNormalization: !!path,
  });
  if (result.errors?.length) throw new Error(String(result.errors[0]));
  return result.spec as Spec;
}

export async function resolveDocument(doc: LoadedDocument) {
  const spec = await resolveBranch(doc.spec, doc.source);
  return doc.gatewayContext
    ? withGatewayServer(spec, doc.gatewayContext)
    : spec;
}

export async function resolveModel(doc: LoadedDocument, name: string) {
  const resolved = await resolveBranch(doc.spec, doc.source, [
    "components",
    "schemas",
    name,
  ]);
  return resolved.components!.schemas![name];
}

// ApiDOM converts the input document to its object model even for a subtree.
// For operations that only reference named local schemas, give it just that
// operation and its reachable schemas. Other reference forms keep the original
// document context and use the library's subtree resolver.
function localSchemaScope(
  spec: Spec,
  { path, method, op }: CatalogEntry,
): Spec | undefined {
  const item = spec.paths[path];
  if (spec.openapi.startsWith("3.0.") || item.$ref || "$self" in spec) return;
  const pathItem = {
    ...(item.servers && { servers: item.servers }),
    ...(item.parameters && { parameters: item.parameters }),
    [method]: op,
  };
  const securitySchemes = Object.fromEntries(
    (op.security ?? spec.security ?? []).flatMap((requirement) =>
      Object.keys(requirement)
        .filter((name) => spec.components?.securitySchemes?.[name])
        .map((name) => [name, spec.components!.securitySchemes![name]]),
    ),
  );
  const schemas = new Map<string, SchemaDefinition>();
  const queue: unknown[] = [pathItem, securitySchemes];
  const seen = new Set<object>();
  while (queue.length) {
    const value = queue.pop();
    if (!value || typeof value !== "object" || seen.has(value)) continue;
    seen.add(value);
    if ("$id" in value || "$dynamicRef" in value || "discriminator" in value)
      return;
    if ("$ref" in value) {
      const match =
        typeof value.$ref === "string" &&
        /^#\/components\/schemas\/([A-Za-z0-9._-]+)$/.exec(value.$ref);
      if (!match) return;
      const name = match[1];
      if (!schemas.has(name)) {
        const schema = spec.components?.schemas?.[name];
        if (schema === undefined) return;
        schemas.set(name, schema);
        queue.push(schema);
      }
    }
    for (const child of Object.values(value)) queue.push(child);
  }
  return {
    openapi: spec.openapi,
    info: spec.info,
    ...(spec.jsonSchemaDialect && {
      jsonSchemaDialect: spec.jsonSchemaDialect,
    }),
    ...(spec.servers && { servers: spec.servers }),
    ...(spec.security && { security: spec.security }),
    paths: { [path]: pathItem },
    components: { securitySchemes, schemas: Object.fromEntries(schemas) },
  };
}

async function resolveOperationContext(
  doc: LoadedDocument,
  { method, path }: CatalogEntry,
): Promise<Spec> {
  let pathItem = doc.paths[path];
  if (doc.spec.paths[path].$ref) {
    pathItem = (await resolveBranch(doc.spec, doc.source, ["paths", path]))
      .paths[path];
  } else {
    const resolved = await resolveBranch(doc.spec, doc.source, [
      "paths",
      path,
      method,
    ]);
    const inherited = pathItem.parameters?.length
      ? (
          await resolveBranch(doc.spec, doc.source, [
            "paths",
            path,
            "parameters",
          ])
        ).paths[path].parameters
      : undefined;
    pathItem = {
      servers: pathItem.servers,
      parameters: inherited,
      [method]: resolved.paths[path][method],
    };
  }
  const op = pathItem[method]!;
  const schemes = { ...doc.spec.components?.securitySchemes };
  for (const name of new Set(
    (op.security ?? doc.spec.security ?? []).flatMap(Object.keys),
  )) {
    if (schemes[name] && "$ref" in schemes[name]) {
      const resolved = await resolveBranch(doc.spec, doc.source, [
        "components",
        "securitySchemes",
        name,
      ]);
      schemes[name] = resolved.components!.securitySchemes![name];
    }
  }
  return {
    ...doc.spec,
    paths: { [path]: pathItem },
    components: { securitySchemes: schemes },
  };
}

export async function resolveOperation(
  doc: LoadedDocument,
  item: CatalogEntry,
) {
  const { method, path } = item;
  const local = localSchemaScope(doc.spec, item);
  const scoped = local
    ? await resolveBranch(local, doc.source)
    : await resolveOperationContext(doc, item);
  const spec = doc.gatewayContext
    ? withGatewayServer(scoped, doc.gatewayContext)
    : scoped;
  return { spec, entry: operationEntry(spec, path, method) };
}
// Gateway groups supply the externally routable server. A path or operation can
// otherwise override it again when swagger-client builds examples and requests.
export function withGatewayServer(spec: Spec, contextPath: string): Spec {
  const servers = [{ url: contextPath }];
  const paths = Object.fromEntries(
    Object.entries(spec.paths ?? {}).map(([path, item]) => {
      const routed = { ...item, servers };
      for (const method of methods) {
        if (item[method]?.servers)
          routed[method] = { ...item[method], servers };
      }
      return [path, routed];
    }),
  );
  return { ...spec, paths, servers };
}
export type CatalogEntry = { method: Method; path: string; op: Operation };
export function operationCatalog(
  spec: Pick<Spec, "paths" | "openapi">,
): CatalogEntry[] {
  return Object.entries(spec.paths).flatMap(([path, item]) =>
    methods.flatMap((method) => {
      const op = item?.[method];
      return op && (method !== "query" || spec.openapi.startsWith("3.2."))
        ? [{ method, path, op }]
        : [];
    }),
  );
}
function operationEntry(spec: Spec, path: string, method: Method): Entry {
  const item = spec.paths[path];
  const op = item[method]!;
  const params = new Map<string, Parameter>();
  for (const p of [...(item.parameters || []), ...(op.parameters || [])])
    params.set(p.in + "." + p.name, p);
  return resolveUpload({
    openapi: spec.openapi,
    method,
    path,
    op,
    params: requiredFirst(
      params.values(),
      (p) => p.in === "path" || !!p.required,
    ),
  });
}
export function operations(spec: Spec): Entry[] {
  return operationCatalog(spec).map(({ path, method }) =>
    operationEntry(spec, path, method),
  );
}
export function pretty(value: unknown) {
  const ancestors: object[] = [];
  return JSON.stringify(
    value,
    function (key, v) {
      if (key === "$$ref") return undefined;
      if (typeof v === "object" && v !== null) {
        while (ancestors.length && ancestors.at(-1) !== this) ancestors.pop();
        if (ancestors.includes(v)) return "[循环引用]";
        ancestors.push(v);
      }
      return v;
    },
    2,
  );
}

export function schemaTypes(schema: Schema) {
  const types: string[] = Array.isArray(schema.type)
    ? schema.type.filter((type) => typeof type === "string")
    : typeof schema.type === "string"
      ? [schema.type]
      : [];
  return schema.nullable === true && types.length && !types.includes("null")
    ? [...types, "null"]
    : types;
}

export function schemaExample(definition?: SchemaDefinition): unknown {
  const schema = schemaObject(definition);
  return [
    schema.example,
    Array.isArray(schema.examples) ? schema.examples[0] : undefined,
    schema.const,
    schema.default,
  ].find((value) => value !== undefined);
}

export function explicitExample(
  item?: Pick<Media, "example" | "examples">,
): unknown {
  if (item?.example !== undefined) return item.example;
  return Object.values(item?.examples || {}).find(
    (example) => example.value !== undefined,
  )?.value;
}

export function parameterSchema(p: Omit<Parameter, "name" | "in">) {
  return p.schema ?? Object.values(p.content || {})[0]?.schema;
}

export function parameterExample(p: Omit<Parameter, "name" | "in">) {
  const media = Object.values(p.content || {})[0];
  return [
    explicitExample(p),
    explicitExample(media),
    schemaExample(parameterSchema(p)),
  ].find((value) => value !== undefined);
}

export type SchemaUse = "request" | "response";
export function fieldApplies(schema: SchemaDefinition, use?: SchemaUse) {
  if (!use) return true;
  return (
    schemaObject(schema)[use === "request" ? "readOnly" : "writeOnly"] !== true
  );
}

export function sample(
  definition: SchemaDefinition = {},
  direction: SchemaUse = "request",
  parents: Schema[] = [],
): unknown {
  if (typeof definition === "boolean") return definition ? null : undefined;
  const schema = definition;
  if (parents.includes(schema) || parents.length >= 8) return null;
  const example = schemaExample(schema);
  if (example !== undefined) return example;
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum[0];
  const next = (child: SchemaDefinition) =>
    sample(child, direction, [...parents, schema]);
  const alternatives = [schema.oneOf, schema.anyOf].find(Array.isArray);
  const branch =
    alternatives?.find(
      (child) => child !== false && schemaObject(child).type !== "null",
    ) ?? alternatives?.[0];
  const type =
    schemaTypes(schema).find((t) => t !== "null") ?? schemaTypes(schema)[0];
  const fields = Object.entries(
    (schema.properties || {}) as Record<string, SchemaDefinition>,
  ).filter(([, child]) => child !== false && fieldApplies(child, direction));
  const parts = Array.isArray(schema.allOf) ? schema.allOf.map(next) : [];
  if (branch !== undefined) parts.push(next(branch));
  if (schema.properties || type === "object")
    parts.push(
      Object.fromEntries(fields.map(([key, child]) => [key, next(child)])),
    );
  if (parts.length)
    return parts.every((p) => p && typeof p === "object" && !Array.isArray(p))
      ? Object.assign({}, ...parts)
      : parts[0];
  if (Array.isArray(schema.prefixItems)) return schema.prefixItems.map(next);
  if (schema.items !== undefined || type === "array")
    return schema.items === false
      ? []
      : [next((schema.items ?? {}) as SchemaDefinition)];
  if (type === "integer" || type === "number") {
    const min = Math.max(
      typeof schema.minimum === "number" ? schema.minimum : -Infinity,
      typeof schema.exclusiveMinimum === "number"
        ? schema.exclusiveMinimum
        : -Infinity,
    );
    const max = Math.min(
      typeof schema.maximum === "number" ? schema.maximum : Infinity,
      typeof schema.exclusiveMaximum === "number"
        ? schema.exclusiveMaximum
        : Infinity,
    );
    const openMin =
      schema.exclusiveMinimum === true || schema.exclusiveMinimum === min;
    const openMax =
      schema.exclusiveMaximum === true || schema.exclusiveMaximum === max;
    const fits = (n: number) =>
      Number.isFinite(n) &&
      (openMin ? n > min : n >= min) &&
      (openMax ? n < max : n <= max);
    if (fits(0)) return 0;
    const step =
      typeof schema.multipleOf === "number" && schema.multipleOf > 0
        ? schema.multipleOf
        : 1;
    const nearest =
      min >= 0
        ? (openMin ? Math.floor(min / step) + 1 : Math.ceil(min / step)) * step
        : (openMax ? Math.ceil(max / step) - 1 : Math.floor(max / step)) * step;
    if (fits(nearest) && (type !== "integer" || Number.isInteger(nearest)))
      return nearest;
    if (type === "number" && !schema.multipleOf) {
      const middle = min / 2 + max / 2;
      if (fits(middle)) return middle;
    }
    return undefined;
  }
  if (type === "boolean") return false;
  return type === "null" ? null : "string";
}
