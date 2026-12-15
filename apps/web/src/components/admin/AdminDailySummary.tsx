import Link from "next/link";
import { ArrowUpRight, ChevronDown, Clock3, Network, Sparkles } from "lucide-react";
import { LEGAL_ENTITY, LEGAL_ENTITY_LABELS, type LegalEntityKey } from "@/lib/legal/company-info";
import { passwordResetAvailable, resolveEmailTransportConfig } from "@/server/email/email-transport";
import { getBillingProviderStatus } from "@/server/billing/get-provider";
import { overviewQueues } from "@/server/admin/offer-performance";
import { prisma } from "@/lib/prisma";

const fmt = new Intl.NumberFormat("tr-TR");

export async function AdminDailySummary({ learning, setup }: { learning: boolean; setup: boolean }) {
  const now = new Date();
  const queues = await overviewQueues(prisma, now).catch(() => null);
  const pending = learning ? await prisma.learnedRoute.count({ where: { status: "PENDING" } }).catch(() => null) : null;
  return (
    <section aria-label="Takip edilecek işler" className="mb-5 rounded-xl border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-x-2 px-4 pt-3 sm:px-5">
        <h2 className="font-semibold tracking-tight">Bugün takip edilecekler</h2>
        <Link prefetch={false} href="/admin/health#teklif-performansi" className="inline-flex min-h-10 items-center gap-1 text-xs font-semibold text-primary hover:underline">
          Teklif performansı <ArrowUpRight size={15} aria-hidden />
        </Link>
      </div>
      <div className={learning ? "grid divide-y divide-border sm:grid-cols-3 sm:divide-x sm:divide-y-0" : "grid divide-y divide-border sm:grid-cols-2 sm:divide-x sm:divide-y-0"}>
        <Task href="/admin/health?queue=zeroReach#teklif-performansi" count={queues?.zeroReach}
          icon={Network} label="Firmayla eşleşmedi" hint="En az 10 dakika geçti" />
        <Task href="/admin/health?queue=noOffer#teklif-performansi" count={queues?.noOffer}
          icon={Clock3} label="Teklif gelmedi" hint="En az 24 saat geçti" />
        {learning && <Task href="/admin/ogrenme" count={pending} icon={Sparkles}
          label="Kategori önerisi" hint="Maira için onay bekliyor" />}
      </div>
      <p className="px-4 pb-4 text-xs leading-5 text-muted-foreground sm:px-5">
        Son 30 günde yayımlanan açık talepler her iki listede de yer alabilir.
      </p>
      {setup && <ServiceStatus />}
    </section>
  );
}

function Task({ href, count, icon: Icon, label, hint }: {
  href: string; count: number | null | undefined; icon: typeof Clock3; label: string; hint: string;
}) {
  return <Link prefetch={false} href={href} className="group flex min-w-0 items-center gap-3 p-4 hover:bg-muted/70 sm:px-5">
    <span className={count ? "text-amber-700" : "text-primary"}><Icon size={19} aria-hidden /></span>
    <div className="min-w-0 flex-1">
      <strong className="block text-sm font-semibold group-hover:underline">{label}</strong>
      <span className="text-xs text-muted-foreground">{count == null ? "Sayı alınamadı, listeyi açın" : hint}</span>
    </div>
    <span className="text-xl font-semibold tabular-nums">{count == null ? "—" : fmt.format(count)}</span>
  </Link>;
}

const paymentReasons: Record<string, string> = {
  missing_api_or_secret: "iyzico erişim bilgileri",
  missing_merchant_id: "üye işyeri numarası",
  missing_callback_base_url: "ödeme dönüş adresi",
  invalid_callback: "geçerli HTTPS dönüş adresi",
  missing_plan_professional: "Profesyonel aylık plan kodu",
  sandbox_credentials_in_production: "canlı iyzico ortamı",
  production_env_points_to_sandbox_base: "canlı ödeme adresi",
  invalid_production_endpoint: "canlı iyzico servis adresi",
  adapter_not_implemented: "desteklenen ödeme hizmeti",
  provider_none: "iyzico bağlantısı",
};

function ServiceStatus() {
  const emailReady = passwordResetAvailable();
  const emailConnected = Boolean(resolveEmailTransportConfig());
  const billing = getBillingProviderStatus();
  const paymentReady = billing.billingReady && billing.providerId === "iyzico";
  const required: LegalEntityKey[] = ["legalName", "address", "kvkkEmail", "supportEmail", "hostingProvider", "databaseProvider", "transferNotice"];
  if (emailConnected) required.push("emailProvider");
  const missing = required.filter(key => !LEGAL_ENTITY[key]).map(key => LEGAL_ENTITY_LABELS[key]);
  const pending = Number(!emailReady) + Number(!paymentReady) + Number(missing.length > 0);
  return <details className="group border-t border-border">
    <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2 px-4 py-3 text-sm font-medium sm:px-5">
      Bağlantılar ve yasal bilgiler
      <span className="ml-auto text-xs text-muted-foreground">{pending ? pending + " başlık eksik" : "Bilgiler girildi"}</span>
      <ChevronDown className="shrink-0 group-open:rotate-180" size={16} aria-hidden />
    </summary>
    <div className="space-y-3 px-4 pb-5 text-sm leading-6 text-muted-foreground sm:px-5 [&_strong]:text-foreground">
      <p><strong>Şifre sıfırlama.</strong> {emailReady ? "E-posta ayarları girildi." : emailConnected
        ? "Gönderen tanımlı. Site adresini ve oturum yapılandırmasını kontrol edin."
        : "Gönderim kapalı. Sunucuda e-posta hizmeti, erişim anahtarı ve doğrulanmış gönderen adresi gerekli."}</p>
      <p><strong>Ödeme.</strong> {paymentReady ? "iyzico ayarları girildi." : billing.status === "MOCK_DEV" ? "Yalnız test ortamı açık." :
        "Canlı tahsilat kapalı. Eksik veya hatalı ayarlar arasında " + billing.readinessReasons.map(reason => paymentReasons[reason] ?? "ödeme ayarları").join(", ") + " bulunuyor."}</p>
      <p><strong>Yasal bilgiler.</strong> {missing.length ? "Teyit bekleyen bilgiler arasında " + missing.join(", ") + " var." : "Belirlenen alanlar dolduruldu."}{" "}
        <Link className="font-medium text-primary underline" href="/kullanim-kosullari#iletisim">Koşulları</Link> ve{" "}
        <Link className="font-medium text-primary underline" href="/gizlilik-politikasi#iletisim">KVKK metnini</Link> inceleyin.</p>
      <p className="text-xs">Bu kontrol ayarların varlığını gösterir. E-posta göndermez, ödeme başlatmaz. Gizli anahtarları yalnızca sunucu ayarlarına girin.</p>
    </div>
  </details>;
}
