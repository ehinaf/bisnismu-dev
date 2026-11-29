import { categoryHue, productInitials } from "@/lib/category-colors";
import { cn } from "@/lib/utils";

// Blok dua huruf berwarna tetap (hash `seed`) — pengenal baris tanpa foto.
export function AvatarBlock({
  name,
  seed,
  round = false,
  className,
}: {
  name: string;
  /** Kunci warna, mis. id kategori atau id pelanggan; null = netral. */
  seed: string | null;
  round?: boolean;
  className?: string;
}) {
  const hue = categoryHue(seed);
  return (
    <span
      aria-hidden
      style={hue ? ({ "--cat": hue } as React.CSSProperties) : undefined}
      className={cn(
        "flex h-10 w-10 shrink-0 items-center justify-center text-xs font-semibold",
        round ? "rounded-full" : "rounded-xl",
        hue
          ? "bg-[hsl(var(--cat)_55%/0.14)] text-[hsl(var(--cat)_32%)] dark:text-[hsl(var(--cat)_76%)]"
          : "bg-muted text-muted-foreground",
        className,
      )}
    >
      {productInitials(name)}
    </span>
  );
}
