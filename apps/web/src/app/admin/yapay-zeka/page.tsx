import { cookies } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { AdminShell } from "@/components/admin/AdminShell";
import { Card, CardContent } from "@/components/ui/card";
import { AI_PRICES, AI_PRICES_CHECKED_ON } from "@/lib/ai/ai-prices";
import { ADMIN_MFA_COOKIE, verifyMfaSession } from "@/server/admin/mfa";
import { readAiCostSummary, type AiCostLine } from "@/server/ai/usage-log";
import { PlatformAuthorizationError, requirePlatformAdmin } from "@/server/auth/require-platform-admin";
import { AuthenticationError } from "@/server/auth/require-user";

export const dynamic = "force-dynamic";

const numberText = (value: number) => new Intl.NumberFormat("tr-TR").format(value);
const dollarText = (value: number | null) => {
  if (value === null) return "bilinmiyor";
  return new Intl.NumberFormat("tr-TR", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: value < 1 ? 4 : 2,
  }).format(value);
};

/**
 * YAPAY ZEKÂ MALİYETİ (kurucu, 2026-12-03: "maliyet hesaplarını benim
 * görebileceğim admin panelinde bir yer olabilir mi"). Her OpenAI çağrısının
 * token sayısı `AiCallLog` tablosundan okunur ve fiyat tablosuyla dolara
 * çevrilir. Bu bir TAHMİNDİR; esas olan OpenAI faturasıdır. Kapı diğer admin
 * sayfalarıyla aynı kalıptır: yetki + MFA, yoksa sayfa yokmuş gibi davranır.
 */
export default async function AdminAiCostPage() {
  let admin;
  try {
    admin = await requirePlatformAdmin("analytics.view");
  } catch (error) {
    if (error instanceof PlatformAuthorizationError && error.mfaRequired) redirect("/admin");
    if (error instanceof AuthenticationError || error instanceof PlatformAuthorizationError) notFound();
    throw error;
  }
  if (!verifyMfaSession((await cookies()).get(ADMIN_MFA_COOKIE)?.value, admin.id)) notFound();

  const summary = await readAiCostSummary();
  const totals = [summary.today, summary.month, summary.last30];

  return (
    <AdminShell name={admin.name} role={admin.platformRole} title="Yapay zekâ maliyeti">
      <div data-testid="admin-ai-cost">
        <Link href="/admin" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />
          Admin panele dön
        </Link>
        <h1 className="mt-5 text-3xl font-semibold">Yapay zekâ maliyeti</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          Her yapay zekâ çağrısının token sayısı kaydedilir ve fiyat tablosuyla dolara çevrilir. Bu bir tahmindir; esas olan
          OpenAI faturasıdır. Fiyatlar {AI_PRICES_CHECKED_ON} tarihinde okundu:{" "}
          {Object.entries(AI_PRICES)
            .map(([model, price]) => `${model} giriş ${price.input}, çıkış ${price.output} dolar (1 milyon token)`)
            .join("; ")}
          .
        </p>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          {totals.map((line) => (
            <Card key={line.key}>
              <CardContent className="p-5">
                <p className="text-sm text-muted-foreground">{line.label}</p>
                <p className="mt-1 text-2xl font-semibold" data-testid={`ai-cost-${line.key}`}>{dollarText(line.cost)}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {numberText(line.calls)} çağrı{line.failed ? `, ${numberText(line.failed)} başarısız` : ""}
                </p>
              </CardContent>
            </Card>
          ))}
        </div>

        {summary.unknownModels.length ? (
          <p className="mt-4 text-sm font-medium text-amber-700">
            Fiyat tablosunda olmayan model kullanıldı: {summary.unknownModels.join(", ")}. Bu çağrıların maliyeti hesaplanamadı.
          </p>
        ) : null}

        <h2 className="mt-8 text-lg font-semibold">Bu ay araçlara göre</h2>
        <CostTable lines={summary.byFeatureThisMonth} firstColumn="Araç" empty="Bu ay henüz yapay zekâ çağrısı yok." />

        <h2 className="mt-8 text-lg font-semibold">Son 14 gün</h2>
        <CostTable lines={summary.byDay} firstColumn="Gün" empty="Son 14 günde yapay zekâ çağrısı yok." />
      </div>
    </AdminShell>
  );
}

function CostTable({ lines, firstColumn, empty }: { lines: AiCostLine[]; firstColumn: string; empty: string }) {
  if (lines.length === 0) return <p className="mt-3 text-sm text-muted-foreground">{empty}</p>;
  return (
    <div className="mt-3 overflow-x-auto rounded-2xl border border-border">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-4 py-2 font-medium">{firstColumn}</th>
            <th className="px-4 py-2 text-right font-medium">Çağrı</th>
            <th className="px-4 py-2 text-right font-medium">Başarısız</th>
            <th className="px-4 py-2 text-right font-medium">Giriş token</th>
            <th className="px-4 py-2 text-right font-medium">Çıkış token</th>
            <th className="px-4 py-2 text-right font-medium">Maliyet</th>
            <th className="px-4 py-2 text-right font-medium">Çağrı başına</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.key} className="border-t border-border">
              <td className="px-4 py-2">{line.label}</td>
              <td className="px-4 py-2 text-right tabular-nums">{numberText(line.calls)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{numberText(line.failed)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{numberText(line.inputTokens)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{numberText(line.outputTokens)}</td>
              <td className="px-4 py-2 text-right tabular-nums">{dollarText(line.cost)}</td>
              <td className="px-4 py-2 text-right tabular-nums">
                {line.cost === null || line.calls === 0 ? "bilinmiyor" : dollarText(line.cost / line.calls)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
