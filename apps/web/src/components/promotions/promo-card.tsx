import { CalendarDays, Clock, Package, ShoppingBag, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/format";
import { OFF_STATUSES, PROMO_STATUS_BADGE, type PromoStatus } from "@/lib/promotions";
import { cn } from "@/lib/utils";

const FACT_ICONS = {
  target: Package,
  min: ShoppingBag,
  schedule: Clock,
  period: CalendarDays,
  limit: Users,
};

export interface PromoFact {
  icon: keyof typeof FACT_ICONS;
  text: string;
}

export interface PromoCardData {
  title: string;
  /** Judul berupa kode voucher (huruf mono). */
  isCode?: boolean;
  value: string;
  /** Keterangan di samping nilai, mis. "maks. Rp 15.000". */
  valueNote?: string | null;
  facts: PromoFact[];
  status: PromoStatus;
  /** Mengganti teks badge bawaan status. */
  statusLabel?: string;
  /** Hal yang perlu diperhatikan, mis. "Berakhir besok". */
  note?: { text: string; tone: "info" | "warning" } | null;
  /** Pemakaian voucher; `limit` null = tanpa batas. */
  usage?: { used: number; limit: number | null };
  /** Diskon yang sudah diberikan lewat promo/voucher ini. */
  given?: { total: string; count: number };
}

// Kartu promo/voucher — dipakai di daftar dan sebagai pratinjau di form.
export function PromoCard({
  data,
  onOpen,
  menu,
  footer,
}: {
  data: PromoCardData;
  /** Tanpa `onOpen` kartu hanya tampilan (pratinjau). */
  onOpen?: () => void;
  menu?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const off = OFF_STATUSES.includes(data.status);
  const badge = PROMO_STATUS_BADGE[data.status];
  const heading = (
    <>
      <span
        className={cn(
          "line-clamp-2 break-words text-sm font-semibold",
          data.isCode && "font-mono tracking-wider",
        )}
      >
        {data.title}
      </span>
      <span className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <span
          className={cn(
            "text-2xl font-semibold tracking-tight tabular-nums",
            off ? "text-muted-foreground" : "text-primary",
          )}
        >
          {data.value}
        </span>
        {data.valueNote && <span className="text-xs text-muted-foreground">{data.valueNote}</span>}
      </span>
    </>
  );

  return (
    <article
      className={cn(
        "flex h-full flex-col rounded-2xl border border-border bg-card",
        onOpen && "transition-colors hover:border-primary/40",
      )}
    >
      <div className="flex items-start justify-between gap-2 px-4 pt-3">
        <Badge variant={badge.variant} className="mt-1">
          <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
          {data.statusLabel ?? badge.label}
        </Badge>
        {menu ?? <span className="h-8" />}
      </div>
      {onOpen ? (
        <button
          type="button"
          onClick={onOpen}
          className="mx-2 block rounded-lg px-2 pt-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {heading}
        </button>
      ) : (
        <div className="px-4 pt-1">{heading}</div>
      )}
      <ul className="flex flex-1 flex-col gap-1.5 p-4 pt-2.5 text-xs text-muted-foreground">
        {data.facts.map((fact) => {
          const Icon = FACT_ICONS[fact.icon];
          return (
            <li key={fact.icon} className="flex items-start gap-2">
              <Icon aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 break-words">{fact.text}</span>
            </li>
          );
        })}
        {data.note && (
          <li
            className={cn(
              "mt-1 self-start rounded-md px-2 py-0.5 font-medium",
              data.note.tone === "warning" ? "bg-warning/10 text-warning" : "bg-info/10 text-info",
            )}
          >
            {data.note.text}
          </li>
        )}
      </ul>
      {data.given && (
        <div className="flex items-baseline justify-between gap-3 border-t border-border px-4 py-2.5 text-xs">
          <span className="text-muted-foreground">
            Total diskon{data.given.count > 0 && ` · ${data.given.count} transaksi`}
          </span>
          <span className="text-sm font-semibold tabular-nums">{formatCurrency(data.given.total)}</span>
        </div>
      )}
      {data.usage && <Usage {...data.usage} />}
      {footer && <div className="flex gap-2 border-t border-border p-2">{footer}</div>}
    </article>
  );
}

function Usage({ used, limit }: { used: number; limit: number | null }) {
  return (
    <div className="flex flex-col gap-1.5 border-t border-border px-4 py-3 text-xs">
      <div className="flex justify-between gap-3">
        <span className="text-muted-foreground">Terpakai</span>
        <span className="font-medium tabular-nums">
          {limit === null ? `${used}× · tanpa batas` : `${used} dari ${limit} · sisa ${Math.max(0, limit - used)}`}
        </span>
      </div>
      {limit !== null && (
        <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${Math.min(100, (used / Math.max(limit, 1)) * 100)}%` }}
          />
        </div>
      )}
    </div>
  );
}
