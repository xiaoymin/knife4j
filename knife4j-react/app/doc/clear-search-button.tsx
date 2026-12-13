import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function ClearSearchButton({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-xs"
      className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground"
      aria-label={label}
      title={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClear}
    >
      <X aria-hidden />
    </Button>
  );
}
