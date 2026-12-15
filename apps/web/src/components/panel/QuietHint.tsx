"use client";

import Link from "next/link";
import { OFFER_INTELLIGENCE_MIN_OTHERS } from "@/lib/monetization/offer-intelligence";
import { useEffect, useState } from "react";
import { X } from "lucide-react";

const day = 86400000;
const key = "talepo:quiet-help:v1";
const hints = {
  credit: ["Ek teklif seçenekleri", "Yeni dönemi bekleyebilirsin. Ek teklif paketleri şu anda satışa kapalı.", "Paket bilgisi", "/#ek-hizmetler"],
  track: ["Bu aramayı tekrar mı kullanıyorsun?", "Takiplerim ile filtrelerini kaydedebilir, yeni talepler için bildirim açabilirsin.", "Nasıl çalışır?", "/#rehber-saved_searches"],
  radar: ["Başka işler de arıyor musun?", "Radar, takip ettiğin alanların dışında ilgi gören talepleri de gösterir.", "Radar’ı tanı", "/#rehber-talepo_radar"],
  boost: ["Henüz teklif gelmedi", "Önce adet, teslim yeri ve tarihini kontrol et. Talebi öne çıkarma şu anda satışa kapalı.", "Görünürlük seçenekleri", "/#ek-hizmetler"],
  inventory: ["Çok sayıda ürünün mü var?", "Gizli Envanter, stoklarını açık taleplerle karşılaştırır. Firma üyeliğinden ayrı bir hizmettir.", "Envanteri incele", "/panel/envanter"],
  price: ["Teklifin nerede duruyor?", `Aynı talepte en az ${OFFER_INTELLIGENCE_MIN_OTHERS} başka uygun teklif olduğunda Teklif Zekâsı ile fiyatının dağılımdaki yerini görebilirsin.`, "Teklif Zekâsı nasıl çalışır?", "/#rehber-professional_analytics"],
} as const;

type Kind = keyof typeof hints;
export function QuietHint({kind, search}: {kind:Kind; search?:string}) {
  const [shown, setShown] = useState<Kind | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const now = Date.now();
        if (Number(localStorage.getItem(key)) > now || Number(localStorage.getItem(key+kind)) > now) return;
        if (kind === "track" || kind === "radar") {
          // Tab-only repetition counter. Never retain the search text.
          let hash = 0;
          for (const ch of (search ?? "").trim().toLocaleLowerCase("tr-TR")) hash = Math.imul(31,hash) + ch.charCodeAt(0) | 0;
          const k = key + kind + hash;
          const last = Number(sessionStorage.getItem(k));
          sessionStorage.setItem(k,String(now));
          if (!last || now-last < 30000) return;
        }
        localStorage.setItem(key,String(now+7*day));
        localStorage.setItem(key+kind,String(now+30*day));
        setShown(kind);
      } catch { /* No storage means no promotion. */ }
    },300);
    return () => window.clearTimeout(timer);
  },[kind,search]);
  if (shown !== kind) return null;
  const [title,copy,label,href] = hints[kind];
  return <aside aria-label={title} className="my-4 min-w-0 rounded-2xl border border-teal-900/10 bg-[#f2f8f6] p-4 text-sm text-teal-950">
    <button type="button" aria-label="Önerileri 90 gün gizle" title="Önerileri 90 gün gizle"
      className="float-right -mr-2 -mt-2 grid size-11 place-items-center rounded-full hover:bg-teal-900/5"
      onClick={() => {
        setShown(null);
        try { localStorage.setItem(key,String(Date.now()+90*day)); } catch {}
      }}><X aria-hidden size={18}/></button>

      <p className="font-semibold">{title}</p>
      <p className="mt-1 max-w-2xl leading-6 text-teal-950/80">{copy}</p>
      <Link className="inline-flex min-h-11 items-center font-semibold text-teal-800 underline underline-offset-4" prefetch={false} href={href}>{label}</Link>

  </aside>;
}
