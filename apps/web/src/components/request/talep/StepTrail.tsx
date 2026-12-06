"use client";

/**
 * KATLANAN İZ — SESSİZ BİR ZAMAN ÇİZGİSİ (kurucu, 2026-09-27).
 *
 * Cevaplanan adım yok olmaz; aktif adımın ÜSTÜNDE tek satırlık bir ize
 * katlanır (kâğıt katlanır gibi, `FOLD_MS`). Solda Maira'nın teal renginde
 * ince bir dikey çizgi, her izde küçük bir nokta durur. Aktif adım tam
 * parlaklıkta; izler geri plandadır.
 *
 * NE YAPMAZ — VE BİLEREK YOK OLANLAR. Geri oku, "Geri" düğmesi, numaralı
 * stepper, breadcrumb, sekme çubuğu ve sayfa geçişi YOKTUR (kurucu: "standart
 * bir şey yapma"). Bileşen karar da taşımaz: hangi adımın ize düştüğünü
 * `buildStepTrail` söyler, izin açılınca ne çizileceğini sayfa verir. Burada
 * yalnız çizim ve dokunuşun dışarıya iletilmesi var.
 *
 * AÇILMA YERİNDE OLUR. Bir ize dokunulunca iz kaybolmaz: `aria-expanded`
 * `true` olur ve adım bloğu iznin ALTINDA, durduğu yerde açılır. Böylece
 * katlanma geri alınabilir bir aç/kapa denetimidir ve katlanınca odak aynı
 * düğmeye dönebilir.
 */

import type { ReactNode } from "react";
import { Check, PencilLine } from "lucide-react";

import { EASE_REVEAL, FOLD_MS } from "@/lib/motion/talep-motion";
import type {
  StepTrailEntry,
  StepTrailModel,
} from "@/lib/request-composer/v2/step-trail-model";

type Props = {
  model: StepTrailModel;
  /** Şu an yerinde açık olan izin anahtarı; yoksa `null`. */
  openKey: string | null;
  /** Açık izin altında çizilecek adım bloğu. */
  openNode?: ReactNode;
  /** "+N adım" açık mı? */
  expanded: boolean;
  onToggleFolded: () => void;
  onOpen: (entry: StepTrailEntry) => void;
};

/**
 * KATLANMA VE AZALTILMIŞ HAREKET TEK YERDE. Tercih JS'te okunmaz, CSS medya
 * sorgusu ile karşılanır: sunucu render'ı bu kararı hiç vermediği için ilk
 * karede bile doğru olur. Azaltılmış harekette iz anında katlanır/açılır.
 *
 * HAREKET DÜĞMENİN KENDİSİNDE DEĞİL, İÇİNDEKİ KATTA (tarayıcıda ölçüldü,
 * `sonuc8/m-8b`). Katlanma animasyonu düğmeye `fill-mode: both` ile
 * uygulandığında son karesi (`opacity:1`) SÜREKLİ geçerli kalıyor ve solma
 * sınıfını cascade'de eziyordu: `data-trail-dimmed="true"` diyen iz ölçülen
 * opaklıkta 1 çıkıyordu. Solma düğmede, katlanma içteki katta — iki karar
 * birbirini ezemez.
 */
const FOLD_CSS = `
@keyframes talep-trail-fold{
  from{opacity:0;transform:perspective(420px) rotateX(-72deg)}
  to{opacity:1;transform:perspective(420px) rotateX(0deg)}
}
@media (prefers-reduced-motion: reduce){
  [data-trail-fold]{animation:none !important}
}`;

export function StepTrail({
  model,
  openKey,
  openNode,
  expanded,
  onToggleFolded,
  onOpen,
}: Props) {
  if (model.entries.length === 0) return null;
  const openIndex = openKey
    ? model.visible.findIndex((entry) => entry.key === openKey)
    : -1;

  return (
    <ol
      data-testid="talep-step-trail"
      data-trail-count={model.entries.length}
      data-trail-visible={model.visible.length}
      data-trail-folded={model.foldedCount}
      data-trail-open={openKey ?? ""}
      className="relative m-0 flex list-none flex-wrap items-start gap-2 p-0"
    >
      <style>{FOLD_CSS}</style>
      {/*
        ADIMLAR KUTUCUK OLARAK DURUR (kurucu, 2026-12-03: "o satırlar çok silik
        kalıyor", onaylanan tasarım). Soluk dikey zaman çizgisi ve nokta yerine
        her tamamlanan adım tikli, koyu yazılı bir kutucuktur; yan yana dizilir.
        Davranış aynı: kutucuğa dokununca adım yerinde, tam genişlikte açılır.
      */}
      <li aria-hidden className="basis-full font-mono text-[11px] font-medium uppercase tracking-[0.09em] text-[#0f1f1d]/65">
        Adımlar
      </li>

      {/*
        FAZLASI TEK SATIRA TOPLANIR. En eski izler "+N adım"ın arkasındadır;
        dokununca açılır. Satır bir aç/kapa denetimidir, ikinci bir gezinme
        yüzeyi değil.
      */}
      {model.foldedCount > 0 ? (
        <li className="relative order-last">
          <button
            type="button"
            data-testid="talep-trail-more"
            data-trail-folded-count={model.foldedCount}
            aria-expanded={expanded}
            onClick={onToggleFolded}
            className="inline-flex min-h-10 items-center rounded-xl border border-[#0b1917]/[0.10] bg-white px-3.5 text-[14px] font-medium text-[#3a4c49] transition-colors duration-150 hover:bg-[#f5f8f7] active:bg-[#f0fdfa]"
          >
            +{model.foldedCount} adım
          </button>
        </li>
      ) : null}

      {model.visible.map((entry, index) => {
        const open = openKey !== null && entry.key === openKey;
        /*
          AÇIK İZİN ALTINDAKİ ADIMLAR SOLAR (kurucu). Kullanıcı hangi adıma
          döndüğünü ekrandan görür; solan izler yine dokunulabilir kalır,
          çünkü solma bir kilit değil, bir vurgu farkıdır.
        */
        const dimmed = openIndex >= 0 && index > openIndex;
        /*
          ADIM İZLERİ OKUNUR (kurucu, 2026-12-03: "o satırlar çok silik
          kalıyor"). Kategori ve bütçe izleri 12,5 punto ve yüzde 40-55
          koyulukta yazılıyordu; 14 punto, yüzde 65-85 koyuluk ve tikli
          kutucuk oldu. Davranış aynı.
        */
        /*
          CÜMLE İZİ DÜZENLEME ALANIDIR VE ÖYLE GÖRÜNÜR (kurucu, 2026-11-30).
          Soluk 12,5 punto tek satır, dokunulabilir olduğunu söylemiyordu;
          kullanıcı yazdığı cümleyi nereden değiştireceğini bulamıyordu.
          Yalnız cümle izi çerçeveli, koyu metinli ve sağında açık bir
          "Düzenle" etiketiyle durur. Diğer izler sessiz kalır; davranış
          (başlangıç ekranına dönüş) değişmedi.
        */
        if (entry.kind === "sentence") {
          return (
            <li key={entry.key} className="relative order-first min-w-0 basis-full">
              <button
                type="button"
                data-testid="talep-trail-entry"
                data-trail-key={entry.key}
                data-trail-kind={entry.kind}
                data-trail-dimmed={dimmed ? "true" : "false"}
                aria-expanded={open}
                aria-label={entry.accessibleLabel}
                onClick={() => onOpen(entry)}
                className={`group flex min-h-11 w-full items-center gap-3 rounded-xl border border-[#0f766e]/25 bg-[#f7fdfb] px-3 py-2 text-left text-[14px] transition-colors duration-150 hover:border-[#0f766e]/45 hover:bg-[#f0fdfa] active:bg-[#e6f7f3] ${
                  dimmed ? "opacity-40" : "opacity-100"
                }`}
              >
                <span className="min-w-0 flex-1 truncate text-[#0f1f1d]/80">
                  {entry.value}
                </span>
                <span
                  data-testid="talep-trail-sentence-edit"
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[12.5px] font-semibold text-[#0f766e] ring-1 ring-[#0f766e]/20 group-hover:ring-[#0f766e]/40"
                >
                  <PencilLine className="h-3.5 w-3.5" aria-hidden />
                  Düzenle
                </span>
              </button>
            </li>
          );
        }
        return (
          <li key={entry.key} className={`relative max-w-full ${open ? "basis-full" : ""}`}>
            <button
              type="button"
              data-testid="talep-trail-entry"
              data-trail-key={entry.key}
              data-trail-kind={entry.kind}
              data-trail-dimmed={dimmed ? "true" : "false"}
              aria-expanded={open}
              aria-label={entry.accessibleLabel}
              onClick={() => onOpen(entry)}
              className={`inline-flex min-h-10 max-w-full items-center rounded-xl border bg-white pl-2.5 pr-3.5 text-left text-[14px] transition-opacity duration-200 hover:bg-[#f5f8f7] active:bg-[#f0fdfa] ${
                open ? "border-[#0f766e]" : "border-[#0b1917]/[0.10]"
              } ${dimmed ? "opacity-40" : "opacity-100"}`}
            >
              <span
                data-trail-fold=""
                style={{
                  animation: `talep-trail-fold ${FOLD_MS}ms ${EASE_REVEAL} both`,
                  transformOrigin: "top center",
                }}
                className="flex min-h-9 min-w-0 items-center gap-2"
              >
                <span aria-hidden className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full bg-[#0f766e]">
                  <Check className="h-3 w-3 text-white" strokeWidth={3} />
                </span>
                {entry.label ? (
                  <>
                    <span data-trail-label="" className="shrink-0 text-[#0f1f1d]/65">
                      {entry.label}
                    </span>
                  </>
                ) : null}
                {entry.value ? (
                  <span
                    className={`truncate ${
                      open ? "font-medium text-[#0f766e]" : "font-medium text-[#0f1f1d]/85"
                    }`}
                  >
                    {entry.value}
                  </span>
                ) : null}
              </span>
            </button>

            {/*
              KATLANMANIN TERSİ — ADIM YERİNDE AÇILIR. Blok izin altında, aynı
              hizada açılır; başka bir ekrana ya da sayfaya geçilmez.
            */}
            {open && openNode ? (
              <div data-testid="talep-trail-open" className="grid gap-2 py-2">
                {openNode}
              </div>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}
