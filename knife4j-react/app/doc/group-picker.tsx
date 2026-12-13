"use client";

import { useRef, useState } from "react";
import { Combobox } from "@base-ui/react/combobox";
import { Check, ChevronDown } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ClearSearchButton } from "./clear-search-button";

export type DocumentGroup = { name: string; url: string; contextPath?: string };

export function GroupPicker({
  groups,
  url,
  onSelect,
}: {
  groups: DocumentGroup[];
  url: string;
  onSelect: (url: string) => void;
}) {
  const t = useTranslations();
  const container = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const label = (group: DocumentGroup) => group.name || t("defaultGroup");
  const selected = groups.find((group) => group.url === url) ?? null;
  return (
    <div className="min-w-0 flex-1" ref={container}>
      <Combobox.Root
        items={groups}
        inputValue={query}
        onInputValueChange={setQuery}
        value={selected}
        autoHighlight
        itemToStringLabel={label}
        itemToStringValue={(group) => group.url}
        isItemEqualToValue={(a, b) => a.url === b.url}
        onValueChange={(next) => {
          if (next && next.url !== url) onSelect(next.url);
        }}
      >
        <Combobox.Trigger
          render={<Button variant="outline" />}
          aria-label={t("group")}
          className="w-full justify-between bg-card font-normal"
        >
          <span className="truncate">{selected ? label(selected) : t("group")}</span>
          <ChevronDown className="size-4 text-muted-foreground" />
        </Combobox.Trigger>
        <Combobox.Portal container={container}>
          <Combobox.Positioner align="start" sideOffset={4} className="z-50">
            <Combobox.Popup className="flex max-h-(--available-height) w-(--anchor-width) flex-col rounded-lg bg-popover p-1 text-popover-foreground shadow-md ring-1 ring-foreground/10">
              <div className="relative">
                <Combobox.Input
                  ref={searchInput}
                  render={<Input showCount={false} className="pr-8" />}
                  aria-label={t("searchGroups")}
                  placeholder={t("searchGroups")}
                />
                {query && (
                  <ClearSearchButton
                    label={t("clearGroupSearch")}
                    onClear={() => {
                      setQuery("");
                      searchInput.current?.focus();
                    }}
                  />
                )}
              </div>
              <Combobox.Empty className="px-2 py-3 text-center text-sm text-muted-foreground empty:hidden">
                {t("noMatchingGroups")}
              </Combobox.Empty>
              <Combobox.List className="max-h-64 overflow-y-auto overscroll-contain">
                {(group: DocumentGroup) => (
                  <Combobox.Item
                    key={group.url}
                    value={group}
                    className="mt-0.5 flex cursor-default items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm outline-none data-highlighted:bg-accent data-highlighted:text-accent-foreground"
                  >
                    <span className="truncate" title={label(group)}>{label(group)}</span>
                    <Combobox.ItemIndicator><Check className="size-3.5" /></Combobox.ItemIndicator>
                  </Combobox.Item>
                )}
              </Combobox.List>
            </Combobox.Popup>
          </Combobox.Positioner>
        </Combobox.Portal>
      </Combobox.Root>
    </div>
  );
}
