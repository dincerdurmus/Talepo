/** Yalnız doğrulanmış ve kamuya açık bilgiler girilir. Eksik iletişim
 * bilgileri ziyaretçiye açıkça belirtilir. Gizli değer kullanmayın. */
export type LegalPlaceholder = string | null;

// Only intentionally public information. No account details or provider keys.
// These fields can be set on the server without committing personal data.
function publicField(name: string, email = false): LegalPlaceholder {
  const value = process.env["TALEPO_LEGAL_" + name]?.trim();
  if (!value || value.length > 1400 || /[\r\n]/.test(value)) return null;
  if (email && !/^[^\s@?#&%]+@[^\s@?#&%]+\.[^\s@?#&%]+$/.test(value)) return null;
  return value;
}

export const LEGAL_ENTITY = {
  /** Ticaret unvanı — ör. "Talepo Teknoloji A.Ş." */
  legalName: publicField("NAME"),
  /** Açık adres */
  address: publicField("ADDRESS"),
  /** MERSİS numarası */
  mersis: null as LegalPlaceholder,
  /** Vergi dairesi ve numarası */
  taxOffice: null as LegalPlaceholder,
  /** KEP adresi */
  kep: publicField("KEP"),
  /** VERBİS kayıt numarası (kayıt yükümlülüğü varsa) */
  verbis: null as LegalPlaceholder,
  /** KVKK başvurularının geleceği e-posta */
  kvkkEmail: publicField("KVKK_EMAIL", true),
  /** Genel destek e-postası */
  supportEmail: publicField("SUPPORT_EMAIL", true),
  /** Uyuşmazlıkta yetkili mahkeme/icra şehri */
  jurisdictionCity: null as LegalPlaceholder,
  /** Metinlerin yürürlük tarihi — ör. "1 Ekim 2026" */
  effectiveDate: publicField("EFFECTIVE_DATE"),
  /** Barındırma sağlayıcısı ve veri merkezi bölgesi */
  hostingProvider: publicField("HOSTING"),
  /** Veritabanı sağlayıcısı ve veri merkezi bölgesi */
  databaseProvider: publicField("DATABASE"),
  /** E-posta bildirim sağlayıcısı unvanı */
  emailProvider: publicField("EMAIL_PROVIDER"),
  transferNotice: publicField("TRANSFER_NOTICE"),
  /** İlan edilen fiyatlar KDV dahil mi? */
  vatIncluded: null as LegalPlaceholder,
} as const;

export type LegalEntityKey = keyof typeof LEGAL_ENTITY;

/** Türkçe etiketler — eksik alan rozetinde gösterilir. */
export const LEGAL_ENTITY_LABELS: Record<LegalEntityKey, string> = {
  legalName: "ticaret unvanı",
  address: "adres",
  mersis: "MERSİS no",
  taxOffice: "vergi dairesi ve no",
  kep: "KEP adresi",
  verbis: "VERBİS kayıt no",
  kvkkEmail: "KVKK başvuru e-postası",
  supportEmail: "destek e-postası",
  jurisdictionCity: "yetkili mahkeme şehri",
  effectiveDate: "yürürlük tarihi",
  hostingProvider: "barındırma sağlayıcısı",
  databaseProvider: "veritabanı sağlayıcısı",
  emailProvider: "e-posta sağlayıcısı",
  transferNotice: "veri merkezleri ve yurt dışına aktarım bilgisi",
  vatIncluded: "KDV dahil/hariç",
};

export function missingLegalFields(): LegalEntityKey[] {
  return (Object.keys(LEGAL_ENTITY) as LegalEntityKey[]).filter(
    (key) => !LEGAL_ENTITY[key],
  );
}
