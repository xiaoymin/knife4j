import type { Entry, Schema, SchemaDefinition } from "./openapi";

export const multipart = "multipart/form-data";
export const urlencoded = "application/x-www-form-urlencoded";
export const binaryMedia = "application/octet-stream";
export const mediaType = (media: string) =>
  media.split(";", 1)[0].trim().toLowerCase();
export const isFormMedia = (media: string) =>
  [multipart, urlencoded].includes(mediaType(media));

function binaryScalar(schema?: SchemaDefinition) {
  return (
    typeof schema === "object" &&
    !schema.contentEncoding &&
    (schema.format === "binary" ||
      (schema.type === undefined &&
        typeof schema.contentMediaType === "string"))
  );
}
export function fileField(schema?: SchemaDefinition, partType?: string) {
  return (
    (partType !== undefined &&
      !(typeof schema === "object" && schema.contentEncoding) &&
      partType.split(",").some((type) => binaryBody(type))) ||
    binaryScalar(schema) ||
    (typeof schema === "object" &&
      binaryScalar(schema.items as SchemaDefinition | undefined))
  );
}
export function binaryBody(media: string, schema?: SchemaDefinition) {
  const type = mediaType(media);
  if (isFormMedia(media)) return false;
  return (
    binaryScalar(schema) ||
    type === binaryMedia ||
    /^(image|audio|video)\//.test(type) ||
    /^application\/(pdf|zip|gzip|vnd\.ms-excel|vnd\.openxmlformats-officedocument\..+)$/.test(
      type,
    )
  );
}

// Some springdoc descriptions put a MultipartFile in operation.parameters.
// Move only the binary query fields. An explicitly different body format wins.
export function resolveUpload(entry: Entry): Entry {
  const { op, params } = entry;
  if (!["post", "put", "patch", "delete"].includes(entry.method)) return entry;
  const files = params.filter((p) => p.in === "query" && fileField(p.schema));
  if (!files.length) return entry;
  const content = op.requestBody?.content || {};
  const formType = Object.keys(content).find(
    (type) => mediaType(type) === multipart,
  );
  if (!formType && Object.keys(content).length) return entry;
  const form = content[formType || multipart];
  const schema = typeof form?.schema === "object" ? form.schema : {};
  const properties = {
    ...Object.fromEntries(
      files.map((p) => [
        p.name,
        {
          ...(typeof p.schema === "object" ? p.schema : {}),
          ...(p.description && { description: p.description }),
          ...(p.example !== undefined && { example: p.example }),
        },
      ]),
    ),
    ...(schema.properties as Record<string, Schema>),
  };
  const required = Array.from(
    new Set([
      ...(Array.isArray(schema.required) ? schema.required : []),
      ...files.filter((p) => p.required).map((p) => p.name),
    ]),
  );
  const remaining = params.filter((p) => !files.includes(p));
  return {
    ...entry,
    params: remaining,
    op: {
      ...op,
      parameters: remaining,
      requestBody: {
        ...op.requestBody,
        ...(!op.requestBody && required.length > 0 && { required: true }),
        content: {
          ...content,
          [formType || multipart]: {
            ...form,
            schema: {
              ...schema,
              type: "object",
              properties,
              ...(required.length ? { required } : {}),
            },
          },
        },
      },
    },
  };
}
