import { useTranslations } from "next-intl";
import { Copy } from "./reference-examples";
import {
  pretty,
  schemaExample,
  type SchemaUse,
  schemaObject,
  type SchemaDefinition,
  type Schema,
} from "../openapi";

import {
  children,
  typeName,
  constraintRules,
  type Field,
} from "./schema-fields";
function SchemaConstraints({ schema }: { schema: Schema }) {
  const t = useTranslations();
  const rules = constraintRules(schema);
  if (!rules.length) return null;
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 py-0.5 text-xs text-muted-foreground">
      {rules.map(([key, value]) => (
        <span key={key}>
          {t("constraint." + key)}
          {value !== undefined && (
            <>
              {" "}
              <samp className="break-all text-foreground">{String(value)}</samp>
            </>
          )}
        </span>
      ))}
    </div>
  );
}
export function FieldTree({
  fields,
  ancestors = [],
  use,
}: {
  fields: Field[];
  ancestors?: Schema[];
  use?: SchemaUse;
}) {
  const t = useTranslations();
  return (
    <ul className="field-tree">
      {fields.map((field, index) => {
        const { name, required } = field;
        const schema = schemaObject(field.schema);
        const example =
          field.example !== undefined ? field.example : schemaExample(schema);
        const desc =
          field.description ||
          (typeof schema.description === "string" ? schema.description : "");
        const recursive = ancestors.includes(schema);
        const nested = recursive ? [] : children(schema, example, use);
        return (
          <li key={name + index}>
            <div className="field-meta">
              <div className="field-identity">
                <code>{name}</code>
                <span>{typeName(field.schema)}</span>

                {required !== undefined && (
                  <small data-required={required}>
                    {t(required ? "required" : "optional")}
                  </small>
                )}
              </div>
              {desc && <p className="field-description">{desc}</p>}
            </div>
            <SchemaConstraints schema={schema} />
            {recursive ? <p>{t("recursiveRef")}</p> : null}
            {Array.isArray(schema.enum) && (
              <p className="field-example">
                enum <samp>{schema.enum.map(String).join(" | ")}</samp>
              </p>
            )}
            {example !== undefined && !nested.length && !recursive && (
              <p className="field-example">
                {t("example")}{" "}
                <samp>
                  {typeof example === "string" ? example : pretty(example)}
                </samp>
              </p>
            )}
            {!!nested.length && (
              <FieldTree
                use={use}
                fields={nested}
                ancestors={[...ancestors, schema]}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}
export function SchemaView({
  schema,
  example,
  use,
}: {
  use?: SchemaUse;
  schema: SchemaDefinition;
  example?: unknown;
}) {
  const t = useTranslations();
  const object = schemaObject(schema);
  const fields = children(object, example, use);
  const json = pretty(schema);
  return (
    <>
      {fields.length > 0 && (
        <>
          <p className="media-type">{typeName(schema)}</p>
          <SchemaConstraints schema={object} />
        </>
      )}
      <FieldTree
        use={use}
        fields={
          fields.length
            ? fields
            : [{ name: typeName(schema) || "schema", schema, example }]
        }
        ancestors={fields.length ? [object] : []}
      />
      <details className="schema-disclosure">
        <summary>JSON Schema</summary>
        <Copy text={json} label={t("copySchema")} />
        <pre>{json}</pre>
      </details>
    </>
  );
}
