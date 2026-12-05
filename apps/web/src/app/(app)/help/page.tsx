"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, ChevronRight, Keyboard, Printer, SearchX } from "lucide-react";
import { CheatSheet } from "@/components/help/cheat-sheet";
import { SetupChecklist } from "@/components/help/setup-checklist";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { FilterChips } from "@/components/ui/filter-chips";
import { Kbd } from "@/components/ui/kbd";
import { Page } from "@/components/ui/page";
import { PageHeader } from "@/components/ui/page-header";
import { SearchInput } from "@/components/ui/search-input";
import { getUser } from "@/lib/auth";
import { getDeviceBusiness } from "@/lib/device";
import {
  canOpenSettings,
  faqsFor,
  guidesFor,
  matchesQuery,
  shortcutsFor,
  TOPICS,
  type HelpContext,
  type TopicId,
} from "@/lib/help";
import { usePermissions } from "@/lib/hooks/use-permissions";
import { useBusinessSettings } from "@/lib/stores/settings-store";
import { cn } from "@/lib/utils";

type Filter = "all" | TopicId;

// useSearchParams butuh batas Suspense saat halaman dirender statis.
export default function HelpPage() {
  return (
    <Suspense fallback={null}>
      <Help />
    </Suspense>
  );
}

function Help() {
  const router = useRouter();
  const requested = useSearchParams().get("topik");
  const settings = useBusinessSettings();
  const permissions = usePermissions();
  // Peran & nama usaha hanya ada di browser — dibaca setelah terpasang.
  const [me, setMe] = useState<{ role: HelpContext["role"]; business: string | null } | null>(null);
  const [query, setQuery] = useState("");
  /** Panduan yang dibuka/ditutup pemakai; yang belum disentuh mengikuti bawaan. */
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const [showShortcuts, setShowShortcuts] = useState(false);

  useEffect(() => {
    const user = getUser();
    if (user) setMe({ role: user.role, business: getDeviceBusiness()?.name ?? null });
  }, []);

  const ctx = useMemo<HelpContext | null>(
    () => (me ? { role: me.role, permissions: permissions ?? [], settings } : null),
    [me, permissions, settings],
  );
  const guides = useMemo(() => (ctx ? guidesFor(ctx) : []), [ctx]);
  const faqs = useMemo(() => (ctx ? faqsFor(ctx) : []), [ctx]);
  const shortcuts = useMemo(() => (ctx ? shortcutsFor(ctx) : []), [ctx]);

  if (!ctx || !me) return null;

  const topics = TOPICS.filter((t) => guides.some((g) => g.topic === t.id) || faqs.some((f) => f.topic === t.id));
  // Topik dari alamat (?topik=kas); topik yang tidak tersedia untuk peran ini diabaikan.
  const topic: Filter = topics.find((t) => t.id === requested)?.id ?? "all";
  const searching = query.trim() !== "";

  // Saat mencari, semua topik ikut dicari.
  const inScope = (id: TopicId) => searching || topic === "all" || id === topic;
  const topicLabel = (id: TopicId) => TOPICS.find((t) => t.id === id)?.label;
  const visibleGuides = guides.filter(
    (g) => inScope(g.topic) && matchesQuery(query, g.title, g.steps, g.note, topicLabel(g.topic)),
  );
  const visibleFaqs = faqs.filter(
    (f) => inScope(f.topic) && matchesQuery(query, f.question, f.answer, topicLabel(f.topic)),
  );
  const visibleShortcuts = shortcuts
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => matchesQuery(query, item.action, item.keys, group.title)),
    }))
    .filter((group) => group.items.length > 0);
  const nothing = visibleGuides.length === 0 && visibleFaqs.length === 0 && visibleShortcuts.length === 0;

  function chooseTopic(next: Filter) {
    setToggled({});
    router.replace(next === "all" ? "/help" : `/help?topik=${next}`, { scroll: false });
  }

  // Terbuka bawaan: hasil pencarian yang sedikit, atau panduan pertama topik yang dipilih.
  const defaultOpen = (id: string) =>
    searching ? visibleGuides.length <= 3 : topic !== "all" && visibleGuides[0]?.id === id;
  const isOpen = (id: string) => toggled[id] ?? defaultOpen(id);
  const toggle = (id: string) => setToggled((all) => ({ ...all, [id]: !isOpen(id) }));

  return (
    <Page width="full" className="print:max-w-none print:p-0">
      <div className="no-print flex flex-col gap-6">
        <PageHeader
          title="Bantuan"
          description="Panduan sesuai akun Anda, jawaban untuk kendala umum, dan pintasan keyboard"
          action={
            <Button variant="outline" onClick={() => window.print()}>
              <Printer className="h-4 w-4" /> Cetak contekan kasir
            </Button>
          }
        />

        {canOpenSettings(ctx) && !searching && topic === "all" && <SetupChecklist />}

        <div className="flex flex-col gap-3">
          <SearchInput
            value={query}
            onChange={(value) => {
              setQuery(value);
              setToggled({});
            }}
            label="Cari bantuan"
            placeholder="Cari mis. “tutup shift”, “refund”, atau “voucher”…"
            className="xl:w-[32rem]"
          />
          {!searching && (
            <FilterChips
              label="Pilih topik"
              value={topic}
              onChange={chooseTopic}
              options={[{ value: "all" as Filter, label: "Semua" }, ...topics.map((t) => ({ value: t.id, label: t.label }))]}
            />
          )}
        </div>

        {nothing ? (
          <EmptyState
            icon={SearchX}
            title="Tidak ada bantuan yang cocok"
            description="Coba kata yang lebih pendek, misalnya “shift”, “stok”, atau “struk”."
            action={
              <Button size="sm" variant="outline" onClick={() => setQuery("")}>
                Lihat semua bantuan
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
            <div className="flex min-w-0 flex-col gap-6">
              {visibleGuides.length > 0 && (
                <section aria-labelledby="help-guides" className="flex flex-col gap-3">
                  <h2 id="help-guides" className="text-base font-semibold">
                    Panduan <span className="font-normal text-muted-foreground">({visibleGuides.length})</span>
                  </h2>
                  {TOPICS.map((t) => {
                    const list = visibleGuides.filter((g) => g.topic === t.id);
                    if (list.length === 0) return null;
                    return (
                      <div key={t.id} className="overflow-hidden rounded-2xl border border-border bg-card">
                        <h3 className="border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground sm:px-5">
                          {t.label}
                        </h3>
                        <ul className="divide-y divide-border">
                          {list.map((guide) => {
                            const open = isOpen(guide.id);
                            return (
                              <li key={guide.id}>
                                <h4>
                                  <button
                                    type="button"
                                    aria-expanded={open}
                                    aria-controls={`guide-${guide.id}`}
                                    onClick={() => toggle(guide.id)}
                                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
                                  >
                                    {guide.title}
                                    <ChevronDown
                                      aria-hidden
                                      className={cn(
                                        "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                                        open && "rotate-180",
                                      )}
                                    />
                                  </button>
                                </h4>
                                {open && (
                                  <div id={`guide-${guide.id}`} className="flex flex-col gap-3 px-4 pb-4 sm:px-5">
                                    <ol className="flex flex-col gap-2">
                                      {guide.steps.map((step, i) => (
                                        <li key={step} className="flex gap-3 text-sm">
                                          <span
                                            aria-hidden
                                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary"
                                          >
                                            {i + 1}
                                          </span>
                                          <span className="max-w-[65ch] text-muted-foreground">{step}</span>
                                        </li>
                                      ))}
                                    </ol>
                                    {guide.note && (
                                      <p className="max-w-[70ch] rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                                        {guide.note}
                                      </p>
                                    )}
                                    {guide.link && <HelpLink {...guide.link} />}
                                  </div>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    );
                  })}
                </section>
              )}

              {visibleFaqs.length > 0 && (
                <section aria-labelledby="help-faq" className="flex flex-col gap-3">
                  <h2 id="help-faq" className="text-base font-semibold">
                    Ada masalah?
                  </h2>
                  <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-card">
                    {visibleFaqs.map((faq) => {
                      const open = toggled[faq.id] ?? (searching && visibleFaqs.length <= 3);
                      return (
                        <li key={faq.id}>
                          <h3>
                            <button
                              type="button"
                              aria-expanded={open}
                              aria-controls={`answer-${faq.id}`}
                              onClick={() => setToggled((all) => ({ ...all, [faq.id]: !open }))}
                              className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-medium hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:px-5"
                            >
                              {faq.question}
                              <ChevronDown
                                aria-hidden
                                className={cn(
                                  "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
                                  open && "rotate-180",
                                )}
                              />
                            </button>
                          </h3>
                          {open && (
                            <div id={`answer-${faq.id}`} className="flex flex-col gap-3 px-4 pb-4 sm:px-5">
                              <p className="max-w-[70ch] text-sm text-muted-foreground">{faq.answer}</p>
                              {faq.link && <HelpLink {...faq.link} />}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </div>

            {visibleShortcuts.length > 0 && (
              <aside className="flex min-w-0 flex-col gap-3 xl:sticky xl:top-4">
                {/* Layar sentuh tanpa keyboard: pintasan disembunyikan sampai diminta. */}
                {!searching && (
                  <Button
                    variant="outline"
                    className="hidden [@media(pointer:coarse)]:inline-flex"
                    aria-expanded={showShortcuts}
                    aria-controls="help-shortcuts"
                    onClick={() => setShowShortcuts((v) => !v)}
                  >
                    <Keyboard className="h-4 w-4" />
                    {showShortcuts ? "Sembunyikan pintasan keyboard" : "Tampilkan pintasan keyboard"}
                  </Button>
                )}
                <section
                  id="help-shortcuts"
                  aria-labelledby="help-shortcuts-title"
                  className={cn(
                    "overflow-hidden rounded-2xl border border-border bg-card",
                    !showShortcuts && !searching && "[@media(pointer:coarse)]:hidden",
                  )}
                >
                  <h2 id="help-shortcuts-title" className="border-b border-border px-4 py-3 text-base font-semibold">
                    Pintasan keyboard
                  </h2>
                  {visibleShortcuts.map((group) => (
                    <div key={group.id} className="border-b border-border last:border-0">
                      <h3 className="border-b border-border bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground">
                        {group.title}
                      </h3>
                      <dl className="divide-y divide-border">
                        {group.items.map((item) => (
                          <div key={item.action} className="flex items-center justify-between gap-4 px-4 py-2.5">
                            <dd className="order-1 text-sm">{item.action}</dd>
                            <dt className="order-2 flex shrink-0 gap-1">
                              {item.keys.map((key) => (
                                <Kbd key={key}>{key}</Kbd>
                              ))}
                            </dt>
                          </div>
                        ))}
                      </dl>
                    </div>
                  ))}
                </section>
              </aside>
            )}
          </div>
        )}
      </div>

      <CheatSheet guides={guides} shortcuts={shortcuts} businessName={me.business} />
    </Page>
  );
}

function HelpLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="inline-flex w-fit items-center gap-0.5 rounded-md text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {label} <ChevronRight aria-hidden className="h-4 w-4" />
    </Link>
  );
}
