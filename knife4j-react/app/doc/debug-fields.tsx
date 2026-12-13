import {
  Table,
  TableBody,
  TableRow,
  TableHead,
  TableHeader,
  TableCell,
} from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { useState } from "react";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OptionSelect } from "./option-select";
import { newRow, type DraftRow } from "./request-draft";
import { requiredFirst } from "../openapi";

export function DebugFields({
  title,
  rows,
  onChange,
  allowFiles = false,
}: {
  title: string;
  rows: DraftRow[];
  onChange: (rows: DraftRow[]) => void;
  allowFiles?: boolean;
}) {
  const t = useTranslations();
  const [blank, setBlank] = useState(() => newRow());
  function change(id: string, patch: Partial<DraftRow>) {
    if (id === blank.id) {
      onChange([...rows, { ...blank, ...patch }]);
      setBlank(newRow());
      return;
    }
    onChange(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }
  return (
    <section className="debug-fields" aria-label={title}>
      <header>
        <h3>{title}</h3>
      </header>
      <Table className="draft-table">
        <colgroup>
          <col className="enabled-column" />
          <col className="name-column" />
          <col />
          <col className="action-column" />
        </colgroup>
        <TableHeader>
          <TableRow>
            <TableHead />
            <TableHead>{t("name")}</TableHead>
            <TableHead>{t("value")}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {[...requiredFirst(rows, (row) => !!row.required), blank].map((row, i) => (
            <TableRow
              className="draft-row"
              key={row.id}
              data-enabled={row.enabled}
            >
              <TableCell>
                {row.id !== blank.id && (
                  <Checkbox
                    checked={row.enabled}
                    aria-label={t("includeParam", {
                      name: row.name || String(i + 1),
                    })}
                    onCheckedChange={(v) =>
                      change(row.id, { enabled: v === true })
                    }
                  />
                )}
              </TableCell>
              <TableCell>
                <Input
                  value={row.name}
                  placeholder={t("name")}
                  aria-label={title + " · " + t("name") + " " + (i + 1)}
                  onChange={(e) => change(row.id, { name: e.target.value })}
                />
              </TableCell>
              <TableCell>
                <div className="draft-value">
                  {allowFiles && (
                    <OptionSelect
                      label={t("type")}
                      value={row.kind}
                      options={[
                        { value: "text", label: t("textField") },
                        { value: "file", label: t("fileField") },
                      ]}
                      onChange={(v) =>
                        change(row.id, { kind: v === "file" ? "file" : "text" })
                      }
                    />
                  )}
                  {row.kind === "file" && allowFiles ? (
                    <label className="draft-file">
                      <span>
                        {row.files.length
                          ? row.files.map((f) => f.name).join(", ")
                          : row.description || t("selectFiles")}
                      </span>
                      <input
                        type="file"
                        multiple={row.multiple ?? true}
                        title={row.description || t("selectFiles")}
                        aria-description={row.description || undefined}
                        aria-label={row.name || t("fileField")}
                        onChange={(e) =>
                          change(row.id, {
                            files: Array.from(e.target.files || []),
                            enabled: true,
                          })
                        }
                      />
                    </label>
                  ) : (
                    <Input
                      value={row.value}
                      aria-label={(row.name || String(i + 1)) + " · " + title}
                      placeholder={row.description || t("value")}
                      aria-description={row.description || undefined}
                      title={row.description}
                      onChange={(e) =>
                        change(row.id, { value: e.target.value, enabled: true })
                      }
                    />
                  )}
                </div>
              </TableCell>
              <TableCell>
                {row.id !== blank.id && (
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label={t("remove") + " " + (row.name || i + 1)}
                    onClick={() =>
                      onChange(rows.filter((item) => item.id !== row.id))
                    }
                  >
                    <X />
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
