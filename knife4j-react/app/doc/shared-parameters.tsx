import { useEffect, useState } from "react";
import { OptionSelect } from "./option-select";
import { DataTable, type DataTableColumn } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useTranslations } from "next-intl";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Plus, SlidersHorizontal, Trash2 } from "lucide-react";

import {
  sharedParameterSchema,
  type SharedParameter,
} from "./shared-parameter-store";

export function SharedParameters({
  initial,
  save,
}: {
  initial: SharedParameter[];
  save: (rows: SharedParameter[]) => boolean;
}) {
  const t = useTranslations();
  const [saved, setSaved] = useState<boolean | null>(null);
  const schema = z.object({
    rows: z.array(
      sharedParameterSchema.extend({
        name: z.string().trim().min(1, t("missing")),
      }),
    ),
  });
  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { rows: initial },
  });
  const { fields, append, remove } = useFieldArray({ control, name: "rows" });
  useEffect(() => {
    if (!isDirty) reset({ rows: initial });
  }, [initial, isDirty, reset]);
  const columns: DataTableColumn<(typeof fields)[number]>[] = [
    {
      id: "location",
      header: t("location"),
      headerClassName: "w-28",
      cell: (_, i) => (
        <Controller
          control={control}
          name={`rows.${i}.location`}
          render={({ field }) => (
            <OptionSelect
              label={t("location")}
              value={field.value}
              onChange={field.onChange}
              options={[
                { value: "header", label: "Header" },
                { value: "query", label: "Query" },
              ]}
            />
          )}
        />
      ),
    },
    {
      id: "name",
      header: t("name"),
      cell: (row, i) => (
        <>
          <Input
            {...register(`rows.${i}.name`)}
            aria-label={t("name")}
            aria-required
            aria-invalid={!!errors.rows?.[i]?.name}
            aria-describedby={
              errors.rows?.[i]?.name ? "name-" + row.id : undefined
            }
            placeholder={t("name")}
          />
          {errors.rows?.[i]?.name && (
            <span className="text-xs text-destructive" id={"name-" + row.id}>
              {errors.rows[i]?.name?.message}
            </span>
          )}
        </>
      ),
    },
    {
      id: "value",
      header: t("value"),
      cell: (_, i) => (
        <Input
          {...register(`rows.${i}.value`)}
          aria-label={t("value")}
          placeholder={t("value")}
        />
      ),
    },
    {
      id: "remove",
      header: <span className="sr-only">{t("remove")}</span>,
      headerClassName: "w-12",
      cell: (_, i) => (
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label={t("remove")}
          onClick={() => remove(i)}
        >
          <Trash2 />
        </Button>
      ),
    },
  ];
  return (
    <section className="shared-parameters">
      <h1>{t("globalParams")}</h1>
      <p className="doc-intro">{t("sharedScope")}</p>
      <form
        className="shared-editor"
        noValidate
        onSubmit={handleSubmit((data) => {
          setSaved(save(data.rows));
          reset(data);
        })}
      >
        <div className="shared-toolbar">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              append(
                { location: "header", name: "", value: "" },
                { focusName: `rows.${fields.length}.name` },
              )
            }
          >
            <Plus />
            {t("add")}
          </Button>
          <span className="ml-auto text-xs text-muted-foreground" role="status">
            {!isDirty && saved !== null
              ? t(saved ? "applied" : "sharedSaveFailed")
              : ""}
          </span>
          <Button
            type="submit"
            size="sm"
            disabled={!isDirty && saved !== false}
          >
            <Check />
            {t("apply")}
          </Button>
        </div>
        <DataTable
          columns={columns}
          data={fields}
          getRowKey={(r) => r.id}
          tableClassName="shared-table"
          emptyContent={
            <div className="shared-empty">
              <SlidersHorizontal />
              {t("noShared")}
            </div>
          }
        />
      </form>
    </section>
  );
}
