import type { HelpGuide, ShortcutGroup } from "@/lib/help";

/** Urutan alur harian kasir di lembar contekan. */
const SHEET_GUIDES = ["kas-buka", "jual-bayar", "jual-tahan", "jual-koreksi", "kas-tutup"];

/** Satu lembar A4 untuk ditempel di meja kasir — hanya tampil saat dicetak. */
export function CheatSheet({
  guides,
  shortcuts,
  businessName,
}: {
  guides: HelpGuide[];
  shortcuts: ShortcutGroup[];
  businessName: string | null;
}) {
  const picked = SHEET_GUIDES.flatMap((id) => guides.filter((g) => g.id === id));
  return (
    <article className="hidden bg-white text-[11.5px] leading-snug text-black print:block">
      <header className="flex items-end justify-between gap-4 border-b-2 border-black pb-2">
        <p className="text-lg font-bold">Contekan Kasir</p>
        <p className="font-semibold">{businessName}</p>
      </header>

      <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3">
        {picked.map((guide, i) => (
          <section key={guide.id} className="break-inside-avoid">
            <h2 className="font-bold">
              {i + 1}. {guide.title}
            </h2>
            <ol className="mt-1 list-decimal pl-4">
              {guide.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </section>
        ))}

        <section className="break-inside-avoid">
          <h2 className="font-bold">Pintasan keyboard</h2>
          {shortcuts.map((group) => (
            <div key={group.id} className="mt-1.5">
              <p className="font-semibold">{group.title}</p>
              <dl>
                {group.items.map((item) => (
                  <div key={item.action} className="flex gap-2">
                    <dt className="w-12 shrink-0 font-mono font-bold">{item.keys.join(" ")}</dt>
                    <dd>{item.action}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </section>
      </div>
    </article>
  );
}
