"use client";

import { useCompanyCanWrite, CompanyReadOnlyNotice } from "@/components/panel/CompanyWriteScope";

import { buildOutgoingOffersPath } from "@/lib/offer/outgoing-offer-inbox";
import { OfferQuotaNotice } from "./OfferPacks";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, FilePenLine, Send, X } from "lucide-react";

import { OFFER_DRAFT_STORAGE_KEY } from "@/components/panel/AiAssistantPanel";
import {
  LetterSendButton,
  waitForLetterSend,
} from "@/components/panel/LetterSendButton";
import { OfferDraftAiButton } from "@/components/panel/OfferDraftAiButton";
import { OfferPhotoPicker, type PendingOfferPhoto } from "@/components/panel/OfferPhotoPicker";
import { OfferMediaThumbStrip } from "@/components/panel/OfferMediaThumbStrip";
import { OfferPricePreview } from "@/components/panel/OfferPricePreview";
import { OfferCostFields, OfferChargeFields, initialCostFields, parseCostFields } from "@/components/panel/OfferCostFields";
import { OfferCostSummary } from "@/components/panel/OfferCostSummary";
import { formatOfferMoney } from "@/lib/offer/budget-offer-compare";
import type { OfferCost } from "@/lib/offer/offer-cost";
import { formatTrNumber } from "@/lib/format/tr-number";
import {
  OFFER_ATTRIBUTION_TOUCH_PARAM,
  readAttributionTouchFromSearchParams,
} from "@/lib/offer/offer-attribution";
import { scoreOfferCompleteness } from "@/lib/offer/offer-completeness";
import { formatOfferValidity, offerValidityDay, parseOfferValidity } from "@/lib/offer/validity";
import { isOfferDraftAssistantLive } from "@/lib/offer/offer-draft-assistant";
import type { EntitlementDTO } from "@/lib/membership/serialize";
import { formatQuotaRemaining } from "@/lib/membership/serialize";

type ExistingOfferValues = {
  id: string;
  description: string;
  amount: number;
  cost?: OfferCost | null;
  currency?: string;
  deliveryDays: number | null;
  validUntil: string | null;
  updatedAt: string;
  title?: string | null;
  media?: { id: string }[];
};

type OfferFormProps = {
  requestId: string;
  requestUpdatedAt: string;
  requestExpiresAt: string | null;
  entitlements: EntitlementDTO;
  categorySlug?: string;
  requestTitle?: string;
  budgetMin?: number | null;
  currency?: string;
  existingOffer?: ExistingOfferValues | null;
  /** Server-passed signed touch; falls back to ?acq= in the URL. */
  attributionTouch?: string | null;
};

type StoredDraft = {
  requestId: string;
  requestUpdatedAt?: string;
  description: string;
  amount: number;
  deliveryDays: number;
  title?: string;
};

const fieldClass =
  "h-[46px] lg:h-12 min-w-0 w-full rounded-xl border border-[#cfded9] bg-white px-3 text-base sm:text-[15px] text-[#0f1f1d] outline-none transition placeholder:text-[#0f1f1d]/60 focus:border-teal-700/35 focus:bg-white focus:ring-2 focus:ring-teal-700/12";

const areaClass =
  "min-h-[118px] w-full resize-y rounded-xl border border-[#cfded9] bg-white px-3 py-3 text-base sm:text-[15px] leading-6 text-[#0f1f1d] outline-none transition placeholder:text-[#0f1f1d]/60 focus:border-teal-700/35 focus:bg-white focus:ring-2 focus:ring-teal-700/12";

const labelClass = "mb-1.5 block text-[13.5px] text-[#4b6863] lg:text-sm";
const eyebrowClass = "text-sm font-medium text-[#29564e]";
const helperClass = "text-[13px] leading-5 text-[#4b6863]";

function readPendingDraft(requestId: string): StoredDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(OFFER_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredDraft;
    return parsed.requestId === requestId ? parsed : null;
  } catch {
    return null;
  }
}

function getPlaceholders(categorySlug?: string, budgetMin?: number | null, requestTitle = "") {
  const budgetHint =
    budgetMin && budgetMin > 0
      ? `Örn. ${formatTrNumber(budgetMin)}`
      : "Örn. 15.000";

  if (categorySlug === "printing") {
    return {
      amount: budgetHint,
      delivery: "Örn. 7",
      deliveryLabel: "Teslim (gün)",
      title: /kraft çanta/i.test(requestTitle)
        ? "Örn. Tek renk baskılı kraft çanta"
        : "Örn. Tek renk baskılı kraft kutu",
      description: "Malzeme, baskı, numune onayı ve teslim koşullarını belirtin.",
    };
  }

  if (categorySlug === "real-estate") {
    return {
      amount: budgetHint,
      delivery: "Örn. 3",
      deliveryLabel: "Yanıt süresi (gün)",
      title: "Örn. Deniz manzaralı 2+1 kiralık daire",
      description: "Kira, depozito, gösterim ve dahil olanlar…",
    };
  }

  return {
    amount: budgetHint,
    delivery: "Örn. 7",
    deliveryLabel: "Teslim (gün)",
    title: "Ürün veya hizmet ve teklifin öne çıkan özelliği",
    description: "Kapsam, garanti ve teslim koşullarınızı kısaca belirtin.",
  };
}

function resolveInitialOfferFields(
  requestId: string,
  existingOffer: ExistingOfferValues | null,
  applyDraftFromQuery: boolean,
  requestUpdatedAt: string,
) {
  if (existingOffer) {
    return {
      title: existingOffer.title?.trim() || "",
      description: existingOffer.description,
      amount: existingOffer.amount.toLocaleString("tr-TR"),
      deliveryDays: existingOffer.deliveryDays
        ? String(existingOffer.deliveryDays)
        : "",
      draftApplied: false,
    };
  }

  if (applyDraftFromQuery) {
    const draft = readPendingDraft(requestId);
    if (draft && draft.requestUpdatedAt === requestUpdatedAt) {
      return {
        title: draft.title?.trim() || "",
        description: draft.description,
        amount: draft.amount.toLocaleString("tr-TR"),
        deliveryDays: draft.deliveryDays ? String(draft.deliveryDays) : "",
        draftApplied: true,
      };
    }
  }

  return {
    title: "",
    description: "",
    amount: "",
    deliveryDays: "",
    draftApplied: false,
  };
}

async function uploadOfferPhotos(
  offerId: string,
  photos: PendingOfferPhoto[],
  setPhotos: (photos: PendingOfferPhoto[]) => void,
) {
  let current = photos;
  for (const photo of photos) {
    if (photo.status === "uploaded") continue;
    current = current.map((item) =>
      item.localId === photo.localId
        ? { ...item, status: "uploading", error: undefined }
        : item,
    );
    setPhotos(current);

    const body = new FormData();
    body.append("file", photo.file, photo.file.name);
    const response = await fetch(`/api/offers/${offerId}/media`, {
      method: "POST",
      body,
    });
    const result = (await response.json()) as { message?: string };
    if (!response.ok) {
      current = current.map((item) =>
        item.localId === photo.localId
          ? {
              ...item,
              status: "error",
              error: result.message || "Yüklenemedi",
            }
          : item,
      );
      setPhotos(current);
      throw new Error(
        `${photo.name}: ${result.message || "Fotoğraf yüklenemedi."}`,
      );
    }

    current = current.map((item) =>
      item.localId === photo.localId ? { ...item, status: "uploaded" } : item,
    );
    setPhotos(current);
  }

  const finalize = await fetch(`/api/offers/${offerId}/media/finalize`, {
    method: "POST",
  });
  if (!finalize.ok) {
    const result = (await finalize.json()) as { message?: string };
    throw new Error(result.message || "Fotoğraflar kilitlenemedi.");
  }
}

export function OfferForm({
  requestId,
  requestUpdatedAt,
  requestExpiresAt,
  entitlements,
  categorySlug,
  requestTitle,
  budgetMin,
  currency = "TRY",
  existingOffer = null,
  attributionTouch: attributionTouchProp = null,
}: OfferFormProps) {
  const canWrite = useCompanyCanWrite();
  const router = useRouter();
  const searchParams = useSearchParams();
  const applyDraftFromQuery =
    isOfferDraftAssistantLive() && searchParams.get("taslak") === "1";
  const attributionTouch =
    attributionTouchProp ??
    readAttributionTouchFromSearchParams(searchParams);
  const isRevise = Boolean(existingOffer);
  const initialFields = useMemo(
    () =>
      resolveInitialOfferFields(requestId, existingOffer, applyDraftFromQuery, requestUpdatedAt),
    [applyDraftFromQuery, existingOffer, requestId, requestUpdatedAt],
  );

  const [conditionsOpen, setConditionsOpen] = useState(isRevise || initialFields.draftApplied);
  const [step, setStep] = useState<"edit" | "preview">("edit");
  const [title, setTitle] = useState(initialFields.title);
  const [description, setDescription] = useState(initialFields.description);
  const [amount, setAmount] = useState(initialFields.amount);
  const [costFields, setCostFields] = useState(initialCostFields);
  const parsedCost = parseCostFields(costFields, amount, currency);
  const cost = existingOffer ? existingOffer.cost : parsedCost.cost;
  const parsedAmount = existingOffer?.amount ?? (cost ? cost.amountCents / 100 : NaN);
  const [deliveryDays, setDeliveryDays] = useState(initialFields.deliveryDays);
  const [validUntil, setValidUntil] = useState(() =>
    existingOffer?.validUntil ? offerValidityDay(existingOffer.validUntil) : "",
  );
  const [today] = useState(() => offerValidityDay(new Date()));
  const lastDay = requestExpiresAt ? offerValidityDay(requestExpiresAt) : undefined;
  const [expectedRequestUpdatedAt] = useState(requestUpdatedAt);
  const [expectedOfferUpdatedAt] = useState(existingOffer?.updatedAt);
  const [staleDraft] = useState(() => !isRevise && applyDraftFromQuery && !initialFields.draftApplied);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [draftApplied] = useState(initialFields.draftApplied);
  const [photos, setPhotos] = useState<PendingOfferPhoto[]>([]);
  const [createdOfferId, setCreatedOfferId] = useState<string | null>(null);
  const [previewPhotoIndex, setPreviewPhotoIndex] = useState<number | null>(
    null,
  );

  const placeholders = useMemo(
    () => getPlaceholders(categorySlug, budgetMin, requestTitle),
    [categorySlug, budgetMin, requestTitle],
  );
  const remainingLabel = formatQuotaRemaining(entitlements.quota);
  const priceFields = {
    fields: costFields,
    onChange: setCostFields,
    currency,
    disabled: Boolean(createdOfferId),
    fieldClass,
    labelClass,
  };
  const canSubmit =
    isRevise ||
    entitlements.quota.isUnlimited ||
    (!quotaExceeded && entitlements.quota.remaining !== null && entitlements.quota.remaining > 0);

  useEffect(() => {
    if (isRevise) return;

    if (!applyDraftFromQuery) {
      const stale = readPendingDraft(requestId);
      if (stale) sessionStorage.removeItem(OFFER_DRAFT_STORAGE_KEY);
      return;
    }

    const draft = readPendingDraft(requestId);
    if (!draft) return;

    sessionStorage.removeItem(OFFER_DRAFT_STORAGE_KEY);
    router.replace(
      attributionTouch
        ? `/panel/talepler/${requestId}/teklif?${OFFER_ATTRIBUTION_TOUCH_PARAM}=${encodeURIComponent(attributionTouch)}`
        : `/panel/talepler/${requestId}/teklif`,
      { scroll: false },
    );
  }, [applyDraftFromQuery, attributionTouch, isRevise, requestId, router]);

  function validateFields(): string | null {
    if (expectedRequestUpdatedAt !== requestUpdatedAt || expectedOfferUpdatedAt !== existingOffer?.updatedAt) {
      return "Teklif veya talep değişti. Sayfayı yenileyip güncel koşulları inceleyin.";
    }
    if (parseOfferValidity(validUntil) === undefined) {
      return "Geçerlilik için bugünü veya ileri bir tarihi seçin.";
    }
    if (lastDay && validUntil > lastDay) {
      return "Teklifin geçerlilik tarihi talebin kapanışını geçemez.";
    }
    if (!isRevise) {
      if (parsedCost.error) return parsedCost.error;
      if (deliveryDays) {
        const days = Number(deliveryDays);
        if (!Number.isInteger(days) || days <= 0 || days > 2_147_483_647) {
          return "Yanıt / teslim süresi geçerli bir gün olmalı.";
        }
      }
    }
    if (description.trim().length < 10) {
      return "Teklif açıklaması en az 10 karakter olmalı.";
    }
    return null;
  }

  function handlePreview(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    const form = event.currentTarget;
    const validationError = validateFields();
    if (validationError || !form.checkValidity()) {
      setFieldError(validationError ?? "Girdiğiniz bilgileri kontrol edin.");
      // The required description and optional date collapse on small screens.
      // Reveal them before the browser tries to focus an invalid control.
      setConditionsOpen(true);
      requestAnimationFrame(() => {
        if (form.reportValidity()) {
          form.querySelector('[role="alert"]')?.scrollIntoView({ block: "center" });
        }
      });
      return;
    }
    setError(null);
    setFieldError(null);
    setStep("preview");
    requestAnimationFrame(() => document.getElementById("offer-preview-heading")?.focus());
  }

  async function handleConfirmSend() {
    if (isSubmitting) return;

    const validationError = validateFields();
    if (validationError) {
      setError(validationError);
      setStep("edit");
      return;
    }

    setError(null);
    setQuotaExceeded(false);
    setIsSubmitting(true);
    const startedAt = Date.now();
    let submittedOfferId = createdOfferId;
    const trimmedTitle = title.trim();

    try {
      if (isRevise && existingOffer) {
        const payload = {
          description,
          title: trimmedTitle || undefined,
          expectedRequestUpdatedAt,
          expectedOfferUpdatedAt,
          validUntil: validUntil || null,
        };
        const response = await fetch(`/api/offers/${existingOffer.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const result = (await response.json()) as {
          message?: string;
          code?: string;
          redirectTo?: string;
        };
        if (!response.ok) {
          throw new Error(result.message || "Teklif güncellenemedi.");
        }
        sessionStorage.removeItem(OFFER_DRAFT_STORAGE_KEY);
        await waitForLetterSend(startedAt);
        router.push(buildOutgoingOffersPath({ filter: "all", teklif: existingOffer.id, guncellendi: "1" }));
        router.refresh();
        return;
      }

      let offerId = submittedOfferId;
      if (!offerId) {
        const response = await fetch("/api/offers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            requestId,
            expectedRequestUpdatedAt,
            validUntil: validUntil || null,
            description,
            amount: parsedAmount,
            cost: cost?.terms,
            deliveryDays: deliveryDays ? Number(deliveryDays) : null,
            title: trimmedTitle || undefined,
            deferMediaFinalize: photos.length > 0,
            attributionTouch: attributionTouch ?? undefined,
          }),
        });
        const result = (await response.json()) as {
          message?: string;
          code?: string;
          redirectTo?: string;
          offer?: { id: string };
        };
        if (!response.ok) {
          if (result.code === "OFFER_QUOTA_EXCEEDED") {
            setQuotaExceeded(true);
          }
          throw new Error(result.message || "Teklif gönderilemedi.");
        }
        offerId = result.offer?.id ?? null;
        if (!offerId) {
          throw new Error("Teklif oluşturuldu ancak kimlik alınamadı.");
        }
        setCreatedOfferId(offerId);
        submittedOfferId = offerId;
      }

      if (offerId && (photos.length > 0 || createdOfferId)) {
        if (photos.length > 0) {
          await uploadOfferPhotos(offerId, photos, setPhotos);
        } else {
          const finalize = await fetch(`/api/offers/${offerId}/media/finalize`, {
            method: "POST",
          });
          if (!finalize.ok) {
            const result = (await finalize.json()) as { message?: string };
            throw new Error(result.message || "Fotoğraflar kilitlenemedi.");
          }
        }
      }

      sessionStorage.removeItem(OFFER_DRAFT_STORAGE_KEY);
      await waitForLetterSend(startedAt);
      router.push(buildOutgoingOffersPath({ filter: "all", teklif: offerId, gonderildi: "1" }));
      router.refresh();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : isRevise
            ? "Teklif güncellenirken bir hata oluştu."
            : submittedOfferId
              ? "Teklif kaydedildi; fotoğraf yüklemesi tamamlanamadı. Tekrar deneyin."
              : "Teklif gönderilirken bir hata oluştu.",
      );
      setIsSubmitting(false);
      setStep("edit");
    }
  }

  const deliveryNum = deliveryDays ? Number(deliveryDays) : null;
  const completeness = scoreOfferCompleteness(
    {
      amount: Number.isFinite(parsedAmount) ? parsedAmount : null,
      deliveryDays:
        deliveryNum != null && Number.isFinite(deliveryNum) && deliveryNum > 0
          ? deliveryNum
          : null,
      description,
      title: title.trim() || null,
      validUntil: validUntil || null,
    },
  );

  const strengthenLabels = [
    ...completeness.missing,
    ...(photos.length === 0 && !isRevise ? ["Fotoğraf"] : []),
  ];

  if (!canWrite) return <CompanyReadOnlyNotice />;

  if (step === "preview") {
    const selectedExpiry = parseOfferValidity(validUntil);
    const effectiveExpiry = selectedExpiry && (!requestExpiresAt || selectedExpiry < new Date(requestExpiresAt))
      ? selectedExpiry : requestExpiresAt;
    return (
      <div className="mx-auto max-w-2xl space-y-5 [overflow-wrap:anywhere]">
        <h2 id="offer-preview-heading" tabIndex={-1} className="scroll-mt-28 text-2xl font-normal tracking-tight outline-none">
          Teklifiniz şöyle görünecek
        </h2>

        <article className="overflow-hidden rounded-[18px] border border-teal-900/[0.08] bg-[#fbfcfc]">
          {title.trim() ? (
            <div className="border-b border-teal-900/[0.06] px-5 py-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#0f1f1d]/40">
                Başlık
              </p>
              <p className="mt-1 text-[17px] font-semibold tracking-tight text-[#0f1f1d]">
                {title.trim()}
              </p>
            </div>
          ) : null}

          <div className="grid gap-4 border-b border-teal-900/[0.06] px-5 py-4 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#0f1f1d]/40">
                Tutar
              </p>
              <p className="mt-1 text-[22px] font-semibold tracking-tight text-[#0f1f1d]">
                {Number.isFinite(parsedAmount) && parsedAmount > 0
                  ? formatOfferMoney(parsedAmount, existingOffer?.currency ?? currency)
                  : "—"}
              </p>
              <OfferCostSummary cost={cost} />
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#0f1f1d]/40">
                {placeholders.deliveryLabel}
              </p>
              <p className="mt-1 text-[17px] font-semibold text-[#0f1f1d]">
                {deliveryDays ? `${deliveryDays} gün` : "Belirtilmedi"}
              </p>
              <p className={`mt-3 ${labelClass}`}>Teklifin son geçerlilik zamanı</p>
              <p className="font-semibold">{formatOfferValidity(effectiveExpiry)}</p>
            </div>
          </div>

          <div className="px-5 py-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#0f1f1d]/40">
              Açıklama
            </p>
            <p className="mt-2 whitespace-pre-line text-[15px] leading-7 text-[#0f1f1d]/78">
              {description}
            </p>
          </div>

          {!isRevise && photos.length > 0 ? (
            <div className="border-t border-teal-900/[0.06] px-5 py-4">
              <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#0f1f1d]/40">
                Ürün fotoğrafları
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {photos.map((photo, index) => (
                  <button
                    key={photo.localId}
                    type="button"
                    onClick={() => setPreviewPhotoIndex(index)}
                    className="h-16 w-16 overflow-hidden rounded-[12px] bg-[#eef2f1] ring-1 ring-teal-900/10"
                    aria-label={`${photo.name} önizle`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.previewUrl}
                      alt=""
                      className="h-full w-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          <div className="border-t border-teal-900/[0.06] px-5 py-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#0f1f1d]/40">
              Teklif kalitesi
            </p>
            <p className="mt-1 text-sm font-semibold text-[#0f1f1d]">
              %{completeness.score} · {completeness.label}
            </p>
            {strengthenLabels.length > 0 ? (
              <p className="mt-1 text-xs text-[#0f1f1d]/50">
                Eksik: {strengthenLabels.join(", ")}
              </p>
            ) : (
              <p className="mt-1 text-xs text-teal-800/80">
                Temel alanlar dolu — karşılaştırmada güçlüsünüz.
              </p>
            )}
          </div>
        </article>

        {previewPhotoIndex != null && photos[previewPhotoIndex] ? (
          <div
            className="fixed inset-0 z-[80] flex items-center justify-center bg-[#0f1f1d]/72 p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Fotoğraf önizleme"
            onClick={() => setPreviewPhotoIndex(null)}
          >
            <div
              className="relative max-h-[min(88vh,720px)] w-full max-w-3xl overflow-hidden rounded-[18px] bg-[#111716]"
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => setPreviewPhotoIndex(null)}
                className="absolute right-3 top-3 z-10 rounded-full border border-white/15 bg-black/40 p-2 text-white"
                aria-label="Önizlemeyi kapat"
              >
                <X className="h-4 w-4" />
              </button>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={photos[previewPhotoIndex].previewUrl}
                alt={photos[previewPhotoIndex].name}
                className="max-h-[min(88vh,720px)] w-full object-contain"
              />
            </div>
          </div>
        ) : null}

        {error && (
          <div className="rounded-[14px] bg-[#fff1ee] px-3.5 py-2.5 text-sm text-[#8b352b]">
            {error}
          </div>
        )}

        {!canSubmit && <OfferQuotaNotice />}

        <div className="flex flex-col gap-2.5">
          <LetterSendButton
            type="button"
            sending={isSubmitting}
            disabled={!canSubmit}
            onClick={() => void handleConfirmSend()}
            statusLabel={
              isRevise
                ? "Teklif güncelleniyor…"
                : createdOfferId && photos.length > 0
                  ? "Fotoğraflar yükleniyor…"
                  : "Teklif gönderiliyor…"
            }
            withCloud={false}
          >
            <span className="flex min-w-0 items-center gap-3">
              <Send className="h-4 w-4 shrink-0" />
              <span className="text-base font-semibold">
                {isRevise
                  ? "Notu güncelle ve geçerliliği kaydet"
                  : createdOfferId
                    ? "Fotoğrafları tamamla"
                    : "Teklifi gönder"}
              </span>
            </span>
          </LetterSendButton>

          <button
            type="button"
            onClick={() => {
              setStep("edit");
              requestAnimationFrame(() => document.getElementById("offer-title")?.focus());
            }}
            disabled={isSubmitting}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-[14px] px-4 py-2.5 text-sm font-medium text-teal-900/60 transition hover:bg-teal-50 hover:text-teal-950"
          >
            <ArrowLeft className="h-4 w-4" />
            Düzenle
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={handlePreview}
      onChange={() => setFieldError(null)}
      className="min-w-0 space-y-4"
    >
      {staleDraft && (
        <p role="status" className={helperClass}>
          Talep değişmiş olabileceği için eski taslak aktarılmadı. Güncel koşulları kontrol edin.
        </p>
      )}
      {(isRevise || draftApplied || createdOfferId) && (
        <p className="rounded-[14px] bg-teal-50/80 px-3.5 py-2.5 text-sm text-teal-950/80">
          {isRevise
            ? "Teklif tutarı gönderimden sonra değiştirilemez. Açıklama ve geçerlilik tarihini güncelleyebilirsiniz. Değişiklik yaptığınızda açık karşı teklifler iptal edilir."
            : createdOfferId
              ? "Teklif kaydedildi. Fotoğraf yüklemesini tamamlayın. Tutar artık değişmez."
              : "Taslak uygulandı. İstediğiniz alanları düzenleyin."}
        </p>
      )}

      <div className="grid min-w-0 gap-3 lg:grid-cols-2 lg:items-start lg:gap-11">
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-5">
          <OfferPricePreview
            title={requestTitle}
            currency={existingOffer?.currency ?? currency}
            amount={parsedAmount}
            cost={cost}
            days={deliveryNum}
            responseTime={categorySlug === "real-estate"}
            unitWithoutQuantity={costFields.basis === "UNIT" && !costFields.quantity.trim()}
          />

          <section className="order-2 min-w-0">
            <button
              type="button"
              aria-expanded={conditionsOpen}
              aria-controls="offer-conditions"
              aria-describedby="offer-conditions-hint"
              onClick={() => setConditionsOpen(!conditionsOpen)}
              className="flex min-h-11 w-full items-center gap-2 text-left text-sm font-medium text-[#006b5d] lg:hidden"
            >
              <FilePenLine aria-hidden className="size-[17px] shrink-0" />
              Açıklama ve teslim koşulları
              <span aria-hidden className="text-[#006b5d]">{description.trim().length >= 10 ? "✓" : "*"}</span>
              <ChevronDown aria-hidden className={`ml-auto size-[17px] shrink-0 transition-transform ${conditionsOpen ? "rotate-180" : ""}`} />
            </button>
            <span className="sr-only" id="offer-conditions-hint">En az 10 karakterlik bir açıklama gereklidir.</span>
            <div id="offer-conditions" className={`min-w-0 space-y-4 pt-1 lg:block ${conditionsOpen ? "block" : "hidden"}`}>
              <label className="block">
                <span className={labelClass}>Kısa açıklama *</span>
                <textarea
                  required
                  minLength={10}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder={placeholders.description}
                  rows={3}
                  className={areaClass}
                />
              </label>
              {!isRevise && <OfferChargeFields {...priceFields} />}
              <label className="block">
                <span className={labelClass}>Teklifin son geçerlilik tarihi (isteğe bağlı)</span>
                <input
                  type="date"
                  name="validUntil"
                  min={today}
                  max={lastDay}
                  value={validUntil}
                  onChange={(event) => setValidUntil(event.target.value)}
                  disabled={Boolean(createdOfferId)}
                  className={fieldClass}
                />
                <span className={`mt-1.5 block ${helperClass}`}>
                  Teklif seçtiğiniz günün sonunda veya talep daha erken kapanırsa kapanışta sona erer.
                  Tarihi boş bırakırsanız talep kapanana kadar geçerlidir.
                  {requestExpiresAt && ` Kapanış zamanı ${formatOfferValidity(requestExpiresAt)}.`}
                </span>
              </label>
            </div>
          </section>
          <div className="order-4 min-w-0 space-y-4 empty:hidden">
            {!isRevise ? (
              <OfferDraftAiButton
                requestId={requestId}
                enabled={entitlements.features.ai_offer_assistant === true}
                hasText={description.trim().length > 0}
                onDraft={(draft) => {
                  setFieldError(null);
                  setConditionsOpen(true);
                  setDescription(draft);
                }}
              />
            ) : null}
          </div>
        </div>
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-5">
          <section className="order-1 min-w-0 space-y-3 lg:space-y-5">
            <label className="block">
              <span className={labelClass}>Teklif başlığı</span>
              <input
                id="offer-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder={placeholders.title}
                maxLength={120}
                className={fieldClass}
              />
            </label>
            {isRevise ? (
              <div className="rounded-2xl border border-[#d9e6e2] bg-white p-4">
                <OfferCostSummary cost={cost} />
                <p className={`mt-2 ${helperClass}`}>
                  Teslim süresi gönderimden sonra değiştirilemez.
                </p>
              </div>
            ) : (
              <OfferCostFields
                {...priceFields}
                amount={amount}
                onAmountChange={setAmount}
                placeholder={placeholders.amount}
                cost={parsedCost.cost}
              >
                <label className="block min-w-0">
                  <span className={labelClass}>{categorySlug === "real-estate" ? "Yanıt süresi" : "Teslim süresi"}</span>
                  <span className="relative block">
                    <input
                      inputMode="numeric"
                      disabled={Boolean(createdOfferId)}
                      value={deliveryDays}
                      onChange={(event) => setDeliveryDays(event.target.value)}
                      placeholder={placeholders.delivery}
                      className={fieldClass + " pr-12"}
                    />
                    <span aria-hidden className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-[#4b6863]">gün</span>
                  </span>
                </label>
              </OfferCostFields>
            )}
          </section>
          <section className="order-3 min-w-0 space-y-3">
            {fieldError && (
              <div role="alert" className="rounded-[14px] bg-[#fff1ee] px-3.5 py-2.5 text-sm text-[#8b352b]">
                {fieldError}
              </div>
            )}
            {!canSubmit && <OfferQuotaNotice />}
            <button
              type="submit"
              disabled={!canSubmit}
              className="flex min-h-[50px] w-full items-center justify-center gap-3 rounded-full bg-[#006b5d] text-base font-medium text-white transition hover:bg-[#04554b] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Teklifi önizle
              <ArrowRight aria-hidden className="size-[18px]" />
            </button>
            <div className={`space-y-1 ${helperClass}`}>
              <p>
                {isRevise
                  ? "Güncelleme kotadan düşmez."
                  : entitlements.quota.isUnlimited
                    ? "Profesyonel üyeliğinizle sınırsız teklif verebilirsiniz."
                    : `${entitlements.planLabel} · Kalan teklif hakkı ${remainingLabel}`}
              </p>
              {!isRevise && <p>İletişim bilgileri teklif aşamasında paylaşılmaz.</p>}
            </div>
          </section>
          <div className="order-5 min-w-0 space-y-5">
            {isRevise && existingOffer?.media && existingOffer.media.length > 0 ? (
              <section className="space-y-3">
                <p className={eyebrowClass}>Görseller</p>
                <p className={helperClass}>
                  Fotoğraflar gönderimden sonra değiştirilemez.
                </p>
                <OfferMediaThumbStrip
                  offerId={existingOffer.id}
                  mediaIds={existingOffer.media.map((item) => item.id)}
                />
              </section>
            ) : null}

            {!isRevise ? (
              <OfferPhotoPicker
                photos={photos}
                onChange={setPhotos}
                disabled={isSubmitting}
              />
            ) : null}

            <section className="rounded-[12px] border border-teal-900/[0.07] bg-[#f6f9f8]/90 px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className={eyebrowClass}>Teklif kalitesi</span>
                <span className="text-[13px] font-semibold tabular-nums text-teal-900">
                  %{completeness.score}
                </span>
              </div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-teal-900/10">
                <div
                  className="h-full rounded-full bg-[#0f766e] transition-all"
                  style={{ width: `${completeness.score}%` }}
                />
              </div>
              <p className={`mt-2 ${helperClass}`}>
                {strengthenLabels.length > 0
                  ? `Güçlendirmek için: ${strengthenLabels.join(" · ")}`
                  : "Temel alanlar dolu."}
              </p>
              <p className="sr-only">
                {completeness.missing.length > 0
                  ? `Eksik: ${completeness.missing.join(", ")}`
                  : "Eksik alan yok"}
              </p>
            </section>
          </div>
        </div>
      </div>
    </form>
  );
}
