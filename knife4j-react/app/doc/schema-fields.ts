import {
  pretty,
  fieldApplies,
  isRequiredProperty,
  requiredFirst,
  schemaObject,
  schemaTypes,
  type SchemaUse,
  type SchemaDefinition,
  type Schema,
} from "../openapi";

export type Field = {
  name: string;
  schema: SchemaDefinition;
  required?: boolean;
  description?: string;
  example?: unknown;
};
function record(value: unknown): value is Schema {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
export function typeName(definition: SchemaDefinition) {
  if (typeof definition === "boolean") return definition ? "true" : "false";
  const types = schemaTypes(definition);
  if (
    !types.length &&
    (definition.items !== undefined || definition.prefixItems)
  )
    types.push("array");
  if (!types.length && definition.properties) types.push("object");
  const item = schemaObject(definition.items as SchemaDefinition);
  return [
    types
      .map((type) =>
        type === "array" && definition.items !== undefined
          ? "array[" +
            (schemaTypes(item).join(" | ") ||
              (item.properties ? "object" : "…")) +
            "]"
          : type,
      )
      .join(" | "),
    definition.format,
    definition.contentEncoding,
  ]
    .filter(Boolean)
    .join(" · ");
}
export function children(
  schema: Schema,
  example: unknown,
  use?: SchemaUse,
): Field[] {
  const fields: Field[] = [];
  if (record(schema.properties)) {
    for (const [name, child] of Object.entries(schema.properties)) {
      if (record(child) && !fieldApplies(child, use)) continue;
      fields.push({
        name,
        schema: typeof child === "boolean" || record(child) ? child : {},
        required: isRequiredProperty(schema, name),
        example: record(example) ? example[name] : undefined,
      });
    }
  }
  if (Array.isArray(schema.prefixItems))
    schema.prefixItems.forEach((child, i) =>
      fields.push({
        name: "[" + i + "]",
        schema: child,
        example: Array.isArray(example) ? example[i] : undefined,
      }),
    );
  if (typeof schema.items === "boolean" || record(schema.items))
    fields.push({
      name: "[]",
      schema: schema.items,
      example: Array.isArray(example) ? example[0] : undefined,
    });
  if (record(schema.additionalProperties))
    fields.push({ name: "[key]", schema: schema.additionalProperties });
  for (const kind of ["allOf", "oneOf", "anyOf"]) {
    const variants = schema[kind];
    if (Array.isArray(variants))
      variants.forEach((child, i) => {
        if (typeof child === "boolean" || record(child))
          fields.push({ name: kind + " " + (i + 1), schema: child });
      });
  }
  return requiredFirst(fields, (field) => field.required === true);
}
export function constraintRules(schema: Schema) {
  const rules: [string, unknown][] = [];
  for (const key of [
    "minLength",
    "maxLength",
    "minItems",
    "maxItems",
    "minProperties",
    "maxProperties",
    "multipleOf",
  ]) {
    if (typeof schema[key] === "number") rules.push([key, schema[key]]);
  }
  for (const [bound, exclusive] of [
    ["minimum", "exclusiveMinimum"],
    ["maximum", "exclusiveMaximum"],
  ]) {
    if (typeof schema[bound] === "number")
      rules.push([
        schema[exclusive] === true ? exclusive : bound,
        schema[bound],
      ]);
    if (typeof schema[exclusive] === "number")
      rules.push([exclusive, schema[exclusive]]);
  }
  for (const key of ["readOnly", "writeOnly"])
    if (schema[key] === true) rules.push([key, undefined]);
  if (typeof schema.pattern === "string")
    rules.push(["pattern", schema.pattern]);
  if (schema.uniqueItems === true) rules.push(["uniqueItems", undefined]);
  if (schema.const !== undefined) rules.push(["const", pretty(schema.const)]);
  return rules;
}
