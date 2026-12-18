"use client";

import { DollarPrice } from "@/components/pricing/ProfessionalPrice";
import { ChevronDown, Sparkles } from "lucide-react";
import { useState } from "react";
import { useMairaBalance } from "./useMairaBalance";
import { MAIRA_COSTS, MAIRA_MONTHLY_CREDITS, MAIRA_PACKS, MAIRA_TRIALS } from "@/lib/maira/credits";

const actions = [
  ["request", "Danışmanlık"],
  ["offer_draft", "Teklif taslağı"],
  ["offer_compare", "Ayrıntılı teklif karşılaştırması"],
  ["negotiation", "Pazarlık yanıtı"],
  ["illustration", "Yeni görsel"],
  ["company_setup", "Firma profili hazırlama"],
] as const;

const format = new Intl.NumberFormat("tr-TR");

function BalanceSummary({ balance }: { balance: NonNullable<ReturnType<typeof useMairaBalance>["balance"]> }) {
  if (!balance.professional) {
    return (
      <>
        <p>Kişisel hesabınızda kalan ücretsiz denemeler</p>
        <dl className="tp-maira-trials">
          {actions.map(([key, label]) => MAIRA_TRIALS[key] > 0 && (
            <div key={key}>
              <dt>{key === "request" ? "Talep desteği" : label}</dt>
              <dd>{balance.trials[key] ?? 0} <small>/ {MAIRA_TRIALS[key]}</small></dd>
            </div>
          ))}
        </dl>
        <p>Yeni görsel üretmek için Profesyonel üyelik gerekir. Kendi fotoğrafınızı veya hazır görselleri ücretsiz kullanabilirsiniz.</p>
      </>
    );
  }
  return (
    <>
      <div className="tp-maira-amounts">
        <div>
          <p>Kalan aylık kredi</p>
          <strong>{format.format(balance.monthly)} <small>/ {format.format(MAIRA_MONTHLY_CREDITS)}</small></strong>
          <progress aria-label="Kalan aylık Maira kredisi" max={MAIRA_MONTHLY_CREDITS} value={balance.monthly} />
        </div>
        <div>
          <p>Ek kredi</p>
          <strong>{format.format(balance.extra)}</strong>
        </div>
        <div>
          <p>Yeni görsel</p>
          <strong>{MAIRA_COSTS.illustration} <small>kredi / görsel</small></strong>
        </div>
      </div>
      <p>Aylık krediler her ayın ilk günü yenilenir. Yalnızca satın aldığınız ek krediler sonraki aya devreder.</p>
    </>
  );
}

export function MairaCredits() {
  const { balance, failed, refresh } = useMairaBalance();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [order, setOrder] = useState<{ packId: string; attempt: string } | null>(null);
  async function simulate(packId: string) {
    if (busy || !balance?.simulation) return;
    const body = order?.packId === packId ? order : { packId, attempt: crypto.randomUUID() };
    setOrder(body);
    setBusy(true);
    try {
      const result = await fetch("/api/maira/credits", {method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify(body)});
      if (!result.ok) throw Error();
      setOrder(null);
      refresh();
      setNotice("Test kredileri eklendi. Ödeme alınmadı.");
    } catch {
      setNotice("İşlem doğrulanamadı. Tekrar deneyin.");
    } finally { setBusy(false); }
  }
  return (
    <section className="tp-maira-wallet" id="maira-kredileri" aria-labelledby="maira-baslik">
      <div className="tp-plan-heading">
        <h2 id="maira-baslik"><Sparkles aria-hidden /> Maira kredileri</h2>
        <span role="status">
          {failed ? (
            <button type="button" onClick={refresh}>
              Tekrar dene
            </button>
          ) : !balance ? "Yükleniyor…" : format.format(balance.remaining) + " kredi"}
        </span>
      </div>
      {failed ? <p>Bakiyeniz şu anda görüntülenemiyor.</p> : balance && <BalanceSummary balance={balance} />}
      <p>Talep oluşturmak ücretsiz. Neye dikkat edeceğinizden emin değilseniz Maira’ya danışın. Maira, fiyatı etkileyen ayrıntıları açıklar ve yeterli veri varsa benzer işlerin anlaşma bedellerini gösterir. Hangi önerileri kullanacağınıza siz karar verirsiniz.</p>
      <details>
        <summary>Kredi kullanımı ve ek paketler <ChevronDown size={17} aria-hidden /></summary>
        <p>Standart üyelikte ilk {MAIRA_TRIALS.request} danışmanlık ücretsizdir. Ücretli danışmanlığı başlattığınızda {MAIRA_COSTS.request} kredi düşer. Öneriyi kullanmasanız veya talebi yayımlamasanız da iade edilmez. Öneri teknik bir nedenle hazırlanamazsa kredi harcanmaz. Hazır sorular ve kütüphanedeki görseller kredi harcamaz. Maira kredileri, teklif gönderme hakkınızdan ayrıdır.</p>
        <p>Teklifleri yan yana karşılaştırmak ücretsizdir. Maira’dan ayrıntılı karşılaştırma isterseniz işlem başına {MAIRA_COSTS.offer_compare} kredi kullanılır.</p>
        <dl className="tp-maira-rates">
          {actions.map(([key, label]) => (
            <div key={key}>
              <dt>{label}{(key === "illustration" || key === "company_setup") && <small>Profesyonel</small>}</dt>
              <dd>{MAIRA_COSTS[key]} kredi</dd>
            </div>
          ))}
        </dl>
        <h3>Ek Maira kredileri</h3>
        <p>Her iki planda da ek kredi alabilirsiniz. Ek krediler devreder ve Profesyonel özellikleri açmaz. {balance?.simulation ? "Test işlemlerinde ücret alınmaz." : "Paketler henüz satışa açılmadı."}</p>
        <ul className="tp-maira-packs">
          {MAIRA_PACKS.map(pack => (
            <li key={pack.id}>
              <span>{format.format(pack.credits)} kredi</span>
              <span><DollarPrice amount={pack.priceUsd} /></span>
              {balance?.simulation && <button type="button" disabled={busy} onClick={() => void simulate(pack.id)}>Test satın alımı</button>}
            </li>
          ))}
        </ul>
        {notice && <p role="status">{notice}</p>}
      </details>
    </section>
  );
}
