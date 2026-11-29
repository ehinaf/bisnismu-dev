import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { RowMenu, type RowMenuItem } from "@/components/ui/row-menu";
import { PROMO_STATUS_BADGE, type PromoStatus } from "@/lib/promotions";

export interface PromoRow {
  id: string;
  title: string;
  value: string;
  detail: string;
  status: PromoStatus;
  actions: RowMenuItem[];
}

// Dipakai tab promo dan voucher — satu susunan yang pas di ponsel maupun desktop.
export function PromoList({ rows }: { rows: PromoRow[] }) {
  return (
    <Card>
      <CardContent className="p-0">
        <ul className="divide-y divide-border">
          {rows.map((row) => (
            <li key={row.id} className="flex items-center gap-3 py-2 pl-4 pr-2">
              <div className="min-w-0 flex-1 py-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <p className="truncate text-sm font-medium">{row.title}</p>
                  <Badge variant={PROMO_STATUS_BADGE[row.status].variant}>{PROMO_STATUS_BADGE[row.status].label}</Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">{row.detail}</p>
              </div>
              <span className="shrink-0 text-sm font-semibold tabular-nums">{row.value}</span>
              <RowMenu label={`Aksi ${row.title}`} items={row.actions} />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
