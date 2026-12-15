import type { ReactElement, ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUp, ArrowUpRight, ChevronDown, ChevronRight, CircleAlert, FileText, ShieldCheck } from "lucide-react";
import { LegalReader } from "./LegalReader";
import styles from "./LegalDocument.module.css";
import { LEGAL_ENTITY as entity, LEGAL_ENTITY_LABELS as labels, type LegalEntityKey } from "@/lib/legal/company-info";

const essential = ["legalName", "address"] as const;

export function Contact({ privacy = false }: { privacy?: boolean }) {
  const mail = privacy ? entity.kvkkEmail : entity.supportEmail;
  const rows: LegalEntityKey[] = ["legalName", "address", "kep", "mersis", "taxOffice", "verbis"];
  return (
    <dl className={styles.contact}>
      {rows.filter(key => entity[key] || key === "legalName" || key === "address").map(key => (
        <div key={key}>
          <dt>{key === "legalName" ?
            (privacy ? "Veri sorumlusu" : "İşletmeci") : key === "address" ?
            "Yazışma adresi" : key === "kep" ? "KEP adresi" : key === "taxOffice" ?
            "Vergi dairesi ve no" : labels[key]}</dt>
          <dd>{entity[key] || "Henüz yayımlanmadı"}</dd>
        </div>
      ))}
      <div>
        <dt>{privacy ? "KVKK başvuruları" : "Destek"}</dt>
        <dd>{mail ? <a href={`mailto:${mail}`}>{mail}</a> : "E-posta adresi henüz yayımlanmadı"}</dd>
      </div>
    </dl>
  );
}

type SectionProps = { id: string; title: string; children: ReactNode };

export function Section({ id, title, children }: SectionProps) {
  return (
    <details id={id} className={styles.section}>
      <summary>
        <h2 id={id + "-title"}>{title}<ChevronDown aria-hidden="true" size={19} /></h2>
      </summary>
      <div className={styles.copy}>{children}</div>
    </details>
  );
}

function RelatedDocument({ privacy }: { privacy: boolean }) {
  const Icon = privacy ? FileText : ShieldCheck;
  return (
    <Link
      className={styles.related}
      href={privacy ? "/kullanim-kosullari" : "/gizlilik-politikasi"}
      title={privacy ? undefined : "KVKK Aydınlatma Metni"}
    >
      <Icon size={19} aria-hidden="true" />
      {privacy ? "Kullanım koşulları" : "KVKK metni"}
      <ArrowUpRight size={15} aria-hidden="true" />
    </Link>
  );
}

export function LegalShell({ title, intro, privacy = false, children }: {
  title: string;
  intro: ReactNode;
  privacy?: boolean;
  children: ReactElement<SectionProps>[];
}) {
  const incomplete = essential.some(key => !entity[key]) || !(privacy ? entity.kvkkEmail : entity.supportEmail);
  return (
    <main className={styles.page} id="baslangic">
      <header className={styles.hero}>
        <nav className={styles.mast} aria-label="Site bağlantıları">
          <Link href="/" className={styles.home} aria-label="Talepo ana sayfa">
            <ArrowLeft size={22} aria-hidden="true" />
            <span>tale<b>po</b></span>
          </Link>
          <RelatedDocument privacy={privacy} />
        </nav>
        <div className={styles.heading}>
          <h1>{title}</h1>
          <p>Son güncelleme 15 Aralık 2026{entity.effectiveDate && <> · Yürürlük {entity.effectiveDate}</>}</p>
        </div>
      </header>
      <LegalReader
        intro={<>
          <div className={styles.intro}>{intro}</div>
          {incomplete && (
            <aside role="note" className={styles.notice}>
              <CircleAlert aria-hidden="true" size={18} />
              <p>
                <strong>Bilgilendirme eksik.</strong>{" "}
                {privacy ? "Veri sorumlusu ve başvuru" : "İşletmeci ve iletişim"} bilgilerinin tamamı henüz yayımlanmadı.{" "}
                <a href="#iletisim">Mevcut bilgileri gör</a>
              </p>
            </aside>
          )}
        </>}
        contents={
          <nav className={styles.contents} aria-label="İçindekiler">
            <strong>İçindekiler</strong>
            {children.map(({ props: section }) => (
              <a key={section.id} href={"#" + section.id}>
                {section.title}<ChevronRight size={15} aria-hidden="true" />
              </a>
            ))}
          </nav>
        }
        footer={
          <nav className={styles.bottom} aria-label="Diğer bağlantılar">
            <a href="#baslangic"><ArrowUp size={18} aria-hidden="true" />Başa dön</a>
            <RelatedDocument privacy={privacy} />
          </nav>
        }
      >
        {children}
      </LegalReader>
    </main>
  );
}
