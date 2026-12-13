import { useTranslations } from "next-intl";
import {
  type Entry,
  type Spec,
  pretty,
  parameterSchema,
  parameterExample,
  explicitExample,
} from "../openapi";
import { ListTree, ArrowDownLeft } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OptionSelect } from "./option-select";
import { FieldTree, SchemaView } from "./schema";

export const parameterGroups = ["path", "query", "header", "cookie"] as const;
type ResponseProps = {
  statuses: string[];
  status: string;
  onStatusChange: (status: string) => void;
  media?: string;
  onMediaChange: (media: string) => void;
};
export function RequestDocument({
  entry,
  spec,
  statuses,
  status,
  onStatusChange,
  media,
  onMediaChange,
}: { entry: Entry; spec: Spec } & ResponseProps) {
  const t = useTranslations();
  const { op, params } = entry;
  const content = Object.entries(op.requestBody?.content || {});
  return (
    <div className="request-doc">
      <h2 className="section-heading">
        <ListTree />
        {t("params")}
      </h2>
      {Object.entries(spec.components?.securitySchemes || {})
        .filter(([key]) =>
          (op.security ?? spec.security ?? []).some(
            (requirement) => key in requirement,
          ),
        )
        .map(([key, scheme]) => (
          <section className="field-card" key={key}>
            <h3>{t("authorization")}</h3>
            <FieldTree
              fields={[
                {
                  name: scheme.name || key,
                  schema: { type: scheme.scheme || scheme.type },
                  description: scheme.description,
                },
              ]}
            />
          </section>
        ))}
      {parameterGroups.map((location) => {
        const fields = params
          .filter((p) => p.in === location)
          .map((p) => ({
            ...p,
            schema: parameterSchema(p) ?? {},
            example: parameterExample(p),
            required: location === "path" || !!p.required,
          }));
        return (
          fields.length > 0 && (
            <section className="field-card" key={location}>
              <h3>
                {t("parameterGroup", {
                  name: location[0].toUpperCase() + location.slice(1),
                })}
              </h3>
              <FieldTree fields={fields} />
            </section>
          )
        );
      })}
      {content.map(([mime, item]) => {
        const example = explicitExample(item);
        return (
          <section key={mime} className="field-card">
            <h3>
              {t("parameterGroup", { name: "Body" })}
              <Badge variant="secondary">{mime}</Badge>
            </h3>
            {item.schema !== undefined && (
              <SchemaView
                use="request"
                schema={item.schema}
                example={example}
              />
            )}
            {example !== undefined && (
              <details>
                <summary>{t("example")}</summary>
                <pre>
                  {typeof example === "string" ? example : pretty(example)}
                </pre>
              </details>
            )}
          </section>
        );
      })}
      {!params.length && !content.length && <p>{t("noParams")}</p>}
      <h2 className="section-heading">
        <ArrowDownLeft />
        {t("responses")}
      </h2>
      {statuses.length > 1 ? (
        <Tabs value={status} onValueChange={onStatusChange}>
          <TabsList
            aria-label={t("responseStatus")}
            className="max-w-full justify-start overflow-x-auto"
          >
            {statuses.map((code) => (
              <TabsTrigger key={code} value={code} className="px-3 font-mono">
                {code}
              </TabsTrigger>
            ))}
          </TabsList>
          {statuses.map((code) => (
            <TabsContent key={code} value={code}>
              <ResponseDefinition
                response={op.responses[code]}
                media={media}
                onMediaChange={onMediaChange}
              />
            </TabsContent>
          ))}
        </Tabs>
      ) : (
        status && (
          <ResponseDefinition
            status={status}
            response={op.responses[status]}
            media={media}
            onMediaChange={onMediaChange}
          />
        )
      )}
    </div>
  );
}

function ResponseDefinition({
  response,
  status,
  media,
  onMediaChange,
}: {
  response: Entry["op"]["responses"][string];
  status?: string;
} & Pick<ResponseProps, "media" | "onMediaChange">) {
  const t = useTranslations();
  const types = Object.keys(response.content || {});
  const item = media ? response.content?.[media] : undefined;
  const headers = Object.entries(response.headers || {}).map(
    ([name, definition]) => ({
      ...definition,
      name,
      schema: parameterSchema(definition) ?? {},
      example: parameterExample(definition),
    }),
  );
  return (
    <section className="field-card">
      <h3>
        {status && <Badge variant="secondary">{status}</Badge>}
        {response.description}
      </h3>
      {headers.length > 0 && (
        <>
          <h4 className="media-type">{t("responseHeaders")}</h4>
          <FieldTree fields={headers} />
        </>
      )}
      {types.length > 1 ? (
        <OptionSelect
          label={t("responseFormat")}
          value={media || ""}
          onChange={onMediaChange}
          options={types}
        />
      ) : (
        media && <div className="media-type">{media}</div>
      )}
      {item?.schema !== undefined && (
        <SchemaView
          use="response"
          schema={item.schema}
          example={explicitExample(item)}
        />
      )}
      {!types.length && <p className="field-example">{t("emptyBody")}</p>}
    </section>
  );
}
