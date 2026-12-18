"use client";

import { useEffect, useState } from "react";
import { usdLabel, usdToKurus } from "@/lib/billing/usd-try";
import { PROFESSIONAL_MONTHLY_USD } from "@/lib/membership/pricing-config";

type Quote = { amountKurus: number; date: string; rate: number };
const lira = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
let pending: Promise<Quote | null> | undefined;

async function readQuote(): Promise<Quote | null> {
  try {
    const response = await fetch("/api/pricing/professional");
    if (!response.ok) return null;
    const { quote, usd } = await response.json();
    return usd === PROFESSIONAL_MONTHLY_USD && Number.isSafeInteger(quote?.amountKurus) &&
      quote.rate >= 0.0025 && quote.amountKurus > 0 && quote.amountKurus === usdToKurus(usd, quote.rate) ? quote : null;
  } catch {
    return null;
  }
}

export function ProfessionalPrice({ showSource = false }: { showSource?: boolean }) {
  return <DollarPrice amount={PROFESSIONAL_MONTHLY_USD} showSource={showSource} />;
}

export function DollarPrice({ amount, showSource = false }: { amount: number; showSource?: boolean }) {
  const [quote, setQuote] = useState<Quote | null>(null);
  useEffect(() => {
    let mounted = true;
    function update() {
      if (document.hidden) return;
      pending ??= readQuote().finally(() => { pending = undefined; });
      void pending.then(value => { if (mounted) setQuote(value); });
    }
    update();
    const timer = window.setInterval(update, 600_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      mounted = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  const usd = usdLabel(amount);
  if (!quote) return <span>{usd}</span>;
  const source = "TCMB döviz satış kuru · " + quote.date;
  return (
    <span title={source}>
      {lira.format(usdToKurus(amount, quote.rate) / 100)} TL{" "}
      <small className="ml-1 inline-block text-[0.72em] font-normal tracking-normal opacity-80">
        ({usd}{showSource && " · " + source})
      </small>
    </span>
  );
}
