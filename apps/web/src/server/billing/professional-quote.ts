import { usdToKurus } from "@/lib/billing/usd-try";
import { PROFESSIONAL_MONTHLY_USD } from "@/lib/membership/pricing-config";

const TCMB = "https://www.tcmb.gov.tr/kurlar/today.xml";
const DAY = 86_400_000;

/** TCMB publishes one daily bulletin on business days. Never use a banknote or buying rate. */
export function parseProfessionalQuote(xml: string, now = Date.now()) {
  if (xml.length > 256_000) return null;
  const bulletin = /<Tarih_Date\b[^>]*\bTarih="(\d{2})\.(\d{2})\.(\d{4})"/.exec(xml);
  const usd = /<Currency\b[^>]*\bCurrencyCode="USD"[^>]*>([\s\S]*?)<\/Currency>/.exec(xml)?.[1];
  if (!bulletin || !usd || !/<Unit>\s*1\s*<\/Unit>/.test(usd)) return null;
  const [, day, month, year] = bulletin;
  const published = Date.UTC(Number(year), Number(month) - 1, Number(day));
  const istanbulToday = Math.floor((now + 3 * 3_600_000) / DAY) * DAY;
  if (new Date(published).toISOString().slice(0, 10) !== [year, month, day].join("-") ||
      published > istanbulToday || istanbulToday - published > 7 * DAY) return null;
  const match = /<ForexSelling>\s*(\d{1,5})(?:\.(\d{1,4}))?\s*<\/ForexSelling>/.exec(usd);
  if (!match) return null;
  const units = Number(match[1]) * 10_000 + Number((match[2] ?? "").padEnd(4, "0"));
  if (units < 25) return null;
  return {
    amountKurus: usdToKurus(PROFESSIONAL_MONTHLY_USD, units / 10_000),
    rate: units / 10_000,
    date: [day, month, year].join("."),
  };
}

export async function getProfessionalQuote(send = fetch) {
  try {
    const res = await send(TCMB, {
      redirect: "error", next: { revalidate: 600 }, signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    return parseProfessionalQuote(await res.text());
  } catch {
    return null;
  }
}
