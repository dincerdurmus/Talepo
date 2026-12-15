import Link from "next/link";
import { LEGAL_ENTITY as entity, LEGAL_ENTITY_LABELS as labels, type LegalEntityKey } from "@/lib/legal/company-info";

const link = "font-medium text-teal-800 underline decoration-teal-800/40 underline-offset-4 hover:text-teal-950";
const essential = ["legalName", "address"] as const;

export function Contact({ privacy = false }: { privacy?: boolean }) {
  const mail = privacy ? entity.kvkkEmail : entity.supportEmail;
  const rows: LegalEntityKey[] = ["legalName", "address", "kep", "mersis", "taxOffice", "verbis"];
  return (
    <div className="rounded-2xl border border-[#d1e3dd] bg-white px-5 py-3">
      <dl className="divide-y divide-[#e1edea]">
        {rows.filter(key => entity[key] || key === "legalName" || key === "address").map(key => (
          <div key={key} className="grid gap-x-5 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
            <dt className="font-medium text-teal-950">{key === "legalName" ?
              (privacy ? "Veri sorumlusu" : "İşletmeci") : key === "address" ?
              "Yazışma adresi" : key === "kep" ? "KEP adresi" : key === "taxOffice" ?
              "Vergi dairesi ve no" : labels[key]}</dt>
            <dd>{entity[key] || "Henüz yayımlanmadı"}</dd>
          </div>
        ))}
        <div className="grid gap-x-5 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
          <dt className="font-medium text-teal-950">{privacy ? "KVKK başvuruları" : "Destek"}</dt>
          <dd>{mail ? <a className={link} href={`mailto:${mail}`}>{mail}</a> : "E-posta adresi henüz yayımlanmadı"}</dd>
        </div>
      </dl>
    </div>
  );
}

export function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={id + "-title"} className="mt-9 scroll-mt-6 border-t border-teal-950/10 pt-7 print:mt-4">
      <h2 id={id + "-title"} className="break-after-avoid text-xl font-semibold tracking-[-0.025em] text-[#0f302a]">{title}</h2>
      <div className="mt-3 space-y-3 text-[15.5px] leading-7 text-[#344d48] [&_strong]:font-semibold [&_strong]:text-[#0d342e] [&_a]:font-medium [&_a]:text-teal-800 [&_a]:underline [&_a]:underline-offset-4">{children}</div>
    </section>
  );
}

export function LegalShell({ title, intro, privacy = false, shortcuts, children }: {
  title: string;
  intro: React.ReactNode;
  privacy?: boolean;
  shortcuts: [string, string][];
  children: React.ReactNode;
}) {
  const incomplete = essential.some(key => !entity[key]) || !(privacy ? entity.kvkkEmail : entity.supportEmail);
  const related = privacy
    ? { href: "/kullanim-kosullari", label: "Kullanım koşulları" }
    : { href: "/gizlilik-politikasi", label: "KVKK Aydınlatma Metni" };
  return (
    <main className="min-h-screen bg-[#f4f8f7] px-5 py-7 text-[#0f2924] [overflow-wrap:anywhere] sm:px-8 sm:py-10 print:bg-white">
      <article className="mx-auto max-w-[48rem]" id="baslangic">
        <nav aria-label="Site bağlantıları" className="flex flex-wrap items-center justify-between gap-x-6 border-b border-teal-950/10 pb-4 text-sm print:hidden">
          <Link href="/" aria-label="Talepo ana sayfa" className="inline-flex min-h-11 items-center text-2xl font-semibold tracking-[-0.06em]">tale<span className="text-teal-700">po</span></Link>
          <Link href={related.href} className="inline-flex min-h-11 items-center font-medium text-teal-800 hover:underline">{related.label} →</Link>
        </nav>
        <h1 className="mt-10 text-balance text-[2rem] leading-tight font-semibold tracking-[-0.045em] sm:text-[2.65rem]">{title}</h1>
        <p className="mt-3 text-sm text-[#526c65]">Son güncelleme 15 Aralık 2026{entity.effectiveDate && <> · Yürürlük {entity.effectiveDate}</>}</p>
        <div className="mt-6 text-[17px] leading-7 text-[#294a43]">{intro}</div>
        {incomplete && (
          <p role="note" className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-950">
            <strong>Bilgilendirme eksik.</strong>{" "}
            {privacy ? "Veri sorumlusu ve başvuru" : "İşletmeci ve iletişim"} bilgilerinin tamamı henüz yayımlanmadı.{" "}
            <a href="#iletisim" className="font-medium underline underline-offset-4">Mevcut bilgileri gör</a>
          </p>
        )}
        <nav aria-label="Bu sayfada" className="mt-6 flex flex-wrap gap-2 print:hidden">
          {shortcuts.map(([id, label]) => <a key={id} href={"#" + id}
            className="inline-flex min-h-11 items-center rounded-full border border-teal-900/15 bg-white px-4 text-sm font-medium text-teal-900 hover:bg-teal-50">{label}</a>)}
        </nav>
        {children}
        <nav aria-label="Diğer bağlantılar" className="mt-10 flex flex-wrap justify-between gap-x-5 border-t border-teal-950/15 pt-4 text-sm font-semibold text-teal-800 print:hidden">
          <Link href="/" className="inline-flex min-h-11 items-center hover:underline">← Ana sayfa</Link>
          <a href="#baslangic" className="inline-flex min-h-11 items-center hover:underline">Başa dön ↑</a>
          <Link href={related.href} className="inline-flex min-h-11 items-center hover:underline">{related.label} →</Link>
        </nav>
      </article>
    </main>
  );
}
