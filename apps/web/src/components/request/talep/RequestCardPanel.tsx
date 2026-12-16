"use client";

/**
 * TALEP KARTI — FORMUN KENDİSİ (kurucu, 2026-09-25).
 *
 * Anlaşılan bilgiler satır satır burada durur; satıra dokunmak o alanın
 * KANONİK sorusunu açar. Ayrı bir "bilgileri düzenle" formu yoktur.
 *
 * KART KARAR VERMEZ. Satırları, doluluk sayısını ve ek alan chip'lerini
 * `buildRequestCardModel` üretir. Bu dosya yalnız çizer ve dokunuşu dışarıya
 * iletir.
 *
 * KART = YALNIZ BİLGİ (kurucu, 2026-09-25 tanıtım videosu). Kategori onayı
 * kartın İÇİNDEN çıktı: kart bilgiyi gösterir, soru sormaz. Aynı model ve
 * aynı işleyici kartın altındaki tek soru alanında çalışır — yalnız yeri
 * değişti, kararı değil.
 */

import { useState, type ReactNode } from "react";
import { Check, ChevronRight, Eye, PencilLine, Plus } from "lucide-react";

import { normalizeUserNote, USER_NOTE_MAX_LENGTH } from "@/lib/request/user-note";
import { getCategoryVisual } from "@/lib/visuals/category-visuals";
import {
  CARD_IN_MS,
  EASE_REVEAL,
  EASE_SPRING,
  REVEAL_MS,
  ROW_STEP_MS,
  prefersReducedMotion,
} from "@/lib/motion/talep-motion";
import type { RequestCardModel } from "@/lib/request-composer/v2/request-card-model";

type Props = {
  model: RequestCardModel;
  title: string;
  categoryId: string | null;
  categoryLabel: string | null;
  subcategoryLabel: string | null;
  /** Metin değişince kart "kontrol ediliyor" der; bayat bilgi göstermez. */
  updating?: boolean;
  /**
   * Yayın kapısı AÇIK mı? Kart bunu kendisi hesaplamaz: kanonik
   * `computeComposerPublishReadiness` sonucunu alır. Sayacın yanındaki
   * "Yayına hazır" ancak bu doğruyken yazılır — satırlar dolu görünürken
   * yayının kapalı olduğu bir durumda kart yalan söylemesin diye.
   */
  ready?: boolean;
  /** Yayınlandıktan sonra satırlar kilitlenir. */
  locked?: boolean;
  lockedBadge?: string | null;
  /**
   * KATEGORİ ADIMI ŞU AN AÇIK MI (kurucu, 2026-09-26). "Değiştir" kapanan
   * kategori bloğunu geri açar; düğme bu yüzden bir aç/kapa denetimidir ve
   * durumunu ekran okuyucuya `aria-expanded` ile söyler. Kart yine karar
   * vermez — değeri sayfadan alır.
   */
  categoryStepOpen?: boolean;
  onChangeCategory?: () => void;
  onAskField: (fieldKey: string) => void;
  /**
   * YANLIŞ YAZAN KİŞİ TALEBİNİ DEĞİŞTİREBİLİR (kurucu, 2026-12-03): "Adam
   * yanlışlıkla tansiyon aleti yazdı, yok ben başka bir şey istiyorum
   * diyebilir; onu değiştirmeye imkân verecek bir sistem kur." Cümleyi
   * düzeltme yolu zaten vardı (adım izindeki "Düzenle"), ama ilk kez gelen
   * kişi onu bulamıyordu. Kart açık bir "Talebi değiştir" düğmesi gösterir;
   * yazılan cümle zaten kartın üstünde okunur, burada yinelenmez. Kart yine
   * karar vermez: düğme sayfanın mevcut `editSentence` yolunu çağırır, ikinci
   * bir yol açılmaz.
   */
  onChangeRequest?: () => void;
  /**
   * KİŞİNİN KENDİ NOTU (kurucu, 2026-12-04; gerekçe `user-note.ts`). Kart yine
   * karar vermez: notu sayfadan alır, değişikliği sayfaya iletir. Yayında not
   * açıklamanın sonuna eklenir.
   */
  note?: string;
  onNoteChange?: (value: string) => void;
  /**
   * ÖRNEK GÖRSEL ALANI (kurucu, 2026-12-13). Kart görsel hakkında karar
   * vermez; sayfanın verdiği seçiciyi notun altında gösterir.
   */
  mediaSlot?: ReactNode;
  coverSlot?: ReactNode;
};

/**
 * KART BAŞLIĞI: FOTOĞRAF DEĞİL, KATEGORİ İŞARETİ (kurucu, 2026-11-30).
 *
 * Kartın üstündeki üçlü fotoğraf şeridi "görüntü olarak çok anlaşılmaz"
 * bulundu; üstelik kategorinin genel fotoğrafıydı (Dyson arayana buzdolabı
 * ve çamaşır makinesi gösteriyordu). Yerine aynı kanonik kayıttan
 * (`getCategoryVisual`) gelen sade bir işaret konur: kategori simgesi,
 * kategori adı ve varsa alt kategori. Uydurma görsel yoktur.
 */
function CardHeader({
  categoryId,
  categoryLabel,
  leafLabel,
  locked,
  lockedBadge,
  categoryStepOpen,
  onChangeCategory,
}: {
  categoryId: string | null;
  categoryLabel: string | null;
  leafLabel: string | null;
  locked: boolean;
  lockedBadge: string | null;
  categoryStepOpen: boolean;
  onChangeCategory?: () => void;
}) {
  const visual = getCategoryVisual(categoryId);
  const Icon = visual.icon;
  return (
    <div
      data-testid="talep-card-header"
      className={`flex items-center gap-3.5 bg-gradient-to-br ${visual.thumb} px-[22px] py-4`}
    >
      <span
        aria-hidden
        className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/80 shadow-[0_0_0_1px_rgba(11,25,23,0.06)]"
      >
        <Icon className={`h-[22px] w-[22px] ${visual.iconTone}`} strokeWidth={1.75} />
      </span>
      <div className="grid min-w-0 gap-0.5">
        <span className="font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] text-[#0f1f1d]/55">
          {categoryId ? (categoryLabel ?? "Kategori") : "Kategori seçilmedi"}
        </span>
        {/*
          YER TUTUCU YAZILMAZ (kurucu, 2026-09-25). Alt kategori yoksa
          "Tüm alt kategoriler" diye bir şey uydurulmaz; satır hiç çizilmez
          ve başlıkta yalnız kategori adı kalır.
        */}
        {leafLabel ? (
          <span
            data-testid="talep-card-subcategory"
            className="truncate text-[15px] font-medium text-[#0f1f1d]"
          >
            {leafLabel}
          </span>
        ) : null}
      </div>
      {locked ? (
        <span
          data-testid="talep-card-locked-badge"
          className="ml-auto inline-flex items-center gap-1.5 font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-[#0f766e]"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[#0d9488]" aria-hidden />
          {lockedBadge ?? "Yayında"}
        </span>
      ) : onChangeCategory ? (
        <button
          type="button"
          data-testid="talep-card-change-category"
          aria-expanded={categoryStepOpen}
          onClick={onChangeCategory}
          className="ml-auto inline-flex min-h-9 shrink-0 items-center rounded-full border border-[#0f766e]/25 bg-white px-3.5 text-sm font-medium text-[#0f766e] transition-colors hover:border-[#0f766e]/50 hover:bg-[#f0fdfa]"
        >
          Değiştir
        </button>
      ) : null}
    </div>
  );
}

/**
 * NOT SATIRI. Kapalıyken tek satırdır ("Eklemek istediğiniz bir not var mı?");
 * dokununca yazı alanı açılır. Yazılan not kartta görünür ve yeniden
 * düzenlenebilir. Yayınlanan kartta yalnız okunur.
 */
function CardNote(props: { note: string; locked: boolean; onChange?: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(props.note);
  const editable = !props.locked && Boolean(props.onChange);
  const saved = normalizeUserNote(props.note);
  if (!editable && !saved) return null;
  return (
    <div data-testid="talep-card-note" className="border-t border-[#0b1917]/[0.08] px-[22px] py-3">
      {open && editable ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            props.onChange?.(normalizeUserNote(draft));
            setOpen(false);
          }}
        >
          <label htmlFor="talep-card-note-input" className="text-[14px] font-medium text-[#0f1f1d]">
            Notunuz
          </label>
          <textarea
            id="talep-card-note-input"
            data-testid="talep-card-note-input"
            value={draft}
            maxLength={USER_NOTE_MAX_LENGTH}
            rows={3}
            autoFocus
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Örn. Zemin kat olmasın, fatura şart, teslimat cumartesi olsun."
            className="mt-2 w-full resize-y rounded-xl border border-[#0f1f1d]/12 bg-white px-3.5 py-2.5 text-[14.5px] leading-6 text-[#0f1f1d] outline-none transition placeholder:text-[#0f1f1d]/35 focus:border-[#0f766e] focus:ring-2 focus:ring-[#0f766e]/15"
          />
          <p className="m-0 mt-1.5 text-[12.5px] leading-5 text-[#0f1f1d]/50">
            Notunuz açıklamaya eklenir. Telefon ve e-posta yazmayın, Talepo bunları gizler.
          </p>
          <div className="mt-2.5 flex items-center gap-2">
            <button
              type="submit"
              data-testid="talep-card-note-save"
              className="inline-flex min-h-11 items-center rounded-xl bg-[#0f1f1d] px-5 text-[14px] font-semibold text-white transition hover:bg-[#0f1f1d]/90"
            >
              Kaydet
            </button>
            <button
              type="button"
              data-testid="talep-card-note-cancel"
              onClick={() => {
                setDraft(props.note);
                setOpen(false);
              }}
              className="inline-flex min-h-11 items-center rounded-xl px-3 text-[14px] font-medium text-[#0f1f1d]/60 transition hover:text-[#0f1f1d]"
            >
              Vazgeç
            </button>
          </div>
        </form>
      ) : saved ? (
        <div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-[12.5px] font-medium text-[#0f1f1d]/50">Notunuz</span>
            {editable ? (
              <button
                type="button"
                data-testid="talep-card-note-edit"
                onClick={() => {
                  setDraft(props.note);
                  setOpen(true);
                }}
                className="text-[13.5px] font-medium text-[#0f766e] underline-offset-2 hover:underline"
              >
                Düzenle
              </button>
            ) : null}
          </div>
          <p data-testid="talep-card-note-text" className="m-0 mt-1 whitespace-pre-line text-[14.5px] leading-6 text-[#0f1f1d]">
            {saved}
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <span className="text-[14px] font-medium text-[#0f1f1d]">Eklemek istediğiniz bir not var mı?</span>
          <button
            type="button"
            data-testid="talep-card-note-add"
            onClick={() => {
              setDraft("");
              setOpen(true);
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#0f1f1d]/15 bg-white px-4 text-[14px] font-semibold text-[#0f1f1d] transition hover:bg-[#f5f8f7]"
          >
            <Plus className="h-[15px] w-[15px]" aria-hidden />
            Not ekle
          </button>
        </div>
      )}
    </div>
  );
}

export function RequestCardPanel({
  model,
  title,
  categoryId,
  categoryLabel,
  subcategoryLabel,
  updating = false,
  ready = false,
  locked = false,
  lockedBadge = null,
  categoryStepOpen = false,
  onChangeCategory,
  onAskField,
  onChangeRequest,
  note = "",
  onNoteChange,
  mediaSlot = null,
  coverSlot = null,
}: Props) {
  /**
   * Hareket kararı BİR KEZ okunur. Azaltılmış hareket isteniyorsa yay girişi
   * ve satır sırası hiç kurulmaz; kart son hâliyle görünür.
   */
  const [still] = useState(prefersReducedMotion);
  /**
   * "Beyaz Eşya › Beyaz Eşya" tekrarı bu yapıda KALMAZ: alt satır yalnız üst
   * kategoriden farklıysa yazılır, aynıysa ikinci satır hiç çizilmez.
   */
  const sameLabel =
    Boolean(subcategoryLabel) &&
    subcategoryLabel!.trim().toLocaleLowerCase("tr-TR") ===
      (categoryLabel ?? "").trim().toLocaleLowerCase("tr-TR");
  const leafLabel = sameLabel ? null : subcategoryLabel;
  /** Eksik satır kalmadı: sayaç tam. Yayın kapısı ayrı bir bilgidir. */
  const complete =
    model.totalCount > 0 && model.filledCount === model.totalCount;

  const hasEditableRow = !locked && model.rows.some((row) => row.askable);

  return (
    <>
    <article
      data-testid="talep-request-card"
      aria-live="polite"
      /* Kart aşağıdan yay hareketiyle gelir (videodaki `spring`). */
      style={
        still
          ? undefined
          : {
              animation: `talep-card-in ${CARD_IN_MS}ms ${EASE_SPRING} both`,
            }
      }
      className="overflow-hidden rounded-[28px] bg-white shadow-[0_0_0_1px_rgba(11,25,23,0.07),0_18px_44px_-24px_rgba(11,25,23,0.22)]"
    >
      <style>{`@keyframes talep-card-in{from{opacity:0;transform:translateY(26px)}to{opacity:1;transform:translateY(0)}}@keyframes talep-row-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}@keyframes talep-seg-in{from{transform:scaleX(0)}to{transform:scaleX(1)}}`}</style>
      {coverSlot}
      <CardHeader
        categoryId={categoryId}
        categoryLabel={categoryLabel}
        leafLabel={leafLabel}
        locked={locked}
        lockedBadge={lockedBadge}
        categoryStepOpen={categoryStepOpen}
        onChangeCategory={onChangeCategory}
      />

      <h2 className="mx-[22px] mb-2.5 mt-4 text-[28px] font-semibold leading-[1.1] tracking-[-0.035em] text-[#0f1f1d]">
        {title}
      </h2>

      {updating ? (
        <p
          data-testid="talep-card-updating"
          className="mx-[22px] mb-4 text-sm text-[#0f1f1d]/45"
        >
          Kontrol ediliyor…
        </p>
      ) : (
        <>
          <div className="mx-[22px] mb-2 flex items-center gap-2.5">
            {/*
              ÇUBUK SEGMENT SEGMENT İLERLER (videodaki an): her segment kendi
              satırıyla aynı sırada dolar, hepsi birden belirmez.
            */}
            <div className="flex flex-1 gap-1">
              {model.rows.map((row, index) => (
                <i
                  key={`seg-${row.key}`}
                  style={
                    still || !row.value
                      ? undefined
                      : {
                          transformOrigin: "left",
                          animation: `talep-seg-in ${REVEAL_MS}ms ${EASE_REVEAL} ${index * ROW_STEP_MS}ms both`,
                        }
                  }
                  className={`h-1 flex-1 rounded ${
                    row.value ? "bg-[#0d9488]" : "bg-[#0b1917]/10"
                  }`}
                />
              ))}
            </div>
            {/*
              SAYAÇ YALNIZ YAYIN İÇİN GEREKENİ SAYAR (kurucu, 2026-09-25).
              Zorunlu bilgi kalmadığında sayı yerine durumu söyler: kullanıcı
              "4/7" görüp eksik sanmasın diye.
            */}
            <span
              data-testid="talep-card-meter"
              data-meter-ready={complete && ready ? "true" : "false"}
              data-meter-filled={model.filledCount}
              data-meter-total={model.totalCount}
              className={`font-mono text-[10.5px] font-medium uppercase tracking-[0.08em] ${
                complete && ready ? "text-[#0f766e]" : "text-[#0f1f1d]/45"
              }`}
            >
              {complete && ready
                ? "Yayına hazır"
                : `${model.filledCount}/${model.totalCount} bilgi`}
            </span>
          </div>

          {/*
            SATIR DOKUNULABİLİR GÖRÜNÜR (kurucu, 2026-11-30). 2026-09-25'te
            kalem ikonu kalabalık diye kaldırılmış, ok yalnız masaüstünde
            fareyle üstüne gelince görünüyordu. Kurucu: "seçeneklerin üstüne
            tıklanması gerektiğini anlamıyorsun; fareyi getirince 'aa
            tıklanabiliyormuş' oluyor." Artık değiştirilebilen her satırın
            sağında ok her zaman görünür, satır yumuşak bir kutu olarak
            durur ve boş satır "Ekle" der. İkon kalabalığı geri gelmez:
            satır başına tek bir ok vardır.
          */}
          {/*
            SATIRLAR ETİKETE DÖNDÜ (kurucu, 2026-12-12; yatırım filmindeki
            talep kartı). Bilgi artık alt alta satır değil, onay işaretli
            etikettir. Yukarıdaki kuralların hiçbiri gevşemedi: etiket yine
            bir düğmedir, değiştirilebilen her etikette ok her zaman görünür,
            boş alan "Ekle" der ve o an sorulan alan amber durur. Satırları,
            sıralarını ve durumlarını yine `buildRequestCardModel` üretir.
          */}
          <div className="flex flex-wrap gap-2 px-[18px] pb-3 pt-1">
            {model.rows.map((row, index) => {
              const editable = !locked && row.askable;
              const asking = row.state === "asking";
              return (
                <button
                  key={row.key}
                  type="button"
                  disabled={locked || !row.askable}
                  data-testid="talep-card-row"
                  data-row-key={row.key}
                  data-row-state={row.state}
                  aria-label={
                    editable
                      ? `${row.label}: ${row.value || "eksik"}. Değiştirmek için dokun.`
                      : undefined
                  }
                  onClick={() => onAskField(row.key)}
                  style={
                    still
                      ? undefined
                      : {
                          animation: `talep-row-in ${REVEAL_MS}ms ${EASE_REVEAL} ${index * ROW_STEP_MS}ms both`,
                        }
                  }
                  className={`group inline-flex min-h-11 max-w-full items-center gap-2 rounded-[22px] border-[1.5px] py-1.5 pl-2.5 pr-3 text-left transition-colors duration-150 disabled:cursor-default ${
                    asking && editable
                      ? "border-[#a15c07]/30 bg-[#fff7ed]"
                      : row.value
                        ? editable
                          ? "border-[#a7e3d8] bg-[#f0fdfa] hover:border-[#0f766e]/60 active:bg-[#e0f5ef]"
                          : "border-[#0b1917]/10 bg-[#f5f8f7]"
                        : editable
                          ? "border-dashed border-[#8fa8a2] bg-white hover:border-[#0f766e]/60 hover:bg-[#f0fdfa]"
                          : "border-[#0b1917]/10 bg-transparent"
                  }`}
                >
                  {row.value ? (
                    <span
                      aria-hidden
                      className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-[#0f766e] text-white"
                    >
                      <Check className="h-3 w-3" strokeWidth={3} />
                    </span>
                  ) : editable && !asking ? (
                    <Plus className="h-4 w-4 shrink-0 text-[#0f766e]" aria-hidden />
                  ) : null}
                  <span
                    className={`shrink-0 text-sm ${
                      asking ? "text-[#3a4c49]" : "text-[#4a625e]"
                    }`}
                  >
                    {row.label}
                  </span>
                  <span className="min-w-0 break-words text-[15px] font-semibold text-[#0f1f1d]">
                    {row.value ? (
                      row.value
                    ) : (
                      <em
                        className={`not-italic text-[14.5px] ${
                          asking
                            ? "font-medium text-[#a15c07]"
                            : "font-normal text-[#4a625e]"
                        }`}
                      >
                        {asking
                          ? "şimdi soruluyor"
                          : editable
                            ? "Ekle"
                            : "sorulacak"}
                      </em>
                    )}
                  </span>
                  {editable ? (
                    <ChevronRight
                      data-testid="talep-card-row-chevron"
                      className="h-3.5 w-3.5 shrink-0 text-[#0f766e]/55 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[#0f766e]"
                      aria-hidden
                    />
                  ) : null}
                </button>
              );
            })}
          </div>

        </>
      )}

      {onNoteChange || note ? (
        <CardNote note={note} locked={locked} onChange={onNoteChange} />
      ) : null}

      {mediaSlot ? (
        <div id="talep-kapagi" data-testid="talep-card-media" className="border-t border-[#0b1917]/[0.08] px-[22px] py-3">
          {mediaSlot}
        </div>
      ) : null}

      {!locked && onChangeRequest ? (
        <div
          data-testid="talep-card-change"
          className="border-t border-[#0b1917]/[0.08] px-[22px] py-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className="text-[14px] font-medium text-[#0f1f1d]">Aradığınız bu değil mi?</span>
            <button
              type="button"
              data-testid="talep-card-change-request"
              onClick={onChangeRequest}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[#0f766e] bg-white px-4 text-[14px] font-semibold text-[#0f766e] transition hover:bg-[#f0fdfa] active:bg-[#e0f5ef]"
            >
              <PencilLine className="h-[15px] w-[15px]" aria-hidden />
              Talebi değiştir
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex items-center gap-2 border-t border-[#0b1917]/[0.08] bg-[#f5f8f7] px-[22px] py-3 text-[12.5px] text-[#0f1f1d]/50">
        {locked ? (
          <Check className="h-[15px] w-[15px]" aria-hidden />
        ) : (
          <Eye className="h-[15px] w-[15px]" aria-hidden />
        )}
        Tedarikçiler, Talebinizi bu karttaki bilgiler ile görecektir.
      </div>
    </article>
    {/*
      İPUCU KART ALTINDA, BİR KEZ. Kalem ikonu kalkınca satırların
      dokunulabilir olduğunu söyleyecek tek bir yer kaldı; o yer burasıdır.
    */}
    {hasEditableRow ? (
      <p
        data-testid="talep-card-row-hint"
        className="m-0 mt-2.5 px-1 text-[13px] text-[#0f1f1d]/45"
      >
        Satıra dokunup değiştirebilirsin
      </p>
    ) : null}
    </>
  );
}
