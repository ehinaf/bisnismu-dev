"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Boxes,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Clock,
  Coins,
  Truck,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Panel } from "@/components/reports/report-panels";
import { ATTENTION } from "@/lib/dashboard";
import { useOutletStore } from "@/lib/stores/outlet-store";
import { cn } from "@/lib/utils";
import type { DashboardAttentionItem, DashboardAttentionKind } from "@/lib/types";

const ICONS: Record<DashboardAttentionKind, LucideIcon> = {
  shift_stale: Wallet,
  drawer_closed: Wallet,
  cash_difference: Coins,
  stock_out: Boxes,
  stock_low: Boxes,
  held_orders: Clock,
  supplier_overdue: Truck,
  supplier_due: Truck,
  delivery_late: Truck,
  kasbon_overdue: Users,
  kasbon_due: Users,
  booking_late: CalendarClock,
  booking_pending: CalendarClock,
  booking_unpaid: CalendarClock,
  commission_unpaid: Coins,
  preorder_late: ClipboardList,
  preorder_soon: ClipboardList,
};

const TONE = {
  high: { box: "bg-destructive/10 text-destructive", label: "Mendesak" },
  medium: { box: "bg-warning/10 text-warning", label: "Perlu dicek" },
  low: { box: "bg-muted text-muted-foreground", label: "Info" },
};

const INITIAL = 6;

export function AttentionPanel({ items }: { items: DashboardAttentionItem[] }) {
  const router = useRouter();
  const setActiveOutlet = useOutletStore((s) => s.setActiveOutlet);
  const [expanded, setExpanded] = useState(false);
  const urgent = items.filter((i) => i.severity === "high").length;
  const shown = expanded ? items : items.slice(0, INITIAL);

  // Halaman tujuan mengikuti outlet aktif — pindahkan dulu ke outlet butirnya.
  function open(item: DashboardAttentionItem) {
    if (item.outlet_id) setActiveOutlet(item.outlet_id);
    router.push(ATTENTION[item.kind].href);
  }

  return (
    <Panel
      title="Perlu perhatian"
      hint={items.length ? `${urgent ? `${urgent} mendesak · ` : ""}keadaan saat ini` : "Keadaan saat ini"}
    >
      {items.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <CheckCircle2 aria-hidden className="h-5 w-5 text-success" /> Tidak ada yang perlu ditindaklanjuti.
        </p>
      ) : (
        <>
          <ul className="-mx-2 flex flex-col">
            {shown.map((item) => {
              const Icon = item.severity === "high" ? AlertTriangle : ICONS[item.kind];
              const info = ATTENTION[item.kind];
              return (
                <li key={`${item.kind}-${item.outlet_id}`}>
                  <button
                    type="button"
                    onClick={() => open(item)}
                    className="flex w-full items-start gap-3 rounded-xl p-2 text-left hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-lg", TONE[item.severity].box)}>
                      <Icon aria-hidden className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="sr-only">{TONE[item.severity].label}: </span>
                      <span className="block text-sm font-medium">{info.title(item)}</span>
                      {item.detail && <span className="block truncate text-xs text-muted-foreground">{item.detail}</span>}
                      <span className="mt-0.5 inline-flex items-center text-xs font-medium text-primary">
                        {info.action} <ChevronRight aria-hidden className="h-3.5 w-3.5" />
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {items.length > INITIAL && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((v) => !v)}
              className="mt-2 self-start text-sm font-medium text-primary hover:underline"
            >
              {expanded ? "Tampilkan lebih sedikit" : `Tampilkan ${items.length - INITIAL} lainnya`}
            </button>
          )}
        </>
      )}
    </Panel>
  );
}
