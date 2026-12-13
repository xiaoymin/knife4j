import { ArrowUpRight, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Dialog } from "radix-ui";
import { Button } from "@/components/ui/button";

const repositories = [
  { name: "GitHub", url: "https://github.com/xiaoymin/knife4j" },
  { name: "Gitee", url: "https://gitee.com/xiaoym/knife4j" },
];

export function AboutKnife4j({
  open,
  onOpenChange,
  onCloseFocus,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCloseFocus: () => void;
}) {
  const t = useTranslations();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/20 backdrop-blur-xs" />
        <Dialog.Content
          className="fixed top-1/2 left-1/2 z-50 grid max-h-[90dvh] w-[min(26rem,calc(100%-2rem))] -translate-x-1/2 -translate-y-1/2 gap-4 overflow-auto rounded-xl border bg-popover p-6 text-popover-foreground shadow-lg"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            onCloseFocus();
          }}
        >
          <div className="flex items-center justify-between gap-3">
            <Dialog.Title className="text-lg font-semibold">{t("aboutKnife4j")}</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t("close")}><X /></Button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="text-sm leading-6 text-muted-foreground">
            {t("aboutKnife4jDescription")}
          </Dialog.Description>
          <div className="flex gap-2">
            {repositories.map(({ name, url }) => (
              <Button asChild variant="outline" key={name}>
                <a href={url} target="_blank" rel="noopener noreferrer">
                  {name}<ArrowUpRight aria-hidden="true" />
                </a>
              </Button>
            ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
