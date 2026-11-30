import { cn } from "@/lib/utils";
import { Tooltip } from "@/components/ui/tooltip";

export interface TabItem {
  value: string;
  label: string;
  disabled?: boolean;
  count?: number;
}

export function Tabs({
  items,
  value,
  onChange,
}: {
  items: TabItem[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div
      role="tablist"
      className="scrollbar-none flex items-center gap-1 overflow-x-auto border-b border-border"
    >
      {items.map((item) => {
        const active = item.value === value;
        return (
          <Tooltip
            key={item.value}
            content={item.disabled ? "Segera hadir" : null}
            side="bottom"
          >
            <button
              type="button"
              role="tab"
              aria-selected={active}
              disabled={item.disabled}
              onClick={() => !item.disabled && onChange(item.value)}
              className={cn(
                "relative shrink-0 whitespace-nowrap px-2.5 py-2.5 text-sm font-medium transition-colors sm:px-3",
                item.disabled
                  ? "cursor-not-allowed text-muted-foreground/40"
                  : active
                    ? "text-foreground"
                    : "text-muted-foreground hover:text-foreground",
              )}
            >
              {item.label}
              {item.count !== undefined && (
                <span className="ml-1.5 rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">
                  {item.count}
                </span>
              )}
              {active && (
                <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-primary" />
              )}
            </button>
          </Tooltip>
        );
      })}
    </div>
  );
}
