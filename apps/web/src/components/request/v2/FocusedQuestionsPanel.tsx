"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { knownProvinceOfLocationDraft, parseLocationDraft, type LocationDraft } from "@/lib/request-composer/v2/location-draft";
import { ArrowUp, Check, ChevronDown, Info, Plus } from "lucide-react";
import { isPurchaseQuantityComplete, normalizePurchaseQuantity, purchaseQuantityOptions } from "@/lib/request-composer/application-fields";
import { formatBudgetDigits } from "@/lib/request-composer/v2/answer-apply-plan";

import {
  signalInput as baseSignalInput,
  signalLabel,
} from "@/components/panel/profile/ProfileSignal";
import { formatNeighborhoodsLabel, parseNeighborhoods } from "@/lib/geo/neighborhoods";
import type { FocusedQuestion } from "@/lib/request-composer/v2/focused-questions";
import type { QuestionControlDef } from "@/lib/request-composer/v2/question-control-types";
import type { QuestionPhase } from "@/lib/request-composer/v2/question-profile-types";
import {
  ALL_DISTRICTS_LABEL,
  getDistrictsForProvince,
  isAllDistrictsSelection,
  splitDistrictSelection,
  TURKEY_IL_NAMES,
  TURKEY_PROVINCES,
  parseRealEstateCity,
  matchStatedNeighborhoods,
} from "@/lib/geo/turkey-districts";

type Props = {
  questions: FocusedQuestion[];
  draftByKey: Record<string, string>;
  onDraftChange: (fieldKey: string, value: string) => void;
  onAnswer: (fieldKey: string, value: string) => void;
  onSkip: (fieldKey: string) => void;
  healthNotice?: boolean;
  collapsed?: boolean;
  onExpand?: () => void;
  remainingCriticalCount?: number;
  /**
   * Soru aşaması ve başlığı zamanlayıcıdan gelir (kurucu, 2026-09-12):
   * önce bütçe + il/ilçe, sonra "Talebi detaylandır". Verilmezse eski
   * başlık korunur; panel kendi cümlesini uydurmaz.
   */
  phase?: QuestionPhase;
  phaseHeading?: string;
  /**
   * BİR ANDA TEK SORU (kurucu, 2026-09-25). Hangi sorunun ekranda olduğuna
   * artık panel değil SAYFA karar verir: talep kartındaki satıra dokunmak da
   * aynı alanı açar. Verilmezse panel ilk cevapsız soruyla başlar ve cevap
   * sonrası kendi içinde ilerler — eski davranış korunur.
   */
  activeFieldKey?: string | null;
  onActiveFieldChange?: (fieldKey: string | null) => void;
  /**
   * YAYINI KİLİTLEYEN ALANLAR — KANONİK LİSTE (kurucu, 2026-09-25).
   *
   * Panel bir sorunun zorunlu olup olmadığına KENDİ karar vermez; listeyi
   * zamanlayıcının `blockingFieldKeys` çıktısından alır. Listede olmayan bir
   * soru "İsteğe bağlı" rozetiyle sorulur ve kullanıcı onu cevaplamadan da
   * yayınlayabilir. Verilmezse rozet hiç çizilmez — eski davranış korunur.
   */
  requiredFieldKeys?: readonly string[];
  /**
   * Mahalle sorusunun ilçesi. Panel konumu kendi çözmez; sayfa talebin tek
   * ilçesini verir. Verilmezse mahalle sorusu listesiz kalır ve geçilebilir.
   */
  neighborhoodDistrict?: { il: string; ilce: string } | null;
  /** Cümlede yazılan mahalle adayları (`statedNeighborhoodCandidates`). */
  statedNeighborhoods?: readonly string[];
};

/**
 * ÖNERİ ROZETİ — TEK GÖRÜNÜM (D2 blokeri B4/B2, 2026-08-26).
 *
 * Öneri hiçbir kontrol tipinde "seçilmiş cevap" görünümü almaz; kendi
 * rozetiyle, seçim dilinin dışında durur. `id` verilmesinin nedeni
 * erişilebilirlik: kontrolün kendisi `aria-describedby` ile bu açıklamaya
 * bağlanır, böylece doğrudan düğmeye atlayan klavye kullanıcısı da "bu bir
 * öneri, henüz kaydedilmedi" bilgisini duyar.
 */
function SuggestionBadge(props: {
  id: string;
  fieldKey: string;
  value?: string;
  label?: string;
}) {
  const label = (props.label ?? "").trim();
  if (!label) return null;
  return (
    <div
      id={props.id}
      className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-teal-900/20 bg-[#f7faf9] px-3 py-2"
      data-testid={`suggestion-badge-${props.fieldKey}`}
      data-suggested-value={props.value}
      data-suggested-label={label}
    >
      <span className="rounded-md bg-white px-2 py-0.5 text-[11px] font-medium text-[#0f766e] ring-1 ring-[#0f766e]/25">
        Talepo önerisi
      </span>
      <span className="text-sm font-medium text-[#0f1f1d]">{label}</span>
      <span className="w-full text-xs leading-5 text-[#0f1f1d]/55">
        Henüz kaydetmedik — doğruysa aşağıdan seçin, değilse başka bir seçenek
        işaretleyin.
      </span>
    </div>
  );
}

function OptionChip(props: {
  label: string;
  selected?: boolean;
  onClick: () => void;
  soft?: boolean;
  describedBy?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={props.selected ?? false}
      aria-describedby={props.describedBy}
      className={`inline-flex min-h-11 max-w-full items-center justify-center rounded-xl border px-3.5 py-2 text-left text-sm font-medium leading-snug transition-colors sm:min-h-10 ${
        props.selected
          ? "border-[#0f766e] bg-[#dff6ef] text-[#0f5f59] ring-1 ring-[#0f766e]/35"
          : props.soft
            ? "border-teal-900/10 bg-white text-teal-950/65 hover:bg-[#f7faf9]"
            : "border-teal-900/12 bg-[#f7faf9] text-[#0f1f1d] hover:border-[#0f766e]/30 hover:bg-[#f0fdfa]"
      }`}
      onClick={props.onClick}
    >
      {props.selected ? (
        <span className="mr-1.5 shrink-0 text-[#0f766e]" aria-hidden>
          ✓
        </span>
      ) : null}
      <span className="min-w-0 whitespace-normal break-words">{props.label}</span>
    </button>
  );
}

/**
 * iOS TARZI SEÇENEK SATIRI (kurucu tasarımı, 2026-09-25).
 *
 * Birincil seçenekler artık çip değil, 58px'lik liste satırıdır: solda
 * radyo dairesi, yanında etiket. Seçenek ÜRETİLMEZ — liste kanonik
 * kontrolün `options`/`softOptions` alanlarından gelir; burada hiçbir
 * varsayılan (bütçe aralığı dâhil) yoktur.
 */
function OptionRow(props: {
  label: string;
  onClick: () => void;
  soft?: boolean;
  describedBy?: string;
  first?: boolean;
}) {
  return (
    <button
      type="button"
      aria-describedby={props.describedBy}
      onClick={props.onClick}
      className={`flex min-h-[58px] w-full items-center gap-3.5 px-[18px] text-left text-[16px] transition-colors hover:bg-[#f5f8f7] ${
        props.first ? "" : "border-t border-[#0b1917]/[0.08]"
      } ${props.soft ? "text-[#0f1f1d]/70" : "text-[#0f1f1d]"}`}
    >
      <span
        aria-hidden
        className="grid h-[22px] w-[22px] flex-none place-items-center rounded-full border-[1.6px] border-[#a0afac]"
      />
      <span className="min-w-0 whitespace-normal break-words">{props.label}</span>
    </button>
  );
}

/**
 * KUTU SEÇENEK (kurucu, 2026-12-12; yatırım filmindeki soru kartı).
 *
 * Kurucu filmdeki soru sorma biçimini siteye istedi: kısa listelerde
 * seçenekler alt alta satır değil, yan yana sarılan kutulardır. Uzun
 * listeler (10'dan fazla seçenek) `OptionRow` listesinde kalır; kutular
 * orada ekranı boğardı. Seçenek yine ÜRETİLMEZ: liste kanonik kontrolün
 * `options`/`softOptions` alanlarından gelir, dokunuş aynı işleyiciye gider.
 */
function OptionPill(props: {
  label: string;
  onClick: () => void;
  soft?: boolean;
  describedBy?: string;
}) {
  return (
    <button
      type="button"
      data-testid="choice-pill"
      aria-describedby={props.describedBy}
      onClick={props.onClick}
      className={`inline-flex min-h-11 max-w-full items-center rounded-[14px] border-[1.5px] bg-white px-4 py-2 text-left text-[15px] font-semibold leading-snug transition-colors hover:border-[#0f766e] hover:bg-[#f0fdfa] active:border-[#0f766e] active:bg-[#0f766e] active:text-white ${
        props.soft
          ? "border-[#0b1917]/10 text-[#0f1f1d]/65"
          : "border-[#c5dbd6] text-[#0f1f1d]"
      }`}
    >
      <span className="min-w-0 whitespace-normal break-words">{props.label}</span>
    </button>
  );
}

/**
 * YARIM KALAN GİRDİ SORU DEĞİŞİMİNDE KAYBOLMAZ (D2 blokeri B3, 2026-08-26).
 *
 * Kontroller her soru değişiminde `key={active.fieldKey}` ile yeniden kurulur
 * — bu, eski sorunun state'inin yeni soruya sızmasını engelleyen korumadır ve
 * kaldırılmaz. Bedeli, bileşen içi `useState`'in remount'ta sıfırlanmasıydı:
 * kullanıcı bütçenin yarısını yazıp başka soruya geçince yazdığı kayboluyordu.
 *
 * Çözüm state'i bileşenden ÇIKARMAK: taslak, fieldKey'e bağlı olarak EBEVEYN
 * tarafında (`draftByKey`) tutulur. Böylece hem sızıntı korunur hem de geri
 * dönen kullanıcı yazdığını bulur.
 */
/**
 * SATIN ALMA MİKTARI: KUTUCUK YA DA ÖZEL ADET (kurucu, 2026-11-30).
 *
 * "1-2-3-4-5-6-7-8-9 ya da özel adet girin." Kutucuğa dokunmak cevabı
 * hemen kaydeder ("3" → "3 adet"). Kutucuklarda olmayan miktar alttaki
 * alana yazılır; yalnız sayı yazan "adet" demiştir, birim yazan (5 paket,
 * 20 metre) olduğu gibi kalır. Matbaada kutucuklar baskı adetleridir.
 */
const signalInput = baseSignalInput + " min-h-11 min-w-0 max-sm:text-base";

export function PurchaseQuantityControl(props: {
  value: string;
  onAnswer: (value: string) => void;
  options?: Array<{ label: string; value: string }>;
}) {
  const options = props.options?.length ? props.options : purchaseQuantityOptions();
  const current = normalizePurchaseQuantity(props.value);
  const presetSelected = options.some((o) => o.value === current);
  const [text, setText] = useState(presetSelected ? "" : props.value);
  const value = text.trim();
  const nineGrid = options.length === 9;
  return (
    <div className="@container grid min-w-0 gap-4" data-testid="purchase-quantity-control">
      <div
        role="group"
        aria-label="Adet seç"
        className={nineGrid ? "grid grid-cols-3 gap-2 @min-[460px]:grid-cols-9" : "flex flex-wrap gap-2"}
      >
        {options.map((option) => {
          const selected = option.value === current;
          return (
            <button
              key={option.value}
              type="button"
              data-testid="purchase-quantity-preset"
              aria-pressed={selected}
              onClick={() => props.onAnswer(option.value)}
              className={`${nineGrid ? "min-h-11 w-full" : "min-h-12 px-4"} min-w-0 rounded-xl border text-base font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f766e]/40 ${
                selected
                  ? "border-[#0f766e] bg-[#0f766e] text-white"
                  : "border-[#0f1f1d]/15 bg-white text-[#0f1f1d] hover:border-[#0f766e] hover:bg-[#0f766e]/5"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      <form
        className="grid gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (isPurchaseQuantityComplete(value)) props.onAnswer(normalizePurchaseQuantity(value));
        }}
      >
        <label htmlFor="purchase-quantity-custom" className="text-sm text-[#0f1f1d]/60">
          ya da özel adet girin
        </label>
        <div className="flex gap-2">
          <input
            id="purchase-quantity-custom"
            aria-label="Özel adet"
            inputMode="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Örn. 12 ya da 5 paket"
            className={`${signalInput} min-w-0 flex-1`}
          />
          <button
            type="submit"
            disabled={!isPurchaseQuantityComplete(value)}
            className="min-h-11 shrink-0 rounded-xl bg-[#0f766e] px-5 text-sm font-medium text-white disabled:opacity-40"
          >
            Kaydet
          </button>
        </div>
      </form>
    </div>
  );
}

/**
 * MAHALLE SEÇİMİ (kurucu, 2026-12-04; karar: ilçe seçilince zorunlu olmayan bir
 * soru). Liste ilçenin kendi mahalleleridir ve sunucudan okunur; 31.922
 * mahallelik kütük tarayıcıya gömülmez. Yalnız listedeki adlar seçilebilir,
 * böylece yayın kapısının "mahalle ilçeyle uyumlu mu" denetimine uymayan bir
 * cevap kaydedilemez. Taslak ebeveynde durur (soru değişince kaybolmaz).
 */
function NeighborhoodPickerControl(props: {
  control: QuestionControlDef;
  district: { il: string; ilce: string } | null;
  /** Cümlede "X mahallesi" diye yazılan adaylar; listede olanlar işaretli gelir. */
  stated: readonly string[];
  draft: string;
  onDraftChange: (value: string) => void;
  onAnswer: (value: string) => void;
}) {
  const il = props.district?.il ?? "";
  const ilce = props.district?.ilce ?? "";
  const requestKey = il && ilce ? `${il}|${ilce}` : "";
  const [loaded, setLoaded] = useState<{ key: string; names: string[]; failed: boolean } | null>(null);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    if (!requestKey) return;
    const controller = new AbortController();
    void fetch(`/api/geo/neighborhoods?${new URLSearchParams({ il, ilce }).toString()}`, { signal: controller.signal })
      .then(async (response) => {
        const payload = (await response.json()) as { mahalleler?: unknown };
        if (!response.ok) throw new Error("neighborhoods");
        setLoaded({
          key: requestKey,
          names: Array.isArray(payload.mahalleler) ? payload.mahalleler.map(String) : [],
          failed: false,
        });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoaded({ key: requestKey, names: [], failed: true });
      });
    return () => controller.abort();
  }, [requestKey, il, ilce]);

  const ready = loaded && loaded.key === requestKey ? loaded : null;
  const names = ready?.names ?? [];
  /* Kişi listeye dokunana kadar cümlesinde yazdığı mahalle işaretli gelir; dokunduktan
     sonra kendi seçimi geçerlidir (hepsini kaldırırsa kaldırılmış kalır: taslak "[]" olur). */
  const chosen = (props.draft === "" ? matchStatedNeighborhoods(names, props.stated) : parseNeighborhoods(props.draft)).filter(
    (name) => names.includes(name),
  );
  const toggle = (name: string) =>
    props.onDraftChange(
      JSON.stringify(chosen.includes(name) ? chosen.filter((item) => item !== name) : [...chosen, name]),
    );
  const needle = filter.trim().toLocaleLowerCase("tr-TR");
  const visible = needle ? names.filter((name) => name.toLocaleLowerCase("tr-TR").includes(needle)) : names;

  return (
    <div className="mt-3 space-y-3" data-testid="control-neighborhood-picker">
      {props.control.softOptions.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {props.control.softOptions.map((opt) => (
            <OptionChip key={opt.value} label={opt.label} soft onClick={() => props.onAnswer(opt.value)} />
          ))}
        </div>
      ) : null}
      {!requestKey ? (
        <p data-testid="neighborhood-no-district" className="m-0 text-sm leading-6 text-[#0f1f1d]/60">
          Mahalle listesi için önce tek bir ilçe seçilmeli. Bu soruyu geçebilirsiniz.
        </p>
      ) : !ready ? (
        <p data-testid="neighborhood-loading" className="m-0 text-sm leading-6 text-[#0f1f1d]/60">
          {ilce} mahalleleri yükleniyor…
        </p>
      ) : names.length === 0 ? (
        <p data-testid="neighborhood-unavailable" className="m-0 text-sm leading-6 text-[#0f1f1d]/60">
          {ilce} için mahalle listesi {ready.failed ? "yüklenemedi" : "bulunamadı"}. Bu soruyu geçebilirsiniz.
        </p>
      ) : (
        <div>
          <p className={signalLabel}>
            {ilce} mahalleleri (birden çok seçebilirsiniz)
          </p>
          {names.length > 12 ? (
            <input
              type="search"
              data-testid="neighborhood-filter"
              aria-label="Mahalle ara"
              className={signalInput}
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              placeholder="Mahalle ara…"
            />
          ) : null}
          <div className="mt-2 max-h-56 space-y-0.5 overflow-y-auto rounded-xl border border-[#0f1f1d]/10 bg-white p-1.5">
            {visible.map((name) => (
              <label
                key={name}
                className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-sm text-[#0f1f1d]/80 hover:bg-[#f0fdfa]"
              >
                <input
                  type="checkbox"
                  data-testid="neighborhood-option"
                  className="h-4 w-4 shrink-0 rounded border-[#0f1f1d]/20 text-[#0f766e] focus:ring-[#0f766e]/25"
                  checked={chosen.includes(name)}
                  onChange={() => toggle(name)}
                />
                {name}
              </label>
            ))}
            {visible.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-[#0f1f1d]/45">Bu aramayla eşleşen mahalle yok.</p>
            ) : null}
          </div>
          <button
            type="button"
            data-testid="neighborhood-save"
            disabled={chosen.length === 0}
            className="mt-3 min-h-11 w-full rounded-xl bg-[#0f1f1d] px-4 text-sm font-semibold text-white transition hover:bg-[#0f1f1d]/90 disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => props.onAnswer(formatNeighborhoodsLabel(chosen))}
          >
            {chosen.length > 0 ? `Kaydet (${chosen.length} mahalle)` : "Kaydet"}
          </button>
        </div>
      )}
    </div>
  );
}

function LocationPickerControl(props: {
  control: QuestionControlDef;
  onAnswer: (value: string) => void;
  isRealEstate?: boolean;
  draft: string;
  onDraftChange: (value: string) => void;
  suggestionId?: string;
}) {
  // Kurucu kararı (2026-08-23): il çoklu seçmeli kutucuk; "Tümü" hem il hem
  // ilçe düzeyinde vardır. "Türkiye geneli" / "Konum fark etmez" çipleri yok.
  /*
    EMLAKTA İL VE İLÇE BİRLİKTE (kurucu, 2026-12-01). Kontrol kanonik
    `requireDistrict` işaretini okur; kendi kararını vermez. O işaret açıkken
    kapının kabul etmediği cevap kaydedilemez: "Türkiye geneli" satırı yoktur,
    tek il seçilir ve ilçe seçilmeden Kaydet açılmaz.
  */
  const requireDistrict = props.control.requireDistrict === true;
  const parsed = parseLocationDraft(props.draft);
  const { onDraftChange } = props;
  const patchDraft = (patch: Partial<LocationDraft>) => {
    onDraftChange(JSON.stringify({ ...parsed, ...patch }));
  };
  const selectedIls = parsed.ils;
  const multiple = !requireDistrict && parsed.multiple === true;
  const allTurkey = parsed.all;
  const ilce = parsed.ilce;
  const filter = parsed.filter;
  const setIlce = (value: string) => {
    const completed = value.includes("/") ? parseRealEstateCity(value) : null;
    patchDraft(completed
      ? { all: false, ils: [completed.il], ilce: completed.ilce, filter: "", pickIl: false, multiple: false }
      : { ilce: value });
  };
  const setFilter = (value: string) => patchDraft({ filter: value });

  const foldTr = (s: string) =>
    s
      .toLocaleLowerCase("tr-TR")
      .replace(/[çğıöşü]/g, (m) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" })[m] ?? m);

  const visibleIls = useMemo(() => {
    const ordered = ["İstanbul", ...TURKEY_IL_NAMES.filter((n) => n !== "İstanbul")];
    const f = foldTr(filter.trim());
    if (!f) return ordered;
    return ordered.filter((name) => foldTr(name).includes(f));
  }, [filter]);

  const singleIl = !allTurkey && selectedIls.length === 1 ? selectedIls[0]! : null;
  // Taslak her render'da çözüldüğü için manuel memo korunamıyor; arama zaten
  // hazır bir haritadan okunuyor, doğrudan çağrılır.
  const districts = singleIl ? getDistrictsForProvince(singleIl) : [];

  const toggleIl = (name: string) => {
    const selected = selectedIls.includes(name);
    const ils = selected
      ? selectedIls.filter((il) => il !== name)
      : multiple ? [...selectedIls, name] : [name];
    patchDraft({
      all: false,
      filter: "",
      pickIl: requireDistrict ? selectedIls.includes(name) : false,
      ilce: "__all__",
      ils,
    });
  };

  /*
    EMLAKTA BİRDEN ÇOK İLÇE VE "TÜMÜ" (kurucu, 2026-12-02): "İlçe zorunlu
    olsun ama birden fazla seçim ve tümü seçeneği de olsun." Taslakta ilçe tek
    metindir: "Kadıköy", "Kadıköy, Üsküdar" ya da "Tümü". "Tümü" seçiliyken
    bir ilçeye dokunmak il genelini bırakıp o ilçeyi seçer.
  */
  const districtsChosen = ilce && ilce !== "__all__" ? splitDistrictSelection(ilce) : [];
  const allDistrictsChosen = isAllDistrictsSelection(ilce);
  const toggleDistrict = (name: string) => {
    const next = allDistrictsChosen
      ? [name]
      : districtsChosen.includes(name)
        ? districtsChosen.filter((n) => n !== name)
        : [...districtsChosen, name];
    patchDraft({ ilce: next.length > 0 ? next.join(", ") : "__all__" });
  };
  const toggleAllDistricts = () =>
    patchDraft({ ilce: allDistrictsChosen ? "__all__" : ALL_DISTRICTS_LABEL });
  const multiDistrictPicker = requireDistrict && Boolean(singleIl);
  const knownIl = knownProvinceOfLocationDraft(props.draft, requireDistrict)
    ?? (!requireDistrict && !multiple && !parsed.pickIl ? singleIl : null);

  const districtChosen = Boolean(singleIl && ilce && ilce !== "__all__");
  const canSave = requireDistrict
    ? districtChosen
    : allTurkey || selectedIls.length > 0;

  const commit = () => {
    if (allTurkey) {
      props.onAnswer("nationwide");
      return;
    }
    if (singleIl) {
      props.onAnswer(
        ilce && ilce !== "__all__" ? `${singleIl} / ${ilce}` : singleIl,
      );
      return;
    }
    if (selectedIls.length > 0) {
      props.onAnswer(selectedIls.join(", "));
    }
  };

  const checkboxRow =
    "flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-sm text-[#0f1f1d]/80 hover:bg-[#f0fdfa]";
  const checkboxBox =
    "h-4 w-4 shrink-0 rounded border-[#0f1f1d]/20 text-[#0f766e] focus:ring-[#0f766e]/25";

  return (
    <div className="mt-3 space-y-3" data-testid="control-location-picker" role="group" aria-label="Konum seçimi" tabIndex={-1} aria-describedby={props.suggestionId}>
      {props.control.softOptions.length > 0 ? (
        <div className="flex flex-wrap gap-2">
          {props.control.softOptions.map((opt) => (
            <OptionChip
              key={opt.value}
              label={opt.label}
              soft
              onClick={() => props.onAnswer(opt.value)}
            />
          ))}
        </div>
      ) : null}
      {knownIl ? (
        <div data-testid="location-il-known" className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="location-il-change"
            className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-[#0f1f1d]/10 bg-[#f7faf9] px-3 text-sm text-[#0f1f1d]"
            onClick={() => patchDraft({ pickIl: true })}
          >
            <span className="text-left">İl · {knownIl}</span>
            <span className="text-[#0f766e]">Değiştir</span>
          </button>
          {!requireDistrict && (
            <button
              type="button"
              data-testid="location-il-add"
              className="min-h-11 px-2 text-sm text-[#0f766e]"
              onClick={() => patchDraft({ multiple: true, filter: "" })}
            >
              İl ekle
            </button>
          )}
        </div>
      ) : (
      <div>
        <label className={signalLabel} htmlFor="composer-il-filter">
          {multiple ? "İl (birden fazla seçebilirsiniz)" : "İl"}
        </label>
        <input
          id="composer-il-filter"
          type="search"
          className={signalInput}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="İl ara…"
        />
        <div className="mt-2 max-h-52 space-y-0.5 overflow-y-auto rounded-xl border border-[#0f1f1d]/8 bg-white p-1.5">
          {requireDistrict ? null : (
            <label className={`${checkboxRow} font-semibold`}>
              <input
                type="checkbox"
                className={checkboxBox}
                checked={allTurkey}
                onChange={() =>
                  patchDraft({ all: !allTurkey, ils: [], ilce: "__all__", filter: "", multiple: false, pickIl: false })
                }
              />
              Tümü (Türkiye geneli)
            </label>
          )}
          {visibleIls.map((name) => (
            <label key={name} className={checkboxRow}>
              <input
                type="checkbox"
                className={checkboxBox}
                checked={selectedIls.includes(name)}
                onChange={() => toggleIl(name)}
              />
              {name}
            </label>
          ))}
          {visibleIls.length === 0 ? (
            <p className="px-2.5 py-2 text-xs text-[#0f1f1d]/45">
              Bu aramayla eşleşen il yok.
            </p>
          ) : null}
        </div>
      </div>
      )}
      {multiDistrictPicker ? (
        <div data-testid="location-district-multi">
          <p className={signalLabel}>İlçe (birden çok seçebilirsiniz)</p>
          <div className="max-h-56 overflow-y-auto rounded-xl border border-[#0f1f1d]/10 p-1">
            <label className={checkboxRow}>
              <input
                type="checkbox"
                className={checkboxBox}
                data-testid="location-district-all"
                checked={allDistrictsChosen}
                onChange={toggleAllDistricts}
              />
              {ALL_DISTRICTS_LABEL} ({singleIl} geneli)
            </label>
            {districts.map((d) => (
              <label key={d} className={checkboxRow}>
                <input
                  type="checkbox"
                  className={checkboxBox}
                  data-testid="location-district-option"
                  checked={!allDistrictsChosen && districtsChosen.includes(d)}
                  onChange={() => toggleDistrict(d)}
                />
                {d}
              </label>
            ))}
          </div>
        </div>
      ) : !allTurkey && selectedIls.length <= 1 ? (
        <div>
          <label className={signalLabel} htmlFor="composer-ilce">
            İlçe
          </label>
          <select
            id="composer-ilce"
            className={signalInput}
            value={ilce}
            onChange={(e) => setIlce(e.target.value)}
          >
            <option value="__all__">{requireDistrict ? "İlçe seç" : "Tümü"}</option>
            {!singleIl && TURKEY_PROVINCES.map((province) => (
              <optgroup key={province.il} label={province.il}>
                {province.ilceler.map((name) => <option key={name} value={`${province.il} / ${name}`}>{name} — {province.il}</option>)}
              </optgroup>
            ))}
            {districts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {requireDistrict && !districtChosen ? (
        <p
          data-testid="location-district-required"
          className="m-0 text-xs leading-5 text-[#0f1f1d]/55"
        >
          Emlakta il ve ilçe birlikte gerekli. {singleIl ? `${singleIl} için bir ilçe seç.` : "İl seç, sonra ilçe seç; ya da ilçe listesinden doğrudan seç."}
        </p>
      ) : null}
      <button
        type="button"
        data-testid="location-save"
        disabled={!canSave}
        className="min-h-11 rounded-xl bg-[#0f766e] px-4 text-sm font-medium text-white transition hover:bg-[#115e59] disabled:cursor-not-allowed disabled:opacity-40"
        onClick={commit}
      >
        Kaydet
      </button>
    </div>
  );
}

/**
 * BÜTÇE YAZILIRKEN BİNLİK NOKTA (kurucu, 2026-11-30): "35000 değil 35.000
 * olarak çıksın." Yalnız rakam (ve zaten konmuş nokta ya da boşluk) yazılan
 * tutar yazılırken gruplanır; "50 bin", "TL" ya da kuruş virgülü içeren
 * metne dokunulmaz, kullanıcı ne yazdıysa o kalır.
 */
export function groupBudgetTyping(raw: string): string {
  if (!/^[\d.\s]*$/u.test(raw)) return raw;
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  return formatBudgetDigits(digits.replace(/^0+(?=\d)/, ""));
}

function MoneyRangeControl(props: {
  control: QuestionControlDef;
  onAnswer: (value: string) => void;
  draft: string;
  onDraftChange: (value: string) => void;
  suggestionId?: string;
}) {
  // Kurucu kararı (2026-08-23): tek bütçe alanı, tıklamadan açık gelir;
  // tek alternatif "Teklifleri görmek istiyorum".
  // Yarım kalan tutar ebeveyn taslağında durur (B3) — remount silmez.
  const amount = props.draft ?? "";
  const setAmount = props.onDraftChange;
  const basisLabel =
    props.control.budgetBasis === "monthly"
      ? "Aylık"
      : props.control.budgetBasis === "per_unit"
        ? "Adet başı"
        : props.control.budgetBasis === "service"
          ? "Hizmet"
          : props.control.budgetBasis === "daily"
            ? "Günlük"
            : props.control.budgetBasis === "total"
              ? "Toplam"
              : null;

  const hasAmount = /[1-9]/.test(amount);
  const answer = /(?:TL|₺|lira|TRY|USD|EUR|dolar|euro)/iu.test(amount) ? amount.trim() : `${amount.trim()} TL`;

  /*
    ETİKET PLACEHOLDER'A GÖMÜLÜ (kurucu, 2026-09-25). Soru başlığı zaten
    "Bütçeniz nedir?" diyor; üstüne bir de "Toplam bütçe (TL)" etiketi
    koymak aynı şeyi ikinci kez söylüyordu. Etiket kaybolmaz — ekran
    okuyucular için `sr-only` olarak durur.
  */
  const fieldLabel = basisLabel ? `${basisLabel} bütçe (TL)` : "Bütçe (TL)";
  const fieldPlaceholder = basisLabel
    ? `${basisLabel} bütçe, örn. 50.000 TL`
    : "Bütçe, örn. 50.000 TL";

  return (
    <div className="mt-3 space-y-3" data-testid="control-money-range-form">
      <div>
        <label className="sr-only" htmlFor="budget-amount">
          {fieldLabel}
        </label>
        <input
          id="budget-amount"
          aria-describedby={props.suggestionId}
          inputMode="text"
          autoComplete="off"
          className={signalInput}
          value={amount}
          onChange={(e) => setAmount(groupBudgetTyping(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && hasAmount) {
              props.onAnswer(answer);
            }
          }}
          onBlur={() => {
            /* YAZILAN TUTAR CEVAPTIR (kurucu QA, 2026-09-01). Kullanıcı
               tutarı yazıp Kaydet'e basmadan devam edince alan boş
               sayılıyor ve yayın kapısı "Bütçe" istemeye devam ediyordu
               (ölçüldü). Alandan çıkış yazılan değeri kanonik cevaba
               taşır; Kaydet klavye akışı için durur. */
            if (hasAmount) props.onAnswer(answer);
          }}
          placeholder={fieldPlaceholder}
        />
      </div>
      {/*
        TEK BİRİNCİL EYLEM. "Kaydet · veya · Teklifleri görmek istiyorum"
        üçlüsü iki eylemi eşit ağırlıkta gösteriyordu; atlama yolu kaybolmaz
        ama birincil butonun ALTINDA ikincil metin bağlantısı olur. Çağrılan
        kanonik değer (`open_to_offers`) aynı kaldı.
      */}
      <div className="grid gap-2">
        <button
          type="button"
          disabled={!hasAmount}
          className="min-h-11 rounded-xl bg-[#0f766e] px-4 text-sm font-medium text-white transition hover:bg-[#115e59] disabled:cursor-not-allowed disabled:opacity-40"
          onClick={() => {
            if (!hasAmount) return;
            props.onAnswer(answer);
          }}
        >
          Kaydet
        </button>
        {props.control.options
          .filter((opt) => opt.value === "open_to_offers")
          .map((opt) => (
            <button
              key={opt.value}
              type="button"
              data-testid={`question-escape-${opt.value}`}
              onClick={() => props.onAnswer(opt.value)}
              className="min-h-10 justify-self-start text-[13.5px] font-medium text-[#0f766e] underline underline-offset-4"
            >
              {opt.label}
            </button>
          ))}
      </div>
    </div>
  );
}

/**
 * ÖNERİ, SEÇİM GİBİ GÖRÜNEMEZ (KB-17 / D2 blokeri B2).
 *
 * İlk sürümde öneri, eşleşen seçeneği `OptionChip.selected` ile işaretliyordu.
 * O yol `aria-pressed="true"`, ✓ ikonu ve dolu zemin üretir — üçü de "bu cevap
 * KAYDEDİLDİ" der. Oysa hiçbir şey kaydedilmemiştir: ekran okuyucu kullanıcıya
 * olmayan bir onayı bildirir, gören kullanıcı da soruyu cevaplanmış sanıp
 * geçebilir. Öneri artık kendi rozetiyle, seçim dilinin DIŞINDA gösterilir;
 * seçili görünüm yalnız gerçek bir dokunuştan sonra oluşur.
 */
/**
 * MARKA — AÇ/KAPA ÇOKLU SEÇİM (kurucu, 2026-09-01).
 *
 * Kanonik katalog kategorideki TÜM markaları verir; kalabalık görüntü
 * aç/kapa bir listeyle çözülür. Solda kutucuk, birden fazla işaretlenebilir;
 * "Kaydet" işaretlenenleri tek kanonik cevaba virgülle birleştirir.
 * Seçenek üretmez, sıralamaz — kontrol kaydı ne verdiyse onu gösterir.
 */
/** Bu sayıya kadar marka açılır liste olmadan, doğrudan kutucuk olarak görünür. */
const BRAND_DIRECT_LIMIT = 12;

function BrandMultiControl(props: {
  control: QuestionControlDef;
  onAnswer: (value: string) => void;
}) {
  const brands = props.control.options;
  /*
    AZ MARKA DOĞRUDAN GÖRÜNÜR (kurucu, 2026-12-03: "doğrudan kutucuk olarak
    görünsün"). Ürünün kendi marka listesi kısadır (rehber en çok 12 marka
    verir); onu açılır listenin arkasına saklamak bir dokunuş daha istiyor ve
    soruyu boş gösteriyordu. 12 markaya kadar liste açık ve düğmesiz gelir;
    daha kalabalık listede (otomotiv) aç/kapa düğmesi durur.
  */
  const direct = brands.length > 0 && brands.length <= BRAND_DIRECT_LIMIT;
  const [open, setOpen] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [customOpen, setCustomOpen] = useState(false);
  const [customDraft, setCustomDraft] = useState("");
  const toggle = (v: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(v)) next.delete(v);
      else next.add(v);
      return next;
    });
  return (
    <div className="mt-3 space-y-3" data-testid="control-brand-multi" data-brand-direct={direct ? "true" : "false"}>
      {direct ? (
        /*
          KISA LİSTE: YUVARLAK KUTUCUKLAR (onaylanan tasarım, 2026-12-03).
          Her marka bir kutucuktur, birden fazlası seçilebilir; seçilen tik
          alır. "Başka marka" aynı sırada kesik çizgili kutucuk olarak durur.
        */
        <div data-testid="brand-multi-list" className="flex flex-wrap gap-2">
          {brands.map((opt) => {
            const on = checked.has(opt.value);
            return (
              <label
                key={opt.value}
                data-brand-on={on ? "true" : "false"}
                className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-[15px] transition focus-within:ring-2 focus-within:ring-[#0f766e]/40 ${
                  on
                    ? "border-[#0f766e] bg-[#e8f3f0] pl-3 font-medium text-[#0f1f1d]"
                    : "border-[#0f1f1d]/15 bg-white text-[#0f1f1d] hover:border-[#0f766e]/50"
                }`}
              >
                <input type="checkbox" checked={on} onChange={() => toggle(opt.value)} className="sr-only" />
                {on ? <Check className="h-4 w-4 shrink-0 text-[#0f766e]" strokeWidth={2.5} aria-hidden /> : null}
                <span>{opt.label}</span>
              </label>
            );
          })}
          {props.control.allowCustom ? (
            <button
              type="button"
              data-testid="brand-multi-custom"
              aria-expanded={customOpen}
              onClick={() => setCustomOpen((v) => !v)}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-dashed border-[#0f766e]/45 bg-white px-4 text-[15px] font-medium text-[#0f766e] transition hover:bg-[#f0fdfa]"
            >
              <Plus className="h-4 w-4" aria-hidden />
              {props.control.customLabel ?? "Başka marka"}
            </button>
          ) : null}
        </div>
      ) : (
        <>
          <button
            type="button"
            data-testid="brand-multi-toggle"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="flex min-h-11 w-full items-center justify-between rounded-xl border border-[#0f1f1d]/12 bg-white px-4 text-sm font-medium text-[#0f1f1d]/80 transition hover:border-[#0f766e]/30"
          >
            <span>
              {checked.size > 0
                ? `${checked.size} marka seçildi`
                : `Markaları göster (${brands.length})`}
            </span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
              aria-hidden
            />
          </button>
          {open ? (
            <div data-testid="brand-multi-list" className="max-h-64 overflow-y-auto rounded-xl border border-[#0f1f1d]/10 bg-white p-2">
              <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
                {brands.map((opt) => {
                  const on = checked.has(opt.value);
                  return (
                    <label
                      key={opt.value}
                      className={`flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-[13px] transition ${
                        on
                          ? "bg-[#0f766e]/10 text-[#0f5f59]"
                          : "text-[#0f1f1d]/75 hover:bg-[#0f1f1d]/[0.04]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => toggle(opt.value)}
                        className="h-4 w-4 flex-none accent-[#0f766e]"
                      />
                      <span className="truncate">{opt.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          ) : null}
        </>
      )}
      {/*
        TEK ANA DÜĞME, ALTINDA İKİ ÇIKIŞ (onaylanan tasarım, 2026-12-03).
        "Kaydet · veya · Henüz bilmiyorum · Fark etmez · Şimdilik geç · Başka
        marka" tek satırda altı şey gösteriyordu. Ana eylem tam genişlikte
        "Kaydet"tir; çıkışlar (kontrol kaydının yumuşak seçenekleri) onun
        altında yazı düğmesi olarak durur. Çağrılan kanonik değerler aynı.
      */}
      <div className="grid gap-1">
        <button
          type="button"
          data-testid="brand-multi-save"
          disabled={checked.size === 0}
          onClick={() => {
            if (checked.size === 0) return;
            props.onAnswer(
              brands
                .filter((o) => checked.has(o.value))
                .map((o) => o.value)
                .join(", "),
            );
          }}
          className="min-h-[50px] w-full rounded-[14px] bg-[#0f1f1d] px-4 text-[16px] font-semibold text-white transition hover:bg-[#1c2b29] disabled:cursor-not-allowed disabled:bg-[#0f1f1d]/25"
        >
          {checked.size > 1 ? `${checked.size} markayı kaydet` : "Kaydet"}
        </button>
        <div data-testid="brand-multi-exits" className="flex flex-wrap items-center justify-center">
          {props.control.softOptions
            .filter((o) => o.soft)
            .map((opt) => (
              <button
                key={opt.value}
                type="button"
                data-testid={`question-escape-${opt.value}`}
                onClick={() => props.onAnswer(opt.value)}
                className="min-h-11 flex-1 whitespace-nowrap px-3 text-[15px] font-medium text-[#0f766e] transition hover:text-[#115e59]"
              >
                {opt.label}
              </button>
            ))}
          {!direct && props.control.allowCustom ? (
            <button
              type="button"
              data-testid="brand-multi-custom"
              aria-expanded={customOpen}
              onClick={() => setCustomOpen((v) => !v)}
              className="min-h-11 flex-1 whitespace-nowrap px-3 text-[15px] font-medium text-[#0f766e] transition hover:text-[#115e59]"
            >
              {props.control.customLabel ?? "Başka marka"}
            </button>
          ) : null}
        </div>
      </div>
      {customOpen ? (
        <div className="flex gap-2">
          <input
            value={customDraft}
            onChange={(e) => setCustomDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && customDraft.trim()) {
                props.onAnswer(customDraft.trim());
              }
            }}
            placeholder="Marka adı yaz"
            className="min-h-11 flex-1 rounded-xl border border-[#0f1f1d]/12 px-3.5 text-sm outline-none focus:border-[#0f766e]/50"
          />
          <button
            type="button"
            disabled={!customDraft.trim()}
            onClick={() => props.onAnswer(customDraft.trim())}
            className="min-h-11 rounded-xl bg-[#0f766e] px-4 text-sm font-medium text-white disabled:opacity-40"
          >
            Ekle
          </button>
        </div>
      ) : null}
    </div>
  );
}

function useTypewriterPlaceholder(words: readonly string[], active: boolean): string {
  const [state, setState] = useState({ wordIdx: 0, charIdx: 0, deleting: false });
  const [caretOn, setCaretOn] = useState(true);
  const wordsKey = words.join("\0");

  /*
    KELİME LİSTESİ DEĞİŞİNCE BAŞA DÖN — EFFECT İÇİNDE DEĞİL (2026-12-12).
    Sıfırlama eskiden bir effect'te yapılıyordu; lint bunu hata sayıyor
    ("setState synchronously within an effect") ve o tek hata Doğrulama
    işinde Lint adımını kırdığı için batarya adımı hiç koşmuyordu. Aynı
    sıfırlama artık render sırasında, görülen anahtar değiştiğinde yapılır.
  */
  const [seenWordsKey, setSeenWordsKey] = useState(wordsKey);
  if (seenWordsKey !== wordsKey) {
    setSeenWordsKey(wordsKey);
    setState({ wordIdx: 0, charIdx: 0, deleting: false });
  }

  useEffect(() => {
    if (!active || words.length === 0 || typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const blink = window.setInterval(() => setCaretOn((v) => !v), 520);
    return () => window.clearInterval(blink);
  }, [active, words.length]);

  useEffect(() => {
    if (!active || words.length === 0 || typeof window === "undefined") return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    const currentWord = words[state.wordIdx % words.length] ?? "";
    let delay: number;
    if (!state.deleting && state.charIdx === currentWord.length) {
      delay = 1400;
    } else if (state.deleting && state.charIdx === 0) {
      delay = 460;
    } else if (state.deleting) {
      delay = 28 + ((state.charIdx * 13) % 18);
    } else {
      const prevChar = currentWord[state.charIdx - 1] ?? "";
      const spacePause = prevChar === " " ? 55 : 0;
      delay = 55 + ((state.charIdx * 29 + state.wordIdx * 17) % 58) + spacePause;
    }

    const timer = window.setTimeout(() => {
      setState((prev) => {
        const word = words[prev.wordIdx % words.length] ?? "";
        if (!prev.deleting) {
          if (prev.charIdx < word.length) {
            return { ...prev, charIdx: prev.charIdx + 1 };
          }
          return { ...prev, deleting: true };
        }
        if (prev.charIdx > 0) {
          return { ...prev, charIdx: prev.charIdx - 1 };
        }
        return { wordIdx: (prev.wordIdx + 1) % words.length, charIdx: 0, deleting: false };
      });
    }, delay);

    return () => window.clearTimeout(timer);
  }, [active, wordsKey, state.wordIdx, state.charIdx, state.deleting, words.length]);

  if (!active || words.length === 0) return "";
  const currentWord = words[state.wordIdx % words.length] ?? "";
  const isTyping = state.charIdx > 0 && state.charIdx < currentWord.length;
  const cursor = isTyping || caretOn ? "|" : " ";
  return `${currentWord.slice(0, state.charIdx)}${cursor}`;
}

function ChoiceControl(props: {
  control: QuestionControlDef;
  fieldKey: string;
  draft: string;
  onDraftChange: (v: string) => void;
  onAnswer: (value: string) => void;
  baseId: string;
  suggestedValue?: string;
  suggestedLabel?: string;
}) {
  const [customOpen, setCustomOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [inputFocused, setInputFocused] = useState(false);
  /* UZUN LİSTE KAPAĞI (kurucu, 2026-09-01): katalogdan gelen 30+ model
     çipi ekranı boğuyordu; ilk 8 görünür, kalanı "Tümünü göster (N)". */
  const [allOptionsOpen, setAllOptionsOpen] = useState(false);
  const allPrimary = props.control.options;
  const primary =
    allOptionsOpen || allPrimary.length <= 10
      ? allPrimary
      : allPrimary.slice(0, 8);
  const soft = props.control.softOptions;
  // Kullanıcıya ETİKET gösterilir; slug ("vehicle") asla ekrana çıkmaz.
  const suggestionLabel = (props.suggestedLabel ?? "").trim();
  // Seçenek düğmeleri öneri açıklamasına bağlanır (erişilebilirlik).
  const suggestionId = `${props.baseId}-suggestion`;
  const describedBy = suggestionLabel ? suggestionId : undefined;

  const today = new Date().toISOString().slice(0, 10);

  /**
   * "KENDİN YAZ" SATIRI HER ZAMAN LİSTENİN ALTINDADIR (kurucu, 2026-09-25).
   *
   * Serbest cevap yolu kapanmaz: kontrol serbest değere izin veriyorsa ya da
   * hiç seçenek yoksa, liste bir yazma satırıyla biter.
   */
  const freeTextOpen =
    customOpen ||
    (props.control.controlType === "text_fallback" && primary.length === 0) ||
    (props.control.controlType === "searchable_entity" &&
      primary.length === 0 &&
      !soft.some((s) => s.opensCustom));
  const showFreeTextRow =
    freeTextOpen ||
    (props.control.allowCustom &&
      props.control.controlType !== "money_range" &&
      props.control.controlType !== "location_picker" &&
      !primary.some((o) => o.opensCustom));

  const typewriterWords = primary
    .filter((o) => !o.opensCustom && !o.soft)
    .slice(0, 4)
    .map((o) => o.label);
  const typewriterActive =
    showFreeTextRow &&
    typewriterWords.length > 0 &&
    !props.draft.trim() &&
    !inputFocused;
  const typewriterText = useTypewriterPlaceholder(typewriterWords, typewriterActive);

  const commitFreeText = () => {
    const v = props.draft.trim();
    if (!v) return;
    const withUnit =
      props.control.unit &&
      props.control.controlType === "number_presets" &&
      /^\d/.test(v) &&
      !v.includes(props.control.unit)
        ? `${v} ${props.control.unit}`
        : v;
    props.onAnswer(withUnit);
    setCustomOpen(false);
  };

  /**
   * KISA LİSTE KUTU, UZUN LİSTE SATIR (kurucu, 2026-12-12). Eşik, aşağıdaki
   * "Tümünü göster" kapağıyla AYNI sayıdır: 10 seçeneğe kadar hepsi kutu
   * olarak görünür; daha uzunu eski liste satırlarında ve kapağıyla kalır.
   */
  const pillLayout = allPrimary.length <= 10;

  /* Dokunuş TEK yerde çözülür; iki yerleşim de aynı işleyiciyi çağırır. */
  const pickPrimary = (opt: (typeof allPrimary)[number]) => {
    if (opt.opensCustom || opt.value === "__custom__") {
      setCustomOpen(true);
      setDateOpen(false);
      return;
    }
    if (opt.value === "__date__") {
      setDateOpen(true);
      setCustomOpen(false);
      return;
    }
    props.onAnswer(opt.value);
  };
  const pickSoft = (opt: (typeof soft)[number]) => {
    if (opt.opensCustom) {
      setCustomOpen(true);
      return;
    }
    props.onAnswer(opt.value);
  };

  /**
   * "KENDİN YAZ" SATIRI TEK YERDE KURULUR. Kurucu (2026-12-12): "isterse
   * elle de yazabilsin." Satırın NE ZAMAN görüneceği değişmedi
   * (`showFreeTextRow`, kanonik `allowCustom`); yalnız iki yerleşimde aynı
   * alan çizilsin diye buraya alındı. Kutu yerleşiminde kendi beyaz
   * satırında, kutuların hemen altında durur.
   */
  const freeTextRow = (rowClassName: string) => (
    <div className={rowClassName} data-testid="choice-free-text">
      <label htmlFor={`${props.baseId}-custom`} className="sr-only">
        {props.control.customLabel ?? "Özel değer"}
      </label>
      <input
        id={`${props.baseId}-custom`}
        value={props.draft}
        onFocus={() => setInputFocused(true)}
        onBlur={() => setInputFocused(false)}
        onChange={(e) => props.onDraftChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commitFreeText();
          }
        }}
        placeholder={
          typewriterActive && typewriterText
            ? typewriterText
            : props.control.placeholder ??
              props.control.customLabel ??
              "Kendin yaz"
        }
        inputMode={
          props.control.controlType === "number_presets" ||
          props.control.unit === "adet"
            ? "numeric"
            : "text"
        }
        className="min-w-0 flex-1 bg-transparent text-[16px] text-[#0f1f1d] outline-none placeholder:text-[#a0afac]"
      />
      <button
        type="button"
        aria-label="Kaydet"
        disabled={!props.draft.trim()}
        onClick={commitFreeText}
        className="grid h-[38px] w-[38px] flex-none place-items-center rounded-full bg-[#0f766e] text-white transition disabled:opacity-30"
      >
        <ArrowUp className="h-[19px] w-[19px]" aria-hidden />
      </button>
    </div>
  );

  return (
    <div className="mt-3 space-y-3" data-testid={`control-${props.control.controlType}`}>
      <SuggestionBadge
        id={suggestionId}
        fieldKey={props.fieldKey}
        value={props.suggestedValue}
        label={suggestionLabel}
      />
      {pillLayout && (primary.length > 0 || soft.length > 0 || showFreeTextRow) ? (
        <div className="grid grid-cols-1 gap-2.5" data-testid="choice-pills">
          {primary.length > 0 || soft.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {primary.map((opt) => (
                <OptionPill
                  key={opt.value}
                  label={opt.label}
                  describedBy={describedBy}
                  onClick={() => pickPrimary(opt)}
                />
              ))}
              {soft.map((opt) => (
                <OptionPill
                  key={`soft-${opt.value}`}
                  label={opt.label}
                  soft
                  onClick={() => pickSoft(opt)}
                />
              ))}
            </div>
          ) : null}
          {showFreeTextRow
            ? freeTextRow(
                "flex items-center gap-2 rounded-[18px] bg-white py-2 pl-[18px] pr-2 shadow-[0_0_0_1px_rgba(11,25,23,0.07)]",
              )
            : null}
        </div>
      ) : primary.length > 0 || soft.length > 0 || showFreeTextRow ? (
        <div className="overflow-hidden rounded-[22px] bg-white shadow-[0_0_0_1px_rgba(11,25,23,0.07)]">
          {primary.map((opt, index) => (
            <OptionRow
              key={opt.value}
              label={opt.label}
              first={index === 0}
              describedBy={describedBy}
              onClick={() => pickPrimary(opt)}
            />
          ))}
          {soft.map((opt) => (
            <OptionRow
              key={`soft-${opt.value}`}
              label={opt.label}
              soft
              first={false}
              onClick={() => pickSoft(opt)}
            />
          ))}
          {showFreeTextRow
            ? freeTextRow(
                "flex items-center gap-2 border-t border-[#0b1917]/[0.08] py-2.5 pl-[18px] pr-2.5",
              )
            : null}
          {allPrimary.length > 10 ? (
            <button
              type="button"
              data-testid="choice-show-all"
              onClick={() => setAllOptionsOpen((v) => !v)}
              className="flex min-h-12 w-full items-center border-t border-[#0b1917]/[0.08] px-[18px] text-sm font-medium text-[#0f766e]"
            >
              {allOptionsOpen ? "Daha az göster" : `Tümünü göster (${allPrimary.length})`}
            </button>
          ) : null}
        </div>
      ) : null}

      {dateOpen ? (
        <div>
          <label className={signalLabel} htmlFor={`${props.baseId}-date`}>
            Tarih
          </label>
          <input
            id={`${props.baseId}-date`}
            type="date"
            min={today}
            className={signalInput}
            onChange={(e) => {
              const v = e.target.value;
              if (!v) return;
              if (v < today) return;
              props.onAnswer(v);
            }}
          />
        </div>
      ) : null}

    </div>
  );
}

export function FocusedQuestionsPanel({
  questions,
  draftByKey,
  onDraftChange,
  onAnswer,
  onSkip,
  healthNotice = false,
  collapsed = false,
  onExpand,
  remainingCriticalCount,
  phase,
  phaseHeading,
  activeFieldKey,
  onActiveFieldChange,
  requiredFieldKeys,
  neighborhoodDistrict,
  statedNeighborhoods,
}: Props) {
  const baseId = useId();
  const questionKey = questions.map((q) => q.fieldKey).join("|");
  const [activeBySet, setActiveBySet] = useState({ key: "", index: 0 });
  /**
   * Aktif soru DIŞARIDAN gelebilir (talep kartındaki satıra dokunuş). Dışarısı
   * bir alan söylemediyse panel kendi ilerleyişini sürdürür — iki kaynak
   * birbirini ezmez, dışarıdaki her zaman önceliklidir.
   */
  const controlledIndex = activeFieldKey
    ? questions.findIndex((q) => q.fieldKey === activeFieldKey)
    : -1;
  const activeIndex =
    controlledIndex >= 0
      ? controlledIndex
      : activeBySet.key === questionKey
        ? activeBySet.index
        : 0;

  if (questions.length === 0) return null;

  if (collapsed) {
    const answeredHint =
      typeof remainingCriticalCount === "number" && remainingCriticalCount === 0
        ? "Bilgiler tamam"
        : null;
    return (
      <section className="mt-3 rounded-2xl bg-white px-3.5 py-2.5 shadow-[0_0_0_1px_rgba(11,25,23,0.07)]">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm text-teal-950/70">
            {answeredHint ??
              (typeof remainingCriticalCount === "number" &&
              remainingCriticalCount > 0
                ? `${remainingCriticalCount} kritik soru kaldı`
                : "Bilgileri gözden geçirebilirsiniz")}
          </p>
          {onExpand ? (
            <button
              type="button"
              className="min-h-10 text-xs font-medium text-[#0f766e]"
              onClick={onExpand}
            >
              Bilgileri düzenle
            </button>
          ) : null}
        </div>
      </section>
    );
  }

  const safeIndex = Math.min(Math.max(activeIndex, 0), questions.length - 1);
  const active = questions[safeIndex]!;
  const control = active.control;
  const askedProvince =
    control?.controlType === "location_picker"
      ? knownProvinceOfLocationDraft(draftByKey[active.fieldKey] ?? "", control.requireDistrict === true)
      : null;

  function commit(value: string) {
    if (value === "skip" || value === "skip_optional") {
      onSkip(active.fieldKey);
      onActiveFieldChange?.(null);
      return;
    }
    onAnswer(active.fieldKey, value);
    onActiveFieldChange?.(null);
    // Advance to next unanswered in this group
    if (controlledIndex < 0 && safeIndex < questions.length - 1) {
      setActiveBySet({ key: questionKey, index: safeIndex + 1 });
    }
  }

  /**
   * BİR ANDA TEK SORU. Sekme şeridi kaldırıldı: gruptaki diğer sorulara
   * geçiş talep kartındaki satırlardan yapılır. Ekranda aynı anda tek bir
   * soru durur (kurucu, 2026-09-25).
   */
  return (
    <section
      aria-labelledby={`${baseId}-heading`}
      data-testid="composer-questions"
      className="mt-2 grid gap-3.5"
    >
      {/*
        ÜST SATIR KALKTI (kurucu, 2026-09-25 tanıtım videosu). "TEKLİF İÇİN
        İKİ BİLGİ YETERLİ · YAYINA 1 SORU" ekranda tek soru dururken ikinci
        bir konuşmaydı; kalan zorunlu alan zaten talep kartında amber "şimdi
        soruluyor" satırı olarak görünüyor. Başlığın KAYNAĞI değişmedi: hâlâ
        zamanlayıcının `phaseHeading` değeri, artık yalnız erişilebilir
        başlık olarak taşınıyor — panel kendi cümlesini yazmaz.
      */}
      <h2 id={`${baseId}-heading`} className="sr-only">
        {phaseHeading ?? "Son birkaç detay"}
        {typeof remainingCriticalCount === "number" &&
        remainingCriticalCount > 0
          ? ` · yayına ${remainingCriticalCount} soru`
          : ""}
      </h2>

      {healthNotice ? (
        /* Sarı kutu yerine sessiz bir not (onaylanan tasarım, 2026-12-03): uyarı durur, soruyla yarışmaz. */
        <p
          role="note"
          data-testid="composer-health-note"
          className="m-0 flex items-start gap-2 text-[12.5px] leading-5 text-[#0f1f1d]/65"
        >
          <Info className="mt-0.5 h-[15px] w-[15px] shrink-0" aria-hidden />
          Sağlık taleplerinde kişisel sağlık bilgisi paylaşmayın.
        </p>
      ) : null}

      <div
        data-question-phase={phase ?? "detail"}
        data-testid={`composer-question-${active.fieldKey}`}
        data-field-key={active.fieldKey}
        data-control-type={control?.controlType ?? "text_fallback"}
        /*
          SORU KENDİ YUMUŞAK PANELİNDE DURUR (kurucu, 2026-12-12; yatırım
          filmindeki "Maira soruyor" bloğu). Yalnız zemin: başlık, rozet ve
          kontroller aynıdır. "Maira" ve durumu zaten sayfanın üstündeki
          `MairaStatusLine`'da yazar; panel ikinci kez yazmaz.
        */
        className="min-w-0 rounded-[24px] bg-[#e6f4f0] p-[18px] sm:p-6"
      >
        {/*
          İSTEĞE BAĞLI SORU KENDİNİ SÖYLER. Kullanıcı bu soruyu cevaplamadan
          da yayınlayabilir; rozet olmadan soru bir engel gibi görünüyordu.
        */}
        {requiredFieldKeys && !requiredFieldKeys.includes(active.fieldKey) ? (
          <span
            data-testid="composer-question-optional"
            className="mb-2 inline-flex items-center rounded-full bg-white px-2.5 py-1 font-mono text-[10.5px] font-medium uppercase tracking-[0.1em] text-[#0f766e]"
          >
            Zorunlu değil
          </span>
        ) : null}
        <h3
          className="m-0 text-[26px] font-semibold leading-[1.12] tracking-[-0.035em] text-[#0f1f1d] sm:text-[30px] lg:text-[32px]"
          data-testid="composer-question-prompt"
        >
          {askedProvince
            ? /sun\?\s*$/u.test(active.humanPrompt)
              ? `${askedProvince} içinde hangi ilçeye bakıyorsun?`
              : `${askedProvince} içinde hangi ilçede arıyorsunuz?`
            : active.humanPrompt}
        </h3>
        {active.helper ? (
          <p className="mt-1.5 text-[15px] leading-6 text-[#0f1f1d]/50">
            {active.helper}
          </p>
        ) : null}

        {/*
          KONTROL BİLEŞENLERİ SORU BAŞINA YENİDEN KURULUR (D2 blokeri B4).
          `key` olmadan React aynı ağaç konumundaki aynı bileşeni yeniden
          kullanır: bir soruda açılan "özel değer" / tarih paneli ya da yarım
          kalan konum seçimi bir SONRAKİ soruya taşınır ve kullanıcı yanlış
          alana cevap verebilir. `key={active.fieldKey}` her soru değişiminde
          tam remount yaptırır ve iç state'i sıfırlar.
        */}
        {control?.controlType === "purchase_quantity" ? (
          <PurchaseQuantityControl key={`${active.fieldKey}-${active.initialValue ?? ""}`} value={draftByKey[active.fieldKey] ?? active.initialValue ?? ""} options={control.options} onAnswer={commit} />
        ) : control?.controlType === "neighborhood_picker" ? (
          <NeighborhoodPickerControl
            key={`${active.fieldKey}-${neighborhoodDistrict?.il ?? ""}-${neighborhoodDistrict?.ilce ?? ""}`}
            control={control}
            district={neighborhoodDistrict ?? null}
            stated={statedNeighborhoods ?? []}
            onAnswer={commit}
            draft={draftByKey[active.fieldKey] ?? ""}
            onDraftChange={(v) => onDraftChange(active.fieldKey, v)}
          />
        ) : control?.controlType === "location_picker" ? (
          <>
            <SuggestionBadge
              id={`${baseId}-suggestion`}
              fieldKey={active.fieldKey}
              value={active.suggestedValue}
              label={active.suggestedLabel}
            />
            <LocationPickerControl
              key={active.fieldKey}
              control={control}
              isRealEstate={active.categoryId === "real-estate"}
              onAnswer={commit}
              draft={draftByKey[active.fieldKey] ?? ""}
              onDraftChange={(v) => onDraftChange(active.fieldKey, v)}
              suggestionId={
                active.suggestedLabel ? `${baseId}-suggestion` : undefined
              }
            />
          </>
        ) : control?.controlType === "money_range" ? (
          <>
            <SuggestionBadge
              id={`${baseId}-suggestion`}
              fieldKey={active.fieldKey}
              value={active.suggestedValue}
              label={active.suggestedLabel}
            />
            <MoneyRangeControl
              key={active.fieldKey}
              control={control}
              onAnswer={commit}
              draft={draftByKey[active.fieldKey] ?? ""}
              onDraftChange={(v) => onDraftChange(active.fieldKey, v)}
              suggestionId={
                active.suggestedLabel ? `${baseId}-suggestion` : undefined
              }
            />
          </>
        ) : active.fieldKey === "brand" && control && control.options.length > 0 ? (
          <>
            <SuggestionBadge
              id={`${baseId}-suggestion`}
              fieldKey={active.fieldKey}
              value={active.suggestedValue}
              label={active.suggestedLabel}
            />
            <BrandMultiControl
              key={active.fieldKey}
              control={control}
              onAnswer={commit}
            />
          </>
        ) : control ? (
          <ChoiceControl
            key={active.fieldKey}
            control={control}
            fieldKey={active.fieldKey}
            draft={draftByKey[active.fieldKey] ?? ""}
            onDraftChange={(v) => onDraftChange(active.fieldKey, v)}
            onAnswer={commit}
            baseId={baseId}
            suggestedValue={active.suggestedValue}
            suggestedLabel={active.suggestedLabel}
          />
        ) : (
          <ChoiceControl
            key={active.fieldKey}
            control={{
              controlType: "text_fallback",
              options: [],
              softOptions: (active.escapeChoices ?? []).map((e) => ({
                label: e.label,
                value: e.value,
                soft: true,
              })),
              allowCustom: true,
              commitOnSelect: false,
              placeholder: active.placeholder,
            }}
            fieldKey={active.fieldKey}
            draft={draftByKey[active.fieldKey] ?? ""}
            onDraftChange={(v) => onDraftChange(active.fieldKey, v)}
            onAnswer={commit}
            baseId={baseId}
            suggestedValue={active.suggestedValue}
            suggestedLabel={active.suggestedLabel}
          />
        )}
      </div>
    </section>
  );
}
