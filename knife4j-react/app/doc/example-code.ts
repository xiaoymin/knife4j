import {
  sample,
  pretty,
  explicitExample,
  parameterExample,
  parameterSchema,
  schemaObject,
  type Entry,
  type SchemaDefinition,
  type Spec,
} from "../openapi";
import {
  binaryBody,
  fileField,
  isFormMedia,
  mediaType,
  multipart,
} from "../request-media";
import { swaggerClient } from "../client";

function quote(value: string) {
  return "'" + value.replaceAll("'", "'\\''") + "'";
}
function buildRequestCode(
  entry: Entry,
  spec: Spec,
  source: string,
  server: string,
  mime: string,
) {
  const { op, path, method, params } = entry;
  const parameters = Object.fromEntries(
    params
      .filter((p) => p.in !== "cookie")
      .map((p) => {
        const example = parameterExample(p);
        const value =
          example !== undefined ? example : sample(parameterSchema(p));
        return [
          p.in + "." + p.name,
          p.content && Object.keys(p.content)[0]?.includes("json")
            ? JSON.stringify(value)
            : value,
        ];
      }),
  );
  const req = swaggerClient().buildRequest({
    spec: {
      ...spec,
      paths: {
        [path]: {
          [method]: { ...op, parameters: params, operationId: "example" },
          servers: spec.paths[path].servers,
        },
      },
    },
    contextUrl: source,
    server,
    operationId: "example",
    parameters,
  });
  const target = new URL(req.url, source);
  const headers = new Headers(req.headers);
  const security = (op.security ?? spec.security)?.[0];
  for (const key of Object.keys(security || {})) {
    const s = spec.components?.securitySchemes?.[key];
    if (s?.type === "apiKey" && s.name) {
      if (s.in === "query") target.searchParams.set(s.name, "<api-key>");
      if (s.in === "header") headers.set(s.name, "<api-key>");
    } else if (s)
      headers.set(
        "Authorization",
        s.scheme === "basic" ? "Basic <credentials>" : "Bearer <token>",
      );
  }
  const parts = [
    "curl --request " + method.toUpperCase(),
    "--url " + quote(target.href),
  ];
  const item = op.requestBody?.content[mime];
  const explicit = explicitExample(item);
  const data = explicit !== undefined ? explicit : sample(item?.schema);
  if (mediaType(mime) === multipart) headers.delete("Content-Type");
  else if (item) headers.set("Content-Type", mime);
  for (const [key, value] of headers)
    parts.push("--header " + quote(key + ": " + value));
  if (item) {
    if (isFormMedia(mime)) {
      for (const [name, field] of Object.entries(
        (schemaObject(item.schema).properties || {}) as Record<
          string,
          SchemaDefinition
        >,
      )) {
        if (field === false || schemaObject(field).readOnly) continue;
        const partType = item.encoding?.[name]?.contentType;
        const binary =
          mediaType(mime) === multipart && fileField(field, partType);
        const fileArgument =
          "@/path/to/file" +
          (partType && !/[,*]/.test(partType) ? ";type=" + partType : "");
        const value =
          data && typeof data === "object"
            ? (data as Record<string, unknown>)[name]
            : undefined;
        parts.push(
          (mediaType(mime) === multipart ? "--form " : "--data-urlencode ") +
            quote(
              name +
                "=" +
                (binary
                  ? fileArgument
                  : typeof value === "object"
                    ? pretty(value)
                    : String(value ?? "")),
            ),
        );
      }
    } else if (binaryBody(mime, item.schema)) {
      parts.push("--data-binary " + quote("@/path/to/file"));
    } else if (!mime.includes("json") && explicit === undefined) {
      parts.push(
        "--data-binary " +
          quote(mime.includes("xml") ? "@request.xml" : "@request-body"),
      );
    } else
      parts.push(
        "--data " + quote(mime.includes("json") ? pretty(data) : String(data)),
      );
  }
  return parts.join(" " + String.fromCharCode(92) + "\n  ");
}
export function requestCode(
  entry: Entry,
  spec: Spec,
  source: string,
  server: string,
  mime: string,
) {
  try {
    return buildRequestCode(entry, spec, source, server, mime);
  } catch {
    return (
      "curl --request " +
      entry.method.toUpperCase() +
      " --url " +
      quote(server.replace(/\/$/, "") + entry.path)
    );
  }
}
export function responseExample(
  content: NonNullable<Entry["op"]["responses"][string]["content"]>[string],
  mime: string,
) {
  const explicit = explicitExample(content);
  const value =
    explicit !== undefined
      ? explicit
      : content.schema !== undefined
        ? sample(content.schema, "response")
        : undefined;
  return {
    generated: explicit === undefined,
    text:
      typeof value === "string" && !mime.includes("json")
        ? value
        : pretty(value),
  };
}
