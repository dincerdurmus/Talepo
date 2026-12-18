"use client";

import { RequestSteps } from "@/components/request/talep/RequestSteps";
import ac from "@/components/request/talep/ChatReview.module.css";
import { guidedComposerEnabled } from "@/lib/printing/enabled";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  matchesPrintingHandoff,
  printCommonFields,
  readPrintingHandoff,
  type ChatDraft,
  type PrintingHandoff,
} from "@/lib/printing/handoff";
import { planGeneralHandoff, readSelectedCategory } from "@/lib/printing/general-handoff";
import { previewDescription, uniqueFacts } from "@/lib/panel/request-preview-facts";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  Clock3,
  Plus,
  Send,
  TrendingUp,
  Zap,
} from "lucide-react";

import { describeContactInfo, stripContactInfo } from "@/lib/membership/contact-filter";
import {
  CONTACT_IN_REQUEST_NOTICE,
  MANUAL_TITLE_KEEP_LABEL,
  MANUAL_TITLE_NOTICE,
  MANUAL_TITLE_USE_SUGGESTED_LABEL,
  OPTIONAL_DETAILS_NOTE,
  PUBLISH_WITHOUT_ANSWERS_NOTE,
  CONTACT_REMOVE_ACTION_LABEL,
  contactChoiceTelemetry,
  type ContactChoice,
} from "@/lib/request/contact-notice";
import {
  TalepoAiPanel,
  type ClarificationOption,
} from "@/components/request/TalepoAiPanel";
import { CategoryConfirmationCard } from "@/components/request/v2/CategoryConfirmationCard";
import { CategoryGuidanceCard } from "@/components/request/v2/CategoryGuidanceCard";
import { FocusedQuestionsPanel } from "@/components/request/v2/FocusedQuestionsPanel";
import { shouldConfirmYearCondition } from "@/components/request/YearConditionConfirmation";
import { isImplausibleFutureModelYear } from "@/components/request/FutureModelYearConfirmation";
import { CategorySheet } from "@/components/request/talep/CategorySheet";
import { TileFollowUpStep } from "@/components/request/talep/TileFollowUpStep";
import { SubjectStep } from "@/components/request/talep/SubjectStep";
import {
  MairaStatusLine,
  ReadingSentence,
  readingDurationMs,
  type MairaStatus,
} from "@/components/request/talep/MairaVoice";
import { JourneySteps } from "@/components/request/talep/JourneySteps";
import { ComposeHeader } from "@/components/request/talep/ComposeHeader";
import { RequestGeoCover } from "@/components/visuals/RequestGeoCover";
import { PostPublishConnect } from "@/components/request/talep/PostPublishConnect";
import { RequestCardPanel } from "@/components/request/talep/RequestCardPanel";
import { RequestMediaPicker } from "@/components/request/RequestMediaPicker";
import { SoftExit } from "@/components/request/talep/SoftExit";
import { StepTrail } from "@/components/request/talep/StepTrail";
import { TalepStartPanel } from "@/components/request/talep/TalepStartPanel";
import {
  buildReadingHighlights,
  toReadingSegments,
} from "@/lib/request-composer/v2/reading-highlights";
import {
  buildRequestCardModel,
  titleSubjectFromFields,
  type RequestCardQuestion,
} from "@/lib/request-composer/v2/request-card-model";
import {
  TRAIL_CATEGORY_KEY,
  buildStepTrail,
  type StepTrailEntry,
} from "@/lib/request-composer/v2/step-trail-model";
import { BOOST_COMING_SOON_NOTE, publishOutcomeFrom } from "@/lib/request/publish-result-status";
import {
  CARD_IN_MS,
  EASE_SPRING,
  REVEAL_MS,
  prefersReducedMotion,
} from "@/lib/motion/talep-motion";
import {
  advanceBrowseWalk,
  createBrowseWalkState,
  listBrowseOptions,
  selectBrowseWalkAtColumn,
  type BrowseWalkState,
} from "@/lib/request-composer/ui-helpers";
import {
  advanceTileFollowUp,
  buildTileFollowUp,
} from "@/lib/request-composer/v2/tile-follow-up";
import { matchTypedCategory, readSubmittedText } from "@/lib/request-composer/v2/typed-category";
import type { BrowseNode } from "@/lib/knowledge/types";
import {
  formatBudgetNumbersInText,
  humanLabel,
  planAnswerApplication,
  projectCanonicalCommonAnswers,
  projectUserAnswers,
} from "@/lib/request-composer/v2/answer-apply-plan";
import { mergeAnswersIntoUnderstoodFacts } from "./ui-helpers";
import { useAiRouteReading } from "@/hooks/useAiRouteReading";
import { useProductGuide } from "@/hooks/useProductGuide";
import { useHybridRequestComposer } from "@/hooks/useHybridRequestComposer";
import { GuestPhotoLogin } from "@/components/request/GuestPhotoLogin";
import { forgetLoginPhoto, takeLoginPhoto } from "@/lib/request/login-photo";
import { usePendingRequestPhotos } from "@/hooks/usePendingRequestPhotos";
import { useRequestAssistant } from "@/hooks/useRequestAssistant";
import { originalBagDetails } from "@/lib/maira/advisor";
import { FormAdvisor } from "@/components/request/talep/Advisor";
import { useChatExtras } from "@/components/request/talep/useChatExtras";
import { RequestAssistantStatus } from "@/components/request/RequestAssistantStatus";
import type { FocusedQuestion } from "@/lib/request-composer/v2/focused-questions";
import { usePublicCategories } from "@/hooks/usePublicCategories";
import { useRequestBrain } from "@/hooks/useRequestBrain";
import {
  formatBudgetFromMedian,
  isBudgetMeaningfulForStrategy,
  isMarketRangeReliable,
} from "@/lib/request-brain/budget-actions";
import {
  toHumanQuestions,
} from "@/lib/request-brain/human-question-layer";
import { buildPublishDescriptions } from "@/lib/request/publish-descriptions";
import { normalizeUserNote } from "@/lib/request/user-note";
import {
  buildCategoryChoice,
  buildCategoryConfirmation,
  categoryConfirmationToGuidanceSelection,
  shouldAskCategoryUnprompted,
  type CategoryConfirmationAction,
} from "@/lib/request-composer/v2/category-confirmation";
import { displaySubcategoryLabel } from "@/lib/request-composer/display-subcategory";
import {
  buildPublishCategoryCheck,
  buildPublishMissingCategoryNotice,
  OUT_OF_CATEGORY_NOTICE,
  categoryUserChoiceAtPublish,
  resolvePublishCategorySlug,
  type PublishCategoryCheckModel,
  type PublishMissingCategoryNotice,
} from "@/lib/request-composer/v2/publish-category-check";
import {
  buildCategoryGuidance,
  categoryGuidanceToUserChoice,
  type CategoryGuidanceSelection,
} from "@/lib/request-composer/v2/category-guidance";
import { enrichUnderstoodFacts } from "@/lib/request-composer/v2/understood-facts";
import { understandingMatchesComposerText } from "@/lib/request-composer/v2/text-match";
import { assistantQuestionStage, catalogQuestionsManagedByApp } from "@/lib/request-composer/product-question-routing";
import { isRemoteLocationAnswer, remoteLocationAllowed } from "@/lib/request-composer/remote-location";
import {
  applyResumePublishAction,
  decideResumePublishAction,
} from "@/lib/request-composer/resume-publish";
import { computeRequestReadiness } from "@/lib/request-brain/request-readiness";
import type { QuestionCandidate } from "@/lib/request-brain/types";
import { optionalBoxTitle } from "@/lib/request-composer/v2/recommended-questions";
import {
  SIMILAR_OPEN_REQUEST_LINK_LABEL,
  similarOpenRequestNotice,
} from "@/lib/request/duplicate-request";
import {
  SEPARATE_REQUEST_KEEP_LABEL,
  SEPARATE_REQUEST_NOTICE,
  separateRequestContinueLabel,
  suggestSeparateRequests,
} from "@/lib/request/separate-requests";
import {
  composeProfessionalDescription,
  composeRequestTitle,
  resolveSuggestedRequestTitle,
  titleNamesWhatWasWritten,
} from "@/lib/ai/request-text-composer";
import {
  getExploreFilterDefs,
} from "@/lib/explore/category-filters";
import {
  neighborhoodsFieldValue,
  realEstateLocationError,
  realEstateLocationToCity,
  resolveRealEstateLocationFromSources,
  type RealEstateLocation,
} from "@/lib/geo/real-estate-location";
import { locationDraftForSelection } from "@/lib/request-composer/v2/location-draft";
import { parseNeighborhoods } from "@/lib/geo/neighborhoods";
import { parseRealEstateCity, singleDistrictOf, statedNeighborhoodCandidates } from "@/lib/geo/turkey-districts";
import {
  getVisibleCategoryFields,
  isFieldRequired,
  isPublishBlockingField,
  resolveCommonField,
  getCategoryById,
  resolveRequestCategory,
  withCategoryFieldDefaults,
} from "@/lib/request-category-engine";
import { aiRouteForPublish, decideCategoryWithAi } from "@/lib/request-composer/v2/ai-category-decision";
import { productAnswerLines } from "@/lib/request-composer/v2/product-answer-lines";
import { setLearnedRoutes } from "@/lib/request-understanding/learned-routes";
import { setGuideBrands } from "@/lib/request-understanding/guide-brands";
import {
  CATALOG_PREVIEW_CHIP_KEYS,
  toCatalogPreviewModel,
} from "@/lib/catalog/consumer";
import { buildDiscoveryProjectionFromState } from "@/lib/discovery";
import {
  UNRESOLVED_CATEGORY_SLUG,
  sanitizeRawInput,
} from "@/lib/request/raw-input";
import type { CategoryUserChoice } from "@/lib/request/understanding-snapshot";
import {
  buildPublishUnderstandingSnapshot,
  withUnderstandingSnapshot,
} from "@/lib/request/publish-understanding";
import {
  composeNaturalRequestText,
  filterRenderableCandidates,
  resolveHybridQuestions,
  resolveQuestionDraftPresentation,
  buildPublishAnswerFields,
  buildPublishFieldValues,
  buildUnderstoodFacts,
  understoodFactsToSummaryChips,
} from "@/lib/request-composer";
import {
  isSoftEscapeValue,
  scheduleComposerQuestions,
  resolveEditQuestion,
  scheduledToFocusedQuestion,
} from "@/lib/request-composer/v2/focused-questions";
import { requiresPurchaseQuantity, statedQuantityText } from "@/lib/request-composer/application-fields";
import { computeComposerPublishReadiness } from "@/lib/request-composer/v2/publish-readiness";
import { SUPPLY_REVIEW_NOTE, type SupplyAnswer } from "@/lib/request-composer/v2/supply-role";
import { SupplyRoleQuestion } from "@/components/request/SupplyRoleQuestion";
import { readRequestSubject, subjectStepHint } from "@/lib/request-composer/v2/request-subject";
import {
  ASSISTANT_PHASE_HEADING,
  PHASE_HEADINGS,
  PRODUCT_IDENTITY_KEY,
} from "@/lib/request-composer/v2/question-scheduler";
import {
  budgetDisplayLabel,
  filterReviewPreferences,
  filterReviewUncertainties,
  locationDisplayLabel,
} from "@/lib/request-composer/v2/review-display";
import { trackComposerEvent } from "@/lib/request-composer/v2/composer-analytics";
import {
  budgetDisplayFromUnderstanding,
  locationDisplayFromUnderstanding,
  resolveSchemaCategory,
  safeDraftAttributes,
  seedFieldValuesFromUnderstanding,
} from "@/lib/request-understanding/activation-bridge";
import { emptyRequestUnderstanding } from "@/lib/request-understanding/understand-request";
import { isUnsupportedRequestScope } from "@/lib/request-understanding/types";
import {
  REQUEST_DRAFT_KEY,
  draftAnswersFromFields,
  draftPreviewText,
  parseRequestDraft,
  shouldGuardLeave,
  type DraftCanonicalAnswer,
} from "@/lib/request-composer/request-draft";
import { useLeaveGuard } from "@/hooks/useLeaveGuard";
import { useQuestionEditor } from "@/hooks/useQuestionEditor";
import { applyEditToQuestionOptions, editorSkippedKeysFor } from "@/lib/request-composer/v2/question-edit-apply";
import { isFieldValueKind } from "@/lib/request-composer/types";
import { VerifyEmailButton } from "@/components/panel/profile/VerifyEmailButton";

import type { ChatSnapshot as RequestDraftSnapshot } from "@/lib/request-composer/chat-resume";

const pilotEnabled = guidedComposerEnabled();
const MairaChat = dynamic(() => import("@/components/request/talep/MairaChat").then((module) => module.MairaChat));

type CommonDraft = {
  title: string;
  quantity: string;
  city: string;
  delivery: string;
  budget: string;
};

const ESSENTIAL_COMMON_KEYS = new Set(["title", "city"]);

const EXAMPLE_CHIPS = [
  "İstanbul’da 55 inç Arçelik televizyon arıyorum.",
  "Heidelberg SM 74 için nemlendirme pompası lazım.",
  "Ankara Çankaya’da kiralık 3+1 daire arıyorum.",
] as const;

/** Rollback switch: false restores the legacy left-side requirement fields. */
const ENABLE_AI_ONLY_PUBLISH_REQUIREMENTS = true;

/** Üye olmadan doldurulan talebin giriş/kayıt boyunca saklandığı anahtar. */
const PENDING_DRAFT_KEY = "talepo:pending-request-draft:v1";
const PENDING_DRAFT_TTL_MS = 30 * 60 * 1000;
/** Rollback switch for the fixed-height desktop workspace experiment. */
const ENABLE_FIXED_DESKTOP_WORKSPACE = false;

function comparableMoney(value: string): string {
  return value.replace(/\D/g, "").replace(/^0+/, "");
}

/** Kurucu (2026-11-30): "Kullanım alanı" çipi kaldırıldı; gerekirse cümleye yazılır. */
const CARD_CHIP_EXCLUDED_KEYS = new Set(["usageArea"]);

// Only order the short preview. Never reorder the facts used to ask questions.
const START_HINT_ORDER = new Map([
  ["city", 0], ["district", 0], ["quantity", 1], ["bagPrint", 2], ["printType", 2],
]);

function startHintValue(key: string, value: string) {
  if (key === "city") return singleDistrictOf(value)?.ilce || value;
  if (key === "quantity") {
    return value.replace(/^([1-9]\d{3,8})(?=\s|$)/, (n) => Number(n).toLocaleString("tr-TR"));
  }
  return value;
}

export default function TalepOlusturPage() {
  return (
    <Suspense
      fallback={
        <main className="min-h-screen bg-[#f4f7f6] px-5 py-16 text-[#0f1f1d]">
          <div className="mx-auto max-w-3xl animate-pulse rounded-[1.35rem] border border-[#0f1f1d]/8 bg-white p-8">
            <div className="h-8 w-48 rounded bg-[#0f1f1d]/8" />
            <div className="mt-6 h-40 rounded-2xl bg-[#0f1f1d]/5" />
          </div>
        </main>
      }
    >
      <TalepOlusturForm />
    </Suspense>
  );
}

function TalepOlusturForm() {
  const categories = usePublicCategories();
  const params = useSearchParams();
  if (!categories) return <p className="p-8 text-center" role="status">Kategoriler yükleniyor. Bağlantı kurulunca devam edebilirsiniz.</p>;
  if (pilotEnabled) {
    return <ChatPilot key={params.toString()} categories={categories} initialText={params.get("query")?.trim()} initialCategory={params.get("category") ?? undefined} />;
  }
  return <AvailableCategoryForm categories={categories} />;
}

type AvailableCategories = import("@/lib/request-category-engine").RequestCategory[];

function ChatPilot({ categories, initialText, initialCategory }: {
  categories: AvailableCategories; initialText?: string; initialCategory?: string;
}) {
  // This component mounts after the client has loaded the active categories.
  // The same chat handles new requests, saved drafts and sign-in returns.
  const [entry] = useState(() => {
    try {
      const now = Date.now();
      const pending = parseRequestDraft(window.localStorage.getItem(PENDING_DRAFT_KEY), now, PENDING_DRAFT_TTL_MS);
      const saved = parseRequestDraft(window.localStorage.getItem(REQUEST_DRAFT_KEY), now);
      return { pending, saved };
    } catch {
      return { pending: null, saved: null };
    }
  });
  const [review, setReview] = useState<{
    draft: ChatDraft;
    answers: RequestDraftSnapshot["chatAnswers"];
  } | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  // A cover belongs to the request, not the currently visible step.
  const photos = usePendingRequestPhotos();
  const summaryButton = useRef<HTMLButtonElement>(null);
  const illustration = useRef("");
  const draftId = useCallback(() => illustration.current ||= crypto.randomUUID(), []);
  function returnToChat(step?: "basics") {
    setReview(null);
    window.scrollTo(0, 0);
    if (step === "basics") requestAnimationFrame(() => summaryButton.current?.click());
  }
  function consumeLogin(snapshot: RequestDraftSnapshot, restorePhoto: boolean) {
    try {
      const current = parseRequestDraft(window.localStorage.getItem(PENDING_DRAFT_KEY), Date.now(), PENDING_DRAFT_TTL_MS);
      if (current?.savedAt !== snapshot.savedAt || current.text !== snapshot.text) return false;
      window.localStorage.removeItem(PENDING_DRAFT_KEY);
      const photo = takeLoginPhoto(window.sessionStorage, restorePhoto ? snapshot.photoTicket : undefined);
      if (photo) photos.restore(photo);
      return Boolean(photo);
    } catch {
      return false;
    }
  }
  return (
    <>
      <main hidden={Boolean(review)} className="compose-page relative min-h-screen bg-white text-[#102c2a]">
        <ComposeHeader />
        {unavailable && <p role="alert" className="p-4 text-center">Bu kategori şu anda talep almıyor. Lütfen ihtiyacınızı gözden geçirin.</p>}
        <MairaChat
          photos={photos}
          summaryButton={summaryButton}
          getIllustrationDraftId={draftId}
          resetMedia={() => {
            illustration.current = "";
            photos.reset();
          }}
          initialText={initialText}
          initialCategory={initialCategory}
          activeIds={categories.map(item => item.id)}
          saved={!initialText && !initialCategory ? entry.saved : null}
          pending={entry.pending}
          consumeLogin={consumeLogin}
          onContinue={(draft, answers) => {
            const category = draft.job ? "printing" : draft.categoryId;
            if (category && !categories.some(item => item.id === category)) {
              setUnavailable(true);
              return;
            }
            setUnavailable(false);
            setReview({ draft, answers });
            window.scrollTo(0, 0);
          }}
        />
      </main>
      {review && (
        <AvailableCategoryForm categories={categories} handoff={review.draft} chatAnswers={review.answers} previewOnEntry
          chatPhotos={photos} chatIllustrationId={draftId} onReturn={returnToChat} />
      )}
    </>
  );
}

function AvailableCategoryForm({ categories, handoff, chatAnswers, previewOnEntry, chatPhotos, chatIllustrationId, onReturn }: {
  categories: AvailableCategories;
  handoff?: ChatDraft;
  chatAnswers?: RequestDraftSnapshot["chatAnswers"];
  previewOnEntry?: boolean;
  chatPhotos?: ReturnType<typeof usePendingRequestPhotos>;
  chatIllustrationId?: () => string;
  onReturn?: (step?: "basics") => void;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [printingHandoff, setPrintingHandoff] = useState(() =>
    readPrintingHandoff(handoff?.job ? handoff : undefined),
  );
  const [conversation] = useState(() => planGeneralHandoff(handoff));
  const [chatSelection, setChatSelection] = useState(conversation?.selection);
  const queryFromHome = handoff?.text.trim() || formatBudgetNumbersInText(
    searchParams.get("query")?.trim() ?? "",
  );
  const categoryFromHome = handoff
    ? handoff.job ? "printing" : conversation?.selection ?? ""
    : searchParams.get("category")?.trim() ?? "";
  const validCategoryFromHome = categories.some(
    (category) => category.id === categoryFromHome,
  )
    ? categoryFromHome
    : null;
  const [manualValues, setManualValues] = useState<Record<string, string>>(conversation?.manualValues ?? {});
  /* Kişinin kendi notu: kartın altında yazılır, yayında açıklamanın sonuna eklenir (user-note.ts). */
  const [userNote, setUserNote] = useState(() =>
    normalizeUserNote(handoff?.userNote || (handoff?.job || conversation ? "" : handoff?.details)),
  );
  const [commonDraft, setCommonDraft] = useState<CommonDraft>({
    title: "",
    quantity: "",
    city: conversation ? "" : [handoff?.city, handoff?.district].filter(Boolean).join(" / "),
    delivery: "",
    budget: handoff?.budget ?? "",
    ...(handoff?.job ? printCommonFields(handoff.job) : conversation?.common),
  });
  /** When true, user edited the title — stop overwriting from AI. */
  const [titleManuallyEdited, setTitleManuallyEdited] = useState(false);
  const [, setPublishedVersion] = useState<"manual" | "ai" | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishSuccess, setPublishSuccess] = useState<{
    title: string;
    requestId: string | null;
    viewHref: string;
  } | null>(null);
  /**
   * ÖRNEK GÖRSEL VE TALEP FOTOSU (kurucu, 2026-12-13). Görseller yayına kadar
   * tarayıcıda bekler; yayın başarılı olunca yüklenir. Yayın kapısı değildir.
   */
  const standalonePhotos = usePendingRequestPhotos();
  const requestPhotos = chatPhotos ?? standalonePhotos;
  const [guestPhotoDraft, setGuestPhotoDraft] = useState<RequestDraftSnapshot | null>(null);
  const [photoReview, setPhotoReview] = useState(false);
  async function continueGuestLogin(keep: boolean) {
    if (!guestPhotoDraft) return;
    const savedAt = Date.now();
    const photoTicket = keep ? await requestPhotos.keepForLogin(savedAt + PENDING_DRAFT_TTL_MS) : undefined;
    try {
      window.localStorage.setItem(PENDING_DRAFT_KEY, JSON.stringify({ ...guestPhotoDraft, savedAt, photoTicket }));
    } catch (error) {
      if (photoTicket) forgetLoginPhoto(window.sessionStorage);
      throw error;
    }
    router.push(`/giris?callbackUrl=${encodeURIComponent("/talep")}`);
  }
  const illustrationDraft = useRef("");
  function illustrationDraftId() {
    if (chatIllustrationId) return chatIllustrationId();
    if (!illustrationDraft.current) illustrationDraft.current = crypto.randomUUID();
    return illustrationDraft.current;
  }
  const [publishError, setPublishError] = useState<string | null>(null);
  /** Sunucu "e-posta doğrulanmadı" dediğinde yayın hatasının altında gönder düğmesi çıkar. */
  const [emailVerifyNeeded, setEmailVerifyNeeded] = useState(false);
  /**
   * "Bilgileri düzenle" akordeonunun kullanıcı tarafındaki durumu. Yayın
   * hatası akordeonu zorla açar; hata temizlendiğinde panel bu değere geri
   * döner, böylece kullanıcının açtığı düzenleme alanları kendiliğinden
   * kapanmaz (2026-08-26).
   */
  const [featureBoost, setFeatureBoost] = useState<
    "" | "FEATURE_24H" | "FEATURE_3D" | "FEATURE_7D"
  >("");
  const [urgencyPromptVersion, setUrgencyPromptVersion] = useState<
    "manual" | "ai" | null
  >(null);
  const [reviewFromChat, setReviewFromChat] = useState(false);
  const [publishAsUrgent, setPublishAsUrgent] = useState(false);
  /**
   * YAYIN ÖNCESİ KATEGORİ SORUSU (2026-11-28). Yayın penceresi açılırken bir
   * kez hesaplanır: bu talep seçili kökle gönderilirse sunucu onu incelemeye
   * alır mı? Alacaksa pencere kategoriyi sorar; almayacaksa `null` kalır ve
   * pencere eskisi gibi görünür. Karar burada üretilmez, kanonik modelden
   * okunur (`publish-category-check`).
   */
  const [publishCategoryCheck, setPublishCategoryCheck] =
    useState<PublishCategoryCheckModel | null>(null);
  /* Alan bulunamadıysa yayından önce ne olacağını söyleyen hatırlatma (soru değil). */
  const [publishMissingCategory, setPublishMissingCategory] =
    useState<PublishMissingCategoryNotice | null>(null);
  const [syncedQueryFromHome, setSyncedQueryFromHome] = useState(queryFromHome);
  const [syncedCategoryFromHome, setSyncedCategoryFromHome] =
    useState(categoryFromHome);
  const [realEstateDraft, setRealEstateDraft] = useState<RealEstateLocation>(conversation?.realEstate ?? {
    il: "",
    ilce: "",
    mahalleler: [],
  });
  const [realEstateTouched, setRealEstateTouched] = useState(Boolean(conversation?.realEstate));
  const [cityTouched, setCityTouched] = useState(Boolean(commonDraft.city));
  /** When true, user edited/cleared budget — stop falling back to AI extraction. */
  const [budgetTouched, setBudgetTouched] = useState(Boolean(handoff?.budget));
  const [aiCompanionOpen, setAiCompanionOpen] = useState(false);
  const [publishGuidanceAttempted, setPublishGuidanceAttempted] = useState(false);
  const [, setPublishButtonAttention] = useState(false);
  const [, setPublishReadyAnimation] = useState(false);
  // Soru kapalıyken de kullanıcı diğer detaylara tek dokunuşla erişebilir.
  const [optionalOpen, setOptionalOpen] = useState(false);
  // Sohbette ayrıntıları atlayıp özete geçen kişi kutuyu dilerse kendisi açar.
  const [optionalClosedByUser, setOptionalClosedByUser] = useState(Boolean(handoff));
  /**
   * OKUMA ANI IŞIK NABZI — DEKORATİF. Her vurgu açıldığında artan sayaç;
   * yalnız Maira'nın yüzüne gider, hiçbir kararı etkilemez.
   */
  const [readingPulse, setReadingPulse] = useState(0);
  /**
   * TELEFONDA KLAVYE AÇIK MI. Sabitlenen yayın butonu klavyenin üstünde
   * yazılan metni kapatmasın diye ölçülür. `visualViewport` yoksa karar
   * verilmez — buton görünür kalır, çünkü "ölçülmedi" ile "kapalı" aynı şey
   * değildir.
   */
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  useEffect(() => {
    const vv = typeof window === "undefined" ? null : window.visualViewport;
    if (!vv) return;
    const read = () => setKeyboardOpen(vv.height < window.innerHeight * 0.75);
    read();
    vv.addEventListener("resize", read);
    return () => vv.removeEventListener("resize", read);
  }, []);
  /*
    ÖĞRENİLEN KALIPLAR (kurucu, 2026-12-03). Admin onayladığı ürün adları kural
    motoruna yüklenir; aynı ad geçen talep yapay zekâya sorulmadan emin
    okunur. Liste gelmezse motor bugünkü gibi çalışır.
  */
  useEffect(() => {
    let alive = true;
    fetch("/api/learned-routes")
      .then((response) => (response.ok ? response.json() : null))
      .then((value: { routes?: Array<{ phrase: string; categoryId: string }> } | null) => {
        if (alive && Array.isArray(value?.routes)) setLearnedRoutes(value.routes);
      })
      .catch(() => {});
    /* Rehber markaları: kişi markayı kendi yazdığında tanınır (kurucu, 2026-12-03). Gelmezse yalnız katalog tanınır. */
    fetch("/api/guide-brands")
      .then((response) => (response.ok ? response.json() : null))
      .then((value: { brands?: Array<[string, string[]]> } | null) => {
        if (alive && Array.isArray(value?.brands)) setGuideBrands(value.brands.map(([name, roots]) => ({ name, roots })));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const [enrichmentFieldKey, setEnrichmentFieldKey] = useState<string | null>(
    null,
  );
  const [enrichmentDraft, setEnrichmentDraft] = useState("");
  /**
   * Category resolution:
   * - URL `?category=` is an initial soft hint only (seeds override, not locked).
   * - After need text changes meaningfully, or on Step 1 → Step 2 continue,
   *   soft hints clear so AI/detection wins from the current text.
   * - Manual pick in the Step 2 category select locks until the user picks the
   *   AI option again or clears filters (`categoryLockedByUser`).
   * - activeCategoryId = categoryOverride ?? detectedCategoryId
   */
  /*
    ANA SAYFADAN GELEN "emlak" DA BİR KUTUCUK SEÇİMİDİR (kurucu, 2026-12-01).
    Arama kutusuna yalnız kategori adı yazıp gelen kişide kategori baştan
    seçilmiş sayılır ve "hangisi" adımı açık başlar; kanca aynı metni aynı
    kuralla okur (`readSubmittedText`).
  */
  const typedFromHome = (() => {
    if (conversation) return null;
    const typed = matchTypedCategory(queryFromHome);
    return typed && categories.some((category) => category.id === (typed.root.categoryId || typed.root.id)) ? typed : null;
  })();
  const [categoryOverride, setCategoryOverride] = useState<string | null>(
    validCategoryFromHome ?? (typedFromHome ? typedFromHome.root.categoryId || typedFromHome.root.id : null),
  );
  const [categoryLockedByUser, setCategoryLockedByUser] = useState(
    () => typedFromHome !== null || Boolean(handoff?.job || (conversation?.selection && validCategoryFromHome)),
  );
  /* Satıcı gibi görünen cümlede kişinin cevabı (kurucu, 2026-12-02; bkz. supply-role.ts).
     Cevap yazıldığı cümleye aittir: cümle değişince silinir. */
  const [supplyAnswerState, setSupplyAnswerState] = useState<{ answer: SupplyAnswer; text: string } | null>(null);
  const hybrid = useHybridRequestComposer({
    initialText: queryFromHome, categories, selectedCategoryId: categoryOverride, initialState: conversation?.state,
  });
  const chatSubcategory = categoryLockedByUser && chatSelection && categoryOverride === chatSelection
    ? hybrid.state?.subcategorySlug ?? null : undefined;
  const requestText = hybrid.text;
  const supplyAnswer = supplyAnswerState && supplyAnswerState.text === requestText.trim() ? supplyAnswerState.answer : null;
  const assistant = useRequestAssistant(requestText, hybrid.resetWithText, handoff ? "review" : "classic");
  useEffect(() => {
    const snapshot = assistant.current;
    const extraction = snapshot?.extraction;
    if (!snapshot || !extraction) return;
    const source = [snapshot.buyerText, ...(snapshot.replies ?? snapshot.turns).filter((t) => !t.skipped).map((t) => t.answer)].join("\n");
    const stated = (key: string) => {
      const value = extraction[key] as Record<string, unknown> | undefined;
      return value?.status === "stated" && typeof value.source_text === "string" && source.includes(value.source_text) ? value : null;
    };
    const quantity = stated("purchase_quantity");
    const budget = stated("budget_amount");
    const location = stated("location");
    const quantityText = quantity ? [quantity.value_text, quantity.unit_text].filter((v) => typeof v === "string" && v.trim()).join(" ") : "";
    const budgetText = budget ? [budget.value_text, budget.unit_text].filter((v) => typeof v === "string" && v.trim()).join(" ") : "";
    const cityText = location && typeof location.province === "string" ? [location.province, location.district].filter(Boolean).join(" / ") : "";
    // Only explicit model-extracted values fill empty form drafts. No quantity=1,
    // default unit/currency, inferred province, or overwrite of manual edits.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- apply newly received persisted server snapshot
    setCommonDraft((prior) => ({ ...prior,
      title: prior.title || (typeof extraction.product === "string" ? extraction.product : ""),
      quantity: prior.quantity || quantityText,
      budget: prior.budget || budgetText,
      city: prior.city || cityText,
    }));
  }, [assistant.current]);
  const [categoryUserChoice, setCategoryUserChoice] =
    useState<CategoryUserChoice>(null);
  /**
   * KATEGORİ ONAY ADIMI — "Bu değil" görünümü (kurucu, 2026-09-12). Hangi
   * kategori tahmini için reddedildiği tutulur; tahmin değişince görünüm
   * kendiliğinden kapanır. Sayfa state'idir ki form ile Maira arasında
   * geçişte kaybolmasın. Kategoriye DOKUNMAZ; yalnız görünüm.
   */
  const [categoryRejectedFor, setCategoryRejectedFor] = useState<
    string | null
  >(null);
  const [confirmedFactKeys, setConfirmedFactKeys] = useState<string[]>(conversation?.answered ?? []);
  const [dismissedFactKeys, setDismissedFactKeys] = useState<string[]>([]);
  const [skippedQuestionKeys, setSkippedQuestionKeys] = useState<string[]>(conversation?.skipped ?? []);
  const [questionDisplay, setQuestionDisplay] = useState<{ keys: string[]; active: string | null }>({
    keys: conversation ? [...conversation.answered, ...conversation.skipped] : [], active: null,
  });
  const [answeredQuestionKeys, setAnsweredQuestionKeys] = useState<string[]>(
    conversation?.answered ?? [],
  );
  const [focusedDraftByKey, setFocusedDraftByKey] = useState<
    Record<string, string>
  >({});
  /** Progressive UX: compose → clarify → review */
  const [uxStage, setUxStage] = useState<"compose" | "clarify" | "review">(
    "compose",
  );
  const composerStartedRef = useRef(false);
  /** Soru cevaplarının serbest metne yazılan parçaları (kurucu, 2026-08-23). */
  /** Üyelik akışında saklanan taslağın anahtarı ve dönüş durumu. */
  const resumeAttemptedRef = useRef(false);
  const [resumePublishPending, setResumePublishPending] = useState(false);
  const [otherDomainNote, setOtherDomainNote] = useState("");
  const [showOtherDomainInput, setShowOtherDomainInput] = useState(false);
  const [unresolvedExpressions, setUnresolvedExpressions] = useState<
    string[]
  >([]);
  const [guidanceSelectedSlugs, setGuidanceSelectedSlugs] = useState<string[]>(
    [],
  );
  const [, setFiltersOpen] = useState(false);
  const [, setAiPanelScrollOffset] = useState(0);
  const aiPanelFollowRef = useRef<HTMLDivElement>(null);
  const aiPanelNaturalTopRef = useRef<number | null>(null);
  const aiPanelOffsetRef = useRef(0);
  /** 1 = ihtiyaç metni, 2 = AI özeti onay / yayın */
  const [, setWizardStep] = useState<1 | 2>(1);
  /**
   * TEK AKIŞ, ANAHTAR YOK (kurucu, 2026-09-25). "Form" ile "Maira" ayrı
   * modlar değildir: talep kartı formun kendisi, Maira da sayfanın sesidir.
   * Tam ekran koyu sahne, giriş sahnesi ve "Maira seni bekliyor" bandı
   * kaldırıldı; bu yüzden görünüm anahtarı da kaldırıldı.
   *
   * `introDecided` KALDI ama artık tek bir şey söyler: kullanıcı cümlesini
   * gönderdi mi? Gönderene kadar başlangıç ekranı durur.
   */
  /*
    ANA SAYFADAN GELEN CÜMLE İKİNCİ KEZ GÖNDERİLMEZ (kurucu, 2026-11-30).
    Ana sayfada "Ne arıyorsun?" kutusuna yazıp gönderen kişi /talep'te aynı
    cümleyi aynı kutuda tekrar gönder diye bekletiliyordu. Sorgu geldiyse
    sayfa doğrudan okuma anından başlar; boş girişte başlangıç ekranı durur.
  */
  const [introDecided, setIntroDecided] = useState(() => queryFromHome.length > 0);
  /**
   * "MAIRA OKUYOR" ANI. Cümle gönderildiğinde büyük puntoyla durur ve
   * anlaşılan parçalar sırayla vurgulanır; süre dolunca alıntıya döner ve
   * kart belirir. Yalnız bir SUNUM aşamasıdır — hiçbir cevabı etkilemez.
   */
  const [readingPhase, setReadingPhase] = useState<"reading" | "quote">(() =>
    queryFromHome.length > 0 ? "reading" : "quote",
  );
  /**
   * Ekranda duran tek soru. Talep kartındaki satıra dokunmak da burayı
   * değiştirir; soru otoritesi değişmez, yalnız hangisinin görüneceği.
   */
  const [askingFieldKey, setAskingFieldKey] = useState<string | null>(null);
  /**
   * CEVAPLANAN ADIM KAPANIR AMA GERİ DÖNÜŞÜ KALIR (kurucu, 2026-09-26):
   * "seçilen şey gidebilir ama geri dönüşü olacak şekilde kalkması lazım."
   *
   * Soru bloğunun geri dönüşü zaten kart satırıdır (`askingFieldKey`).
   * Kategori adımının yoktu: onaylandıktan sonra blok kalkıyor ve karttaki
   * "Değiştir" BAŞKA bir yüzeyi (tam ekran kategori paneli) açıyordu
   * (ölçüldü, `sonuc7/once-a1`). Bu bayrak aynı bloğu geri açar — kategori
   * KARARINA dokunmaz, yalnız kapanmış adımı yeniden gösterir.
   */
  const [categoryStepReopened, setCategoryStepReopened] = useState(false);
  /**
   * KATLANAN İZ (kurucu, 2026-09-27). Cevaplanan adım aktif adımın üstünde tek
   * satırlık bir ize katlanır; ize dokunulunca adım YERİNDE açılır. Bu iki
   * bayrak yalnız GÖRÜNÜRLÜKTÜR: hangi izin açık olduğu ve "+N adım"ın açılıp
   * açılmadığı. Cevap, kategori kararı ve yayın kapısı bunlardan etkilenmez.
   *
   * `trailOpenKey` kategori için `TRAIL_CATEGORY_KEY`, bir cevap için o alanın
   * anahtarıdır; `returnFocusTo` ile AYNI sözlüğü kullanır, böylece katlanınca
   * odak aynı izi bulur.
   */
  const [trailOpenKey, setTrailOpenKey] = useState<string | null>(null);
  const [trailExpanded, setTrailExpanded] = useState(false);
  /**
   * KAPANAN BLOĞUN ODAĞI KARTA DÖNER. Ölçüldü (`sonuc7/once-*`): her kapanış
   * sonrası `document.activeElement` gövdeydi — klavye ve ekran okuyucu
   * kullanan kişi sayfanın başına düşüyordu. Değer, odağın devredileceği kart
   * satırının alan anahtarıdır; kategori için `__category__`.
   */
  const [returnFocusTo, setReturnFocusTo] = useState<string | null>(null);
  /** Kapanışı ekran okuyucuya duyuran nazik cümle (tek canlı bölge). */
  const [closedStepNotice, setClosedStepNotice] = useState<string | null>(null);
  /**
   * YUMUŞAK KAPANIŞ — KALKAN BLOĞUN DONDURULMUŞ KOPYASI. Kopya sayfada
   * üretilir çünkü kapanışı başlatan olay (onay dokunuşu, cevap) burada ve
   * model bloğun kalktığı render'da zaten null oluyor. `SoftExit` yalnız
   * çizer. Aynı anda tek blok kalkar, bu yüzden tek yuva yeter.
   */
  const [closingBlock, setClosingBlock] = useState<{
    name: string;
    node: ReactNode;
  } | null>(null);
  const closingTimerRef = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (closingTimerRef.current !== null) {
        window.clearTimeout(closingTimerRef.current);
      }
    },
    [],
  );
  /** Alttan açılan kategori paneli: akış ortasında `pick`, başta `browse`. */
  const [categorySheet, setCategorySheet] = useState<{
    mode: "pick" | "browse";
    root: BrowseNode | null;
  } | null>(null);
  /**
   * KUTUCUKTAN SONRA "HANGİSİ?" ADIMININ YÜRÜYÜŞÜ. Alt kategori kutucuğu
   * seçilince dolar; uç seçilince, adım geçilince ya da kişi cümlesini
   * kendi yazınca boşalır. Adım kendi yürüyüşünü taşır: kancanın yürüyüşü
   * metin okundukça yeniden hizalanabilir.
   */
  const [tileStepWalk, setTileStepWalk] = useState<BrowseWalkState | null>(
    () => typedFromHome?.walk ?? null,
  );
  /** Yayın sonucu: sunucunun döndürdüğü durum (D-0032) burada saklanır. */
  const [publishStatus, setPublishStatus] = useState<{
    status: string | null;
    publishedAt: string | null;
  } | null>(null);
  const [confirmedYearConditionKey, setConfirmedYearConditionKey] =
    useState<string | null>(null);
  const [confirmedFutureModelYearKey, setConfirmedFutureModelYearKey] =
    useState<string | null>(null);
  const [confirmedBudgetConflictKey, setConfirmedBudgetConflictKey] =
    useState<string | null>(null);
  const [appliedProfessionalDescription, setAppliedProfessionalDescription] =
    useState(false);
  const previousActiveCategoryIdRef = useRef<string | null>(null);

  if (queryFromHome !== syncedQueryFromHome) {
    setSyncedQueryFromHome(queryFromHome);
    if (queryFromHome) {
      setPrintingHandoff(undefined);
      hybrid.resetWithText(queryFromHome);
      if (typedFromHome) lockCategoryFromTile(typedFromHome.root);
      setTileStepWalk(typedFromHome?.walk ?? null);
      setManualValues({});
      setUserNote("");
      setCommonDraft({
        title: "",
        quantity: "",
        city: "",
        delivery: "",
        budget: "",
      });
      setTitleManuallyEdited(false);
      setPublishedVersion(null);
      setUrgencyPromptVersion(null);
      setPublishAsUrgent(false);
      setRealEstateDraft({ il: "", ilce: "", mahalleler: [] });
      setRealEstateTouched(false);
      setCityTouched(false);
      setBudgetTouched(false);
      setCategoryOverride(validCategoryFromHome);
      setCategoryLockedByUser(false);
      setWizardStep(1);
      setIntroDecided(true);
      setReadingPhase("reading");
      setOptionalOpen(false);
      setOptionalClosedByUser(false);
      setFiltersOpen(false);
      setAiCompanionOpen(false);
    }
  }

  if (categoryFromHome !== syncedCategoryFromHome) {
    setSyncedCategoryFromHome(categoryFromHome);
    if (validCategoryFromHome) {
      setCategoryOverride(validCategoryFromHome);
      setCategoryLockedByUser(false);
    }
  }

  /**
   * Phase 1 Single Brain closure:
   * Hybrid composer owns the sole understandRequest() call for user text.
   * /talep never re-runs Single Brain — city/budget/lock are draft overlays.
   * emptyRequestUnderstanding() is a cached shell only when hybrid has no state.
   */
  const understanding =
    hybrid.state?.understanding ?? emptyRequestUnderstanding();

  const [liveMatching, setLiveMatching] = useState<{
    printingHandoff?: PrintingHandoff;
    estimatedCompanyCount: number;
    expectedOfferCount: number;
  } | null>(null);

  const schemaCategory = resolveSchemaCategory(understanding);
  const detectedCategoryId = schemaCategory.categoryId;

  /**
   * CATEGORY_HINT (URL soft) ≠ USER_CATEGORY_OVERRIDE ≠ CANONICAL_CATEGORY
   * Priority: locked Step-2 select > detector CONFIDENT > hybrid canonical >
   * detector TENTATIVE > soft URL hint > provisional schema.
   * TENTATIVE must not override a resolved canonical categoryId (e.g. web
   * service leaf vs a weak real-estate "site" substring).
   */
  const proposedCategoryId = (() => {
    if (categoryLockedByUser && categoryOverride) return categoryOverride;
    if (
      understanding.category.status === "CONFIDENT" &&
      understanding.category.value
    ) {
      return understanding.category.value;
    }
    if (hybrid.state?.categoryId) return hybrid.state.categoryId;
    if (
      understanding.category.status === "TENTATIVE" &&
      understanding.category.value
    ) {
      return understanding.category.value;
    }
    if (categoryOverride && !understanding.category.value) {
      return categoryOverride;
    }
    return detectedCategoryId;
  })();
  /** Kural motorunun (ve kişinin kilidinin) gösterdiği kök; yapay zekâ kararı aşağıda bunun üstüne biner. */
  const ruleActiveCategoryId = categories.some((category) => category.id === proposedCategoryId) ? proposedCategoryId : "";
  /*
    KURAL MOTORU + YAPAY ZEKÂ (kurucu, 2026-12-03). Kural motoru emin değilse
    cümle yapay zekâya da sorulur; karar `decideCategoryWithAi` içinde verilir:
    ikisi aynı kökü söylerse emin sayılır, yapay zekâ çok eminse onun kökü
    "doğru mu?" diye ilk seçenek olur, daha az eminse adaylara eklenir. Kişi
    kendi seçtiyse yapay zekâya hiç sorulmaz.
  */
  const aiRouteReading = useAiRouteReading(
    requestText,
    !hybrid.isSyncing && !schemaCategory.confident && !categoryLockedByUser && !categoryUserChoice,
  );
  const aiCategoryDecision = useMemo(
    () =>
      decideCategoryWithAi({
        ruleCategoryId: ruleActiveCategoryId,
        ruleConfident: schemaCategory.confident,
        reading: aiRouteReading,
        currentText: requestText,
      }),
    [ruleActiveCategoryId, aiRouteReading, requestText, schemaCategory.confident],
  );
  const aiCategoryLeads = aiCategoryDecision.kind === "agree" || aiCategoryDecision.kind === "propose";
  /**
   * İKİ KANIT AYNI KÖKÜ SÖYLERSE KÖK EMİNDİR (kurucu, 2026-12-06).
   *
   * Yukarıdaki not bunu zaten söylüyordu ("ikisi aynı kökü söylerse emin
   * sayılır") ama sayfa uygulamıyordu: kural motoru emin değil, yapay zekâ
   * aynı kökü söylüyorken kişiye yine "doğru mu?" soruluyor, kart
   * "Kategori seçilmedi" yazıyordu. Ölçüldü (taze 300 cümle, 2026-12-06):
   * kökü doğru ama kural motoru emin olmayan 68 cümlenin çoğunda yapay zekâ
   * aynı kökü söylüyor. Sunucu bu durumu zaten dayanaklı sayar ve talebi
   * hemen yayınlar (`categoryAgreedByAi`); ekran artık aynı şeyi söyler.
   */
  const categoryAgreedByAi = aiCategoryDecision.kind === "agree";
  /**
   * KURAL MOTORU EMİN DEĞİLKEN YAPAY ZEKÂ ÇOK EMİNSE KÖK ONUNDUR (kurucu,
   * 2026-12-06: "yapay zekâ karar versin"). Taze 300 cümlede kural motoru emin
   * değilken yapay zekâ "çok emin" dediği 50 cümlenin 47'sinde haklı, kural
   * motoru 4'ünde. Kişi seçtiyse ya da kural motoru eminse yapay zekâ zaten
   * okunmaz. Kural yalnız okuma sunucunun "yüksek" imzasını taşıyorsa
   * uygulanır; imza yoksa eski yol sürer ve kişiye "doğru mu?" diye sorulur.
   * Sunucu aynı imzayı doğrular (`categoryDecidedByAi`), talep beklemeden
   * yayınlanır.
   */
  const categoryDecidedByAi =
    aiCategoryDecision.kind === "propose" &&
    Boolean(aiRouteReading?.highSignature) &&
    categories.some((category) => category.id === aiCategoryDecision.categoryId);
  const activeCategoryId =
    categoryDecidedByAi && aiCategoryDecision.kind === "propose" ? aiCategoryDecision.categoryId : ruleActiveCategoryId;
  const categoryConfident =
    !hybrid.isSyncing && (categoryLockedByUser || schemaCategory.confident || categoryAgreedByAi || categoryDecidedByAi);
  /** Kategori adı kartta güvenle yazılabilir mi: motorun etiketi güvenli ya da yapay zekâ bu kökte. */
  const categoryLabelSafe = schemaCategory.displayLabelSafe || categoryAgreedByAi || categoryDecidedByAi;
  const questionRoutingReady = understandingMatchesComposerText({
    composerText: requestText,
    understandingRawInput: understanding.rawInput,
    isSyncing: hybrid.isSyncing,
  });
  /*
    "UZAKTAN" CEVABI TALEBE AİTTİR (kurucu, 2026-12-13). Şehir ve bütçe talep
    metni değişince de saklanır; "Uzaktan" ise yalnız uzaktan verilebilen işte
    geçerlidir. Canlıda ölçüldü: web sitesi talebinde seçilen "Uzaktan", metin
    "araba arıyorum" yapılınca kartta kaldı ve konum sorulmadan talep yayına
    hazır sayıldı. Anlama güncel metni okuduktan sonra, yeni talep uzaktan
    verilemiyorsa sayfadaki taslak cevap da düşer; kullanıcıya konum yeniden
    sorulur. Kural remote-location.ts içindedir, kanonik durumla ortaktır.
  */
  if (
    questionRoutingReady &&
    hybrid.state &&
    (isRemoteLocationAnswer(commonDraft.city) || isRemoteLocationAnswer(manualValues.locationMode)) &&
    !remoteLocationAllowed({ categoryId: activeCategoryId, understanding, fields: hybrid.state.fields }) &&
    !remoteLocationAllowed({ categoryId: hybrid.state.categoryId, understanding, fields: hybrid.state.fields })
  ) {
    setCommonDraft((current) => (isRemoteLocationAnswer(current.city) ? { ...current, city: "" } : current));
    setManualValues((current) => {
      if (!isRemoteLocationAnswer(current.locationMode)) return current;
      const rest = { ...current };
      delete rest.locationMode;
      return rest;
    });
    setCityTouched(false);
  }
  const catalogProductQuestions = assistant.current?.questionsManagedByApp === true ||
    (questionRoutingReady && catalogQuestionsManagedByApp(understanding, categoryLockedByUser ? activeCategoryId : null));
  const assistantProductQuestions = assistant.enabled && !catalogProductQuestions && (assistant.busy || (!!assistant.current && assistant.current.status !== "error" && !assistant.error));
  const { pending: productQuestionsPending, verifiedOutsideProduct } = assistantQuestionStage({
    managedExternally: assistantProductQuestions,
    busy: assistant.busy,
    conversation: assistant.current,
  });
  function startAssistant(trialOnly = false) {
    if (!questionRoutingReady) return;
    assistant.start(categoryLockedByUser ? activeCategoryId : undefined, trialOnly);
  }
  const selectedCategory = resolveRequestCategory(activeCategoryId, categories);
  /* Hizmet, yazılım ve kiralamada satın alma miktarı sorulmaz (kurucu,
     2026-11-30); kapı ihtiyaç türünü ve talep metnini birlikte okur. */
  const canonicalNeedType =
    hybrid.state?.fields.needType?.kind === "VALUE"
      ? String(hybrid.state.fields.needType.value ?? "")
      : null;
  const visibleCommonFields = useMemo(
    () => [...selectedCategory.commonFields, ...(requiresPurchaseQuantity(activeCategoryId, verifiedOutsideProduct, { needType: canonicalNeedType, rawText: requestText }) && !selectedCategory.commonFields.some((f) => f.key === "quantity") ? [{ key: "quantity" as const }] : [])].map(resolveCommonField),
    [selectedCategory, activeCategoryId, verifiedOutsideProduct, canonicalNeedType, requestText],
  );
  const visibleCommonFieldKeys = useMemo(
    () => new Set(visibleCommonFields.map((field) => field.key)),
    [visibleCommonFields],
  );
  const isRealEstate = activeCategoryId === "real-estate";

  /*
    KUTUCUKTAN SEÇİLEN KATEGORİ KİŞİNİN SEÇİMİDİR (canlı sitede görüldü,
    2026-11-30). Emlak › Konut kutucuğunu seçen kişiye hemen ardından
    "Hangi alanda arayalım? Metinden net çıkaramadım" diye yeniden kategori
    soruluyordu; kartta da kategori seçilmemiş görünüyordu. Kutucuk seçimi
    onay adımındaki "Evet, doğru" ile aynı kilidi koyar; yazı düzenlenince
    kilit eskisi gibi kalkar.
  */
  function lockCategoryFromTile(root: { id: string; categoryId?: string | null }) {
    const id = root.categoryId || root.id;
    if (!categories.some((category) => category.id === id)) return;
    setCategoryOverride(id);
    setCategoryLockedByUser(true);
    setCategoryUserChoice(null);
    setCategoryRejectedFor(null);
  }

  /** Text edits release soft hint and Step-2 lock so detector drives filters. */
  function clearCategoryOverridesOnTextEdit() {
    setTileStepWalk(null);
    setCategoryLockedByUser(false);
    setCategoryOverride(null);
    setCategoryUserChoice(null);
    setCategoryRejectedFor(null);
    setConfirmedFactKeys([]);
    setDismissedFactKeys([]);
    setOtherDomainNote("");
    setShowOtherDomainInput(false);
    setUnresolvedExpressions([]);
    setGuidanceSelectedSlugs([]);
  }

  // Category change: drop stale category-specific answers; keep city/budget comfort.
  useEffect(() => {
    const previous = previousActiveCategoryIdRef.current;
    previousActiveCategoryIdRef.current = activeCategoryId;
    if (!previous || previous === activeCategoryId) return;

    setFocusedDraftByKey((current) => ({ ...current, city: "", neighborhoods: "" }));
    if (previous === "real-estate" && activeCategoryId !== "real-estate") {
      setRealEstateDraft({ il: "", ilce: "", mahalleler: [] });
      setRealEstateTouched(false);
    }

    setManualValues((current) => {
      const rest = { ...current };
      delete rest.neighborhoods;
      delete rest.needType;
      delete rest.solutionType;
      delete rest.platform;
      delete rest.users;
      delete rest.integration;
      delete rest.quantityDetail;
      delete rest.specs;
      delete rest.furnitureType;
      delete rest.usageArea;
      delete rest.applianceType;
      delete rest.propertyType;
      delete rest.listingType;
      delete rest.roomCount;
      delete rest.floor;
      delete rest.buildingAge;
      delete rest.part;
      delete rest.partPreference;
      delete rest.vin;
      return rest;
    });
    setEnrichmentFieldKey(null);
    setEnrichmentDraft("");
  }, [activeCategoryId]);

  const canonicalCommon = useMemo(
    () => projectCanonicalCommonAnswers(hybrid.state?.fields ?? {}),
    [hybrid.state?.fields],
  );
  const understandingCity = locationDisplayFromUnderstanding(understanding);
  const understandingBudgetDisplay = budgetDisplayFromUnderstanding(understanding);
  const understandingQuantity = understanding.quantity?.value?.value;
  const understandingUnit = understanding.quantity?.value?.unit;
  const understandingQuantityText = statedQuantityText(understanding.rawInput, understanding.quantity?.value);
  const seededFields = useMemo(
    () => seedFieldValuesFromUnderstanding(understanding),
    [understanding],
  );

  const neighborhoodsAnswer = hybrid.state?.fields.neighborhoods;
  const answeredNeighborhoods =
    neighborhoodsAnswer?.kind === "VALUE" ? String(neighborhoodsAnswer.value ?? "") : "";
  const suggestedRealEstateLocation = useMemo(
    () =>
      resolveRealEstateLocationFromSources({
        parsedCity: commonDraft.city || canonicalCommon.city || understandingCity,
        rawText: requestText,
        /* Mahalle sorusunun cevabı da buraya akar; "Fark etmez" bir mahalle değildir. */
        parsedNeighborhoods: manualValues.neighborhoods || answeredNeighborhoods,
      }),
    [
      understandingCity,
      commonDraft.city,
      canonicalCommon.city,
      manualValues.neighborhoods,
      answeredNeighborhoods,
      requestText,
    ],
  );

  // AI autofills until the user edits; after that their choice sticks.
  const realEstateLocation = realEstateTouched
    ? resolveRealEstateLocationFromSources({ preferManual: true, manual: realEstateDraft })
    : suggestedRealEstateLocation;

  const dynamicValues = useMemo(() => {
    const category = resolveRequestCategory(activeCategoryId, categories);
    const values: Record<string, string> = {};
    const composerFill = hybrid.softFillFields;

    for (const field of category.fields) {
      const seeded = seededFields[field.key];
      const fromComposer = composerFill[field.key];

      values[field.key] =
        manualValues[field.key] ??
        fromComposer ??
        (seeded === undefined || seeded === null ? "" : String(seeded));
    }

    // Also surface needType/model/brand seeds even if not in field list yet
    for (const [key, value] of Object.entries(seededFields)) {
      if (values[key] === undefined || values[key] === "") {
        if (!manualValues[key] && value) values[key] = value;
      }
    }
    for (const [key, value] of Object.entries(composerFill)) {
      if (values[key] === undefined || values[key] === "") {
        if (!manualValues[key] && value) values[key] = value;
      }
    }

    return withCategoryFieldDefaults(activeCategoryId, values);
  }, [activeCategoryId, categories, hybrid.softFillFields, seededFields, manualValues]);

  /**
   * KALDI AMA ARTIK ÇİZİLMİYOR (2026-09-25). Eski "hızlı filtre çipleri"
   * yüzeyi yeni tasarımda yok; bu memo yalnız `verify-talep-companion-
   * contract-v1`in ölçtüğü `getExploreFilterDefs(activeCategoryId,
   * dynamicValues)` çağrı sözleşmesini ayakta tutuyor. Sözleşme yeniden
   * değerlendirilene kadar kullanılmayan bir değer olarak duruyor —
   * sessizce silinip kapının sahte yeşile düşmesi daha kötü olurdu.
   */
  const categoryFilterDefs = useMemo(
    () => getExploreFilterDefs(activeCategoryId, dynamicValues),
    [activeCategoryId, dynamicValues],
  );
  void categoryFilterDefs;

  const autoTitle = useMemo(() => {
    const category = resolveRequestCategory(activeCategoryId, categories);
    return composeRequestTitle({
      categoryId: activeCategoryId,
      rawText: requestText,
      attributes: {
        ...seededFields,
        ...dynamicValues,
      },
      city: commonDraft.city || understandingCity || "",
      quantity: understandingQuantity,
      unit: understandingUnit,
      fields: category.fields,
      fieldValues: dynamicValues,
      commonDraft,
    });
  }, [
    activeCategoryId,
    requestText,
    categories,
    seededFields,
    understandingCity,
    understandingQuantity,
    understandingUnit,
    dynamicValues,
    commonDraft,
  ]);

  /**
   * BAŞLIK KURALI BU SAYFADA YAŞAMAZ (2026-09-26).
   *
   * Burada bir zamanlar ikinci bir başlık kuralı duruyordu ve kural 1e'yi
   * (`4d6d587`: konum ve olumsuzlama başlığa girmez, arama fiili düşer)
   * çiğniyordu: sonuna " - Kadıköy, İstanbul" ekliyor ve "arıyorum"u
   * bırakıyordu ("kiralık 3+1 konut arıyorum - Kadıköy, İstanbul").
   * Karar tek yetkilide — `resolveSuggestedRequestTitle`. Sayfa yalnız zaten
   * anlaşılmış girdileri verir; yeni çıkarım yapmaz.
   */
  const aiSuggestedTitle = useMemo(() => {
    const composedText =
      hybrid.state?.lastComposedText?.trim() ||
      (hybrid.state ? composeNaturalRequestText(hybrid.state) : "");
    return resolveSuggestedRequestTitle({
      categoryId: activeCategoryId,
      rawText: requestText,
      composedText,
      autoTitle,
      yearValues: {
        yearMin:
          dynamicValues.yearMin ||
          String(understanding.attributes.yearMin?.value ?? ""),
        yearMax:
          dynamicValues.yearMax ||
          String(understanding.attributes.yearMax?.value ?? ""),
        modelYear:
          dynamicValues.modelYear ||
          String(understanding.attributes.modelYear?.value ?? ""),
      },
      resolvedPlace: commonDraft.city || understandingCity || "",
      subject: titleSubjectFromFields(hybrid.state?.fields),
    });
  }, [
    activeCategoryId,
    autoTitle,
    commonDraft.city,
    dynamicValues.modelYear,
    dynamicValues.yearMax,
    dynamicValues.yearMin,
    hybrid.state,
    requestText,
    understandingCity,
    understanding.attributes.modelYear?.value,
    understanding.attributes.yearMax?.value,
    understanding.attributes.yearMin?.value,
  ]);

  const mergedCommonDraft = useMemo<CommonDraft>(
    () => ({
      title: titleManuallyEdited ? commonDraft.title : aiSuggestedTitle,
      quantity: visibleCommonFieldKeys.has("quantity")
        ? commonDraft.quantity || canonicalCommon.quantity ||
          (understandingQuantity != null
            ? understandingQuantityText
            : "")
        : "",
      city: isRealEstate
        ? (cityTouched ? commonDraft.city : "") ||
          realEstateLocationToCity(realEstateLocation) ||
          commonDraft.city || canonicalCommon.city ||
          understandingCity ||
          ""
        : visibleCommonFieldKeys.has("city")
          ? cityTouched
            ? commonDraft.city
            : commonDraft.city || canonicalCommon.city || understandingCity || ""
          : "",
      delivery: visibleCommonFieldKeys.has("delivery")
        ? commonDraft.delivery || canonicalCommon.delivery || ""
        : "",
      budget: visibleCommonFieldKeys.has("budget")
        ? budgetTouched
          ? commonDraft.budget
          : commonDraft.budget || canonicalCommon.budget || understandingBudgetDisplay
        : "",
    }),
    [
      understandingBudgetDisplay,
      canonicalCommon,
      understandingCity,
      understandingQuantity,
      understandingQuantityText,
      aiSuggestedTitle,
      budgetTouched,
      cityTouched,
      commonDraft.budget,
      commonDraft.city,
      commonDraft.delivery,
      commonDraft.quantity,
      commonDraft.title,
      isRealEstate,
      realEstateLocation,
      titleManuallyEdited,
      visibleCommonFieldKeys,
    ],
  );

  const canFetchLiveMatching = requestText.trim().length >= 8 &&
    (printingHandoff === undefined || Boolean(
      pilotEnabled && printingHandoff && categoryLockedByUser && categoryOverride === "printing" &&
      matchesPrintingHandoff(printingHandoff, requestText, mergedCommonDraft, manualValues)
    ));

  if (!canFetchLiveMatching && liveMatching !== null) {
    setLiveMatching(null);
  }

  useEffect(() => {
    if (!canFetchLiveMatching) return;

    const city =
      commonDraft.city || understandingCity || "";
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({
          rawInput: requestText,
        });
        if (city) params.set("city", city);
        if (printingHandoff) params.set("printingJob", JSON.stringify(printingHandoff.job));
        if (mergedCommonDraft.quantity) params.set("quantity", mergedCommonDraft.quantity);
        if (categoryLockedByUser && categoryOverride) {
          params.set("category", categoryOverride);
          params.set("categoryLocked", "1");
        }
        const response = await fetch(`/api/matching/estimate?${params}`, {
          signal: controller.signal,
        });
        const data = (await response.json()) as {
          ok?: boolean;
          estimatedCompanyCount?: number;
          expectedOfferCount?: number;
          status?: string;
        };
        if (controller.signal.aborted || !response.ok || !data.ok) return;
        setLiveMatching({
          printingHandoff: printingHandoff ?? undefined,
          estimatedCompanyCount: data.estimatedCompanyCount ?? 0,
          expectedOfferCount: data.expectedOfferCount ?? 0,
        });
      } catch {
        // keep client heuristic
      }
    }, 450);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [
    categoryLockedByUser,
    categoryOverride,
    understandingCity,
    canFetchLiveMatching,
    printingHandoff,
    commonDraft.city,
    mergedCommonDraft.quantity,
    requestText,
  ]);

  const matchingDisplay = (liveMatching?.printingHandoff === printingHandoff ? liveMatching : null) ?? {
    estimatedCompanyCount: 0,
    expectedOfferCount: 0,
  };

  const visibleDynamicFields = useMemo(
    () =>
      hybrid.isSyncing
        ? []
        : getVisibleCategoryFields(
        selectedCategory.fields,
        dynamicValues,
        activeCategoryId,
        {
          subcategorySlug: hybrid.state?.subcategorySlug ?? null,
          taxonomyNodeId: hybrid.state?.taxonomyNodeId ?? null,
        },
      ),
    [
      activeCategoryId,
      dynamicValues,
      hybrid.isSyncing,
      selectedCategory.fields,
      hybrid.state?.subcategorySlug,
      hybrid.state?.taxonomyNodeId,
    ],
  );

  const missingFields = useMemo(
    () =>
      visibleDynamicFields.filter(
        (field) =>
          isFieldRequired(field, dynamicValues) &&
          !dynamicValues[field.key]?.trim(),
      ),
    [dynamicValues, visibleDynamicFields],
  );

  /* Yayını tutanlar: önerilen alanların yalnız konu sayılanları (emlakta
     işlem ve emlak türü). Öbür önerilen alanlar sorulur ama yayını tutmaz. */
  const publishBlockingFields = useMemo(
    () => missingFields.filter((field) => isPublishBlockingField(field, dynamicValues)),
    [dynamicValues, missingFields],
  );

  const realEstateLocationMissing = isRealEstate && Boolean(realEstateLocationError(realEstateLocation));

  const requiredDynamicFields = visibleDynamicFields.filter((field) =>
    isFieldRequired(field, dynamicValues),
  );
  const optionalDynamicFields = useMemo(
    () =>
      visibleDynamicFields.filter(
        (field) => !isFieldRequired(field, dynamicValues),
      ),
    [dynamicValues, visibleDynamicFields],
  );
  const isCommonFieldFilled = useCallback(
    (key: keyof CommonDraft) => {
      if (key === "city") {
        return (
          Boolean(mergedCommonDraft.city.trim()) && !realEstateLocationMissing
        );
      }
      return Boolean(mergedCommonDraft[key]?.trim());
    },
    [mergedCommonDraft, realEstateLocationMissing],
  );

  /**
   * Transparent score: only fields the Step 2 UI exposes.
   * Required/essential → up to 85 (or 100 if no optionals).
   * Optional common + category fields → remaining points to 100.
   * When everything fillable is filled → exactly 100 (no hidden caps).
   */
  const liveScore = useMemo(() => {
    type ScoreItem = { filled: boolean };

    const requiredItems: ScoreItem[] = [];
    const optionalItems: ScoreItem[] = [];

    for (const field of visibleCommonFields) {
      const filled = isCommonFieldFilled(field.key);
      if (ESSENTIAL_COMMON_KEYS.has(field.key)) {
        requiredItems.push({ filled });
      } else {
        optionalItems.push({ filled });
      }
    }

    for (const field of visibleDynamicFields) {
      const filled = Boolean(dynamicValues[field.key]?.trim());
      if (isFieldRequired(field, dynamicValues)) {
        requiredItems.push({ filled });
      } else {
        optionalItems.push({ filled });
      }
    }

    const ratio = (items: ScoreItem[]) => {
      if (items.length === 0) return 1;
      return items.filter((item) => item.filled).length / items.length;
    };

    const requiredMax = optionalItems.length === 0 ? 100 : 85;
    const optionalMax = 100 - requiredMax;
    const score = Math.round(
      ratio(requiredItems) * requiredMax + ratio(optionalItems) * optionalMax,
    );

    if (requiredItems.length === 0 && optionalItems.length === 0) {
      return requestText.trim().length >= 8 ? 70 : 20;
    }

    return Math.min(100, Math.max(0, score));
  }, [
    dynamicValues,
    isCommonFieldFilled,
    requestText,
    visibleCommonFields,
    visibleDynamicFields,
  ]);

  const draftSafeAttributes = useMemo(
    () => safeDraftAttributes(understanding, { ...seededFields, ...dynamicValues }),
    [understanding, seededFields, dynamicValues],
  );

  /*
    ÜRÜN REHBERİ (kurucu, 2026-12-03): "İnsanlara aradıkları şeyde hangi
    özelliklere bakmaları gerektiğini karşılarına çıkarmamız gerekiyor." Ürün
    belli olunca rehber bir kez yüklenir; geldikçe sorular yeniden hesaplanır.
    Rehber gelmezse soru motoru küratörlü listeyle devam eder.
  */
  const guideProduct = useMemo(() => {
    const fields = hybrid.state?.fields;
    const valueOf = (key: string) => {
      const field = fields?.[key];
      return field?.kind === "VALUE" && String(field.value ?? "").trim() ? String(field.value) : null;
    };
    return {
      productType:
        valueOf("productType") ?? valueOf("solutionType") ?? valueOf("applianceType") ?? valueOf("furnitureType") ??
        valueOf("babyProductType") ?? valueOf("kitchenProductType") ?? valueOf("machineType"),
      needType: valueOf("needType"),
    };
  }, [hybrid.state?.fields]);
  const productGuideRevision = useProductGuide(activeCategoryId, guideProduct.productType, !hybrid.isSyncing);

  /* Ürün sorularının cevapları tedarikçinin gördüğü açıklamaya yazılır (kurucu, 2026-12-03). */
  const answerLines = productAnswerLines({
    categoryId: activeCategoryId,
    needType: guideProduct.needType,
    productType: guideProduct.productType,
    fields: hybrid.state?.fields,
    formKeys: visibleDynamicFields.map((field) => field.key),
  });

  const originalSpecs = originalBagDetails(requestText, printingHandoff?.job.productId);
  const printSummary = printingHandoff
    ? "\n\n" + [
        printingHandoff.details,
        originalSpecs && "İstenen özellikler · " + originalSpecs,
        printingHandoff.district && `Teslim ilçesi · ${printingHandoff.district}`,
        printingHandoff.job.allowPartner ? "İş ortağıyla üretim olabilir." : "Firmanın kendi bünyesinde üretim istiyorum.",
      ].filter(Boolean).join("\n")
    : "";
  const composedDescription = composeProfessionalDescription({
    categoryId: activeCategoryId,
    rawText: requestText,
    attributes: draftSafeAttributes,
    city: mergedCommonDraft.city || understandingCity,
    budget: understanding.budget?.value?.max ?? understanding.budget?.value?.min,
    deliveryDays: undefined,
    quantity: visibleCommonFieldKeys.has("quantity")
      ? understandingQuantity
      : undefined,
    unit: understandingUnit,
    fields: visibleDynamicFields,
    fieldValues: dynamicValues,
    commonDraft: mergedCommonDraft,
    commonFields: visibleCommonFields,
    answerLines,
  });
  const professionalText = composedDescription + printSummary;

  const requestDraft = useMemo(
    () => ({
      title: mergedCommonDraft.title,
      rawText: requestText,
      categorySlug: activeCategoryId,
      city: mergedCommonDraft.city,
      district: isRealEstate ? realEstateLocation.ilce : null,
      budget: mergedCommonDraft.budget,
      fieldValues: {
        ...dynamicValues,
        ...(mergedCommonDraft.quantity ? { quantity: mergedCommonDraft.quantity } : {}),
        ...(mergedCommonDraft.delivery ? { delivery: mergedCommonDraft.delivery } : {}),
      },
    }),
    [
      activeCategoryId,
      dynamicValues,
      isRealEstate,
      mergedCommonDraft.budget,
      mergedCommonDraft.city,
      mergedCommonDraft.delivery,
      mergedCommonDraft.quantity,
      mergedCommonDraft.title,
      realEstateLocation.ilce,
      requestText,
    ],
  );

  const requiredDynamicKeys = useMemo(
    () =>
      requiredDynamicFields
        .filter((field) => isFieldRequired(field, dynamicValues))
        .map((field) => field.key),
    [dynamicValues, requiredDynamicFields],
  );

  const brain = useRequestBrain({
    draft: requestDraft,
    dynamicFields: visibleDynamicFields,
    requiredDynamicKeys,
    professionalText,
    enabled: requestText.trim().length > 0,
    // Single-page: always treat as "active" once there is text
    wizardStep: requestText.trim().length > 0 ? 2 : 1,
    understanding,
    categoryLockedByUser,
  });

  const completenessPct = brain.completeness
    ? Math.round(brain.completeness.score * 100)
    : liveScore;

  const budgetRequired = visibleCommonFieldKeys.has("budget");
  const hasBudget = Boolean(mergedCommonDraft.budget.trim());

  const budgetConflict = useMemo(() => {
    const textBudget = understandingBudgetDisplay.trim();
    const enteredBudget = commonDraft.budget.trim();
    if (!budgetTouched || !textBudget || !enteredBudget) return null;
    const textComparable = comparableMoney(textBudget);
    const enteredComparable = comparableMoney(enteredBudget);
    if (!textComparable || !enteredComparable || textComparable === enteredComparable) {
      return null;
    }
    const key = `${textComparable}:${enteredComparable}`;
    if (confirmedBudgetConflictKey === key) return null;
    return { textBudget, enteredBudget, key };
  }, [budgetTouched, commonDraft.budget, confirmedBudgetConflictKey, understandingBudgetDisplay]);

  const missingPublishLabels = useMemo(() => {
    const labels: string[] = [];
    if (!mergedCommonDraft.title.trim()) labels.push("Talep başlığı");
    if (budgetRequired && !hasBudget) labels.push("Bütçe");
    if (
      visibleCommonFieldKeys.has("city") &&
      !mergedCommonDraft.city.trim() &&
      !understandingCity.trim()
    ) {
      labels.push(isRealEstate ? "İl ve ilçe" : "Şehir / bölge");
    }
    if (isRealEstate && realEstateLocationMissing) {
      if (!labels.includes("İl ve ilçe")) labels.push("İl ve ilçe");
    }
    labels.push(...publishBlockingFields.map((field) => field.label));
    return [...new Set(labels)];
  }, [
    budgetRequired,
    hasBudget,
    isRealEstate,
    mergedCommonDraft.city,
    mergedCommonDraft.title,
    publishBlockingFields,
    realEstateLocationMissing,
    understandingCity,
    visibleCommonFieldKeys,
  ]);

  const missingPublishFieldKeys = useMemo(() => {
    const keys: string[] = [];
    if (!mergedCommonDraft.title.trim()) keys.push("title");
    if (budgetRequired && !hasBudget) keys.push("budget");
    if (
      visibleCommonFieldKeys.has("city") &&
      !mergedCommonDraft.city.trim() &&
      !understandingCity.trim()
    ) {
      keys.push("city");
    }
    if (isRealEstate && realEstateLocationMissing && !keys.includes("city")) {
      keys.push("city");
    }
    keys.push(...publishBlockingFields.map((field) => field.key));
    return [...new Set(keys)];
  }, [
    budgetRequired,
    hasBudget,
    mergedCommonDraft.city,
    mergedCommonDraft.title,
    publishBlockingFields,
    isRealEstate,
    realEstateLocationMissing,
    understandingCity,
    visibleCommonFieldKeys,
  ]);

  const catalogPreview = useMemo(
    () => toCatalogPreviewModel(understanding),
    [understanding],
  );

  const requestSummary = useMemo(() => {
    const facts = buildUnderstoodFacts(hybrid.state);
    const chips = understoodFactsToSummaryChips(facts).filter((chip) =>
      catalogPreview ? !CATALOG_PREVIEW_CHIP_KEYS.has(chip.fieldKey) : true,
    );
    const kind = understanding.requestSubject.kind.value;
    const subtypeLabel =
      kind === "PART"
        ? "Yedek parça"
        : kind === "ACCESSORY"
          ? "Aksesuar"
          : null;
    return {
      headline: aiSuggestedTitle || "Talebiniz",
      chips,
      subtypeLabel,
    };
  }, [
    aiSuggestedTitle,
    catalogPreview,
    hybrid.state,
    understanding.requestSubject.kind.value,
  ]);

  const yearConditionConfirmation = useMemo(() => {
    const year =
      dynamicValues.modelYear ||
      (typeof understanding.attributes.modelYear?.value === "number"
        ? String(understanding.attributes.modelYear.value)
        : "");
    const rawCondition =
      dynamicValues.condition ||
      (understanding.condition?.value === "NEW"
        ? "Sıfır"
        : understanding.condition?.value === "USED"
          ? "İkinci el"
          : "");
    if (!year || (rawCondition !== "Sıfır" && rawCondition !== "İkinci el")) {
      return null;
    }
    const condition: "Sıfır" | "İkinci el" = rawCondition;
    const key = `${year}:${condition}`;
    if (!shouldConfirmYearCondition(year, condition)) return null;
    return { year, condition, key };
  }, [dynamicValues.condition, dynamicValues.modelYear, understanding.attributes.modelYear?.value, understanding.condition?.value]);

  const yearConditionConfirmationPending =
    yearConditionConfirmation != null &&
    confirmedYearConditionKey !== yearConditionConfirmation.key;

  const futureModelYearConfirmation = useMemo(() => {
    const candidates = [
      dynamicValues.modelYear,
      dynamicValues.yearMin,
      dynamicValues.yearMax,
      understanding.attributes.modelYear?.value,
      understanding.attributes.yearMin?.value,
      understanding.attributes.yearMax?.value,
    ];
    const raw = candidates.find((value) => value != null && String(value).trim());
    const year = Number(raw);
    if (!Number.isInteger(year) || !isImplausibleFutureModelYear(year)) return null;
    return { year, key: String(year) };
  }, [
    dynamicValues.modelYear,
    dynamicValues.yearMax,
    dynamicValues.yearMin,
    understanding.attributes.modelYear?.value,
    understanding.attributes.yearMax?.value,
    understanding.attributes.yearMin?.value,
  ]);

  const futureModelYearConfirmationPending =
    futureModelYearConfirmation != null &&
    confirmedFutureModelYearKey !== futureModelYearConfirmation.key;

  /**
   * Sole question authority: resolveHybridQuestions (canonical-hybrid).
   * rankNextBestQuestions may rank inside that allowlist; brain.nextQuestions is unused.
   */
  const hybridQuestionResult = useMemo(() => {
    if (hybrid.isSyncing || !hybrid.state) return null;
    try {
      return resolveHybridQuestions(hybrid.state, {
        strategy: brain.strategy?.strategy ?? null,
        completeness: brain.completeness,
        dynamicFields: visibleDynamicFields,
        requiredDynamicKeys,
      });
    } catch {
      return null;
    }
  }, [
    brain.completeness,
    brain.strategy?.strategy,
    hybrid.isSyncing,
    hybrid.state,
    requiredDynamicKeys,
    visibleDynamicFields,
  ]);

  /**
   * NİHAİ RENDER YÜZEYİ tek otoritede: `filterRenderableCandidates`.
   * Süzgeç mantığı burada YENİDEN yazılmaz; doğrulayıcı da aynı
   * fonksiyonu çağırarak kullanıcının gördüğü listeyi ölçer.
   */
  const enrichmentCandidates = useMemo(
    () =>
      assistantProductQuestions ? [] : filterRenderableCandidates({
        hybridQuestionResult,
        visibleDynamicFields,
        missingFields,
        dynamicValues,
        requestText,
        activeCategoryId,
        isRealEstate,
        realEstateLocationMissing,
        visibleCommonFieldKeys,
        mergedCommonDraft,
        understandingCity,
        budgetRequired,
        hasBudget,
        strategy: brain.strategy?.strategy,
        canonicalFields: hybrid.state?.fields ?? null,
      }),
    [
      assistantProductQuestions,
      activeCategoryId,
      brain.strategy?.strategy,
      budgetRequired,
      hybrid.state?.fields,
      dynamicValues,
      hasBudget,
      hybridQuestionResult,
      isRealEstate,
      mergedCommonDraft,
      missingFields,
      realEstateLocationMissing,
      requestText,
      understandingCity,
      visibleCommonFieldKeys,
      visibleDynamicFields,
    ],
  );

  const readiness = useMemo(
    () =>
      computeRequestReadiness({
        hasTitle: Boolean(mergedCommonDraft.title.trim()),
        budgetRequired,
        hasBudget,
        locationBlocked: realEstateLocationMissing,
        locationBlockedReason: isRealEstate
          ? realEstateLocationError(realEstateLocation) ?? undefined
          : undefined,
        missingRequiredPublishFields: publishBlockingFields.map((f) => f.label),
        enrichableCount: enrichmentCandidates.length,
        completeness: brain.completeness,
      }),
    [
      brain.completeness,
      budgetRequired,
      enrichmentCandidates.length,
      hasBudget,
      isRealEstate,
      mergedCommonDraft.title,
      publishBlockingFields,
      realEstateLocation,
      realEstateLocationMissing,
    ],
  );

  const humanQuestions = useMemo(
    () =>
      toHumanQuestions(enrichmentCandidates, {
        strategy: brain.strategy?.strategy,
        requiredDynamicKeys,
        dynamicFields: visibleDynamicFields,
        maxVisible: enrichmentCandidates.length,
      }),
    [
      brain.strategy?.strategy,
      enrichmentCandidates,
      requiredDynamicKeys,
      visibleDynamicFields,
    ],
  );

  const humanPrompts = useMemo(() => {
    const map: Record<string, string> = {};
    for (const q of humanQuestions) {
      map[q.fieldKey] = q.humanPrompt;
    }
    return map;
  }, [humanQuestions]);

  /**
   * Kapsam dışı (arz ilanı) talepte hiçbir soru zamanlanmaz — kurucu kararı,
   * 2026-08-25. `resolveHybridQuestions` zaten susuyor; buradaki KÜRESEL
   * ÇEKİRDEK zamanlayıcısı (bütçe/konum/zaman) ayrı bir yoldan geldiği için
   * ölçümde hâlâ soru üretiyor ve panel "Yayına hazır" diyordu. İki otorite
   * de aynı kapsam kararını okur.
   */
  /**
   * TALEPTE İLETİŞİM BİLGİSİ (D-0031, 2026-09-23).
   *
   * Engel YOK: kullanıcı uyarılır ve seçer. Seçim yapılana kadar `null`
   * kalır; yayın yolunda gönderilmeyen seçim sunucuda "kaldır"a düşer.
   * Algılayıcı `contact-filter`ın kendisidir — ikinci bir algılayıcı yok.
   */
  const contactKinds = useMemo(
    () => describeContactInfo(hybrid.text ?? ""),
    [hybrid.text],
  );
  const [contactChoice, setContactChoice] = useState<ContactChoice | null>(null);
  // Reset this component's derived selection before committing a render of
  // contact-free text. The guard settles after one render; no effect cascade.
  if (contactKinds.length === 0 && contactChoice !== null) {
    setContactChoice(null);
  }
  const showContactNotice = contactKinds.length > 0 && contactChoice === null;

  /*
    ELLE YAZILAN BAŞLIK KALIR; ÜRÜNÜ ADLANDIRMIYORSA BİR KEZ SORULUR (kurucu,
    2026-12-02). Başlık kişinindir ve değiştirilmez. Yazdığı cümledeki
    adlandıran sözcüklerden hiçbirini taşımıyorsa ("acil lazım", "fiyat
    alabilir miyim") bunu söyleriz ve önerilen başlığı sunarız; "Böyle
    kalsın" derse o başlık için bir daha sorulmaz.
  */
  /*
    FARKLI ALANDAKİ İKİ ÜRÜN İÇİN AYRI TALEP ÖNERİLİR (kurucu, 2026-12-02).
    Yalnız önerir: kişi "Tek talepte kalsın" derse o cümle için bir daha
    sorulmaz. Karar `suggestSeparateRequests` içindedir.
  */
  const [separateKeptText, setSeparateKeptText] = useState<string | null>(null);
  const separateSuggestion = useMemo(
    () => (requestText.trim() && separateKeptText !== requestText ? suggestSeparateRequests(requestText) : null),
    [requestText, separateKeptText],
  );
  const [similarOpenRequest, setSimilarOpenRequest] = useState<{ id: string; title: string } | null>(null);
  const [manualTitleKept, setManualTitleKept] = useState<string | null>(null);
  const manualTitleNeedsName =
    titleManuallyEdited &&
    commonDraft.title.trim() !== "" &&
    manualTitleKept !== commonDraft.title &&
    !titleNamesWhatWasWritten(commonDraft.title, requestText, commonDraft.city || understandingCity || "");

  const composerOutOfScope =
    isUnsupportedRequestScope(hybrid.state?.understanding?.requestScope?.value);

  const formAdvisor = useChatExtras(!handoff && !assistant.current && questionRoutingReady && activeCategoryId &&
    requestText.trim().length >= 3 && !composerOutOfScope ? {
      text: requestText.trim(), category: activeCategoryId, city: mergedCommonDraft.city,
      quantity: mergedCommonDraft.quantity, delivery: mergedCommonDraft.delivery, budget: mergedCommonDraft.budget,
      details: Object.entries(manualValues).filter(([,v])=>v).map(([k,v])=>k+" · "+v).join("\n"), answers: [],
    } : null, !handoff);
  // Only carry answers confirmed in this chat. Never import an unrelated latest
  // server conversation on the way from the chat to publication.
  const publishedReplies = handoff
    ? (requestText.trim() === handoff.text.trim() ? handoff.assistantReplies ?? [] : [])
    : assistant.current?.replies ?? assistant.current?.turns ?? formAdvisor.answers;

  /*
    SORU EDİTÖRÜ (kurucu, 2026-12-06: "editörü siteye bağla"). Kural
    motorunun sorularını bu talebe göre budar: anlamsız isteğe bağlı soru
    sorulmaz, ürün için hiç geçerli olmayan seçenek gösterilmez
    (question-edit-apply.ts). Gecikir ya da kapalıysa sorular olduğu gibi kalır.
  */
  const editorNeedType =
    hybrid.state?.fields.needType?.kind === "VALUE" ? String(hybrid.state.fields.needType.value ?? "") || null : null;
  const questionEdit = useQuestionEditor({
    text: requestText,
    categoryId: activeCategoryId,
    needType: editorNeedType,
    ready:
      !hybrid.isSyncing &&
      categoryConfident &&
      !composerOutOfScope &&
      !assistantProductQuestions &&
      (understanding.rawInput ?? "").trim() === requestText.trim(),
  });
  const editorSkippedKeys = useMemo(
    () => editorSkippedKeysFor(questionEdit, [...answeredQuestionKeys, ...questionDisplay.keys]),
    [questionEdit, answeredQuestionKeys, questionDisplay.keys],
  );

  const focusedQuestionSchedule = useMemo(() => {
    if (composerOutOfScope) {
      return {
        visible: [],
        recommended: [],
        remainingCriticalCount: 0,
        remainingOptionalCount: 0,
        canEnterReview: false,
        blockingFieldKeys: [],
        blockingLabels: [],
        phase: "detail" as const,
        phaseHeading: PHASE_HEADINGS.detail,
      };
    }
    /* Rehber geldikçe sorular yeniden hesaplanır (rehber kayıt defterindedir). */
    void productGuideRevision;
    const live = understandingMatchesComposerText({
      composerText: requestText,
      understandingRawInput: understanding.rawInput,
      isSyncing: hybrid.isSyncing,
    });
    if (!live || !requestText.trim()) {
      return scheduleComposerQuestions({
        productQuestionsPending: true,
        categoryId: activeCategoryId,
        candidates: [],
        values: {},
      });
    }
    const needTypeField = hybrid.state?.fields.needType;
    const needType =
      needTypeField?.kind === "VALUE"
        ? String(needTypeField.value ?? "")
        : null;
    const locationMode =
      (manualValues.locationMode ?? "").trim().toLocaleLowerCase("tr-TR") ||
      (dynamicValues.locationMode ?? "").trim().toLocaleLowerCase("tr-TR") ||
      (hybrid.state?.fields.locationMode?.kind === "VALUE" ? String(hybrid.state.fields.locationMode.value ?? "") : "");
    const isRemoteService =
      locationMode === "remote" ||
      locationMode === "uzaktan" ||
      locationMode === "uzaktan uygun";

    return scheduleComposerQuestions({
      optionalProductQuestionsManagedExternally: assistantProductQuestions,
      assistantQuestionsPending: productQuestionsPending,
      verifiedOutsideProduct,
      categoryId: activeCategoryId,
      needType,
      rawText: requestText,
      candidates: enrichmentCandidates,
      values: {
        title: mergedCommonDraft.title,
        quantity: mergedCommonDraft.quantity,
        city: isRealEstate
          ? realEstateLocation.il || understandingCity
          : mergedCommonDraft.city || understandingCity,
        delivery: mergedCommonDraft.delivery,
        budget: mergedCommonDraft.budget,
        ...Object.fromEntries(
          Object.entries(dynamicValues).map(([k, v]) => [k, String(v ?? "")]),
        ),
        // Canonical RE listing must win over empty dynamic bags
        listingType:
          (hybrid.state?.fields.listingType?.kind === "VALUE"
            ? String(hybrid.state.fields.listingType.value ?? "")
            : "") ||
          (understanding.attributes?.listingType?.value != null
            ? String(understanding.attributes.listingType.value)
            : "") ||
          (dynamicValues.listingType
            ? String(dynamicValues.listingType)
            : ""),
        roomCount:
          (hybrid.state?.fields.roomCount?.kind === "VALUE"
            ? String(hybrid.state.fields.roomCount.value ?? "")
            : "") ||
          (understanding.attributes?.roomCount?.value != null
            ? String(understanding.attributes.roomCount.value)
            : "") ||
          (dynamicValues.roomCount ? String(dynamicValues.roomCount) : ""),
        locationMode:
          manualValues.locationMode ??
          dynamicValues.locationMode ??
          (isRemoteService ? "remote" : undefined),
      },
      fieldStates: {
        ...Object.fromEntries(
          Object.entries(hybrid.state?.fields ?? {}).map(([key, field]) => [
            key,
            {
              kind: field?.kind,
              value:
                field?.kind === "VALUE"
                  ? String(field.value ?? "")
                  : field?.kind === "ANY"
                    ? "no_preference"
                    : null,
              // KB-17: kaynak taşınmazsa scheduler çıkarımı cevap sanar.
              provenance: field?.provenance ?? null,
            },
          ]),
        ),
        ...(mergedCommonDraft.quantity.trim()
          ? {
              quantity: {
                kind: "VALUE" as const,
                value: mergedCommonDraft.quantity,
                provenance: "EXPLICIT_BROWSE" as const,
              },
            }
          : {}),
        ...(commonDraft.budget.trim()
          ? {
              budget: {
                kind: "VALUE" as const,
                value: mergedCommonDraft.budget,
                provenance: "EXPLICIT_BROWSE" as const,
              },
            }
          : {}),
        ...(commonDraft.city.trim()
          ? {
              city: {
                kind: "VALUE" as const,
                value: mergedCommonDraft.city,
                provenance: "EXPLICIT_BROWSE" as const,
              },
            }
          : {}),
      },
      answeredKeys: answeredQuestionKeys,
      shownTopicKeys: questionDisplay.keys,
      activeShownTopicKey: questionDisplay.active,
      optionalSkippedKeys: skippedQuestionKeys,
      editorSkippedKeys,
      realEstateLocationComplete: isRealEstate
        ? !realEstateLocationMissing
        : undefined,
      isRemoteService,
    });
  }, [
    editorSkippedKeys,
    activeCategoryId,
    assistantProductQuestions,
    productQuestionsPending,
    verifiedOutsideProduct,
    answeredQuestionKeys,
    questionDisplay,
    composerOutOfScope,
    dynamicValues,
    enrichmentCandidates,
    hybrid.isSyncing,
    hybrid.state?.fields,
    isRealEstate,
    manualValues.locationMode,
    mergedCommonDraft.budget,
    mergedCommonDraft.city,
    mergedCommonDraft.delivery,
    mergedCommonDraft.quantity,
    mergedCommonDraft.title,
    realEstateLocation.il,
    realEstateLocationMissing,
    requestText,
    skippedQuestionKeys,
    understanding.rawInput,
    understandingCity,
    productGuideRevision,
  ]);

  /**
   * SORU BAĞLAMI — NORMAL SORU İLE DÜZELTME SORUSU İÇİN TEK OKUMA.
   *
   * Bu dört değer daha önce yalnız `focusedQuestions` içinde okunuyordu;
   * düzeltme yüzeyi kendi (eksik) bağlamını kuruyordu ve iki yüzey
   * ayrışabiliyordu. Tek memo, ayrışmayı yapısal olarak imkânsız kılar.
   */
  const questionContext = useMemo(() => {
    const valueOf = (key: string) => {
      const f = hybrid.state?.fields[key];
      return f?.kind === "VALUE" ? String(f.value ?? "") : null;
    };
    return {
      productType:
        valueOf("productType") ??
        valueOf("serviceType") ??
        valueOf("solutionType") ??
        valueOf("applianceType") ??
        valueOf("furnitureType") ??
        valueOf("babyProductType") ??
        valueOf("kitchenProductType") ??
        valueOf("machineType"),
      brand: valueOf("brand"),
      needType: valueOf("needType"),
      listingType: valueOf("listingType"),
      isRemoteService:
        valueOf("locationMode") === "remote" ||
        (manualValues.locationMode ?? "").toLocaleLowerCase("tr-TR") ===
          "remote",
    };
  }, [hybrid.state?.fields, manualValues.locationMode, requestText]);

  /*
    ÖNCE YAYINI KİLİTLEYEN SORULAR, SONRA MAİRA'NIN İSTEĞE BAĞLI SORUSU
    (kurucu, 2026-11-30). Maira'nın ürün sorusu bütün soru listesinin yerine
    geçiyordu; kişi isteğe bağlı soruları bitirmeden bütçe ve konumu
    göremiyor, yayın da Maira bitene kadar kapalı kalıyordu. Zorunlu soru
    varsa o sorulur; Maira'nın sorusu ondan sonra, atlanabilir olarak gelir.
  */
  const requiredQuestionWaiting = focusedQuestionSchedule.visible.some((q) =>
    focusedQuestionSchedule.blockingFieldKeys.includes(q.fieldKey),
  );
  const focusedQuestions = useMemo<FocusedQuestion[]>(() => {
    if (assistantProductQuestions && questionRoutingReady && assistant.current?.question && !assistant.busy && !composerOutOfScope && !requiredQuestionWaiting) {
      const q = assistant.current.question;
      const choiceOptions = (q.options ?? [])
        .map((opt) => opt.trim())
        .filter((opt) => opt.length > 0 && !/^(fark\s*etmez|diğer|bilmiyorum|geç|bu konuyu geç)$/iu.test(opt))
        .slice(0, 5)
        .map((opt) => ({ label: opt, value: opt }));
      return [{ fieldKey: `assistant:${q.id}`, label: "Ürün tercihin", reason: q.reason,
        humanPrompt: q.text, mairaPrompt: q.text, placeholder: q.example, helper: `${q.reason} Örnek cevap: ${q.example}`,
        fieldClass: "OPTIONAL", importance: "optional", inputType: choiceOptions.length > 0 ? "select" : "text",
        publishImpact: 0, matchingImpact: 0, priceImpact: 0, confidenceImpact: 0, priorityScore: 1,
        allowUnknown: true, allowDontCare: true,
        escapeChoices: [{ label: "Bu konuyu geç", value: "skip" }],
        control: {
          controlType: choiceOptions.length > 0 ? "single_choice" : "text_fallback",
          options: choiceOptions,
          softOptions: [{ label: "Bu konuyu geç", value: "skip", soft: true }],
          allowCustom: true,
          customLabel: "Diğer (kendin yaz)",
          commitOnSelect: choiceOptions.length > 0,
          placeholder:
            choiceOptions.length > 0
              ? "Yukarıdaki seçimler dışında bir tercihiniz varsa yazın"
              : q.example,
        },
      } satisfies FocusedQuestion];
    }
    const hybridByKey = new Map(
      enrichmentCandidates.map((c) => [c.fieldKey, c]),
    );
    return applyEditToQuestionOptions(
      focusedQuestionSchedule.visible.map((q) =>
        scheduledToFocusedQuestion(q, hybridByKey.get(q.fieldKey), {
          productType: questionContext.productType,
          needType: questionContext.needType,
          brand: questionContext.brand,
          isRemoteService: questionContext.isRemoteService,
          listingType: questionContext.listingType,
        }),
      ),
      questionEdit,
    );
  }, [
    assistantProductQuestions, questionRoutingReady, assistant.current, assistant.busy, composerOutOfScope, requiredQuestionWaiting,
    enrichmentCandidates,
    focusedQuestionSchedule.visible,
    questionContext,
    questionEdit,
  ]);

  /*
    ÖNE ÇIKARILAN SORULAR (kurucu, 2026-12-02): "ne sorulması gerektiğini
    bilip onları sormamız lazım, gereksizleri de sormamamız lazım." Liste
    zamanlayıcıdan gelir (`recommended-questions`); sayfa yalnız gösterir.
    Bu sorular "Detay ekle" kutusunda sırayla açılır ve yayını tutmaz.
  */
  const recommendedQuestions = useMemo(() => {
    const hybridByKey = new Map(enrichmentCandidates.map((c) => [c.fieldKey, c]));
    return applyEditToQuestionOptions(
      focusedQuestionSchedule.recommended.map((q) =>
        scheduledToFocusedQuestion(q, hybridByKey.get(q.fieldKey), {
          productType: questionContext.productType,
          needType: questionContext.needType,
          brand: questionContext.brand,
          isRemoteService: questionContext.isRemoteService,
          listingType: questionContext.listingType,
        }),
      ),
      questionEdit,
    );
  }, [enrichmentCandidates, focusedQuestionSchedule.recommended, questionContext, questionEdit]);


  const composerReadiness = useMemo(
    () =>
      computeComposerPublishReadiness({
        hasUsableText: Boolean(requestText.trim()),
        schedule: focusedQuestionSchedule,
        realEstateLocationComplete: isRealEstate
          ? !realEstateLocationMissing
          : undefined,
        categoryId: activeCategoryId,
        quantityValue: mergedCommonDraft.quantity,
        verifiedOutsideProduct,
        needType: canonicalNeedType,
        rawText: requestText,
        budgetValue: mergedCommonDraft.budget,
        cityValue: isRealEstate
          ? realEstateLocation.il
            ? `${realEstateLocation.il}${realEstateLocation.ilce ? ` / ${realEstateLocation.ilce}` : ""}`
            : understandingCity
          : mergedCommonDraft.city || understandingCity,
        locationMode:
          manualValues.locationMode ??
          dynamicValues.locationMode ??
          (hybrid.state?.fields.locationMode?.kind === "VALUE" ? String(hybrid.state.fields.locationMode.value ?? "") : null),
        // Kapsam kararı anlama katmanından gelir (kurucu kararı, 2026-08-25):
        // arz ilanında review/publish açılmaz.
        requestScope:
          hybrid.state?.understanding?.requestScope?.value ?? null,
        tileStopLabel: hybrid.tileStopLabel,
        listingTypeKnown: Boolean(questionContext.listingType),
      }),
    [
      hybrid.tileStopLabel,
      questionContext.listingType,
      activeCategoryId,
      dynamicValues.locationMode,
      focusedQuestionSchedule,
      verifiedOutsideProduct,
      isRealEstate,
      manualValues.locationMode,
      mergedCommonDraft.budget,
      mergedCommonDraft.quantity,
      mergedCommonDraft.city,
      realEstateLocation.il,
      realEstateLocation.ilce,
      realEstateLocationMissing,
      requestText,
      canonicalNeedType,
      understandingCity,
      hybrid.state?.understanding?.requestScope?.value,
      hybrid.state?.fields.locationMode,
    ],
  );

  /**
   * MOBİL GÖRÜNÜRLÜK — İKİ KAPI, TEK KARAR (2026-08-26).
   *
   * Mobilde AI companion iki kapının arkasındadır: onu taşıyan dış
   * `<details>` ("Bilgileri düzenle") ve `aiCompanionOpen` ile yönetilen iç
   * panel. Tarayıcı ölçümü ikisinin ayrı ayrı kapalı kalabildiğini gösterdi:
   * eksik alan rehberliği ve kapsam dışı açıklaması DOM'da üretiliyor ama
   * kullanıcıya hiç görünmüyordu, çünkü bu iki sinyal `publishError`
   * üretmez ve akordeon yalnız ona bakıyordu.
   *
   * Karar TEK yerde verilir ve her iki kapı da aynı değeri kullanır. İki
   * kapı ayrı ifadeler taşırsa biri açılıp diğeri kapalı kalabilir —
   * ölçülen kusur tam olarak buydu.
   *
   * Görünürlük TÜRETİLİR, effect ile senkronize edilmez: kullanıcının kendi
   * açma/kapama tercihi (`aiCompanionOpen`) korunur, zorunlu sinyaller ise
   * onu GEÇİCİ olarak geçersiz kılar. İkisi birbirini state üzerinden
   * sessizce ezmez.
   *
   * ZORLA AÇMA GEÇİCİDİR. Her sinyal, panelin o sinyali gerçekten çizdiği
   * koşulun aynısına bağlanır; aksi hâlde panel kapanamaz hâle gelir.
   * `publishGuidanceAttempted` hiçbir yerde `false`'a dönmez — çıplak
   * kullanılsaydı kullanıcının ilk yayın denemesinden sonra akordeon ve
   * companion kalıcı olarak açık kalır, kapatma düğmesi sessizce
   * etkisizleşirdi. Bu yüzden rehberlik sinyali rehberliğin kendi render
   * koşuluyla (`attempted && missingLabels.length > 0`) eşleşir ve eksik
   * alan doldurulunca zorlama kendiliğinden kalkar.
   *
   * KAPSAM DIŞI BİLDİRİMİ BU KARARA GİRMEZ. "Kapsam dışı açıklaması mobilde
   * görünmüyor" ölçümü bir YANLIŞ POZİTİFTİ (`checkVisibility()` bu sayfada
   * güvenilmez sonuç veriyor). Bildirim `<details>` ağacının dışında, ana
   * composer kartında çizilir ve her iki kapıdan bağımsız olarak zaten
   * görünürdür; doğrulayıcı bunu yapısal olarak sabitler. Kapsam güvenliği
   * ayrı eksende durur: `UNSUPPORTED_SUPPLY` talep publish/create yoluna hiç
   * girmez. Companion'ı bunun için zorla açmak, yanlış bir ölçümden doğan
   * gereksiz bir davranışı kalıcılaştırmak olurdu.
   */
  const publishSignalDemandsAttention =
    Boolean(publishError) ||
    (publishGuidanceAttempted && missingPublishLabels.length > 0);
  const effectiveAiCompanionOpen =
    aiCompanionOpen || publishSignalDemandsAttention;

  /**
   * TASLAĞI GERİ YÜKLE. Üyelik dönüşü ve yarım kalan talep aynı yoldan
   * geçer (kurucu, 2026-08-23 ve 2026-12-06). Kişinin kutucuktan verdiği
   * kanonik cevaplar cümle yeniden okunduktan sonra uygulanır
   * (`pendingAnswerReplay`); önce uygulanırsa okuma onları ezebilirdi.
   */
  const pendingAnswerReplayRef = useRef<DraftCanonicalAnswer[] | null>(null);
  function restoreDraftSnapshot(draft: RequestDraftSnapshot) {
    setPrintingHandoff(readPrintingHandoff(draft.printingHandoff));
    setManualValues(draft.manualValues ?? {});
    setPhotoReview(Boolean(draft.hadPhoto));
    setUserNote(typeof draft.userNote === "string" ? normalizeUserNote(draft.userNote) : "");
    if (draft.supplyAnswer === "BUYER") {
      setSupplyAnswerState({ answer: "BUYER", text: draft.text.trim() });
      hybrid.setSupplyRole({ role: "BUYER", text: draft.text.trim() });
    }
    if (draft.questionDisplay && Array.isArray(draft.questionDisplay.keys) && draft.questionDisplay.keys.every((key) => typeof key === "string")) {
      setQuestionDisplay({ keys: [...new Set(draft.questionDisplay.keys)], active: typeof draft.questionDisplay.active === "string" ? draft.questionDisplay.active : null });
    }
    setCommonDraft({
      title: "",
      quantity: "",
      city: "",
      delivery: "",
      budget: "",
      ...((draft.commonDraft ?? {}) as Partial<CommonDraft>),
    });
    const savedLocation = draft.realEstateDraft;
    const restoreManualLocation = Boolean(
      draft.cityTouched && savedLocation?.il && savedLocation.ilce &&
      realEstateLocationToCity(savedLocation) === draft.commonDraft?.city,
    );
    setRealEstateDraft(savedLocation ?? { il: "", ilce: "", mahalleler: [] });
    setRealEstateTouched(restoreManualLocation);
    setFocusedDraftByKey((current) => ({
      ...current,
      city: "",
      neighborhoods: restoreManualLocation ? JSON.stringify(savedLocation?.mahalleler ?? []) : "",
    }));
    if (draft.categoryOverride) setCategoryOverride(draft.categoryOverride);
    setCategoryLockedByUser(Boolean(draft.categoryLockedByUser));
    if (draft.categoryUserChoice) {
      setCategoryUserChoice(draft.categoryUserChoice as typeof categoryUserChoice);
    }
    setCityTouched(Boolean(draft.cityTouched));
    setBudgetTouched(Boolean(draft.budgetTouched));
    if (draft.answeredQuestionKeys?.length) setAnsweredQuestionKeys(draft.answeredQuestionKeys);
    if (draft.skippedQuestionKeys?.length) setSkippedQuestionKeys(draft.skippedQuestionKeys);
    pendingAnswerReplayRef.current = draft.canonicalAnswers?.length ? draft.canonicalAnswers : null;
    if (draft.categoryLockedByUser && draft.categoryOverride &&
        categories.some(category => category.id === draft.categoryOverride) &&
        (draft.chatSubcategory === null || typeof draft.chatSubcategory === "string")) {
      setChatSelection(draft.categoryOverride);
      hybrid.resetWithText(draft.text, readSelectedCategory(draft.text, draft.categoryOverride, draft.chatSubcategory));
    } else {
      hybrid.setText(draft.text);
    }
    setIntroDecided(true);
    setWizardStep(2);
    setAiCompanionOpen(true);
    if (draft.pendingPublish) setResumePublishPending(true);
  }

  /** Dönüşte önerilen yarım talep; kişi "Devam et" demeden yüklenmez. */
  const [savedDraft, setSavedDraft] = useState<RequestDraftSnapshot | null>(null);

  // Üyelik dönüşü: saklanan taslağı geri yükle (kurucu, 2026-08-23).
  useEffect(() => {
    if (resumeAttemptedRef.current || handoff) return;
    resumeAttemptedRef.current = true;
    try {
      const raw = window.localStorage.getItem(PENDING_DRAFT_KEY);
      if (raw) window.localStorage.removeItem(PENDING_DRAFT_KEY);
      const pending = parseRequestDraft(raw, Date.now(), PENDING_DRAFT_TTL_MS);
      try {
        const photo = takeLoginPhoto(window.sessionStorage, pending?.photoTicket);
        if (photo) requestPhotos.restore(photo);
      } catch {
        // Private browsing or a tab change may leave only the text draft.
      }
      // DIS SISTEM SENKRONIZASYONU. Kaynak React degil, tarayicinin
      // localStorage'idir: kullanici uye olmak icin sayfadan ayrildiginda
      // yazdigi metin ve verdigi cevaplar oraya birakilir. Bu effect onlari
      // React state'ine geri tasir. Deps [] ve resumeAttemptedRef ciftli
      // kilit oldugu icin tek turda bir kez calisir; anahtar okunur okunmaz
      // silindiginden tekrar veya yaris uretemez. Kaldirilirsa uyelikten
      // donen kullanicinin butun cevaplari sessizce kaybolur.
      if (pending) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        restoreDraftSnapshot(pending);
        return;
      }
      /* Yarım kalan talep yalnız boş sayfaya dönüşte önerilir. */
      if (queryFromHome) return;
      const saved = parseRequestDraft(window.localStorage.getItem(REQUEST_DRAFT_KEY), Date.now());
      if (saved) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSavedDraft(saved);
      } else {
        window.localStorage.removeItem(REQUEST_DRAFT_KEY);
      }
    } catch {
      /* bozuk taslak sessizce yok sayılır */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Geri yüklenen kutucuk cevapları cümle okunduktan sonra bir kez uygulanır.
  useEffect(() => {
    const answers = pendingAnswerReplayRef.current;
    if (!answers || hybrid.isSyncing || !hybrid.state) return;
    if ((understanding.rawInput ?? "").trim() !== requestText.trim()) return;
    pendingAnswerReplayRef.current = null;
    for (const answer of answers) {
      if (!isFieldValueKind(answer.kind)) continue;
      hybrid.applyQuickOption(answer.key, answer.value, answer.kind === "ANY", answer.kind);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hybrid.isSyncing, hybrid.state, understanding.rawInput, requestText]);

  /**
   * YARIM KALAN TALEP OTOMATİK SAKLANIR (kurucu, 2026-12-06). Kişi
   * kutuya yazmaya başladıktan sonra her değişiklik kısa bir beklemeyle
   * tarayıcıya yazılır; talep yayınlanınca ya da cümle silinince taslak
   * kalkar. Sunucuya bir şey gitmez.
   */
  const draftCanonicalAnswers = useMemo(
    () => draftAnswersFromFields(hybrid.state?.fields),
    [hybrid.state?.fields],
  );
  const saveDraftNowRef = useRef<() => void>(() => {});
  useEffect(() => {
    saveDraftNowRef.current = () => {
      try {
        if (publishSuccess || (introDecided && !requestText.trim())) {
          window.localStorage.removeItem(REQUEST_DRAFT_KEY);
          return;
        }
        if (requestText.trim().length < 3) return;
        if (pendingAnswerReplayRef.current) return;
        const snapshot: RequestDraftSnapshot = {
          v: 1,
          savedAt: Date.now(),
          hadPhoto: requestPhotos.count > 0 || photoReview,
          text: requestText,
          printingHandoff,
          chatSubcategory,
          manualValues,
          userNote,
          commonDraft,
          realEstateDraft,
          categoryOverride,
          categoryLockedByUser,
          categoryUserChoice,
          cityTouched,
          budgetTouched,
          questionDisplay,
          supplyAnswer: supplyAnswer === "BUYER" ? "BUYER" : undefined,
          chatAnswers,
          canonicalAnswers: draftCanonicalAnswers,
          answeredQuestionKeys,
          skippedQuestionKeys,
        };
        window.localStorage.setItem(REQUEST_DRAFT_KEY, JSON.stringify(snapshot));
      } catch {
        /* depolama kapalıysa taslak tutulmaz, akış değişmez */
      }
    };
    const timer = window.setTimeout(() => saveDraftNowRef.current(), 700);
    return () => window.clearTimeout(timer);
  }, [
    publishSuccess, introDecided, requestText, printingHandoff, manualValues, userNote, commonDraft, realEstateDraft, requestPhotos.count, photoReview,
    categoryOverride, categoryLockedByUser, categoryUserChoice, cityTouched, budgetTouched,
    questionDisplay, supplyAnswer, draftCanonicalAnswers, answeredQuestionKeys, skippedQuestionKeys, chatSubcategory, chatAnswers,
  ]);
  /* Sayfadan çıkarken bekleyen son değişiklik de yazılır. */
  useEffect(() => {
    const flush = () => saveDraftNowRef.current();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);

  /** Geri tuşu: başlamış ve yayınlanmamış talepte önce sorulur. */
  const leaveGuard = useLeaveGuard(
    shouldGuardLeave({ text: requestText, started: introDecided || requestText.trim().length >= 3, published: Boolean(publishSuccess) }),
  );

  // Taslak hazır olunca kaldığı yerden otomatik yayınla (tek deneme).
  useEffect(() => {
    // DIS SISTEM SENKRONIZASYONU + TEK-ATIS LATCH. Beklenen olay React
    // icinden gelmiyor: anlama motorunun asenkron sindirimi bitip rawInput
    // metinle esitlendiginde tetikleniyor. Karar decideResumePublishAction
    // icinde saf olarak verilir; burasi yalnizca uygulayicidir.
    applyResumePublishAction(
      decideResumePublishAction({
        pending: resumePublishPending,
        isSyncing: hybrid.isSyncing,
        understandingRawInput: understanding.rawInput,
        composerText: requestText,
        // KAPSAM KAPISI, kanonik otoriteden okunur. Arz ilani yayin yoluna
        // HIC girmez: karar `blocked` doner, latch soner ama publish
        // denenmez. Bestecinin kapsam disi rehberligi zaten kosulsuz
        // gorunur oldugu icin kullanici cikmaza sokulmaz.
        requestScope: understanding.requestScope?.value ?? null,
      }),
      {
        // Latch YALNIZ karar bunu istediginde kapanir; beklerken acik
        // kalir, boylece niyet kaybolmaz ve denemeden sonra tekrarlanmaz.
        closeLatch: () => setResumePublishPending(false),
        // Yayina uygunluk denemeyi IPTAL ETMEZ: butce ya da konum eksikse
        // handlePublishAttempt bunu eksik alan rehberligine cevirir. Eski
        // davranista latch sonuyor ama hicbir sey yapilmiyordu; kullanici
        // yayinlama niyetiyle uye olup donuyor ve hicbir sey gormuyordu.
        attemptPublish: handlePublishAttempt,
        // Basarisiz deneme SESSIZCE YUTULMAZ. Latch bilerek geri acilmaz
        // (otomatik tekrar sonsuz donguye doner); bunun yerine kullaniciya
        // gorunur bir hata gosterilir ve companion acilir, boylece kendi
        // yeniden deneme yolu acik kalir.
        onAttemptFailed: (error) => {
          console.error("[resume-publish] yayin denemesi basarisiz", error);
          surfacePublishFailure(
            error instanceof Error && error.message
              ? error.message
              : "Talebiniz yayınlanamadı. Lütfen tekrar deneyin.",
          );
        },
      },
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    resumePublishPending,
    hybrid.isSyncing,
    requestText,
    understanding.rawInput,
    understanding.requestScope?.value,
  ]);

  const categoryGuidance = useMemo(() => {
    const live = understandingMatchesComposerText({
      composerText: requestText,
      understandingRawInput: understanding.rawInput,
      isSyncing: hybrid.isSyncing,
    });
    if (!live) return null;
    const guidance = buildCategoryGuidance({
      understanding,
      rawText: requestText,
      categoryConfident,
      userLocked: categoryLockedByUser,
    });
    if (!guidance) return null;
    const candidates = guidance.candidates.filter((candidate) => categories.some((category) => category.id === candidate.slug));
    return { ...guidance, candidates, allowMultiSelect: guidance.allowMultiSelect && candidates.length > 1 };
  }, [
    categories,
    categoryConfident,
    categoryLockedByUser,
    hybrid.isSyncing,
    requestText,
    understanding,
  ]);

  /**
   * KATEGORİ ONAY ADIMI (kurucu, 2026-09-12). Motor güvenle karar verdiğinde
   * bile önce sorulur: "Bunu X olarak değerlendiriyorum, doğru mu?" Model tek
   * yerden kurulur; standart kart da Maira da AYNI nesneyi çizer. Belirsiz
   * durumda bu adım yoktur, rehberlik kartı (`categoryGuidance`) sürer.
   */
  /*
    ÖNCE NE İSTENDİĞİ, SONRA KATEGORİ (kurucu, 2026-11-30). Yalnız marka
    yazıldığında ("dyson", "samsung") kategori yalnız markadan tahmin
    edilir; önce kategoriyi onaylatmak kişiye "Samsung → Beyaz Eşya" gibi
    yanlış bir karar verdirir. Ürün sorusu açıkken kategori adımı beklemez,
    sırayı ürün sorusuna bırakır; cevaptan sonra talep yeniden okunur ve
    kategori ondan gelir. Kullanıcının "Değiştir" ile açtığı adım etkilenmez.
  */
  const productIdentityPending = focusedQuestionSchedule.blockingFieldKeys.includes(
    PRODUCT_IDENTITY_KEY,
  );

  const categoryConfirmation = useMemo(() => {
    if (productIdentityPending) return null;
    /* Kural motoru eminse adım davetsiz sorulmaz; kart "Değiştir" ile açar. */
    if (!shouldAskCategoryUnprompted({ ruleConfident: schemaCategory.confident, aiAgrees: categoryAgreedByAi, aiDecides: categoryDecidedByAi })) return null;
    const live = understandingMatchesComposerText({
      composerText: requestText,
      understandingRawInput: understanding.rawInput,
      isSyncing: hybrid.isSyncing,
    });
    if (!live) return null;
    const subLabel = displaySubcategoryLabel({
      categoryId: activeCategoryId,
      subcategorySlug: hybrid.state?.subcategorySlug,
      subcategories: selectedCategory.subcategories,
      browsePath: hybrid.browsePath,
    });
    return buildCategoryConfirmation({
      rawText: requestText,
      isSyncing: hybrid.isSyncing,
      categoryConfident: schemaCategory.confident || aiCategoryLeads,
      categoryLockedByUser,
      categoryUserChoice,
      /* Yapay zekâ önerdiyse "doğru mu?" onun kökünü sorar; onay o kökü seçer. */
      categoryId: aiCategoryDecision.kind === "propose" ? aiCategoryDecision.categoryId : activeCategoryId,
      displayLabelSafe: aiCategoryLeads ? true : schemaCategory.displayLabelSafe,
      subcategoryLabel: aiCategoryDecision.kind === "propose" ? null : subLabel,
    });
  }, [
    productIdentityPending,
    aiCategoryDecision,
    aiCategoryLeads,
    activeCategoryId,
    categoryLockedByUser,
    categoryUserChoice,
    hybrid.browsePath,
    hybrid.isSyncing,
    hybrid.state?.subcategorySlug,
    requestText,
    schemaCategory.confident,
    schemaCategory.displayLabelSafe,
    selectedCategory.subcategories,
    understanding.rawInput,
  ]);
  /**
   * MAIRA'DA BELİRSİZ DURUM (kurucu, 2026-09-12). Standart form kanonik
   * rehberlik kartını çizer; Maira aynı kararı kendi sahnesinde gösterir —
   * "Maira başka bir şey değil". Adaylar `categoryGuidance`'tan taşınır,
   * ikinci bir aday üretimi yoktur.
   */
  const categoryChoice = useMemo(() => {
    if (productIdentityPending) return null;
    if (categoryConfirmation) return null;
    if (categoryUserChoice) return null;
    if (assistantProductQuestions) return null;
    /* Yapay zekânın daha az emin önerisi de aday olur; kural motorunun adayları kalır. */
    const aiCandidate =
      aiCategoryDecision.kind === "candidate" ? getCategoryById(aiCategoryDecision.categoryId) : null;
    if (!aiCandidate && categoryGuidance?.mode === "roots") return null;
    const guidance = aiCandidate
      ? {
          candidates: [
            { slug: aiCandidate.id, label: aiCandidate.label, description: aiCandidate.description },
            ...(categoryGuidance?.candidates ?? []),
          ],
        }
      : categoryGuidance;
    if (!guidance) return null;
    return buildCategoryChoice({
      guidance,
      categoryId: activeCategoryId,
    });
  }, [
    productIdentityPending,
    aiCategoryDecision,
    activeCategoryId,
    assistantProductQuestions,
    categoryConfirmation,
    categoryGuidance,
    categoryUserChoice,
  ]);
  /**
   * GERİ AÇILAN KATEGORİ ADIMI (kurucu, 2026-09-26).
   *
   * `buildCategoryConfirmation` iki kapıyı kilit sayar: kullanıcı kategoriyi
   * elle seçtiyse (`categoryLockedByUser`) ya da rehberlikte bir karar
   * verdiyse (`categoryUserChoice`) adım KENDİLİĞİNDEN sorulmaz. O kapılar
   * "bu soruyu davetsiz sorma" der; kullanıcının karttaki "Değiştir"e
   * dokunması ise davetin ta kendisidir. Bu yüzden geri açılışta yalnız o iki
   * kapı kaldırılır — kategori kuralı, metin, kök listesi ve işleyici AYNI
   * kanonik kaynaktan gelir, ikinci bir kategori modeli kurulmaz.
   *
   * Motor emin değilse ya da etiket güvenle gösterilemiyorsa model yine
   * kurulmaz; o durumda "Değiştir" bugünkü davranışını sürdürür ve tam ekran
   * kategori panelini açar (bkz. `reopenCategoryStep`).
   */
  const categoryReopenModel = useMemo(() => {
    const live = understandingMatchesComposerText({
      composerText: requestText,
      understandingRawInput: understanding.rawInput,
      isSyncing: hybrid.isSyncing,
    });
    if (!live) return null;
    const subLabel = displaySubcategoryLabel({
      categoryId: activeCategoryId,
      subcategorySlug: hybrid.state?.subcategorySlug,
      subcategories: selectedCategory.subcategories,
      browsePath: hybrid.browsePath,
    });
    return buildCategoryConfirmation({
      rawText: requestText,
      isSyncing: hybrid.isSyncing,
      categoryConfident: schemaCategory.confident,
      categoryLockedByUser: false,
      categoryUserChoice: null,
      categoryId: activeCategoryId,
      displayLabelSafe: schemaCategory.displayLabelSafe,
      subcategoryLabel: subLabel,
    });
  }, [
    activeCategoryId,
    hybrid.browsePath,
    hybrid.isSyncing,
    hybrid.state?.subcategorySlug,
    requestText,
    schemaCategory.confident,
    schemaCategory.displayLabelSafe,
    selectedCategory.subcategories,
    understanding.rawInput,
  ]);
  /**
   * "Değiştir" bloğu geri açabilir mi? Model kurulamıyorsa düğme bugünkü
   * yolunu sürdürür; kullanıcı hiçbir durumda tıkladığı yerde boşluk görmez.
   */
  const categoryFixed = questionRoutingReady && !hybrid.isSyncing && !categoryLockedByUser &&
    ((schemaCategory.confident && detectedCategoryId === activeCategoryId) || categoryDecidedByAi ||
      (categoryAgreedByAi && Boolean(aiRouteReading?.highSignature)));
  const categoryReopenAvailable = categoryReopenModel !== null;
  const categoryReopenStep = categoryStepReopened ? categoryReopenModel : null;
  /** Maira'nın gördüğü TEK adım: onay, geri açılan onay ya da seçim. */
  const categoryStepForMaira =
    categoryConfirmation ?? categoryReopenStep ?? categoryChoice;
  const categoryRejected =
    categoryStepForMaira !== null &&
    categoryRejectedFor === (categoryStepForMaira.categoryId || "__choose__");

  const editableUnderstoodFacts = useMemo(() => {
    const live = understandingMatchesComposerText({
      composerText: requestText,
      understandingRawInput: understanding.rawInput,
      isSyncing: hybrid.isSyncing,
    });
    return enrichUnderstoodFacts({
      facts: live ? hybrid.understoodFacts : [],
      understanding,
      confirmedKeys: confirmedFactKeys,
      dismissedKeys: dismissedFactKeys,
      categoryId: activeCategoryId,
    });
  }, [
    activeCategoryId,
    confirmedFactKeys,
    dismissedFactKeys,
    hybrid.isSyncing,
    hybrid.understoodFacts,
    requestText,
    understanding,
  ]);

  const publishReviewModel = useMemo(() => {
    const reviewLocation = locationDisplayLabel(
      mergedCommonDraft.city.trim() || null,
    );
    const reviewBudget = budgetDisplayLabel(
      mergedCommonDraft.budget.trim() || null,
    );
    const prefs = filterReviewPreferences({
      preferences: editableUnderstoodFacts
        .filter((f) => f.key !== "needType")
        .slice(0, 8)
        .map((f) => ({
          key: f.key,
          label: f.label,
          value: f.displayValue,
        })),
      location: reviewLocation,
      budget: reviewBudget,
    });
    const uncertainItems = filterReviewUncertainties({
      items: editableUnderstoodFacts
        .filter((f) => f.tone === "check" || f.tone === "unsure")
        .map((f) => ({
          key: f.key,
          label: f.label,
          tone: f.tone as "check" | "unsure",
        })),
      cityValue: mergedCommonDraft.city,
      budgetValue: mergedCommonDraft.budget,
    });
    const summarySource =
      appliedProfessionalDescription && professionalText.trim()
        ? professionalText
        : requestText;
    return {
      summaryText: summarySource,
      rawInput: requestText,
      // Pro filtreleme kategori+alt kategori üzerinden satılır — özet de
      // "Otomotiv › Yedek Parça" gibi tam yolu göstermeli (kurucu, 2026-08-23).
      categoryLabel: schemaCategory.displayLabelSafe
        ? (() => {
            const subLabel = displaySubcategoryLabel({
              categoryId: activeCategoryId,
              subcategorySlug: hybrid.state?.subcategorySlug,
              subcategories: selectedCategory.subcategories,
              browsePath: hybrid.browsePath,
            });
            return subLabel
              ? `${selectedCategory.label} › ${subLabel}`
              : selectedCategory.label;
          })()
        : null,
      categoryUnresolved:
        !categoryConfident ||
        categoryUserChoice === "defer_to_talepo" ||
        categoryUserChoice === "none_of_these" ||
        categoryUserChoice === "other_domain",
      preferences: prefs,
      location: reviewLocation,
      timing: mergedCommonDraft.delivery.trim() || null,
      budget: reviewBudget,
      uncertainItems,
    };
  }, [
    appliedProfessionalDescription,
    categoryConfident,
    categoryUserChoice,
    editableUnderstoodFacts,
    mergedCommonDraft.budget,
    mergedCommonDraft.city,
    mergedCommonDraft.delivery,
    professionalText,
    requestText,
    schemaCategory.displayLabelSafe,
    selectedCategory.label,
    selectedCategory.subcategories,
    hybrid.state?.subcategorySlug,
    hybrid.browsePath,
    activeCategoryId,
  ]);

  const isHealthCategory =
    activeCategoryId === "health" ||
    activeCategoryId === "healthcare" ||
    /sağlık|saglik/i.test(selectedCategory.label);

  useEffect(() => {
    if (composerStartedRef.current) return;
    if (requestText.trim().length < 3) return;
    composerStartedRef.current = true;
    trackComposerEvent("composer_started", {
      hasQueryParam: Boolean(queryFromHome),
    });
  }, [queryFromHome, requestText]);

  useEffect(() => {
    if (focusedQuestions.length === 0) return;
    if (introDecided) {
      const shown = focusedQuestionSchedule.visible.find((q) => q.consumesProductTopic && focusedQuestions.some((f) => f.fieldKey === q.fieldKey));
      if (shown && (questionDisplay.active !== shown.fieldKey || !questionDisplay.keys.includes(shown.fieldKey))) {
        // Record an actual UI display, independently of answer/skip telemetry.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setQuestionDisplay((previous) => ({ keys: [...new Set([...previous.keys, shown.fieldKey])], active: shown.fieldKey }));
      }
    }
    trackComposerEvent("focused_question_shown", {
      count: focusedQuestions.length,
      keys: focusedQuestions.map((q) => q.fieldKey).join(","),
    });
  }, [focusedQuestions, focusedQuestionSchedule.visible, introDecided, questionDisplay]);

  useEffect(() => {
    if (!categoryGuidance) return;
    trackComposerEvent("category_clarification_shown", {
      candidateCount: categoryGuidance.candidates.length,
    });
  }, [categoryGuidance]);

  useEffect(() => {
    if (!categoryConfirmation) return;
    trackComposerEvent("category_confirmation_shown", {
      categoryId: categoryConfirmation.categoryId,
      hasSubcategory: categoryConfirmation.subcategoryLabel !== null,
    });
  }, [categoryConfirmation]);

  useEffect(() => {
    if (!requestText.trim()) {
      // GEREKLI ASAMA SIFIRLAMASI. Kullanici metni tamamen sildiginde asama
      // compose'a donmek ZORUNDA: aksi halde bos bir talep uzerinde review
      // ya da clarify ekraninda sikisir ve cikis yolu kalmaz. Bu bir
      // turetilmis deger degil, kullanici eylemine karsilik gelen tek yonlu
      // sifirlamadir; React ayni degerde bail-out yaptigi icin kaskad tek
      // render turuyla sinirlidir.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setUxStage("compose");
      return;
    }
    if (uxStage === "review") return;
    if (
      !hybrid.isSyncing &&
      (editableUnderstoodFacts.length > 0 ||
        categoryGuidance ||
        categoryConfirmation ||
        focusedQuestions.length > 0)
    ) {
      setUxStage("clarify");
    }
  }, [
    categoryConfirmation,
    categoryGuidance,
    editableUnderstoodFacts.length,
    focusedQuestions.length,
    hybrid.isSyncing,
    requestText,
    uxStage,
  ]);

  function applyCategoryGuidance(selection: CategoryGuidanceSelection) {
    const choice = categoryGuidanceToUserChoice(selection);
    setCategoryUserChoice(choice);

    if (selection.kind === "candidate") {
      setCategoryOverride(selection.slug);
      setCategoryLockedByUser(true);
      setGuidanceSelectedSlugs([selection.slug]);
      setShowOtherDomainInput(false);
      return;
    }

    if (selection.kind === "multi") {
      const primary = selection.slugs[0];
      if (primary) {
        setCategoryOverride(primary);
        setCategoryLockedByUser(true);
      }
      setGuidanceSelectedSlugs(selection.slugs);
      setShowOtherDomainInput(false);
      return;
    }

    // Actions
    setGuidanceSelectedSlugs([]);
    if (selection.action === "defer_to_talepo") {
      setCategoryOverride(null);
      setCategoryLockedByUser(false);
      setShowOtherDomainInput(false);
      return;
    }
    if (selection.action === "none_of_these") {
      /**
       * "BUNLARDAN HİÇBİRİ" KÖKLERİ AÇAR (2026-09-15). Maira'da "Bu değil"
       * 11 kök kategoriyi açıyordu; formda aynı dokunuş kartı kapatıp
       * kullanıcıyı kategorisiz bırakıyordu (ölçüldü). İki yüzey aynı
       * adımı yaşar: seçim kaydedilmez, kart kök ızgarasına döner;
       * "Vazgeç" adayları geri getirir.
       */
      setCategoryUserChoice(null);
      setCategoryOverride(null);
      setCategoryLockedByUser(false);
      setShowOtherDomainInput(false);
      setCategoryRejectedFor(categoryChoice?.categoryId || "__choose__");
      return;
    }
    if (selection.action === "other_domain") {
      setCategoryOverride(null);
      setCategoryLockedByUser(false);
      setShowOtherDomainInput(true);
    }
  }

  /**
   * Kategori onay dokunuşu — TEK işleyici, iki yüzey. "Evet" ve kök seçimi
   * mevcut `applyCategoryGuidance` yolundan geçer (picked_candidate + kilit);
   * "Bu değil" / "Vazgeç" yalnız görünümü değiştirir.
   */
  function applyCategoryConfirmation(action: CategoryConfirmationAction) {
    const step = categoryStepForMaira;
    if (!step) return;
    /*
      "Bu değil" ve "Vazgeç" bloğu KAPATMAZ, içindeki görünümü değiştirir —
      bu yüzden odak karta değil, yeni görünümün ilk denetimine geçer. Ölçüldü
      (`sonuc7/once-b1`): basılan düğme kalkınca odak gövdeye düşüyordu.
    */
    if (action.kind === "reject") {
      setCategoryRejectedFor(step.categoryId || "__choose__");
      trackComposerEvent("category_confirmation_rejected", {
        categoryId: step.categoryId,
        mode: step.mode,
      });
      focusInsideCategoryStep(
        '[data-testid^="category-root-"], [data-testid="category-confirmation-back"]',
      );
      return;
    }
    if (action.kind === "back") {
      setCategoryRejectedFor(null);
      focusInsideCategoryStep('[data-testid="category-confirmation-confirm"]');
      return;
    }
    const selection = categoryConfirmationToGuidanceSelection(step, action);
    if (!selection) return;
    trackComposerEvent(
      action.kind === "confirm"
        ? "category_confirmation_confirmed"
        : "category_root_picked",
      {
        categoryId: step.categoryId,
        mode: step.mode,
        pickedCategoryId:
          selection.kind === "candidate" ? selection.slug : undefined,
      },
    );
    setCategoryRejectedFor(null);
    applyCategoryGuidance(selection);
    /*
      ADIM KAPANIR, GERİ DÖNÜŞÜ KARTTA KALIR. Onaydan sonra blok kalkar; odak
      karttaki "Değiştir"e geçer, çünkü bloğu geri açan yer orasıdır.

      DUYURU SEÇİLEN KATEGORİYİ SÖYLER (ölçüldü, `sonuc7/once→sonra` ilk
      koşum): kök seçildiğinde cümle hâlâ EKRANDAKİ eski adımın etiketini
      ("Beyaz Eşya") okuyordu, oysa kullanıcı Emlak seçmişti. Etiket, seçilen
      kökün kanonik listedeki adından çözülür.
    */
    const secilenEtiket =
      action.kind === "pick_root"
        ? [...step.rootChoices, ...step.candidates].find(
            (choice) => choice.id === action.categoryId,
          )?.label ?? null
        : step.pathLabel || step.categoryLabel || null;
    closeCategoryStep(secilenEtiket);
  }

  /**
   * YUMUŞAK KAPANIŞI BAŞLATIR. Kalkan bloğun o anki çizimi dondurulur ve
   * hareket tablosundaki süre kadar çekilerek gösterilir. Azaltılmış hareket
   * isteniyorsa kapanış hiç kurulmaz — blok anında kalkar (hızlandırılmaz,
   * atlanır). Yalnız olay işleyicilerinden çağrılır.
   */
  function startSoftExit(name: string, node: ReactNode) {
    if (closingTimerRef.current !== null) {
      window.clearTimeout(closingTimerRef.current);
      closingTimerRef.current = null;
    }
    if (!node || prefersReducedMotion()) {
      setClosingBlock(null);
      return;
    }
    setClosingBlock({ name, node });
    closingTimerRef.current = window.setTimeout(() => {
      closingTimerRef.current = null;
      setClosingBlock(null);
    }, REVEAL_MS);
  }

  /**
   * KATEGORİ BLOĞU İÇİNDE ODAK. Blok kapanmadığında (yalnız görünümü
   * değiştiğinde) odak bloğun kendi içinde kalır; kullanıcı listenin başına
   * düşer, sayfanın başına değil.
   */
  function focusInsideCategoryStep(selector: string) {
    if (typeof window === "undefined") return;
    window.setTimeout(() => {
      const card = document.querySelector<HTMLElement>(
        '[data-testid="category-confirmation-card"]',
      );
      /*
        Seçim kipinde "Evet, doğru" yoktur; geri dönüşte odak ilk adaya düşer
        ki klavye kullanan kişi gövdeye fırlamasın.
      */
      (
        card?.querySelector<HTMLElement>(selector) ??
        card?.querySelector<HTMLElement>('[data-testid^="category-candidate-"]')
      )?.focus({ preventScroll: true });
    }, 0);
  }

  /**
   * KAPANAN KATEGORİ ADIMININ ARDINDAN. Bayrağı indirir, odağı karttaki
   * "Değiştir"e devreder ve kapanışı ekran okuyucuya duyurur. Kategori
   * kararına DOKUNMAZ.
   */
  function closeCategoryStep(pathLabel: string | null) {
    startSoftExit("kategori", categoryStepNode);
    setCategoryStepReopened(false);
    /*
      ADIM İZE KATLANIR (kurucu, 2026-09-27). Kapanan adım aktif adımın üstünde
      tek satırlık bir iz olarak durur; odak o ize devredilir ve duyuru geri
      dönüş yolunu artık en yakın denetimin adıyla söyler. Karttaki "Değiştir"
      aynı bloğu açmaya devam eder (D-0047) — iz onun yerine geçmez, ona
      daha yakın bir ikinci kapı olur.
    */
    setTrailOpenKey(null);
    setReturnFocusTo(TRAIL_CATEGORY_KEY);
    setClosedStepNotice(
      pathLabel
        ? `Kategori ${pathLabel} olarak kaydedildi ve adım katlandı. Değiştirmek için Kategori adımına dön.`
        : "Kategori kaydedildi ve adım katlandı. Değiştirmek için Kategori adımına dön.",
    );
  }

  /**
   * KARTTAKİ "DEĞİŞTİR" KAPANAN BLOĞU GERİ AÇAR (kurucu, 2026-09-26).
   *
   * Kanonik onay modeli kurulabiliyorsa aynı blok yeniden gösterilir; motor
   * emin değilse ya da etiket güvenli değilse blok kurulamaz ve bugünkü yol
   * korunur: tam ekran kategori paneli açılır. Alt kategori seçimi her iki
   * durumda da panelden yapılmaya devam eder.
   */
  function reopenCategoryStep() {
    if (categoryFixed) return;
    if (!categoryReopenAvailable) {
      setCategorySheet({ mode: "pick", root: null });
      return;
    }
    /*
      Bekleyen kapanış kopyası varsa hemen silinir: aksi hâlde geri açılan
      blokla çekilmekte olan kopya bir an yan yana durur ve odak/ölçüm
      sorgusu yanlış düğümü bulabilir.
    */
    startSoftExit("kategori", null);
    setCategoryStepReopened(true);
    setCategoryRejectedFor(null);
    setAskingFieldKey(null);
    setClosedStepNotice(null);
    trackComposerEvent("category_step_reopened", {
      categoryId: activeCategoryId,
    });
    if (typeof window !== "undefined") {
      window.setTimeout(() => {
        const el = document.querySelector<HTMLElement>(
          '[data-testid="category-confirmation-card"]',
        );
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
        el?.querySelector<HTMLElement>(
          '[data-testid="category-confirmation-confirm"]',
        )?.focus({ preventScroll: true });
      }, 80);
    }
  }

  /**
   * BİR ALANIN SORUSUNU GERİ AÇAR — TEK İŞLEYİCİ, İKİ YÜZEY (2026-09-27).
   *
   * Kart satırı (D-0047) ve katlanan iz AYNI fonksiyonu çağırır. Ayrı ayrı
   * yazılsalardı iki geri dönüş yolunun odağı, bayat duyuru temizliği ya da
   * kaydırma davranışı sessizce ayrışabilirdi; burada tek yol var.
   */
  function askCardField(fieldKey: string) {
    setAskingFieldKey(fieldKey);
    // Konum kendi seçicisinde, isteğe bağlı diğer sorular “Detay ekle” içinde açılır.
    if (fieldKey === "city") {
      setFocusedDraftByKey((current) => ({ ...current, city: "" }));
    } else if (!publishBlockingKeys.has(fieldKey)) setOptionalOpen(true);
    /*
      SATIRDAN/İZDEN GERİ AÇILAN SORU (kurucu, 2026-09-26). Bir önceki
      kapanışın duyurusu silinir — yoksa canlı bölge "Kategori kaydedildi"
      derken ekranda bütçe sorusu duruyordu (ölçüldü, `sonuc7/sonra-a4` ilk
      koşum). Odak da açılan bloğun ilk denetimine geçer: geri dönüş yalnız
      görünür değil, ulaşılabilir olmalı.
    */
    setClosedStepNotice(null);
    setCategoryStepReopened(false);
    startSoftExit("soru", null);
    if (typeof window !== "undefined") {
      window.setTimeout(() => {
        const blok = document.querySelector<HTMLElement>(
          '[data-testid="composer-questions"]',
        );
        if (fieldKey === "city") {
          // İl aramasını otomatik odaklamak telefonda klavyeyi açıp listeyi örter.
          const picker = blok?.querySelector<HTMLElement>('[data-testid="control-location-picker"]');
          if (picker) {
            picker.focus({ preventScroll: true });
            picker.scrollIntoView({ behavior: "instant", block: "center" });
            return;
          }
        }
        if (window.innerWidth < 920) {
          blok?.scrollIntoView({ behavior: "smooth", block: "center" });
        }
        blok
          ?.querySelector<HTMLElement>(
            'input:not([type="hidden"]), textarea, select, button:not([disabled])',
          )
          ?.focus({ preventScroll: true });
      }, 60);
    }
  }

  /**
   * CÜMLE İZİ = BUGÜNKÜ "CÜMLEMİ DÜZENLE" YOLU (kurucu, 2026-09-27).
   *
   * Sayfanın en altındaki ikincil bağlantı kalktı ve yerine ilk iz geçti;
   * ARKASINDAKİ YOL AYNI. Yeni bir yeniden-anlama mantığı yazılmadı: kullanıcı
   * başlangıç ekranına döner, cümlesini düzeltir ve akış yeniden okunur.
   */
  function editSentence() {
    setTrailOpenKey(null);
    setIntroDecided(false);
    setReadingPhase("quote");
  }

  /**
   * İZE DOKUNMA — KATLANMANIN TERSİ. Kategori ve cevap izleri adımı YERİNDE
   * açar; cümle izi başlangıç ekranına döner (yukarıdaki gerekçe). Her dal
   * kendi kanonik geri dönüş yolunu çağırır, ikinci bir yol açılmaz.
   */
  function openTrailEntry(entry: StepTrailEntry) {
    if (entry.kind === "sentence") {
      editSentence();
      return;
    }
    if (entry.kind === "category") {
      /*
        Kanonik onay modeli kurulamıyorsa `reopenCategoryStep` tam ekran
        paneli açar; o durumda yerinde açılacak bir blok yoktur ve iz açık
        işaretlenmez — kullanıcı boşluğa dokunmuş olmaz.
      */
      setTrailOpenKey(categoryReopenAvailable ? TRAIL_CATEGORY_KEY : null);
      reopenCategoryStep();
      return;
    }
    setTrailOpenKey(entry.key);
    askCardField(entry.key);
  }

  function applyClarification(option: ClarificationOption) {
    // Legacy companion path — keep for field-level clarification only.
    if (option.categoryId) {
      setCategoryOverride(option.categoryId);
      setCategoryLockedByUser(true);
      setCategoryUserChoice("picked_candidate");
      setGuidanceSelectedSlugs([option.categoryId]);
    }
    if (option.fieldKey && option.value != null) {
      setManualValues((current) => ({
        ...current,
        [option.fieldKey!]: option.value!,
      }));
      setConfirmedFactKeys((keys) =>
        keys.includes(option.fieldKey!) ? keys : [...keys, option.fieldKey!],
      );
    }
  }

  const showBudgetActions =
    visibleCommonFieldKeys.has("budget") &&
    isBudgetMeaningfulForStrategy(brain.strategy?.strategy) &&
    isMarketRangeReliable({
      marketMedian: brain.marketIntelligence?.marketRange?.median,
      overallConfidenceLevel: brain.marketIntelligence?.overallConfidence?.level,
    });

  useEffect(() => {
    let frame: number | null = null;
    const syncAiPanelWithPage = () => {
      frame = null;
      if (window.innerWidth < 1024) {
        aiPanelNaturalTopRef.current = null;
        aiPanelOffsetRef.current = 0;
        setAiPanelScrollOffset(0);
        return;
      }

      const panel = aiPanelFollowRef.current;
      if (!panel) return;

      if (aiPanelNaturalTopRef.current == null) {
        aiPanelNaturalTopRef.current =
          panel.getBoundingClientRect().top +
          window.scrollY -
          aiPanelOffsetRef.current;
      }

      const nextOffset = Math.max(
        0,
        window.scrollY - aiPanelNaturalTopRef.current,
      );
      aiPanelOffsetRef.current = nextOffset;
      setAiPanelScrollOffset(Math.round(nextOffset));
    };
    const onScroll = () => {
      if (frame == null) frame = window.requestAnimationFrame(syncAiPanelWithPage);
    };

    syncAiPanelWithPage();
    window.addEventListener("scroll", onScroll, { passive: true });
    const onResize = () => {
      aiPanelNaturalTopRef.current = null;
      syncAiPanelWithPage();
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      if (frame != null) window.cancelAnimationFrame(frame);
    };
  }, []);

  function applyExampleChip(example: string) {
    hybrid.resetWithText(example);
    clearCategoryOverridesOnTextEdit();
    setManualValues({});
    setUserNote("");
    setCommonDraft({
      title: "",
      quantity: "",
      city: "",
      delivery: "",
      budget: "",
    });
    setTitleManuallyEdited(false);
    setRealEstateDraft({ il: "", ilce: "", mahalleler: [] });
    setRealEstateTouched(false);
    setCityTouched(false);
    setBudgetTouched(false);
    setPublishedVersion(null);
    setPublishError(null);
    setWizardStep(2);
    setAiCompanionOpen(true);
  }

  function updateDynamicField(key: string, value: string) {
    if (key === "neighborhoods" && isRealEstate && realEstateTouched) {
      setRealEstateDraft((current) => ({ ...current, mahalleler: parseNeighborhoods(value) }));
    }
    setManualValues((current) => ({
      ...current,
      [key]: value,
    }));
    setPublishedVersion(null);
  }

  function updateCommonField(
    field: keyof CommonDraft,
    value: string
  ) {
    if (field === "title") {
      if (!value.trim()) {
        // Clearing title resumes autofill.
        setTitleManuallyEdited(false);
        setCommonDraft((current) => ({ ...current, title: "" }));
      } else {
        setTitleManuallyEdited(true);
        setCommonDraft((current) => ({ ...current, title: value }));
      }
      setPublishedVersion(null);
      return;
    }

    if (field === "city") {
      setCityTouched(true);
    }
    if (field === "budget") {
      setBudgetTouched(true);
    }

    setCommonDraft((current) => ({
      ...current,
      [field]: value,
    }));
    setPublishedVersion(null);
  }


  function applyCityFilter(city: string) {
    if (isRealEstate) {
      const location = parseRealEstateCity(city);
      if (!location?.ilce) return;
      const sameDistrict = location.il === realEstateLocation.il && location.ilce === realEstateLocation.ilce;
      setCityTouched(true);
      setCommonDraft((current) => ({ ...current, city }));
      setRealEstateTouched(true);
      setRealEstateDraft({
        ...location,
        mahalleler: sameDistrict ? realEstateLocation.mahalleler : [],
      });
      if (!sameDistrict) {
        setManualValues((current) => ({ ...current, neighborhoods: "" }));
        // Aynı adlı mahalle yeni ilçede de bulunabilir. Boş metin ilk cümleyi tekrar okutur.
        setFocusedDraftByKey((current) => ({ ...current, neighborhoods: "[]" }));
        setAnsweredQuestionKeys((keys) => keys.filter((key) => key !== "neighborhoods"));
        setSkippedQuestionKeys((keys) => keys.filter((key) => key !== "neighborhoods"));
      }
      setPublishedVersion(null);
      return;
    }
    setCityTouched(true);
    updateCommonField("city", city);
  }


  /**
   * ODAKLI SORU İŞLEYİCİLERİ — İKİ GÖRÜNÜM İÇİN TEK YOL (2026-08-29).
   *
   * Bu iki işleyici JSX içinde satır içi tanımlıydı; o hâlde yalnız standart
   * görünüm onlara ulaşabiliyordu. Adlandırılınca Maira sahnesi de AYNI
   * fonksiyonu çağırır: cevap uygulaması, answered/confirmed defterleri ve
   * telemetri tek yerde kalır, ikinci bir cevap yolu doğmaz.
   */
  function handleFocusedAnswer(fieldKey: string, value: string) {
    if (fieldKey.startsWith("assistant:")) {
      if (assistantProductQuestions && assistant.current?.question && fieldKey === `assistant:${assistant.current.question.id}` && !assistant.busy) {
        assistant.answer(value, ["skip", "skip_optional", "unknown"].includes(value));
        setFocusedDraftByKey((prior) => ({ ...prior, [fieldKey]: "" }));
      }
      setAskingFieldKey((current) => (current === fieldKey ? null : current));
      return;
    }
                            if (
                              value === "skip" ||
                              value === "skip_optional"
                            ) {
                              setSkippedQuestionKeys((keys) =>
                                keys.includes(fieldKey)
                                  ? keys
                                  : [...keys, fieldKey],
                              );
                              trackComposerEvent("focused_question_skipped", {
                                fieldKey,
                              });
                              closeAnsweredQuestion(fieldKey);
                              return;
                            }
                            /**
                             * CEVAP, SORU GÖRÜNÜR DEĞİLKEN DE UYGULANIR.
                             *
                             * Zaten cevaplanmış bir alan zamanlayıcıdan
                             * yayınlanmaz; "Yanıtlarım" üzerinden düzeltilen
                             * cevap bu yüzden sessizce düşüyordu (tarayıcıda
                             * ölçüldü, 2026-08-30). Uygulayıcının ihtiyacı olan
                             * tek şey alan anahtarıdır; görünür soru bulunamazsa
                             * anahtarla devam edilir. İkinci bir cevap yolu
                             * açılmaz — aynı işleyici, aynı apply-plan.
                             */
                            const question =
                              enrichmentCandidates.find(
                                (q) => q.fieldKey === fieldKey,
                              ) ??
                              focusedQuestions.find(
                                (q) => q.fieldKey === fieldKey,
                              ) ?? ({ fieldKey } as QuestionCandidate);
                            applyBrainQuestion(question, value);
                            /**
                             * KULLANICI METNİ OTORİTESİ (kurucu, 2026-08-26).
                             *
                             * Verilen cevap ARTIK serbest metne yazılmaz. Bu,
                             * 2026-08-23 tarihli "cevap metne de işlenir"
                             * kararının YERİNE GEÇER. Gerekçe ölçülmüş bir
                             * zarardır: bestecinin metne yazdığı sözcük bir
                             * sonraki okumada BAŞKA bir alanın kullanıcı kanıtı
                             * sayılabiliyordu ve kullanıcı kendi cümlesinde
                             * makine slug'ı ("Talep türü: vehicle.") görüyordu.
                             *
                             * Cevap kaybolmaz: `applyBrainQuestion` zaten her
                             * cevabı `hybrid.applyQuickOption` üzerinden
                             * kanonik duruma EXPLICIT_BROWSE kaynağıyla yazar
                             * ve o yol rawInput'u bilerek korur. `rawInput`
                             * kullanıcının yazdığı metin olarak değişmeden
                             * kalır.
                             */
                            setAnsweredQuestionKeys((keys) =>
                              keys.includes(fieldKey)
                                ? keys
                                : [...keys, fieldKey],
                            );
                            setConfirmedFactKeys((keys) =>
                              keys.includes(fieldKey)
                                ? keys
                                : [...keys, fieldKey],
                            );
                            trackComposerEvent(
                              isSoftEscapeValue(value)
                                ? "focused_question_skipped"
                                : "focused_question_answered",
                              { fieldKey },
                            );
                            closeAnsweredQuestion(fieldKey);
                          }

  /**
   * CEVAPLANAN SORU BLOĞU KAPANIR, GERİ DÖNÜŞÜ KART SATIRIDIR
   * (kurucu, 2026-09-26).
   *
   * İki iş yapar ve ikisi de yalnız GÖRÜNÜRLÜKTÜR. (1) Kart satırına
   * dokunularak açılmış soruyu kapatır: `askingFieldKey` temizlenmezse blok
   * cevaptan sonra da ekranda kalır ve kullanıcı aynı soruya bakmaya devam
   * eder. (2) Odağı, o alanın kart satırına devreder — geri dönüş yolu orası
   * olduğu için. Cevabın kendisi, zorunluluk ve yayın kararı bu fonksiyonda
   * DEĞİŞMEZ; cevap zaten `applyBrainQuestion` ile kanonik duruma yazılmıştır.
   */
  function closeAnsweredQuestion(fieldKey: string) {
    if (fieldKey === "city") setFocusedDraftByKey((current) => ({ ...current, city: "" }));
    startSoftExit("soru", questionPanel);
    setAskingFieldKey((current) => (current === fieldKey ? null : current));
    /*
      İZ YERİNE KATLANIR (kurucu, 2026-09-27). Yerinde açılmış soru kapanır;
      izin kendisi listede kalır ve odak ona döner (`returnFocusTo`). Kart
      satırı yedek yol olarak yerinde durur.
    */
    setTrailOpenKey((current) => (current === fieldKey ? null : current));
    setReturnFocusTo(fieldKey);
  }

  /**
   * DÜZELTME KONTROLÜ — İKİ YÜZEY İÇİN TEK KÖPRÜ (2026-08-30).
   *
   * Maira "Yanıtlarım" ve standart "Talepo'nun anladıkları" panosu AYNI
   * çözücüyü çağırır. Çözücü, normal soru üretiminin kendi zincirini
   * kullanır (`resolveEditQuestion` → profil → `scheduledToFocusedQuestion`)
   * ve bağlamı normal soruyla aynı `questionContext` memosundan okur; bu
   * yüzden iki yüzeyin seçenek listesi ayrışamaz. Kayıt bir kontrol
   * veremiyorsa satır düzenlenemez — uydurma metin kutusu açılmaz.
   */
  function resolveAnswerEditQuestion(fieldKey: string) {
    // Konum, kategori henüz kesinleşmemişken de düzenlenebilen ortak bir alandır.
    if (!activeCategoryId && fieldKey !== "city") return null;
    const resolved = resolveEditQuestion({
      state: hybrid.state ?? null,
      fieldKey,
      categoryId: activeCategoryId ?? "",
      needType: questionContext.needType,
      productType: questionContext.productType,
      isRemoteService: questionContext.isRemoteService,
      listingType: questionContext.listingType,
    });
    return resolved.status === "ready" ? resolved.question : null;
  }


  function handleFocusedSkip(fieldKey: string) {
    if (fieldKey.startsWith("assistant:")) {
      if (assistantProductQuestions && assistant.current?.question && fieldKey === `assistant:${assistant.current.question.id}` && !assistant.busy) assistant.answer("Bilmiyorum, bu konuyu geçiyorum.", true);
      return;
    }
                            /* Yalnız yayını kilitleyen soru atlanamaz; gerisi "Şimdilik geç" ile kapanır. */
                            if (focusedQuestionSchedule.blockingFieldKeys.includes(fieldKey)) {
                              return;
                            }
                            setSkippedQuestionKeys((keys) =>
                              keys.includes(fieldKey)
                                ? keys
                                : [...keys, fieldKey],
                            );
                            trackComposerEvent("focused_question_skipped", {
                              fieldKey,
                            });
                            closeAnsweredQuestion(fieldKey);
                          }
  /**
   * CEVAP UYGULAMA — KARAR SAF MODÜLDE, ETKİ BURADA.
   *
   * Kararın kendisi `planAnswerApplication` içindedir ve React bilmez;
   * burada yalnız planın etkileri bugünkü kanonik yollara uygulanır.
   * Maira görünümü de aynı fonksiyonu çağırır — iki yüzey için ikinci bir
   * cevap yolu yoktur.
   */
  function applyBrainQuestion(question: QuestionCandidate, rawValue: string) {
    /* Ürün karttan değiştiriliyorsa cümledeki eski ürün sözcüğü yerini verir. */
    const productField =
      hybrid.state?.fields?.productType?.kind === "VALUE"
        ? hybrid.state.fields.productType
        : hybrid.state?.fields?.babyProductType;
    const brandField = hybrid.state?.fields?.brand;
    const brandFold = brandField?.kind === "VALUE" ? String(brandField.value ?? "").toLocaleLowerCase("tr-TR").trim() : "";
    const subjectName = typeof understanding.requestSubject?.name?.value === "string" ? understanding.requestSubject.name.value : "";
    /* Yalnız marka yazılmışsa (özne markanın kendisi) değiştirilecek ürün yoktur; cevap sona eklenir. */
    const subjectIsBrand = !!brandFold && subjectName.toLocaleLowerCase("tr-TR").includes(brandFold);
    const productCandidates =
      question.fieldKey === PRODUCT_IDENTITY_KEY
        ? [
            productField?.kind === "VALUE" && typeof productField.value === "string" ? productField.value : "",
            subjectIsBrand ? "" : subjectName,
          ].filter(Boolean)
        : [];
    const textFold = hybrid.text.toLocaleLowerCase("tr-TR");
    const currentProduct =
      productCandidates.find((candidate) => textFold.includes(candidate.toLocaleLowerCase("tr-TR"))) ?? null;
    const plan = planAnswerApplication({
      fieldKey: question.fieldKey,
      rawValue,
      currentText: hybrid.text,
      replaceText: currentProduct,
    });
    if (plan.noop) return;
    for (const effect of plan.effects) {
      if (effect.kind === "canonical") {
        hybrid.applyQuickOption(
          effect.fieldKey,
          effect.value,
          effect.isAny,
          effect.valueKind,
        );
      } else if (effect.kind === "common") {
        updateCommonField(effect.fieldKey, effect.value);
      } else if (effect.kind === "dynamic") {
        updateDynamicField(effect.fieldKey, effect.value);
      } else if (effect.kind === "appendText") {
        hybrid.setText(effect.value);
      } else if (effect.kind === "cityFilter") {
        if (effect.value) applyCityFilter(effect.value);
      }
    }
  }

  /**
   * YAYIN HATASI İÇİN TEK YÜZEY OTORİTESİ (2026-08-26).
   *
   * Bir yayın önkoşulu hatası iki şeyi BİRLİKTE yapmak zorundadır: mesajı
   * kaydetmek ve mesajı taşıyan yüzeyi açmak. Bunlar dallarda ayrı ayrı elle
   * yazıldığında ayrıştılar: `requestPublish` içindeki dört erken dönüş ile
   * `publishRequest`'in emlak dalı mesajı yazıyor ama companion'ı açmıyordu.
   * Mobilde iç panel `aiCompanionOpen=false` ile gizli kaldığı için kullanıcı
   * hatayı hiç görmüyordu. Tek giriş noktası bu ikilinin gelecekte yeniden
   * ayrışmasını engeller; hata temizligi (`setPublishError(null)`) bu
   * otoritenin kapsamı dışındadır çünkü bir yüzey açmaz.
   */
  function surfacePublishFailure(message: string) {
    setPublishError(message);
    setAiCompanionOpen(true);
  }

  function requestPublish(version: "manual" | "ai", fromChat = false) {
    if (isPublishing) return;

    if (!categories.length || (proposedCategoryId && !activeCategoryId)) {
      surfacePublishFailure("Seçilen kategori şu anda kullanılamıyor. Lütfen aktif bir kategori seçin.");
      return;
    }

    if (!mergedCommonDraft.title.trim()) {
      surfacePublishFailure("Talebinizi yayınlamak için bir başlık gerekli.");
      return;
    }

    if (budgetRequired && !hasBudget) {
      surfacePublishFailure(
        "Bütçenizi belirtmeniz yeterli, ardından yayınlayabilirsiniz.",
      );
      return;
    }

    if (isRealEstate) {
      const locationError = realEstateLocationError(realEstateLocation);
      if (locationError) {
        setPublishedVersion(version);
        surfacePublishFailure(locationError);
        return;
      }
    }

    if (publishBlockingFields.length > 0) {
      surfacePublishFailure(
        `Yayın için şu bilgiye ihtiyacımız var: ${publishBlockingFields[0]!.label}`,
      );
      setOptionalOpen(true);
      return;
    }

    setPublishError(null);
    setPublishAsUrgent(false);
    /*
      Sunucu motorun kararını YALNIZ yayınlanacak metinden türetir; soru da
      aynı metinden sorulur. Sayfadaki canlı anlama burada bilerek okunmaz
      (bkz. `publish-category-check` başlığı).
    */
    const categoryCheckInput = {
      rawText: requestText,
      descriptionText: professionalText,
      categoryUserChoice,
      categoryLockedByUser,
      selectedCategoryId: selectedCategory.id,
      /* İkisi aynı kökü söylediyse kök dayanaklıdır; sunucu imzayı doğrular. */
      categoryAgreedByAi:
        aiCategoryDecision.kind === "agree" && aiCategoryDecision.categoryId === selectedCategory.id,
      categoryDecidedByAi: categoryDecidedByAi && aiCategoryDecision.categoryId === selectedCategory.id,
    };
    setPublishCategoryCheck(buildPublishCategoryCheck(categoryCheckInput));
    setPublishMissingCategory(null);
    setReviewFromChat(fromChat);
    setUrgencyPromptVersion(version);
    void checkSimilarOpenRequest(mergedCommonDraft.title);
  }

  /*
    AYNI TALEP İKİNCİ KEZ AÇILIRSA UYARILIR (kurucu, 2026-12-02). Yayın
    penceresi açılırken kişinin açık talepleri sorulur; aynı başlıklı biri
    varsa pencerede söylenir. Yayını tutmaz: cevap gelmezse, kişi giriş
    yapmamışsa ya da istek düşerse hiçbir şey gösterilmez.
  */
  async function checkSimilarOpenRequest(title: string) {
    setSimilarOpenRequest(null);
    if (!title.trim()) return;
    try {
      const response = await fetch("/api/requests/similar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (!response.ok) return;
      const result = (await response.json()) as { similar?: { id: string; title: string } | null };
      if (result.similar?.id) setSimilarOpenRequest(result.similar);
    } catch {
      /* Uyarı bir kolaylıktır; kontrol yapılamadıysa yayın yolu aynen sürer. */
    }
  }

  function handlePublishAttempt(source?: "chat") {
    // Never publish against the previous analysis after the user edits or
    // deletes text. The composer is the authority for every category.
    if (hybrid.isSyncing) {
      setPublishGuidanceAttempted(true);
      surfacePublishFailure("Talebinizdeki son değişiklikler kontrol ediliyor.");
      return;
    }
    if (
      ENABLE_AI_ONLY_PUBLISH_REQUIREMENTS &&
      missingPublishLabels.length > 0
    ) {
      setPublishGuidanceAttempted(true);
      setPublishButtonAttention(true);
      window.setTimeout(() => setPublishButtonAttention(false), 650);
      setAiCompanionOpen(true);
      setEnrichmentFieldKey(null);
      setEnrichmentDraft("");
      window.setTimeout(() => {
        document.getElementById("talepo-ai-companion")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 50);
      return;
    }
    setPublishGuidanceAttempted(true);
    const locationError = isRealEstate
      ? realEstateLocationError(realEstateLocation)
      : null;
    if (locationError || source === "chat") {
      requestPublish("ai", source === "chat");
      return;
    }
    setPublishReadyAnimation(true);
    window.setTimeout(() => {
      setPublishReadyAnimation(false);
      requestPublish("ai");
    }, 900);
  }

  function closeUrgencyPrompt() {
    if (isPublishing) return;
    setUrgencyPromptVersion(null);
    setPublishAsUrgent(false);
    setPublishCategoryCheck(null);
    setPublishMissingCategory(null);
  }

  /**
   * `categoryConfirmed` yalnız yayın penceresindeki kategori sorusuna "Evet,
   * doğru" denildiğinde `true` gelir. O dokunuş karttaki onayla aynı kayıttır
   * (`picked_candidate`); durum da güncellenir ki yayın başarısız olursa ya
   * da giriş için sayfadan çıkılırsa onay kaybolmasın.
   */
  function confirmPublish(categoryConfirmed = false) {
    const version = urgencyPromptVersion;
    if (!version || isPublishing) return;
    const isUrgent = publishAsUrgent;
    setUrgencyPromptVersion(null);
    setPublishAsUrgent(false);
    setPublishCategoryCheck(null);
    setPublishMissingCategory(null);
    if (categoryConfirmed && !categoryUserChoice) {
      setCategoryUserChoice("picked_candidate");
    }
    void publishRequest(version, isUrgent, categoryConfirmed);
  }

  /** Yayın penceresinden kategori adımına dönüş: pencere kapanır, adım açılır. */
  function changeCategoryFromPublishPrompt() {
    if (isPublishing) return;
    closeUrgencyPrompt();
    reopenCategoryStep();
  }

  async function publishRequest(
    version: "manual" | "ai",
    isUrgent: boolean,
    categoryConfirmedAtPublish = false,
  ) {
    if (assistant.localPreview) {
      surfacePublishFailure("Yerel denemede ilan yayımlanmaz. Konuşman taslak olarak korunur.");
      return;
    }
    if (isPublishing) return;

    /* Yayın penceresindeki onay bu çağrıya parametreyle gelir: aynı olay
       işleyicisinde yapılan durum güncellemesi bu kapanışta henüz görünmez. */
    const publishCategoryUserChoice = categoryUserChoiceAtPublish({
      categoryUserChoice,
      confirmedAtPublish: categoryConfirmedAtPublish,
    });
    const persistCategorySlug = resolvePublishCategorySlug({
      categoryUserChoice: publishCategoryUserChoice,
      categoryLockedByUser,
      selectedCategoryId: selectedCategory.id,
    });
    if (printingHandoff !== undefined && (
      !pilotEnabled || !printingHandoff || persistCategorySlug !== "printing" || !categoryLockedByUser ||
      !matchesPrintingHandoff(printingHandoff, requestText, mergedCommonDraft, manualValues)
    )) {
      surfacePublishFailure("Matbaa koşulları sohbet özetiyle eşleşmiyor. Sohbete dönüp bilgileri tekrar onaylayın.");
      return;
    }

    if (!categories.length || (proposedCategoryId && !activeCategoryId)) {
      surfacePublishFailure("Seçilen kategori şu anda kullanılamıyor. Lütfen aktif bir kategori seçin.");
      return;
    }

    if (isRealEstate) {
      const locationError = realEstateLocationError(realEstateLocation);
      if (locationError) {
        setPublishedVersion(version);
        surfacePublishFailure(locationError);
        return;
      }
    }

    const descriptions = buildPublishDescriptions({
      description: appliedProfessionalDescription || version === "ai"
        ? professionalText
        : requestText.trim() + printSummary,
      professionalText,
      replies: publishedReplies,
      userNote,
    });
    if (!descriptions) {
      surfacePublishFailure("Talep açıklaması 10.000 karakteri aşıyor. Lütfen talebinizi veya notunuzu kısaltın.");
      return;
    }
    setPublishedVersion(version);
    setPublishError(null);
    setIsPublishing(true);
    brain.setAnalysisStatus("PUBLISHING");

    const rawInputForPublish = sanitizeRawInput(requestText);
    const persistCategoryName =
      persistCategorySlug === UNRESOLVED_CATEGORY_SLUG
        ? "Belirsiz kategori (sistem)"
        : selectedCategory.label;

    const baseProjection = hybrid.state
      ? buildDiscoveryProjectionFromState(hybrid.state)
      : null;
    const noteExpressions = [
      ...unresolvedExpressions,
      ...(otherDomainNote.trim() ? [otherDomainNote.trim()] : []),
    ];
    /**
     * KULLANICI DOKUNUŞUNUN TEK LİSTESİ. Understanding snapshot'ının
     * `confirmedFieldKeys` girdisi ile yayın torbasının `userTouchedKeys`
     * girdisi AYNI diziden okunur — iki ayrı dokunuş kaydı tutulursa
     * "onaylandı" ile "yayınlanabilir" sessizce ayrışır.
     */
    const userConfirmedFieldKeys = [
      ...confirmedFactKeys,
      ...Object.keys(manualValues).filter(
        (key) => (manualValues[key] ?? "").trim().length > 0,
      ),
    ];
    const understandingSnapshot = buildPublishUnderstandingSnapshot({
      understanding,
      userSelected: categoryLockedByUser,
      userChoice: publishCategoryUserChoice,
      confirmedFieldKeys: userConfirmedFieldKeys,
      primarySlug:
        persistCategorySlug === UNRESOLVED_CATEGORY_SLUG
          ? null
          : persistCategorySlug,
    });
    // Attach other-domain / free-text context into unresolvedExpressions.
    if (noteExpressions.length > 0) {
      understandingSnapshot.unresolvedExpressions = [
        ...new Set([
          ...understandingSnapshot.unresolvedExpressions,
          ...noteExpressions.map((s) => s.slice(0, 240)),
        ]),
      ].slice(0, 40);
    }
    const discoveryProjection = withUnderstandingSnapshot(
      baseProjection,
      understandingSnapshot,
    );

    /**
     * Yayın payload'ının `fields[]` değerleri ham `dynamicValues`tan değil
     * kanonik yayın torbasından okunur (D3c-a): onaysız çıkarım kullanıcı
     * cevabı kanalına yazılamaz, kullanıcının dokunduğu her değer aynen gider.
     */
    const publishFieldValues = buildPublishFieldValues({
      canonicalFields: hybrid.state?.fields ?? null,
      values: dynamicValues,
      userTouchedKeys: userConfirmedFieldKeys,
    });
    /**
     * ORTAK ALAN CEVAPLARI DA AYNI KANALDAN GİDER (D3f Dilim 2b).
     *
     * `fields[]` yalnız görünür dinamik alanlardan kuruluyordu; ortak alanlar
     * (`budget` / `city` / `delivery` / `quantity` / `title`) hiçbir
     * kategoride bu listede olmadığı için kullanıcının bilinçli
     * "Bilmiyorum" / "Fark etmez" cevabı sunucuya HİÇ ulaşmıyordu. Liste tek
     * kurucudan çıkar; alan adına özel dal yoktur ve anahtarlar tekildir.
     */
    const publishAnswerFields = buildPublishAnswerFields({
      canonicalFields: hybrid.state?.fields ?? null,
      /* Kamuya açık soru evreni talebin O ANKİ kategorisinden türer (3h). */
      categoryId: hybrid.state?.categoryId ?? activeCategoryId,
      values: dynamicValues,
      userTouchedKeys: userConfirmedFieldKeys,
      dynamicFieldKeys: visibleDynamicFields.map((field) => field.key),
    });
    const commonAnswerFields = publishAnswerFields.filter(
      (row) => !visibleDynamicFields.some((field) => field.key === row.key),
    );

    try {
      const response = await fetch("/api/requests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          title: mergedCommonDraft.title,
          ...descriptions,
          rawInput: rawInputForPublish,
          ...(printingHandoff ? { printingJob: printingHandoff.job } : {}),
          category: {
            slug: persistCategorySlug,
            name: persistCategoryName,
            description: selectedCategory.description,
          },
          city: mergedCommonDraft.city,
          district: isRealEstate ? realEstateLocation.ilce : printingHandoff?.district,
          quantity: mergedCommonDraft.quantity,
          delivery: mergedCommonDraft.delivery,
          budget: mergedCommonDraft.budget,
          aiScore: completenessPct,
          aiSummary: [
            `Kategori: ${persistCategoryName}`,
            `AI güveni: %${Math.round(understanding.understandingConfidence * 100)}`,
            `Tahmini firma: ${matchingDisplay.estimatedCompanyCount}`,
            `Beklenen teklif: ${matchingDisplay.expectedOfferCount}`,
          ].join("\n"),
          isUrgent,
          featureBoost: featureBoost || null,
          publishVersion: version,
          /* D-0031: seçim sunucuya gider; sunucu metni ona göre uygular ve
             seçim gönderilmediyse GÜVENLİ tarafa (kaldır) düşer. */
          contactChoice: contactChoice ?? "REMOVED",
          /* Satıcı gibi görünen cümlede "arıyorum" cevabı: sunucu talebi engellemez, incelemeye alır. */
          supplyRole: supplyAnswer === "BUYER" ? "BUYER" : undefined,
          /* Yapay zekânın imzalı okuması (kurucu, 2026-12-03): sunucu doğrular, kök
             kural motoruyla aynıysa dayanaklı sayar, kişi seçtiyse öğrenme listesine yazar. */
          aiRoute: aiRouteForPublish(aiRouteReading, rawInputForPublish),
          // Phase 3A + Phase 1 understanding snapshot
          discoveryProjection: discoveryProjection ?? undefined,
          fields: [
            ...visibleDynamicFields.map((field) => ({
              ...field,
              required: isPublishBlockingField(field, dynamicValues),
              /* Değer VE mod birlikte gider (D3e): değer taşımayan bir
               * "Fark etmez" cevabı yalnız etiketle ifade edilemez. */
              value: publishFieldValues[field.key]?.value ?? "",
              mode: publishFieldValues[field.key]?.mode,
            })),
            /* Ortak alanların bilinçli değer taşımayan cevapları (D3f 2b). */
            ...commonAnswerFields.map((row) => ({
              key: row.key,
              label: row.label ?? row.key,
              type: "text" as const,
              required: false,
              value: row.value,
              mode: row.mode,
            })),
            // Legacy dual-write: older alerts/explore rows used brandPreference
            ...(activeCategoryId === "appliances" &&
            publishFieldValues.brand?.mode === "VALUE" &&
            publishFieldValues.brand.value.trim()
              ? [
                  {
                    key: "brandPreference",
                    label: "Marka tercihi",
                    type: "text" as const,
                    required: false,
                    value: publishFieldValues.brand.value.trim(),
                  },
                ]
              : []),
            ...(isRealEstate
              ? [
                  {
                    key: "neighborhoods",
                    label: "Mahalle",
                    type: "text" as const,
                    required: false,
                    value: neighborhoodsFieldValue(realEstateLocation),
                  },
                ]
              : []),
          ],
        }),
      });

      const result = (await response.json()) as {
        message?: string;
        code?: string;
        redirectTo?: string;
        id?: string;
        /**
         * D-0032: sunucu talebin GERÇEK durumunu döndürür. Şüpheli talep
         * `PENDING_REVIEW` ile kaydedilir ve `publishedAt` boş kalır; arayüz
         * bu iki alanı okumadan "yayında" diyemez.
         */
        request?: { id?: string; status?: string; publishedAt?: string | null };
      };

      if (!response.ok) {
        const emailNotVerified = response.status === 403 && result.code === "EMAIL_NOT_VERIFIED";
        if (response.status === 401 || emailNotVerified) {
          // Returning from login opens the preview. Files are never written to localStorage.
          const pendingDraft = {
            v: 1,
            savedAt: Date.now(),
            pendingPublish: true,
            hadPhoto: requestPhotos.count > 0,
            text: requestText,
            printingHandoff,
            chatSubcategory,
            manualValues,
            userNote,
            commonDraft,
            realEstateDraft,
            categoryOverride,
            categoryLockedByUser,
            categoryUserChoice: publishCategoryUserChoice,
            cityTouched,
            budgetTouched,
            questionDisplay,
            supplyAnswer: supplyAnswer === "BUYER" ? "BUYER" : undefined,
            chatAnswers,
            canonicalAnswers: draftCanonicalAnswers,
            answeredQuestionKeys,
            skippedQuestionKeys,
          } satisfies RequestDraftSnapshot;
          if (pendingDraft.hadPhoto && !emailNotVerified) {
            setGuestPhotoDraft(pendingDraft);
            setIsPublishing(false);
            brain.setAnalysisStatus("READY_FOR_REVIEW");
            return;
          }
          try {
            window.localStorage.setItem(PENDING_DRAFT_KEY, JSON.stringify(pendingDraft));
          } catch {
            throw new Error("Taslak saklanamadı. Tarayıcıdaki site verisi ayarlarını kontrol et.");
          }
          if (emailNotVerified) {
            setEmailVerifyNeeded(true);
            throw new Error(
              "Talebini yayınlamadan önce e-posta adresini doğrula. Talebin kaydedildi; bağlantıyı açınca buraya dönüp yayınlayabilirsin.",
            );
          }
          router.push(`/giris?callbackUrl=${encodeURIComponent("/talep")}`);
          return;
        }

        throw new Error(result.message || "Talep yayınlanamadı.");
      }

      const requestId =
        result.id ?? result.request?.id ?? null;
      const viewHref =
        result.redirectTo ||
        (requestId ? `/panel/taleplerim/${requestId}` : "/panel/taleplerim");

      setIsPublishing(false);
      brain.setAnalysisStatus("PUBLISHED");
      trackComposerEvent("request_published", {
        version,
        categoryUnresolved: publishReviewModel.categoryUnresolved,
      });
      setPublishStatus({
        status: result.request?.status ?? null,
        publishedAt: result.request?.publishedAt ?? null,
      });
      setPublishSuccess({
        title: mergedCommonDraft.title,
        requestId,
        viewHref,
      });
      /* Seçilmiş görseller yayından SONRA yüklenir; hatası yayını geri almaz. */
      if (requestId && requestPhotos.count) {
        void requestPhotos.uploadTo(requestId).then(() => router.refresh());
      } else {
        router.refresh();
      }
    } catch (error) {
      surfacePublishFailure(
        error instanceof Error
          ? error.message
          : "Talep yayınlanırken bir hata oluştu.",
      );
      setIsPublishing(false);
      brain.setAnalysisStatus("READY_FOR_REVIEW");
    }
  }


  const aiPanelContent = (
    <TalepoAiPanel
      insightMode
      analysisStatus={brain.analysisStatus}
      categoryLabel={
        requestSummary.subtypeLabel
          ? `${selectedCategory.label} · ${requestSummary.subtypeLabel}`
          : selectedCategory.label
      }
      categoryConfident={categoryConfident}
      readiness={readiness}
      marketIntelligence={brain.marketIntelligence}
      previewError={brain.previewError}
      understoodHeadline={
        requestSummary.headline !== "Talebiniz"
          ? requestSummary.headline
          : mergedCommonDraft.title || selectedCategory.label
      }
      understoodChips={requestSummary.chips}
      yearConditionConfirmation={
        yearConditionConfirmationPending ? yearConditionConfirmation : null
      }
      onChangeConfirmedCondition={(value) => {
        hybrid.applyQuickOption("condition", value, false);
        updateDynamicField("condition", value);
      }}
      onConfirmYearCondition={() =>
        setConfirmedYearConditionKey(yearConditionConfirmation?.key ?? null)
      }
      futureModelYearConfirmation={
        futureModelYearConfirmationPending ? futureModelYearConfirmation : null
      }
      onUseCurrentModelYear={() => {
        const year = futureModelYearConfirmation?.year;
        if (!year) return;
        const currentYear = new Date().getFullYear();
        hybrid.setText(requestText.replace(String(year), String(currentYear)));
        setConfirmedFutureModelYearKey(null);
      }}
      onConfirmFutureModelYear={() =>
        setConfirmedFutureModelYearKey(futureModelYearConfirmation?.key ?? null)
      }
      budgetConflict={budgetConflict}
      onChooseBudget={(value) => {
        if (!budgetConflict) return;
        if (value === budgetConflict.enteredBudget) {
          setConfirmedBudgetConflictKey(budgetConflict.key);
          return;
        }
        updateCommonField("budget", value);
        setConfirmedBudgetConflictKey(null);
      }}
      publishGuidance={{
        attempted: publishGuidanceAttempted,
        missingLabels: missingPublishLabels,
        missingFieldKeys: missingPublishFieldKeys,
      }}
      /*
       * HATA GORUNURLUGU. Review asamasinda ozet kendi hatasini gosterir;
       * onun disinda (ozellikle uyelik donusu sonrasi clarify asamasinda)
       * hata BURADA gorunur. Ikisi ayni anda cizilmez, boylece ayni hata
       * ayni ekranda iki kez gosterilmez. Tekrar denemesi kanonik
       * handlePublishAttempt kapisindan gecer: kapsam ve eksik alan
       * kontrolleri atlanmaz.
       */
      publishFailure={
        publishError && uxStage !== "review"
          ? { message: publishError, onRetry: handlePublishAttempt }
          : null
      }
      enrichmentCandidates={enrichmentCandidates}
      enrichmentFieldKey={enrichmentFieldKey}
      enrichmentDraft={enrichmentDraft}
      humanPrompts={humanPrompts}
      onEnrichmentSelect={(q) => {
        if (enrichmentFieldKey === q.fieldKey) {
          setEnrichmentFieldKey(null);
          setEnrichmentDraft("");
          return;
        }
        setEnrichmentFieldKey(q.fieldKey);
        /**
         * TASLAK ÇIKARIMLA DOLDURULMAZ (D3b, 2026-08-26).
         *
         * Buraya doğrudan mevcut değer yazıldığında Talepo'nun tahmini
         * seçili bir kullanıcı cevabı gibi görünüyordu. Hangi değerin
         * taslağa gideceğine bu dosya karar VERMEZ; kanonik cevap
         * otoritesini okuyan ortak yardımcı karar verir. Tahmin ise
         * sorunun kendi sözleşmesinde ÖNERİ olarak taşınır.
         */
        setEnrichmentDraft(
          resolveQuestionDraftPresentation(
            hybrid.state?.fields?.[q.fieldKey] ?? null,
            dynamicValues[q.fieldKey] ?? "",
          ).draftValue,
        );
        setAiCompanionOpen(true);
      }}
      onEnrichmentDraftChange={setEnrichmentDraft}
      onEnrichmentApply={(q, value) => {
        applyBrainQuestion(q, value);
        setEnrichmentFieldKey(null);
        setEnrichmentDraft("");
      }}
      onEnrichmentCancel={() => {
        setEnrichmentFieldKey(null);
        setEnrichmentDraft("");
      }}
      clarification={null}
      onClarificationSelect={applyClarification}
      showBudgetActions={showBudgetActions}
      onKeepBudget={() => setBudgetTouched(true)}
      onUseMarketMedian={() => {
        const median = brain.marketIntelligence?.marketRange?.median;
        if (median == null) return;
        setBudgetTouched(true);
        updateCommonField("budget", formatBudgetFromMedian(median));
      }}
      professionalText={professionalText}
      nextStepLabel={
        !composerReadiness.canReview && composerReadiness.blockingLabels.length
          ? composerReadiness.blockingLabels[0]
          : null
      }
      onNextStep={() => {
        setAiCompanionOpen(false);
        document
          .querySelector('[data-testid="composer-questions"]')
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }}
      professionalDraftApplied={brain.professionalDraftApplied}
      professionalPreviewOpen={brain.professionalPreviewOpen}
      onToggleProfessionalPreview={() =>
        brain.setProfessionalPreviewOpen(!brain.professionalPreviewOpen)
      }
      onApplyProfessionalDraft={() => {
        const next = professionalText.trim();
        if (!next || next === requestText.trim()) {
          setAppliedProfessionalDescription(true);
          brain.setProfessionalDraftApplied(true);
          return;
        }
        // Kurucu kararı (2026-08-23): buton kompozer metnini de profesyonel
        // hâle çevirir; metin otoritedir — alt cevaplar yeniden türetilir,
        // karşılığı olmayanlar boş kalır (manuel yazımla aynı yol).
        setAppliedProfessionalDescription(true);
        brain.setProfessionalDraftApplied(true);
        setTileStepWalk(null);
        setManualValues({});
        setCommonDraft({
          title: "",
          quantity: "",
          city: "",
          delivery: "",
          budget: "",
        });
        setTitleManuallyEdited(false);
        setCityTouched(false);
        setBudgetTouched(false);
        setRealEstateTouched(false);
        setRealEstateDraft({ il: "", ilce: "", mahalleler: [] });
        setConfirmedYearConditionKey(null);
        setConfirmedFutureModelYearKey(null);
        setConfirmedBudgetConflictKey(null);
        hybrid.setText(next);
        setPublishedVersion(null);
        setPublishError(null);
        setWizardStep(2);
        // Basıldığı belli olsun: metnin değiştiği yere götür (kurucu, 2026-08-23)
        document
          .getElementById("talep-composer")
          ?.scrollIntoView({ behavior: "smooth", block: "center" });
      }}
      matchingFirmCount={matchingDisplay.estimatedCompanyCount}
    />
  );

  const aiCompanionShell = (
    <div id="talepo-ai-companion" className={`talepo-ai-panel min-h-0 scroll-mt-20 rounded-[2rem] lg:flex lg:flex-col ${ENABLE_FIXED_DESKTOP_WORKSPACE ? "lg:h-full lg:min-h-0" : "lg:max-h-[calc(100dvh-6rem)] lg:min-h-[min(32rem,calc(100dvh-6rem))]"}`}>
      <span className="talepo-ai-topline" aria-hidden />
      <button
        type="button"
        className="relative z-[1] flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-4 text-left lg:hidden"
        onClick={() => setAiCompanionOpen((open) => !open)}
        aria-expanded={effectiveAiCompanionOpen}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span className="talepo-ai-emblem shrink-0">
            <TrendingUp className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-teal-200/75">
              Talep Analizi
            </p>
            <p className="talepo-ai-title mt-1 truncate text-sm font-semibold">
              {composerOutOfScope
                ? "Talepo kapsamı dışında"
                : "Piyasa & profesyonel görünüm"}
            </p>
          </div>
        </div>
        <ChevronDown
          className={`h-4 w-4 text-teal-100/45 transition ${
            effectiveAiCompanionOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      <div className="relative z-[1] hidden shrink-0 items-center gap-3 px-5 pt-6 lg:flex">
        <span className="talepo-ai-emblem shrink-0">
          <TrendingUp className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-teal-200/75">
            Talep Analizi
          </p>
          <p className="talepo-ai-title mt-1 text-base font-semibold">
            Piyasa & profesyonel görünüm
          </p>
        </div>
      </div>

      <div
        className={`relative z-[1] min-w-0 px-4 pb-5 sm:px-6 sm:pb-7 lg:block lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pt-4 lg:[scrollbar-width:thin] ${
          effectiveAiCompanionOpen
            ? "block border-t border-white/10 pt-4 lg:border-t-0"
            : "hidden lg:block"
        }`}
      >
        {aiPanelContent}
      </div>
    </div>
  );

  /**
   * Kanonik cevaplardan türetilmiş "Yanıtlarım" satırları. İkinci depo
   * değildir; her render'da aynı kaynaktan yeniden türer.
   */
  const userAnswerRows = [...projectUserAnswers({
    fields: hybrid.state?.fields ?? {},
    commonDraft: {
      city: mergedCommonDraft.city,
      budget: mergedCommonDraft.budget,
      delivery: mergedCommonDraft.delivery,
      quantity: mergedCommonDraft.quantity,
    },
    touchedCommonKeys: [
      ...(cityTouched ? ["city"] : []),
      ...(budgetTouched ? ["budget"] : []),
    ],
    categoryId: activeCategoryId,
    rawInput: understanding.rawInput,
    /**
     * Konum kanonik alan üretmez (dokunulmamış ortak alan sunucuya sızmamalı
     * kuralı), ama kullanıcı metinde açıkça yazdıysa bu bir CEVAPTIR ve
     * listeden düşmemelidir. Yalnız USER_EXPLICIT olan taşınır; çıkarım hayır.
     */
    explicitCommon: {
      ...(understanding.location?.city?.value &&
      (understanding.location.city.source === "USER_EXPLICIT" ||
        understanding.location.city.provenance === "EXPLICIT")
        ? { city: String(understanding.location.city.value) }
        : {}),
    },
  }), ...publishedReplies.filter(turn => !turn.skipped).map((turn, index) => ({
    fieldKey: `assistant-turn:${index}`, label: turn.question, displayValue: turn.skipped ? "Bu konu geçildi." : turn.answer,
    mode: (turn.skipped ? "UNKNOWN" : "VALUE") as import("@/lib/request-composer").FieldValueKind,
    source: "canonical" as const,
  }))];

  /**
   * TALEP KARTININ SATIRLARI. Anlaşılan olgular ile kullanıcının verdiği
   * cevaplar AYNI birleştirmeden geçer (kör birleştirme yok), eksik satırlar
   * da zamanlayıcının görünür sorularından gelir. Kart ikinci bir liste
   * tutmaz; doluluk çubuğu tam olarak bu satırları sayar.
   */
  const cardFacts = mergeAnswersIntoUnderstoodFacts({
    facts: editableUnderstoodFacts,
    answers: userAnswerRows,
  });

  /**
   * Okuma anının vurguları: kullanıcının cümlesinde YERİ BULUNAN olgular.
   * Senkron sürerken bayat olgu gösterilmez.
   */
  const readingSegments = toReadingSegments(
    requestText,
    buildReadingHighlights({
      text: requestText,
      facts: hybrid.isSyncing ? [] : cardFacts,
    }),
  );

  /**
   * Kart satırına dokunulan alan görünür sorular arasında değilse, kanonik
   * düzeltme köprüsü o alanın sorusunu üretir. İkinci bir soru yolu yoktur.
   */
  /*
    Sıradaki isteğe bağlı soru çoğu zaman bu köprüden açılır (kişi bir soruyu
    cevaplayınca sıradaki alana geçilir). Editörün budaması burada da
    uygulanır; canlıda ölçüldü (2026-12-06, "2027 Honda arıyorum"): budama
    yalnız soru listelerinde olduğu için "Yenilenmiş" bu yoldan görünüyordu.
  */
  const editQuestionRaw =
    askingFieldKey &&
    !focusedQuestions.some((q) => q.fieldKey === askingFieldKey)
      ? resolveAnswerEditQuestion(askingFieldKey)
      : null;
  const editQuestion = editQuestionRaw
    ? applyEditToQuestionOptions([editQuestionRaw], questionEdit)[0] ?? editQuestionRaw
    : null;
  /*
    Talep yayına hazırken ve kişi bir alana dokunmamışken panel yalnız öne
    çıkarılan soruları sırayla gösterir; onlar bitince soru açılmaz, öbür
    alanlar kutuda düğme olarak kalır. Zorunlu bir soru açıkken ve asistan
    sorusunda eski davranış sürer.
  */
  const recommendedFlow =
    composerReadiness.canReview &&
    !askingFieldKey &&
    !editQuestion &&
    !focusedQuestions[0]?.fieldKey.startsWith("assistant:");
  const questionsForPanel = editQuestion ? [editQuestion] : recommendedFlow ? recommendedQuestions : focusedQuestions;
  const activeQuestion =
    (askingFieldKey ? questionsForPanel.find((q) => q.fieldKey === askingFieldKey) : null) ??
    questionsForPanel[0] ??
    null;

  /**
   * KARTTAKİ EKSİK SATIR = YAYINI KİLİTLEYEN SORU (kurucu, 2026-09-25).
   *
   * Ölçüldü (tarayıcıda): bütçe girilince sayaç "3/4" değil "4/7" oluyordu,
   * çünkü `quote_critical` sorular ("Buzdolabı tipi", "Net hacim", "Zaman")
   * kart satırı olarak yazılıyordu. Oysa hiçbiri yayını kilitlemez; talep
   * yayına hazırken eksik görünüyordu.
   *
   * Zorunluluk kararı burada İCAT EDİLMEZ: tek otorite zamanlayıcının
   * `blockingFieldKeys` listesidir — `computeComposerPublishReadiness` de
   * `canEnterReview`'i aynı listeden okur. Böylece kartın sayacı ile yayın
   * kapısı yapısal olarak aynı şeyi söyler. Geri kalan her soru atlanabilir
   * ve kartın altındaki "İstersen ekle" chip'lerine düşer.
   */
  const publishBlockingKeys = useMemo(
    () => new Set(focusedQuestionSchedule.blockingFieldKeys),
    [focusedQuestionSchedule.blockingFieldKeys],
  );
  /*
    Engelleyen alan görünür soru kümesinde olmasa bile (zamanlayıcı en çok üç
    soru gösterir) karttan DÜŞMEZ: satırı etiketiyle birlikte yine yazılır,
    aksi hâlde sayaç tamam görünürken yayın kapalı kalırdı.
  */
  const criticalQuestions: RequestCardQuestion[] =
    focusedQuestionSchedule.blockingFieldKeys.map((fieldKey, index) => {
      const visible = focusedQuestions.find((q) => q.fieldKey === fieldKey);
      return (
        visible ?? {
          fieldKey,
          summaryLabel: focusedQuestionSchedule.blockingLabels[index],
        }
      );
    });
  const optionalQuestions = focusedQuestions.filter(
    (question) => !publishBlockingKeys.has(question.fieldKey),
  );
  /**
   * "HANGİSİ?" ADIMI. Seçenekler kanonik modelden gelir; sayfa yalnız adımın
   * hâlâ bu talebe ait olup olmadığına bakar: kişi kutucukla geldi ve kök
   * kategori değişmedi.
   */
  const tileFollowUp =
    tileStepWalk &&
    hybrid.state?.lastUserAction === "browse" &&
    hybrid.state.categoryId === tileStepWalk.categoryId
      ? buildTileFollowUp(tileStepWalk)
      : null;
  /*
    TALEBİN KONUSU. Kapı da bu adım da aynı kurala sorar; sayfa yalnız adımın
    ne zaman konuşacağına bakar.
  */
  const requestSubject = readRequestSubject({
    text: requestText,
    tileStopLabel: hybrid.tileStopLabel,
    listingTypeKnown: Boolean(questionContext.listingType),
  });
  const subjectMissing =
    !requestSubject.named && hybrid.state !== null && !composerReadiness.outOfScopeNotice;
  /* Hiçbir şey söylenmediyse ("merhaba") önce ne arandığı sorulur; alan
     sorusu adlandırılan bir şey olduğunda anlam taşır. Kategori yüzeylerinin
     ikisi de (adım ve yönlendirme kartı) bu sırada susar. */
  const subjectSpeaksFirst = subjectMissing && requestSubject.reason === "nothing-said";
  const handleTileFollowUpPick = (node: BrowseNode) => {
    if (!tileFollowUp) return;
    const { pick, next } = advanceTileFollowUp(tileFollowUp, node);
    if (pick) hybrid.selectBrowseNodeAtColumn(pick.columnIndex, pick.node, pick.walk);
    setTileStepWalk(next);
    setDismissedFactKeys([]);
    setAskingFieldKey(null);
  };

  /*
    KATEGORİ ADIMI SIRAYI TUTARKEN KART "ŞİMDİ SORULUYOR" DEMEZ (ölçüldü
    2026-11-29, canlı sitede mobil). Ekranda tek adım konuşur: kategori adımı
    açıkken soru paneli bilerek gizlenir (`showQuestionAboveCta`). Kart ise
    bütçeyi yine "şimdi soruluyor" diye işaretliyordu ve kullanıcı soruyu
    ekranda arayıp bulamıyordu. Koşul `categoryStepActive` ile aynıdır; o
    değişken bu satırdan sonra kurulduğu için burada aynı girdilerden okunur.
  */
  const categoryStepHoldsTurn =
    !composerReadiness.outOfScopeNotice && categoryStepForMaira !== null;
  /*
    KARTTAN İSTENEN SORU SIRAYI ALIR (kurucu, 2026-11-30). Kategori sorusu
    beklerken "Bütçe · sorulacak" satırına dokunan kişi hiçbir şey görmüyordu:
    soru paneli kategori adımı yüzünden gizliydi (canlı sitede ölçüldü,
    "10.000 adet kraft kutu"). Satıra dokunmak açık bir istektir; o soru
    cevaplanana kadar ekranda o konuşur, kapanınca kategori sorusu geri gelir.
    Kategori kararı atlanmaz, yalnız sırası bir adım kayar.
  */
  const rowTookTurn =
    askingFieldKey !== null && activeQuestion?.fieldKey === askingFieldKey;
  const requestCard = buildRequestCardModel({
    facts: cardFacts,
    rawText: requestText,
    questions: criticalQuestions,
    /* "Hangisi" adımı konuşurken de kart başka bir satırı sorulan diye göstermez. */
    askingFieldKey: categoryStepHoldsTurn && !rowTookTurn
      ? null
      : (tileFollowUp !== null || subjectMissing) && !rowTookTurn
        ? null
        : (activeQuestion?.fieldKey ?? null),
    optionalFields: [
      ...optionalQuestions.map((question) => ({
        key: question.fieldKey,
        label: question.summaryLabel ?? question.label ?? question.fieldKey,
      })),
      /*
        DOKUNULUNCA BİR ŞEY AÇMAYAN ÇİP GÖSTERİLMEZ (kurucu, 2026-11-30).
        "Kullanım alanı" gibi eski şema alanları çip oluyordu ama soru
        köprüsü onlara soru üretemiyordu; dokununca hiçbir şey açılmıyordu.
        Kural: çip yalnız sorusu açılabilen alana konur. "Kullanım alanı"
        kurucunun isteğiyle hiç sorulmaz; gerekirse cümleye yazılır.
      */
      ...optionalDynamicFields
        .filter(
          (field) =>
            !CARD_CHIP_EXCLUDED_KEYS.has(field.key) &&
            resolveAnswerEditQuestion(field.key) !== null,
        )
        .map((field) => ({
          key: field.key,
          label: field.label,
        })),
    ],
    answeredFieldKeys: [...answeredQuestionKeys, ...skippedQuestionKeys],
  });
  const previewFacts = urgencyPromptVersion
    ? uniqueFacts(requestCard.rows.flatMap(row => row.value ? [{ ...row, value: row.value }] : []))
    : [];
  const previewText = urgencyPromptVersion ? previewDescription(professionalText, previewFacts) : "";

  /**
   * OKUMA ANI KENDİ KENDİNE KAPANIR. Süre tek yerden (`readingDurationMs`)
   * gelir; vurgu sayısı değiştikçe yeniden kurulur. Senkron sürerken sayaç
   * başlamaz — henüz vurgulanacak olgu yoktur.
   */
  const readingEntityCount = readingSegments.filter(
    (segment) => segment.kind === "entity",
  ).length;
  useEffect(() => {
    if (readingPhase !== "reading") return;
    if (hybrid.isSyncing) return;
    /*
      AZALTILMIŞ HAREKETTE OKUMA ANI ATLANIR (kurucu, 2026-09-25). Vurgular
      zaten baştan açık geliyordu ama sayaç yine tam süre bekliyor, kart
      gereksiz yere geç açılıyordu. Tercih açıksa doğrudan karta geçilir.
    */
    // A conversation has already displayed and clarified the submitted text.
    // Go straight to review without replaying the reading animation.
    const wait = (handoff && requestText.trim() === handoff.text.trim()) || prefersReducedMotion()
      ? 0
      : readingDurationMs(readingEntityCount);
    const timer = window.setTimeout(() => setReadingPhase("quote"), wait);
    return () => window.clearTimeout(timer);
  }, [hybrid.isSyncing, readingEntityCount, readingPhase, handoff, requestText]);

  const publishOutcome = publishSuccess
    ? publishOutcomeFrom({
        requestId: publishSuccess.requestId,
        status: publishStatus?.status ?? null,
        publishedAt: publishStatus?.publishedAt ?? null,
      })
    : null;

  /**
   * Kişi kategoriyi kendisi seçti mi (onay adımı, rehber kartı ya da kategori
   * kutucuğu)? Üçü de aynı kilidi koyar. Bir soruya cevap vermek kategori
   * seçmek değildir; cevap yolu da "browse" eylemi yazdığı için o iz
   * kullanılmaz.
   */
  const categoryChosenByUser = Boolean(activeCategoryId && categoryLockedByUser);

  const mairaStatus: MairaStatus = publishOutcome
    ? publishOutcome.kind === "published"
      ? "YAYINDA"
      : "İNCELEMEDE"
    : hybrid.isSyncing || isPublishing
      ? "DÜŞÜNÜYOR"
      : readingPhase === "reading"
        ? "OKUYOR"
        : activeQuestion
          ? "SORUYOR"
          : composerReadiness.canReview
            ? "HAZIR"
            : "DÜŞÜNÜYOR";
  const mairaThinking = hybrid.isSyncing || isPublishing;

  /**
   * Kartın alt kategori satırı. Etiket kanonik kategori kaydından çözülür;
   * "Beyaz Eşya › Beyaz Eşya" tekrarını kartın kendisi eler.
   */
  /* "Donanım" ara katmanı yazılmaz; yerine grup adı (bkz. display-subcategory). */
  const activeSubcategoryLabel = displaySubcategoryLabel({
    categoryId: activeCategoryId,
    subcategorySlug: hybrid.state?.subcategorySlug,
    subcategories: selectedCategory.subcategories,
    browsePath: hybrid.browsePath,
  });

  /**
   * KATLANAN İZ SIRASI — KULLANICININ YOLU (kurucu, 2026-09-27).
   *
   * Üç kaynak, hepsi KANONİK: kullanıcının kendi metni, kategori kararının
   * kart yüzeyinde gösterilmeye izinli etiketi (aynı iki kapı: motor emin mi +
   * etiket güvenli mi) ve kartın kendi satırlarından okunan cevap değerleri.
   * İkinci bir etiket listesi ya da değer biçimleyici kurulmaz; kartta ne
   * yazıyorsa izde de o yazar.
   *
   * SIRA CEVAPLANMA SIRASIDIR: `answeredQuestionKeys` cevap anında eklenir, bu
   * yüzden liste kullanıcının yolunu olduğu gibi taşır. Kategori izi yalnız
   * kullanıcı o adımı KAPATTIKTAN sonra doğar (`categoryUserChoice`); henüz
   * sorulmakta olan adım iz değildir, aktif adımdır.
   */
  const stepTrail = buildStepTrail({
    sentence: requestText,
    category:
      categoryUserChoice &&
      categoryConfident &&
      schemaCategory.displayLabelSafe &&
      (activeSubcategoryLabel || selectedCategory.label)
        ? {
            label: "Kategori",
            value: activeSubcategoryLabel || selectedCategory.label,
          }
        : null,
    answers: answeredQuestionKeys.map((key) => {
      const row = requestCard.rows.find((item) => item.key === key);
      return {
        key,
        /*
          ETİKET ÖNCE KARTTAN OKUNUR: iz ile kart aynı adı söylemek zorunda.
          Kart satırı yoksa (kırpılmış ya da satırı olmayan alan) kanonik
          etiket çözücüsü çağrılır; o da bilmiyorsa iz YAZILMAZ — ham alan
          anahtarı kullanıcıya gösterilmez.
        */
        label: row?.label ?? humanLabel(key, {
          categoryId: activeCategoryId,
          needType: guideProduct.needType,
          productType: guideProduct.productType,
        }),
        value: row?.value ?? null,
      };
    }),
    expanded: trailExpanded,
  });
  /** Yerinde açık iz; anahtar listeden düştüyse açık iz yok sayılır. */
  const trailOpenEntry = trailOpenKey
    ? stepTrail.entries.find((entry) => entry.key === trailOpenKey) ?? null
    : null;

  /** Kategori panelinin kökleri ve çocukları kanonik gezinmeden gelir. */
  const browseRoots = hybrid.browseColumns[0] ?? [];
  const browseChildrenOf = (root: BrowseNode) =>
    listBrowseOptions(advanceBrowseWalk(createBrowseWalkState(), root));

  /**
   * KATEGORİ ADIMI AKTİF Mİ. Kartın içinden çıkan doğrulama artık tek soru
   * alanında yaşıyor; hangi durumda sorulacağı kanonik modelden türer, bu
   * sayfada yeniden karar verilmez.
   */
  const categoryStepActive =
    !composerReadiness.outOfScopeNotice &&
    !subjectSpeaksFirst &&
    categoryStepForMaira !== null &&
    (categoryRejected ||
      categoryStepForMaira.mode === "confirm" ||
      categoryStepForMaira.mode === "choose");
  /** Ekranda gerçekten kategori adımı mı konuşuyor? Karttan istenen soru varsa hayır. */
  const categoryStepShown = categoryStepActive && !rowTookTurn;

  /**
   * TEK SORU DÜĞÜMÜ, İKİ OLASI YER. Yayın kapısı kapalıyken ya da kullanıcı
   * bir kart satırına dokunduğunda soru yayın butonunun ÜSTÜNDE durur; talep
   * hazırken kendiliğinden açılmaz, yalnız "Detay ekle" açıldığında butonun
   * altındaki kapalı bölümde görünür. JSX tek yerde kurulur.
   */
  const questionPanel = activeQuestion ? (
    <FocusedQuestionsPanel
      questions={questionsForPanel}
      draftByKey={
        activeQuestion.fieldKey === "city" && !focusedDraftByKey.city
          ? {
              ...focusedDraftByKey,
              city: JSON.stringify(locationDraftForSelection(
                mergedCommonDraft.city || (isRealEstate ? realEstateLocation.il : ""),
                isRealEstate,
              )),
            }
          : focusedDraftByKey
      }
      healthNotice={isHealthCategory}
      remainingCriticalCount={composerReadiness.remainingCriticalCount}
      phase={focusedQuestionSchedule.phase}
      phaseHeading={
        assistantProductQuestions && assistant.current?.question && !assistant.busy && !requiredQuestionWaiting
          ? ASSISTANT_PHASE_HEADING
          : focusedQuestionSchedule.phaseHeading
      }
      /*
        "İsteğe bağlı" etiketi de aynı kanonik listeden gelir: panel bir
        sorunun zorunlu olup olmadığına kendi karar vermez.
      */
      requiredFieldKeys={focusedQuestionSchedule.blockingFieldKeys}
      activeFieldKey={activeQuestion.fieldKey}
      onActiveFieldChange={setAskingFieldKey}
      onDraftChange={(fieldKey, value) =>
        setFocusedDraftByKey((current) => ({
          ...current,
          [fieldKey]: value,
        }))
      }
      onAnswer={handleFocusedAnswer}
      onSkip={handleFocusedSkip}
      /* Mahalle sorusunun listesi talebin tek ilçesine aittir; il geneli ya da çok ilçe seçiliyse soru zaten gelmez. */
      neighborhoodDistrict={
        isRealEstate && realEstateLocation.il && realEstateLocation.ilce
          ? singleDistrictOf(`${realEstateLocation.il} / ${realEstateLocation.ilce}`)
          : null
      }
      statedNeighborhoods={isRealEstate ? statedNeighborhoodCandidates(requestText) : []}
    />
  ) : null;
  /**
   * KATEGORİ ADIMININ ÇİZİMİ — TEK YERDE. Hem ekrandaki blok hem kapanışta
   * dondurulan kopya bu düğümü kullanır; ikinci bir kategori çizimi yoktur.
   */
  const categoryStepNode = categoryStepForMaira ? (
    <CategoryConfirmationCard
      model={categoryStepForMaira}
      rejected={categoryRejected}
      onAction={applyCategoryConfirmation}
    />
  ) : null;
  /**
   * KATEGORİ ADIMI BLOĞU — ADIM VE TEK SESSİZ ÇIKIŞI BİRLİKTE. "Tüm
   * kategoriler" bağlantısı adımın parçasıdır; iz yerinde açıldığında da onunla
   * birlikte taşınır ki alt kategori yolu hiçbir yerde kaybolmasın.
   */
  const categoryStepBlock = categoryStepShown ? (
    <>
      {categoryStepNode}
      {/*
        ALT KATEGORİ YOLU KAYBOLMAZ. "Değiştir" ve kategori izi artık bloğu
        geri açtığı için tam ekran kategori paneline giden tek kapı burasıdır;
        kök listesi bloğun kendi içindedir, alt kategori panelden seçilir.
      */}
      <button
        type="button"
        data-testid="category-step-open-sheet"
        onClick={() => setCategorySheet({ mode: "pick", root: null })}
        className="mt-2 min-h-10 justify-self-start px-1 text-left text-[13px] font-medium text-[#0f766e]/75"
      >
        Tüm kategoriler
      </button>
    </>
  ) : null;

  /**
   * İZİN İÇİNDE AÇILAN ADIM (kurucu, 2026-09-27). Katlanmanın tersi: adım,
   * izin durduğu YERDE açılır. Çizilen düğüm ikinci bir kopya değildir — aynı
   * `categoryStepBlock` / `questionPanel` düğümü ya izde ya akışta durur,
   * ikisinde birden ASLA durmaz (aşağıdaki iki koşul bunu kapatır).
   */
  const trailOpenNode =
    trailOpenEntry === null
      ? null
      : trailOpenEntry.kind === "category"
        ? categoryStepBlock
        : /*
            EKRANDA TEK ADIM KONUŞUR. Kategori adımı otorite gereği açıksa
            izden soru açılmaz — bugünkü sıra korunur (`showQuestionAboveCta`
            da aynı kapıyı kullanıyor), yoksa aynı anda iki adım bloğu
            ekranda durabilirdi.
          */
          !categoryStepShown && activeQuestion?.fieldKey === trailOpenEntry.key
          ? questionPanel
          : null;
  /*
    İZ ANCAK ALTINDA GERÇEKTEN BİR BLOK VARSA "AÇIK"TIR. Aksi hâlde
    `aria-expanded="true"` diyen ama hiçbir şey açmayan bir düğme kalırdı.
  */
  const trailOpenKeyForRender = trailOpenNode ? trailOpenKey : null;

  /*
    İSTEĞE BAĞLI SORU YAYIN BUTONUNUN ALTINDA, KENDİ KUTUSUNDA AÇILIR
    (kurucu, 2026-11-30). Talep hazırken "Detay ekle" kutusundaki bir alana
    dokunulunca soru butonun ÜSTÜNDE açılıyordu; ekranda sırayla soru, yayın
    butonu ve aynı biçimde çerçeveli alan kutusu diziliyor, kurucunun
    deyişiyle "yerler birbirine giriyor" gibi görünüyordu. Artık yayını
    kilitleyen bir alan sorulmuyorsa soru "Detay ekle" kutusunun içinde,
    alan düğmelerinin altında açılır: yayın butonu zorunlu ile isteğe bağlıyı
    ayıran tek çizgi olur. Yayını kilitleyen alan (bütçe, konum) eskisi gibi
    butonun üstünde sorulur.
  */
  const assistantQuestion = activeQuestion?.fieldKey.startsWith("assistant:");
  const chatExtra = Boolean(handoff && composerReadiness.canReview && assistantQuestion && !askingFieldKey);
  const isAssistantQuestionActive = Boolean(assistantQuestion && !chatExtra);
  /*
    KUTU GÖZDEN KAÇMAZ (kurucu, 2026-12-02: "orası gözden kaçıyor, insanlar
    oraya bakıp bakmamak gerektiğini anlamıyorlar"). Öne çıkarılan soru varken
    kutu açık gelir, başlığı kaç soru kaldığını söyler ve ilk soru içinde
    açıktır. Kişi kutuyu kapatırsa kapalı kalır; yayın butonu hep yerindedir.
  */
  const optionalOpenEffective =
    optionalOpen || (!optionalClosedByUser && composerReadiness.canReview && recommendedQuestions.length > 0);
  const askedOptional = Boolean(
    !isAssistantQuestionActive &&
      askingFieldKey &&
      composerReadiness.canReview &&
      activeQuestion &&
      activeQuestion.fieldKey === askingFieldKey &&
      askingFieldKey !== "city" &&
      !publishBlockingKeys.has(askingFieldKey),
  );
  /** Ekranda "hangisi" mi soruluyor? Kategori adımı ve karttan istenen soru önce gelir. */
  const tileFollowUpShown = Boolean(
    tileFollowUp && !categoryStepShown && !askingFieldKey && !hybrid.isSyncing,
  );
  /** "Hangisi" kapandıysa ve talebin hâlâ konusu yoksa önce o sorulur. */
  const subjectStepShown = Boolean(
    subjectMissing && !categoryStepShown && !tileFollowUpShown && !askingFieldKey && !hybrid.isSyncing,
  );
  /** Yayına hazır talepte isteğe bağlı soru ya da ek alan var mı (kutu ve yayın düğmesinin altındaki satır buna bakar). */
  const hasOptionalQuestions = requestCard.extras.length > 0 || Boolean(questionPanel);
  /** Masaüstünde kartın altındaki yayın düğmesi: soldaki düğmeyle aynı kapı (senkron bitti, yayın açık). */
  const publishReadyOnCard =
    readingPhase === "quote" && !hybrid.isSyncing && composerReadiness.canReview && !composerReadiness.outOfScopeNotice;
  // Bu niyet yalnızca ilk senkronize görünümde son onayı açabilir.
  // Taslağa yazılmaz. Eksik bilgi sonradan tamamlanırsa tekrar düğmeye basılır.
  const [preparingPreview, setPreparingPreview] = useState(Boolean(handoff && previewOnEntry));
  const previewStarted = useRef(false);
  const openChatPreview = useEffectEvent(() => {
    setPreparingPreview(false);
    if (
      !publishReadyOnCard || !questionRoutingReady || !hybrid.state || hybrid.composerError ||
      hybrid.browseDegraded || !handoff || handoff.text.trim() !== requestText.trim() ||
      publishSuccess || isPublishing || urgencyPromptVersion || publishError || leaveGuard.confirmOpen ||
      budgetConflict || printingHandoff === null
    ) return;
    trackComposerEvent("publish_summary_opened");
    handlePublishAttempt("chat");
  });
  useEffect(() => {
    if (!preparingPreview || previewStarted.current || readingPhase !== "quote" || hybrid.isSyncing) return;
    previewStarted.current = true;
    openChatPreview();
  }, [preparingPreview, readingPhase, hybrid.isSyncing]);
  const showQuestionAboveCta = Boolean(
    questionPanel &&
      !categoryStepShown &&
      !tileFollowUpShown &&
      !subjectStepShown &&
      !(trailOpenKeyForRender && trailOpenNode === questionPanel) &&
      !askedOptional &&
      (!composerReadiness.canReview || askingFieldKey || isAssistantQuestionActive),
  );
  const showQuestionInDetails = Boolean(
    questionPanel &&
      !categoryStepShown &&
      !isAssistantQuestionActive &&
      composerReadiness.canReview &&
      !(trailOpenKeyForRender && trailOpenNode === questionPanel) &&
      (askedOptional || !askingFieldKey) &&
      optionalOpenEffective,
  );
  /** "Sıradaki sorular": açık duran soru listede yinelenmez; soru açık değilken bütün ek alanlar görünür. */
  const nextExtras = requestCard.extras.filter(
    (extra) =>
      !extra.key.startsWith("assistant:") &&
      !(showQuestionInDetails && activeQuestion?.fieldKey === extra.key),
  );

  /**
   * KAPANAN BLOĞUN ODAĞI KARTTAKİ İLGİLİ SATIRA GEÇER (kurucu, 2026-09-26).
   *
   * Ölçüm (`sonuc7/once-*`): kategori onayı ya da bir soru kapandıktan sonra
   * `document.activeElement` her seferinde gövdeydi; klavye kullanan kişi
   * sayfanın başına düşüyordu. Hedef, geri dönüş yolunun kendisidir: sorunun
   * kart satırı, kategorinin "Değiştir" düğmesi. Satır etiketi de kartın
   * kendi modelinden okunur — ikinci bir etiket listesi yoktur.
   *
   * Odak devri, çekilen kopya `aria-hidden` olduktan SONRA çalışır; bu yüzden
   * odak hiçbir an gizlenmiş bir ağacın içinde kalmaz.
   */
  useEffect(() => {
    if (!returnFocusTo) return;
    const timer = window.setTimeout(() => {
      const kategori = returnFocusTo === TRAIL_CATEGORY_KEY;
      /*
        ODAK ÖNCE İZE GİDER (kurucu, 2026-09-27). Katlanan adımın en yakın geri
        dönüş yolu, onun katlandığı izin kendisidir; iz "+N adım"ın arkasına
        düştüyse DOM'da yoktur ve odak D-0047'nin yoluna — kart satırına /
        karttaki "Değiştir"e — düşer. Hiçbir durumda gövdede bırakılmaz.
      */
      const iz = document.querySelector<HTMLElement>(
        `[data-testid="talep-trail-entry"][data-trail-key="${CSS.escape(returnFocusTo)}"]`,
      );
      const hedef = document.querySelector<HTMLElement>(
        kategori
          ? '[data-testid="talep-card-change-category"]'
          : `[data-testid="talep-card-row"][data-row-key="${CSS.escape(returnFocusTo)}"]`,
      );
      const yedek = document.querySelector<HTMLElement>(
        '[data-testid="talep-card-change-category"], [data-testid="talep-card-change-request"]',
      );
      (iz ?? hedef ?? yedek)?.focus({ preventScroll: true });
      if (!kategori) {
        const satir = requestCard.rows.find((row) => row.key === returnFocusTo);
        const etiket = satir?.label ?? null;
        setClosedStepNotice(
          etiket
            ? `${etiket} kartta güncellendi ve adım katlandı. Değiştirmek için ${etiket} satırına dön.`
            : "Cevabın kartta güncellendi ve adım katlandı. Değiştirmek için karttaki satıra dön.",
        );
      }
      setReturnFocusTo(null);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [requestCard.rows, returnFocusTo]);

  function startReading() {
    setIntroDecided(true);
    setWizardStep(2);
    setAskingFieldKey(null);
    setCategoryStepReopened(false);
    /* Yeni okuma yeni bir yol demektir: iz açıklığı ve "+N adım" sıfırlanır. */
    setTrailOpenKey(null);
    setTrailExpanded(false);
    setReturnFocusTo(null);
    setClosedStepNotice(null);
    setReadingPulse(0);
    setOptionalOpen(false);
    setOptionalClosedByUser(false);
    setReadingPhase("reading");

  }

  /**
   * KATEGORİ ADINI YAZAN KİŞİ O KUTUCUĞA DOKUNMUŞTUR (kurucu, 2026-12-01).
   * "emlak" yazıp gönderen kişiye kategori yeniden sorulmaz; kutucukla aynı
   * yoldan yürünür: kategori kilitlenir ve "hangisi" sorulur. Eşleşme kararı
   * kanonik modeldedir (`matchTypedCategory`); sayfa yalnız uygular.
   */
  /** "Ne arıyorsun?" adımına yazılan cümle, kutuya yazılmış gibi okunur. */
  function applyOwnSubject(text: string) {
    /*
      KİŞİNİN SEÇTİĞİ ALAN YENİDEN SORULMAZ (canlı sitede ölçüldü, 2026-12-01):
      "mobilya" yazıp bu adıma "2 kişilik çekyat" yazan kişiye "Hangi alanda
      arayalım?" soruluyordu. Alan bu cümlenin bağlamıdır ve korunur; yalnız
      motor yeni cümlede başka bir alandan eminse ("klima") onun okuması geçer.
    */
    const chosenCategory = categoryLockedByUser && categoryOverride ? categoryOverride : null;
    hybrid.resetWithText(text);
    clearCategoryOverridesOnTextEdit();
    /* Buraya da kategori adı yazılabilir; kutudaki ile aynı yoldan yürür. */
    const typed = matchTypedCategory(text);
    if (typed && browseRoots.some((root) => root.id === typed.root.id)) {
      lockCategoryFromTile(typed.root);
      setTileStepWalk(typed.walk);
    } else if (chosenCategory) {
      const engine = resolveSchemaCategory(readSubmittedText(text).state.understanding);
      const engineSureElsewhere = engine.confident && engine.categoryId !== chosenCategory;
      if (!engineSureElsewhere) lockCategoryFromTile({ id: chosenCategory });
    }
    setPublishedVersion(null);
    setPublishError(null);
    startReading();
  }

  function submitTypedRequest() {
    const typed = matchTypedCategory(requestText);
    if (typed && browseRoots.some((root) => root.id === typed.root.id)) {
      hybrid.selectTypedCategory(typed);
      lockCategoryFromTile(typed.root);
      setTileStepWalk(typed.walk);
      setDismissedFactKeys([]);
    }
    startReading();
  }

  const selectedPhoto = requestPhotos.items.find((item) => item.id === requestPhotos.coverId);
  const coverLocation = {
    city: mergedCommonDraft.city,
    district: isRealEstate ? realEstateLocation.ilce :
      printingHandoff?.job.city === mergedCommonDraft.city ? printingHandoff.district : undefined,
    categorySlug: activeCategoryId,
    title: mergedCommonDraft.title,
    coverImageUrl: selectedPhoto?.src,
  };
  const starting = !introDecided && !publishSuccess;
  const chatFinal = Boolean(urgencyPromptVersion && reviewFromChat && onReturn);
  const chatBusy = preparingPreview || Boolean(handoff && (isPublishing || guestPhotoDraft));
  function editFromReview(step?: "basics") {
    if (!chatFinal || isPublishing) return;
    closeUrgencyPrompt();
    onReturn?.(step);
  }

  return (
    <main className="compose-page relative min-h-screen bg-white text-[#102c2a]">
      <ComposeHeader />
      {chatBusy && !guestPhotoDraft && (
        <p role="status" className="p-8 text-center text-teal-900">
          {isPublishing ? "Talebiniz yayımlanıyor…" : "Önizlemeniz hazırlanıyor…"}
        </p>
      )}
      <div hidden={chatFinal || chatBusy} className={starting ? "mx-auto w-full px-0" : "compose-work"}>
        {!publishSuccess && (onReturn || printingHandoff !== undefined) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#dce8e5] py-3 text-sm">
            <span>Talep bilgilerini ve kapağı kontrol edin.</span>
            {onReturn ? (
              <button type="button" className="min-h-11 text-[#007869]" onClick={() => onReturn()}>Sohbete dön</button>
            ) : pilotEnabled ? <Link href="/talep?sohbet=1" className="text-[#007869]">Yeni sohbet</Link> : null}
          </div>
        )}
        {publishSuccess && publishOutcome ? (
          /*
            YAYIN SONU — DURUM SUNUCUDAN GELİR (D-0032). İncelemeye düşen
            talep "yayında" DEMEZ; metin `publishOutcomeFrom` ile tek yerden
            çözülür ve burada yeniden yazılmaz.
          */
          /*
            YAYIN ANI — VİDEODAKİ KOMPOZİSYON (kurucu, 2026-09-25). Büyük teal
            daire içinde onay işareti yay hareketiyle gelir, altında tek
            başlık ve tek mono satır durur. PENDING_REVIEW bu görüntüyü
            ALMAZ: onay işareti yerine bekleme işareti, "yayında" yerine
            kanonik inceleme metni.
          */
          <section
            data-testid="talep-published"
            data-publish-outcome={publishOutcome.kind}
            className="grid justify-items-center gap-2.5 py-12 text-center"
          >
            <style>{`@keyframes talep-publish-mark{from{opacity:0;transform:scale(0.72)}to{opacity:1;transform:scale(1)}}`}</style>
            <span
              aria-hidden
              style={
                prefersReducedMotion()
                  ? undefined
                  : {
                      animation: `talep-publish-mark ${CARD_IN_MS}ms ${EASE_SPRING} both`,
                    }
              }
              className={`grid h-[104px] w-[104px] place-items-center rounded-full text-white shadow-[0_0_0_14px_#e4f1ee] ${
                publishOutcome.kind === "published"
                  ? "bg-[#0f766e]"
                  : "bg-[#a15c07]"
              }`}
            >
              {publishOutcome.kind === "published" ? (
                <Check className="h-[48px] w-[48px] stroke-[2.4]" />
              ) : (
                <Clock3 className="h-[46px] w-[46px] stroke-[2.2]" />
              )}
            </span>
            <h1 className="m-0 mt-4 text-[32px] font-semibold tracking-[-0.04em] text-[#0f1f1d]">
              {publishOutcome.headline}
            </h1>
            {/*
              MONO SATIR YALNIZ GERÇEK VERİYLE YAZILIR. Eşleşme sayısı
              `/api/requests` cevabında YOK; uydurmak yerine ne olacağını
              söyleyen tek cümle kalır. "Ulaştı / iletildi / gönderildi"
              denmez: Talepo'da tedarikçiye gönderim yoktur, talep eşleşen
              listeye düşer.
            */}
            <p
              data-testid="talep-published-mono"
              className="m-0 font-mono text-[11.5px] font-medium uppercase tracking-[0.14em] text-[#0f766e]"
            >
              {publishOutcome.kind === "published"
                ? "Teklif geldikçe burada görünecek"
                : publishOutcome.badge}
            </p>
            <p className="m-0 mt-1 max-w-[46ch] text-[15px] leading-6 text-[#0f1f1d]/55">
              {publishOutcome.detail}
            </p>
            {publishOutcome.kind === "published" ? (
              <p data-testid="publish-boost-coming-soon" className="mt-2 text-[13px] text-[#0b1917]/60">
                {BOOST_COMING_SOON_NOTE}
              </p>
            ) : null}
            {publishSuccess.title ? (
              <p className="m-0 mt-2 rounded-2xl bg-[#f5f8f7] px-4 py-3 text-sm font-medium text-[#0f1f1d]">
                {publishSuccess.title}
              </p>
            ) : null}
            {/*
              GÖRSEL YÜKLEME DURUMU (kurucu, 2026-12-13). Yalnız gerçek sonuç
              yazılır: kaç görsel eklendi, hangisi neden eklenemedi. Bir görsel
              reddedilse de talep yayındadır.
            */}
            {requestPhotos.upload.status === "uploading" ? (
              <p data-testid="talep-published-media" data-media-state="uploading" className="m-0 mt-1 text-[13.5px] text-[#0f1f1d]/70">
                Görseller ekleniyor ({requestPhotos.upload.done} / {requestPhotos.upload.total})
              </p>
            ) : requestPhotos.upload.status === "done" ? (
              <div data-testid="talep-published-media" data-media-state="done" className="mt-1 grid max-w-[46ch] gap-1 text-[13.5px]">
                {requestPhotos.upload.result.uploaded > 0 ? (
                  <p className="m-0 text-[#0f1f1d]/70">
                    {requestPhotos.upload.result.uploaded} görsel talebinize eklendi.
                  </p>
                ) : null}
                {requestPhotos.upload.result.failed.map((failure, index) => (
                  <p key={`${failure.name}-${index}`} role="alert" className="m-0 rounded-xl bg-[#fdecec] px-3 py-2 text-left text-[#8a1f1f]">
                    {failure.name}: {failure.message}
                  </p>
                ))}
                {requestPhotos.upload.result.failed.length > 0 ? (
                  <p className="m-0 text-[#0f1f1d]/55">Talebiniz yayında. Görselleri talebinizin sayfasından yeniden ekleyebilirsiniz.</p>
                ) : null}
              </div>
            ) : null}
            <div className="mt-4 flex flex-wrap gap-3" inert={requestPhotos.upload.status === "uploading"}>
              <Link
                prefetch={false}
                href={publishOutcome.kind === "unconfirmed" ? "/panel/taleplerim" : publishSuccess.viewHref}
                className="inline-flex h-[52px] items-center justify-center gap-2 rounded-2xl bg-[#0f766e] px-5 text-sm font-semibold text-white"
              >
                {publishOutcome.kind === "unconfirmed" ? "Taleplerime git" : "Talebimi görüntüle"}
                <ArrowRight className="h-4 w-4" aria-hidden />
              </Link>
              <button
                type="button"
                className="inline-flex h-[52px] items-center justify-center rounded-2xl px-4 text-sm font-medium text-[#0f766e]"
                onClick={() => {
                  if (handoff) {
                    window.location.assign("/talep");
                    return;
                  }
                  setPublishSuccess(null);
                  setPrintingHandoff(undefined);
                  illustrationDraft.current = "";
                  requestPhotos.reset();
                  setPhotoReview(false);
                  setPublishStatus(null);
                  setPublishedVersion(null);
                  setPublishError(null);
                  hybrid.resetWithText("");
                  setTileStepWalk(null);
                  hybrid.setOpenBrowsePanel(false);
                  setWizardStep(1);
                  setIntroDecided(false);
                  setReadingPhase("quote");
                  setAskingFieldKey(null);
                  brain.setAnalysisStatus("IDLE");
                  setManualValues({});
                  setUserNote("");
                  setCommonDraft({
                    title: "",
                    quantity: "",
                    city: "",
                    delivery: "",
                    budget: "",
                  });
                  setTitleManuallyEdited(false);
                  setRealEstateDraft({ il: "", ilce: "", mahalleler: [] });
                  setRealEstateTouched(false);
                  setCityTouched(false);
                  setBudgetTouched(false);
                  setOptionalOpen(false);
                  setOptionalClosedByUser(false);
                  setAiCompanionOpen(false);
                  setEnrichmentFieldKey(null);
                  setEnrichmentDraft("");
                  setFeatureBoost("");
                  setCategoryOverride(null);
                  setCategoryLockedByUser(false);
                  setCategoryUserChoice(null);
                  setConfirmedFactKeys([]);
                  setDismissedFactKeys([]);
                  setAnsweredQuestionKeys([]);
                  setSkippedQuestionKeys([]);
                  setOtherDomainNote("");
                  setShowOtherDomainInput(false);
                  setUnresolvedExpressions([]);
                  setGuidanceSelectedSlugs([]);
                }}
              >
                Yeni talep oluştur
              </button>
            </div>
            {publishOutcome.kind === "published" && (
              <PostPublishConnect
                key={publishSuccess.requestId}
                requestId={publishSuccess.requestId}
                status={publishStatus?.status}
                publishedAt={publishStatus?.publishedAt}
              />
            )}
          </section>
        ) : !introDecided ? (
          <TalepStartPanel
            notice={savedDraft && !requestText.trim() ? (
            /*
              YARIM KALAN TALEP (kurucu, 2026-12-06). Gönderilmemiş talep
              kendiliğinden açılmaz; kişi devam etmeyi ya da silmeyi seçer.
            */
            <section
              data-testid="request-draft-offer"
              aria-label="Yarım kalan talep"
              className="rounded-2xl border border-[#0f766e]/20 bg-[#f0fdfa] px-4 py-3"
            >
              <p className="text-[13px] font-semibold text-[#0f766e]">Yarım kalan talebin var</p>
              <p className="mt-1 text-[15px] leading-6 text-[#0f1f1d]">“{draftPreviewText(savedDraft)}”</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="request-draft-resume"
                  className="rounded-xl bg-[#0f766e] px-4 py-2 text-sm font-semibold text-white"
                  onClick={() => {
                    const draft = savedDraft;
                    setSavedDraft(null);
                    restoreDraftSnapshot(draft);
                  }}
                >
                  Kaldığım yerden devam et
                </button>
                <button
                  type="button"
                  data-testid="request-draft-discard"
                  className="rounded-xl border border-[#0f1f1d]/15 bg-white px-4 py-2 text-sm text-[#0f1f1d]/70"
                  onClick={() => {
                    setSavedDraft(null);
                    try {
                      window.localStorage.removeItem(REQUEST_DRAFT_KEY);
                    } catch {
                      /* yok sayılır */
                    }
                  }}
                >
                  Sil
                </button>
              </div>
            </section>
            ) : null}
            text={requestText}
            onTextChange={(value) => {
              const nextText = formatBudgetNumbersInText(value);
              setFocusedDraftByKey((current) => ({ ...current, city: "", neighborhoods: "" }));
              // The composer is authoritative. Any field removed from
              // the text must not survive as a stale manual answer.
              setManualValues({});
              setAnsweredQuestionKeys([]);
              setSkippedQuestionKeys([]);
              setConfirmedFactKeys([]);
              setCommonDraft({
                title: "",
                quantity: "",
                city: "",
                delivery: "",
                budget: "",
              });
              setTitleManuallyEdited(false);
              setCityTouched(false);
              setBudgetTouched(false);
              setRealEstateTouched(false);
              setRealEstateDraft({ il: "", ilce: "", mahalleler: [] });
              setConfirmedYearConditionKey(null);
              setConfirmedFutureModelYearKey(null);
              setConfirmedBudgetConflictKey(null);
              setAppliedProfessionalDescription(false);
              brain.setProfessionalDraftApplied(false);
              hybrid.setText(nextText);
              clearCategoryOverridesOnTextEdit();
              setPublishedVersion(null);
              setPublishError(null);
            }}
            onSubmit={submitTypedRequest}
            /*
              Kutunun altındaki etiketler YALNIZ mevcut anlama sonucundan
              gelir; senkron sürerken bayat olgu gösterilmez.
            */
            detected={(hybrid.isSyncing ? [] : [...cardFacts])
              .sort((a, b) => (START_HINT_ORDER.get(a.key) ?? 3) - (START_HINT_ORDER.get(b.key) ?? 3))
              .slice(0, 3)
              .map((fact) => ({
                key: fact.key,
                label: fact.label,
                value: startHintValue(fact.key, fact.displayValue),
              }))}
            examples={EXAMPLE_CHIPS}
            onPickExample={(example) => {
              applyExampleChip(example);
              startReading();
            }}
            roots={browseRoots}
            onOpenCategories={() =>
              setCategorySheet({ mode: "browse", root: null })
            }
            onOpenCategory={(root) =>
              setCategorySheet({ mode: "browse", root })
            }
          />
        ) : (
          /*
            `lg:grid-rows-[auto_1fr]`: kart iki satırı kapsadığı için artan
            yükseklik ikisi arasında bölünüyor ve alıntı ile soru arasında
            boş bir koridor açılıyordu (tarayıcıda ölçüldü). Artan yükseklik
            tek satıra (soru satırına) verilir; `items-start` de içeriği
            satırın başında tutar.
          */
          <>
          <div className="compose-progress" hidden={readingPhase !== "quote"}>
              <button type="button" onClick={editSentence} aria-label="Geri, talep cümlesini düzenle">
                <ArrowLeft size={17} aria-hidden /> Geri
              </button>
              {readingPhase === "quote" ? <JourneySteps /> : null}
          </div>
          <div className="compose-grid grid items-start gap-[22px] max-lg:grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_420px] lg:grid-rows-[auto_1fr] lg:gap-x-14 lg:gap-y-[26px]">
            <div className="compose-speaker grid min-w-0 gap-[22px] lg:col-start-1 lg:row-start-1" data-reading={readingPhase}>
              <MairaStatusLine
                status={mairaStatus}
                thinking={mairaThinking}
                pulseToken={readingPulse}
              />
              <ReadingSentence
                segments={readingSegments}
                phase={readingPhase}
                onReveal={setReadingPulse}
              />
            </div>

            {/*
              KART SÜTUNU EKRANA SIĞAR (2026-11-30). Kart artık verilen her
              bilgiyi satır olarak taşıyor; masaüstünde yapışkan sütun ekrandan
              uzun olunca alt satırlara hiç ulaşılamazdı. Sütun ekran
              yüksekliğiyle sınırlanır ve kendi içinde kayar; yan pay kartın
              gölgesi kırpılmasın diye bırakıldı.
            */}
            <div
              data-testid="talep-card-column"
              className="min-w-0 max-lg:order-[3] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:sticky lg:top-[84px] lg:self-start lg:-mx-5 lg:max-h-[calc(100dvh-96px)] lg:overflow-y-auto lg:overscroll-contain lg:px-5 lg:pb-8 lg:[scrollbar-width:thin]"
            >
              {readingPhase === "quote" ? (
                <>
                <div className="compose-caption">
                  <span>Firmaların göreceği kart</span>
                  <a href="#talep-kapagi">{selectedPhoto ? "Fotoğraf" : "Konum sinyali"}</a>
                </div>
                <RequestCardPanel
                  model={requestCard}
                  /*
                    KART BAŞLIĞI = YAYIN BAŞLIĞI (kurucu, 2026-11-30). Kart
                    kendi kısa başlığını (marka + ürün) kuruyordu; yayına
                    giden başlık ise `mergedCommonDraft.title`. 588 cümlenin
                    112'sinde ikisi ayrışıyordu: kart "Mercedes sedan"
                    derken tedarikçi "Mercedes C200 siyah Sedan" görüyordu.
                    Kartın altında "Tedarikçiler talebini bu kart olarak
                    görür" yazıyor; başlık artık yayınlananın kendisi. Kısa
                    başlık kuralı kaybolmadı: yayın başlığı özneyi
                    kaybederse `resolveSuggestedRequestTitle` ona düşüyor.
                  */
                  title={
                    mergedCommonDraft.title.trim() ||
                    requestText.trim().slice(0, 60) ||
                    "Yeni talep"
                  }
                  ready={composerReadiness.canReview}
                  /*
                    KİŞİNİN SEÇTİĞİ KATEGORİ KARTTA GÖRÜNÜR (canlı sitede
                    ölçüldü, 2026-11-30): "emlak" yazıp Emlak'ı seçen kişi kartta
                    yine "KATEGORİ SEÇİLMEDİ" görüyordu; etiket yalnız motorun
                    kendi güvenine bakıyordu. Elle ya da kategori kutucuğundan
                    seçilen kategori güvenlidir.
                  */
                  categoryId={
                    categoryChosenByUser || (categoryConfident && categoryLabelSafe)
                      ? activeCategoryId
                      : null
                  }
                  categoryLabel={
                    categoryChosenByUser || (categoryConfident && categoryLabelSafe)
                      ? selectedCategory.label
                      : null
                  }
                  subcategoryLabel={activeSubcategoryLabel}
                  updating={hybrid.isSyncing}
                  locked={Boolean(publishOutcome)}
                  categoryStepOpen={categoryStepActive}
                  onChangeCategory={categoryFixed ? undefined : reopenCategoryStep}
                  /*
                    KART SATIRI VE KATLANAN İZ AYNI FONKSİYONU ÇAĞIRIR
                    (2026-09-27). Satırdan dönüş (D-0047) değişmedi; yalnız
                    kodu tek yere taşındı ki iki geri dönüş yolunun davranışı
                    ayrışamasın.
                  */
                  onAskField={(fieldKey) => {
                    setTrailOpenKey(null);
                    /*
                      SORUSU OLMAYAN SATIR CÜMLEYE GÖTÜRÜR (kurucu,
                      2026-11-30: "tekrardan tıklayıp değiştiremiyorum").
                      Ölçüldü: 108 korpus cümlesinin kart satırlarından 49'u
                      (191'de) dokununca hiçbir şey açmıyordu (ihtiyaç türü,
                      parça, kullanım alanı...). Bu bilgiler cümleden okunur;
                      değiştirmenin gerçek yolu cümleyi düzeltmektir. Ürün
                      satırı ise ürün sorusunu açar (resolveEditQuestion).
                    */
                    if (focusedQuestions.some((q) => q.fieldKey === fieldKey)) {
                      askCardField(fieldKey);
                      return;
                    }
                    const edit = resolveAnswerEditQuestion(fieldKey);
                    /* Ürün satırı ürün sorusunu kendi anahtarıyla açar; cevap verilince soru kapanır. */
                    if (edit) askCardField(edit.fieldKey === PRODUCT_IDENTITY_KEY ? PRODUCT_IDENTITY_KEY : fieldKey);
                    else editSentence();
                  }}
                  onChangeRequest={editSentence}
                  note={userNote}
                  onNoteChange={setUserNote}
                  coverSlot={
                    <div className="compose-cover" data-testid="talep-cover-preview">
                      <RequestGeoCover {...coverLocation} animated eager />
                    </div>
                  }
                  mediaSlot={
                    <RequestMediaPicker
                      illustration={!hybrid.isSyncing && !["services", "real-estate"].includes(activeCategoryId)
                        ? {facts:cardFacts, draft:illustrationDraftId} : undefined}
                      items={requestPhotos.items}
                      coverId={requestPhotos.coverId}
                      onAdd={requestPhotos.add}
                      onRemove={requestPhotos.remove}
                      onCoverChange={requestPhotos.setCover}
                      disabled={isPublishing}
                      compact
                    />
                  }
                />
                </>
              ) : null}
              {/*
                MASAÜSTÜNDE YAYIN DÜĞMESİ KARTIN ALTINDA (onaylanan tasarım,
                2026-12-03). Koşul soldaki düğmeyle aynıdır: senkron bitmiş ve
                yayın kapısı açık. Aynı işleyiciyi çağırır.
              */}
              {publishReadyOnCard ? (
                <div data-testid="composer-publish-desktop" className="hidden gap-2 lg:sticky lg:bottom-0 lg:z-10 lg:grid lg:bg-white lg:pb-2 lg:pt-4">
                  {publishError ? (
                    <p
                      role="alert"
                      data-testid="composer-publish-error-desktop"
                      className="m-0 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-3 text-sm text-orange-950"
                    >
                      {publishError}
                    </p>
                  ) : null}
                  {publishError && emailVerifyNeeded ? <VerifyEmailButton /> : null}
                  <button
                    type="button"
                    data-testid="composer-review-cta-desktop"
                    disabled={isPublishing}
                    className="flex h-[58px] w-full items-center justify-center rounded-[18px] bg-[#0f766e] text-[16.5px] font-semibold text-white shadow-[0_16px_32px_-18px_rgba(15,118,110,0.7)] transition hover:bg-[#115e59] disabled:cursor-not-allowed disabled:opacity-60"
                    onClick={() => {
                      trackComposerEvent("publish_summary_opened");
                      handlePublishAttempt();
                    }}
                  >
                    {isPublishing ? "Yayınlanıyor…" : "Talebi yayınla"}
                  </button>
                  {hasOptionalQuestions ? (
                    <p data-testid="composer-publish-optional-note-desktop" className="m-0 text-center text-[13.5px] text-[#3a4c49]">
                      {PUBLISH_WITHOUT_ANSWERS_NOTE}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </div>

            {/*
              TELEFONDA SORU KARTIN ÜSTÜNDE (kurucu, 2026-12-06: "şu kısmı
              yukarı alman lazım aşağıda kalıyor"). Tek sütunda kart 800
              pikseli aşıyor ve sıradaki soru onun altında kalıyordu (390
              genişlikte ölçüldü: kart 228, soru 1161). Telefonda bu sütun
              `contents` olur ve çocukları üst ızgaraya katılır: önce iz ve
              soru, sonra kart (`order-[3]`), en altta ikincil alan
              (`order-[4]`). Masaüstü yerleşimi açık satır ve sütun
              numaralarıyla durduğu için değişmez.

              SÜTUN EKRANA SIĞAR. Kolon `grid-cols-[minmax(0,1fr)]` taşır;
              izdeki uzun cümle satırı kolonu 419 piksele genişletiyor ve
              sayfa sağdan kesiliyordu (390 genişlikte ölçüldü).
            */}
            <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 max-lg:contents lg:col-start-1 lg:row-start-2">
              {readingPhase !== "quote" ? null : (
                <>
                  {/*
                    KAPANIŞIN SESLİ İZİ — TEK CANLI BÖLGE (kurucu, 2026-09-26).
                    Bir blok kalktığında gören kişi kartın ilgili satırının
                    odaklandığını görür; görmeyen kişiye aynı şey burada nazikçe
                    söylenir. Görsel olarak yer kaplamaz, karar taşımaz.
                  */}
                  <p
                    role="status"
                    aria-live="polite"
                    data-testid="talep-step-closed-notice"
                    className="sr-only"
                  >
                    {closedStepNotice ?? ""}
                  </p>

                  {/*
                    TALEPTE İLETİŞİM BİLGİSİ — GİZLENİR VE SÖYLENİR (kurucu,
                    2026-12-02). Kart yayın yolunu KAPATMAZ; kişi "Tamam"
                    deyince bilgi metinden çıkar ve kart kapanır. Demese de
                    sunucu yayınlanan metinden çıkarır.
                  */}
                  {showContactNotice ? (
                    <div
                      data-testid="composer-contact-notice"
                      className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-950"
                    >
                      <p>{CONTACT_IN_REQUEST_NOTICE}</p>
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          data-testid="composer-contact-remove"
                          className="min-h-10 rounded-lg bg-[#0f766e] px-3 text-sm font-medium text-white"
                          onClick={() => {
                            const cleaned = stripContactInfo(hybrid.text ?? "");
                            hybrid.setText(cleaned);
                            setContactChoice("REMOVED");
                            trackComposerEvent(
                              "contact_notice_choice",
                              contactChoiceTelemetry({
                                choice: "REMOVED",
                                kinds: contactKinds,
                              }),
                            );
                          }}
                        >
                          {CONTACT_REMOVE_ACTION_LABEL}
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {separateSuggestion && !publishOutcome ? (
                    <div
                      data-testid="composer-separate-request-notice"
                      className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-950"
                    >
                      <p>{SEPARATE_REQUEST_NOTICE}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {[separateSuggestion.first, separateSuggestion.second].map((side) => (
                          <button
                            key={side.text}
                            type="button"
                            data-testid="composer-separate-request-continue"
                            className="min-h-10 rounded-lg bg-[#0f766e] px-3 text-sm font-medium text-white"
                            onClick={() => hybrid.setText(side.text)}
                          >
                            {separateRequestContinueLabel(side.text)}
                          </button>
                        ))}
                        <button
                          type="button"
                          data-testid="composer-separate-request-keep"
                          className="min-h-10 rounded-lg border border-amber-300 bg-white px-3 text-sm font-medium text-amber-950"
                          onClick={() => setSeparateKeptText(requestText)}
                        >
                          {SEPARATE_REQUEST_KEEP_LABEL}
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {manualTitleNeedsName ? (
                    <div
                      data-testid="composer-manual-title-notice"
                      className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-950"
                    >
                      <p>{MANUAL_TITLE_NOTICE}</p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {aiSuggestedTitle.trim() ? (
                          <button
                            type="button"
                            data-testid="composer-manual-title-use-suggested"
                            className="min-h-10 rounded-lg bg-[#0f766e] px-3 text-sm font-medium text-white"
                            onClick={() => updateCommonField("title", "")}
                          >
                            {MANUAL_TITLE_USE_SUGGESTED_LABEL}
                          </button>
                        ) : null}
                        <button
                          type="button"
                          data-testid="composer-manual-title-keep"
                          className="min-h-10 rounded-lg border border-amber-300 bg-white px-3 text-sm font-medium text-amber-950"
                          onClick={() => setManualTitleKept(commonDraft.title)}
                        >
                          {MANUAL_TITLE_KEEP_LABEL}
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {!handoff && !requiredQuestionWaiting && !assistant.current ? <FormAdvisor advisor={formAdvisor}/> : null}
                  {!handoff && !requiredQuestionWaiting && !catalogProductQuestions && assistant.current ? (
                    <RequestAssistantStatus
                      current={assistant.current}
                      busy={assistant.busy}
                      error={assistant.error}
                      questionsManagedByApp={catalogProductQuestions}
                      canStart={questionRoutingReady && !composerOutOfScope && requestText.trim().length >= 5}
                      onStart={(trialOnly) => {
                        setIntroDecided(true);
                        startAssistant(trialOnly);
                      }}
                      onRetry={assistant.retry}
                      onShowQuestion={() => {
                        setIntroDecided(true);
                        if (assistant.current?.question) {
                          setAskingFieldKey(`assistant:${assistant.current.question.id}`);
                        }
                        window.setTimeout(() => {
                          document
                            .querySelector('[data-testid="composer-questions"]')
                            ?.scrollIntoView({ behavior: "smooth", block: "center" });
                        }, 50);
                      }}
                    />
                  ) : null}

                  {/*
                    KAPSAM DIŞI (arz ilanı / ilaç) — kurucu kararı. Bu dal
                    soru ve yayın dallarının ÖNÜNDEDİR; kapsam dışında hiçbir
                    yayın yolu render edilmez.
                  */}
                  {!hybrid.isSyncing && composerReadiness.outOfScopeNotice && hybrid.state?.understanding?.requestScope?.value === "UNSUPPORTED_SUPPLY" ? (
                    <SupplyRoleQuestion
                      text={requestText}
                      answer={supplyAnswer}
                      onAnswer={(answer) => {
                        setSupplyAnswerState({ answer, text: requestText.trim() });
                        if (answer === "BUYER") hybrid.setSupplyRole({ role: "BUYER", text: requestText.trim() });
                      }}
                      onEdit={() => {
                        setSupplyAnswerState(null);
                        setIntroDecided(false);
                        setReadingPhase("quote");
                        window.setTimeout(() => {
                          const el = document.getElementById("talep-composer");
                          el?.scrollIntoView({ behavior: "smooth", block: "center" });
                          (el as HTMLTextAreaElement | null)?.focus();
                        }, 60);
                      }}
                      onRewrite={(rewritten) => {
                        setSupplyAnswerState(null);
                        hybrid.setText(rewritten);
                      }}
                    />
                  ) : !hybrid.isSyncing && composerReadiness.outOfScopeNotice ? (
                    <div
                      data-testid="composer-out-of-scope"
                      className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-950"
                    >
                      <p>{composerReadiness.outOfScopeNotice}</p>
                      <button
                        type="button"
                        data-testid="composer-out-of-scope-edit"
                        className="mt-2 min-h-10 rounded-lg bg-[#0f766e] px-3 text-sm font-medium text-white"
                        onClick={() => {
                          setIntroDecided(false);
                          setReadingPhase("quote");
                          window.setTimeout(() => {
                            const el =
                              document.getElementById("talep-composer");
                            el?.scrollIntoView({
                              behavior: "smooth",
                              block: "center",
                            });
                            (el as HTMLTextAreaElement | null)?.focus();
                          }, 60);
                        }}
                      >
                        {composerReadiness.editActionLabel}
                      </button>
                    </div>
                  ) : (
                    <>
                      {supplyAnswer === "BUYER" &&
                      hybrid.state?.understanding?.requestScope?.evidence?.includes("supply-buyer-claimed") ? (
                        <p
                          data-testid="composer-supply-review-note"
                          className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-950"
                        >
                          {SUPPLY_REVIEW_NOTE}
                        </p>
                      ) : null}
                      {/*
                        TEK SORU ALANI (kurucu, 2026-09-25 tanıtım videosu).
                        Kategori doğrulaması artık kartın içinde değil, burada
                        — Maira'nın sorusu olarak. Model, etiketler ve işleyici
                        AYNI kanonik kaynaktan gelir; yalnız yeri değişti.
                      */}
                      {/*
                        CEVAPLANAN ADIM YUMUŞAK KAPANIR (kurucu, 2026-09-26).
                        Blok bir karede yok olmaz; hareket tablosundaki süre
                        kadar solup çekilir ve sonra DOM'dan kalkar. Çizilen
                        model TEK yerden gelir (`categoryStepForMaira`): onay,
                        geri açılan onay ve seçim aynı bileşeni kullanır.
                      */}
                      {/*
                        KATLANAN İZ — AKTİF ADIMIN ÜSTÜNDE (kurucu,
                        2026-09-27). Kullanıcının yolu burada tek satırlık
                        izler olarak durur: cümlesi, kategori, cevaplar. İze
                        dokunulunca adım YERİNDE açılır; katlanınca akış
                        kaldığı yerden sürer. İz karar taşımaz — hangi adımın
                        ize düştüğünü `buildStepTrail` söyler.
                      */}
                      <StepTrail
                        model={stepTrail}
                        openKey={trailOpenKeyForRender}
                        openNode={trailOpenNode}
                        expanded={trailExpanded}
                        onToggleFolded={() => setTrailExpanded((v) => !v)}
                        onOpen={openTrailEntry}
                      />

                      {/*
                        Adım bloğu ya izin içinde ya akışta durur — ikisinde
                        birden asla. Kategori izi açıkken blok yukarıda,
                        katlanmanın tersi olarak çizilir.
                      */}
                      {trailOpenNode === categoryStepBlock
                        ? null
                        : categoryStepBlock}

                      {/*
                        YUMUŞAK KAPANIŞ YUVASI. Kalkan blok bir karede yok
                        olmaz; dondurulmuş kopyası burada solup çekilir ve
                        hareket tablosundaki süre dolunca DOM'dan kalkar.
                        Canlı bloğun ALTINDA durur ki yeniden açılan blok
                        arama sırasında hep önce gelsin.
                      */}
                      <SoftExit closing={closingBlock} />

                      {/*
                        KUTUCUKTAN SONRA İLK SORU (kurucu, 2026-12-01): alt
                        kategorinin ürün ve hizmetleri. Sıradaki sorunun
                        yerinde durur; seçilince ya da geçilince akış kaldığı
                        yerden sürer.
                      */}
                      {tileFollowUpShown && tileFollowUp ? (
                        <TileFollowUpStep
                          key={tileFollowUp.walk.parentId ?? "tile"}
                          model={tileFollowUp}
                          onPick={handleTileFollowUpPick}
                          onSkip={() => setTileStepWalk(null)}
                        />
                      ) : null}

                      {subjectStepShown && requestSubject.reason ? (
                        <SubjectStep
                          key={hybrid.tileStopLabel ?? requestSubject.reason}
                          hint={subjectStepHint(requestSubject.reason, hybrid.tileStopLabel)}
                          onSubmit={applyOwnSubject}
                        />
                      ) : null}

                      {showQuestionAboveCta ? questionPanel : null}

                      {/*
                        HAZIR → YAYINLA. Yayını kilitleyen bir alan varken
                        "hazır" zaten oluşmaz, bu yüzden isteğe bağlı bölümde
                        asla zorunlu alan saklanmaz.

                        YAYIN DÜĞMESİNİN YERİ (kurucu, 2026-12-03): "sorular
                        altta açılıyor ama silik duruyor, talebi yayınla
                        yukarıda kalıyor ve soruları doldurmadan
                        yayınlanabileceği bilgisi çok zor görünüyor."
                        Onaylanan tasarım: masaüstünde düğme sağda, talep
                        kartının hemen altındadır (yayınlanan şey o karttır) ve
                        sütun yapışkan olduğu için hep görünür; bu bloktaki
                        düğme masaüstünde gizlenir. Telefonda düğme ekranın
                        altına sabittir. İkisinin de altında soruların zorunlu
                        olmadığı yazar. Yayın kararı ve işleyici tektir.

                        SIRA — KATEGORİ ONAYI BEKLERKEN BUTON ÖNE ÇIKMAZ
                        (kurucu, 2026-09-26). Ölçülen kusur: talep hazırken
                        kategori onay sorusu DOM'da butondan önce geldiği
                        hâlde ekranda ALTINDA kalıyordu, çünkü buton telefonda
                        kenetlenmiş (position: fixed) olarak ekranın dibine
                        oturuyor ve akıştan çıkıyordu. Kategori adımı açıkken
                        buton akışta kalır, böylece soru gerçekten üstte
                        durur; onaylanınca buton yeniden kenetlenir ve öne
                        çıkar. YAYIN KARARI VE OTORİTE DEĞİŞMEZ — yalnız
                        yerleşim.
                      */}
                      {hybrid.isSyncing || !composerReadiness.canReview ? null : (
                        <div className="grid gap-4">
                          {publishError ? (
                            <p
                              role="alert"
                              data-testid="composer-publish-error"
                              className="m-0 rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-3 text-sm text-orange-950 lg:hidden"
                            >
                              {publishError}
                            </p>
                          ) : null}
                          {publishError && emailVerifyNeeded ? (
                            <div className="lg:hidden">
                              <VerifyEmailButton />
                            </div>
                          ) : null}
                          {/*
                            TELEFONDA BUTON EKRANIN ALTINA SABİTLENİR; klavye
                            açıkken gizlenir ki yazarken metnin üstüne
                            binmesin. Masaüstünde akışta durur.
                          */}
                          <div
                            data-testid="composer-publish-dock"
                            data-docked={
                              categoryStepActive
                                ? "inline"
                                : keyboardOpen
                                  ? "hidden"
                                  : "visible"
                            }
                            style={{
                              paddingBottom: categoryStepActive
                                ? undefined
                                : "max(env(safe-area-inset-bottom, 0px), 10px)",
                            }}
                            className={
                              categoryStepActive
                                ? "lg:hidden"
                                : `lg:hidden max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-30 max-lg:border-t max-lg:border-[#0b1917]/[0.08] max-lg:bg-white/95 max-lg:px-5 max-lg:py-3 max-lg:backdrop-blur ${
                                    keyboardOpen ? "max-lg:hidden" : ""
                                  }`
                            }
                          >
                            <button
                              type="button"
                              data-testid="composer-review-cta"
                              disabled={isPublishing}
                              className="flex h-[58px] w-full items-center justify-center rounded-[18px] bg-[#0f766e] text-[16.5px] font-semibold text-white shadow-[0_16px_32px_-16px_rgba(15,118,110,0.8)] transition active:scale-[0.985] disabled:opacity-60"
                              onClick={() => {
                                trackComposerEvent("publish_summary_opened");
                                handlePublishAttempt();
                              }}
                            >
                              {isPublishing ? "Yayınlanıyor…" : "Talebi yayınla"}
                            </button>
                            {hasOptionalQuestions ? (
                              <p
                                data-testid="composer-publish-optional-note"
                                className="m-0 mt-2 text-center text-[13px] font-medium text-[#0f1f1d]/75"
                              >
                                {PUBLISH_WITHOUT_ANSWERS_NOTE}
                              </p>
                            ) : null}
                          </div>
                          {/*
                            Sabit butonun altında kalan içerik için pay artık
                            sayfanın gerçek sonunda, ikincil alanda durur
                            (`talep-secondary-zone`). Kart telefonda sorunun
                            altına indiği için burada duran pay soru ile kart
                            arasında boşluk açacaktı (2026-12-06).
                          */}
                          {/* Sadece soru katlanır. Alan düğmeleri her iki durumda da aynı listeyi kullanır. */}
                          {hasOptionalQuestions && (showQuestionInDetails || nextExtras.length > 0 || chatExtra) ? (
                            <section className="compose-extras" aria-label="İsteğe bağlı detaylar">
                              <details
                                data-testid="composer-optional-details"
                                open={optionalOpenEffective}
                                onToggle={(event) => {
                                  const isOpen = event.currentTarget.open;
                                  setOptionalOpen(isOpen);
                                  setOptionalClosedByUser(!isOpen);
                                  /* Kutu kapanınca içinde açık duran isteğe bağlı soru da kapanır. */
                                  if (!isOpen && askedOptional) setAskingFieldKey(null);
                                }}
                                data-recommended={recommendedQuestions.length > 0 ? "true" : "false"}
                                className={
                                  recommendedQuestions.length > 0
                                    ? "rounded-[22px] border border-[#0b1917]/[0.10] bg-white shadow-[0_18px_40px_-30px_rgba(11,25,23,0.35)]"
                                    : "rounded-[22px] border border-[#0b1917]/[0.10] bg-white"
                                }
                              >
                                <summary
                                  data-testid="composer-optional-summary"
                                  title={optionalBoxTitle(recommendedQuestions.length)}
                                >
                                  <span>Detay ekle</span>
                                  <small>
                                    {optionalOpenEffective && recommendedQuestions.length > 0
                                      ? `${recommendedQuestions.length} isteğe bağlı soru`
                                      : "İsteğe bağlı"}
                                  </small>
                                  <ChevronDown size={19} aria-hidden />
                                </summary>
                                <div className="grid gap-3 border-t border-[#0b1917]/[0.06] px-4 pb-4 pt-3">
                                  {/*
                                    ÖNERİ NOTU HER KATEGORİDE (kurucu, 2026-12-02):
                                    bu sorular yayını tutmaz, ama doldurmanızı
                                    öneririz. Not kutunun içindedir; kutu hangi
                                    kategoride açılırsa orada görünür.
                                  */}
                                  <p
                                    data-testid="composer-optional-note"
                                    className="m-0 text-[15px] leading-[1.5] text-[#0f1f1d]"
                                  >
                                    {OPTIONAL_DETAILS_NOTE}
                                  </p>
                                  {showQuestionInDetails ? (
                                    <div
                                      data-testid="composer-optional-question"
                                      className="mt-1"
                                    >
                                      {questionPanel}
                                    </div>
                                  ) : null}
                                </div>
                              </details>
                              {nextExtras.length > 0 ? (
                                <div
                                  data-testid="talep-card-extras"
                                  className={showQuestionInDetails ? "compose-next" : undefined}
                                >
                                  {showQuestionInDetails ? <span>Sıradaki sorular</span> : null}
                                  {nextExtras.map((extra) => (
                                    <button
                                      key={extra.key}
                                      type="button"
                                      data-testid="talep-card-extra"
                                      onClick={() => askCardField(extra.key)}
                                      className={showQuestionInDetails
                                        ? "border-[#0f766e]/45 bg-white text-[#0f5f59] hover:bg-[#f0fdfa]"
                                        : "border-[#b5dfd3] bg-[#e4f6f1] text-[#006d60] hover:bg-[#d7f2e9]"}
                                    >
                                      <Plus size={16} aria-hidden />
                                      {extra.label}
                                    </button>
                                  ))}
                                </div>
                              ) : null}
                            </section>
                          ) : null}
                        </div>
                      )}
                    </>
                  )}

                  {/*
                    KAPSAM DIŞINDA KATEGORİ SORULMAZ (tarayıcıda ölçüldü,
                    2026-09-25). "Bu talep yayınlanamaz" diyen metnin hemen
                    altında "Hangi alanda arıyorsun?" sormak kendi kendini
                    çürütüyordu: kullanıcı yayınlanamayacak bir talebi
                    sınıflandırmaya davet ediliyordu. Kapsam kapısı açıkken
                    kategori yüzeylerinin ikisi de susar; tek eylem metne
                    dönmektir.

                    "Bu değil" denince kök seçimi buradan açılır — aynı model,
                    aynı işleyici; kartla ikinci bir kategori mantığı yoktur.
                  */}
                  {composerReadiness.outOfScopeNotice ? null : categoryGuidance &&
                  (categoryGuidance.mode !== "roots" || categoryRejected) &&
                  (!assistantProductQuestions || categoryRejected) &&
                  !categoryUserChoice &&
                  !subjectSpeaksFirst &&
                  !categoryStepActive ? (
                    <CategoryGuidanceCard
                      model={categoryGuidance}
                      selectedSlugs={guidanceSelectedSlugs}
                      selectedAction={null}
                      showOtherDomainInput={showOtherDomainInput}
                      otherDomainNote={otherDomainNote}
                      onOtherDomainNoteChange={(value) => {
                        setOtherDomainNote(value);
                        setUnresolvedExpressions((prev) => {
                          const cleaned = prev.filter(
                            (item) => !item.startsWith("other_domain:"),
                          );
                          const trimmed = value.trim();
                          return trimmed
                            ? [
                                ...cleaned,
                                `other_domain:${trimmed.slice(0, 200)}`,
                              ]
                            : cleaned;
                        });
                      }}
                      onSelect={applyCategoryGuidance}
                    />
                  ) : null}

                  {hybrid.composerError ? (
                    <div className="rounded-xl border border-orange-200 bg-orange-50 px-3.5 py-3 text-sm text-orange-950">
                      <p>
                        Talebinizi okurken bir sorun oluştu. Yazınız korunuyor —
                        kategoriden de devam edebilirsiniz.
                      </p>
                      <button
                        type="button"
                        className="mt-2 min-h-10 rounded-lg bg-[#0f766e] px-3 text-sm font-medium text-white"
                        onClick={() => hybrid.retrySync()}
                      >
                        Tekrar dene
                      </button>
                    </div>
                  ) : null}

                  {/*
                    İKİNCİL YOLLAR SAYFANIN EN ALTINDA (kurucu, 2026-09-25).
                    "Talep analizi" akışın ortasından çıktı — kaybolmadı, yayın
                    eyleminin altına, ayrı ve sessiz bir alana indi.

                    "CÜMLEMİ DÜZENLE" BURADAN KALKTI (kurucu, 2026-09-27):
                    yerine ilk İZ geçti (`data-trail-kind="sentence"`) ve aynı
                    `editSentence()` yolunu çağırıyor. Yüzey sayısı artmadı,
                    denetim kullanıcının gözünün zaten olduğu yere — adım
                    çizgisinin başına — taşındı. İki yerde aynı işi yapan iki
                    düğme bırakılmadı.
                  */}
                  <div
                    data-testid="talep-secondary-zone"
                    className={`mt-3 grid gap-1 border-t border-[#0b1917]/[0.08] pt-4 max-lg:order-[4] ${
                      categoryStepActive
                        ? ""
                        : hasOptionalQuestions
                          ? "max-lg:pb-[114px]"
                          : "max-lg:pb-[86px]"
                    }`}
                  >
                    {/*
                      TALEP ANALİZİ — İKİNCİL, VARSAYILAN KAPALI (2026-09-25).
                      Piyasa / profesyonel görünüm isteyen kullanıcı için panel
                      burada açılır ve kanonik companion sözleşmesi korunur.

                      AKORDEON ZORUNLU SİNYALDE AÇILIR. `open` ifadesi
                      türetilmiş kararı ADIYLA taşır: yayın hatası, rehberlik
                      ya da kapsam sinyali varsa panel kullanıcının tercihini
                      geçici olarak ezer ve mesaj kapalı kalmaz.

                      GÖRSEL AĞIRLIK KAPALIYKEN DÜŞER (kurucu, 2026-09-26).
                      Kapalı akordeon beyaz zeminli çerçeveli bir kart olarak
                      duruyordu; yayına hazır ekranda "Detay ekle" ile aynı
                      ağırlıkta üçüncü bir kutu gibi görünüyordu. Kapalıyken
                      artık katlanan iz kadar sessiz bir satır; AÇILINCA
                      çerçevesini geri alır. Ürün kararı değişmedi: panel
                      kaybolmuyor, zorunlu sinyalde yine kendiliğinden açılıyor.
                    */}
                    <details
                      data-testid="talep-analysis-details"
                      data-open={
                        aiCompanionOpen || publishSignalDemandsAttention
                          ? "true"
                          : "false"
                      }
                      className={`group rounded-[1.35rem] ${
                        aiCompanionOpen || publishSignalDemandsAttention
                          ? "border border-[#0b1917]/8 bg-white"
                          : ""
                      }`}
                      open={aiCompanionOpen || publishSignalDemandsAttention}
                      onToggle={(event) =>
                        setAiCompanionOpen(event.currentTarget.open)
                      }
                    >
                      <summary
                        data-testid="talep-analysis-summary"
                        className={`cursor-pointer list-none marker:content-none [&::-webkit-details-marker]:hidden ${
                          aiCompanionOpen || publishSignalDemandsAttention
                            ? "px-4 py-3.5 text-sm font-medium text-[#0f1f1d]/60"
                            : "min-h-10 py-2 text-[13px] font-medium text-[#0f1f1d]/50"
                        }`}
                      >
                        <span className="flex items-center justify-between gap-2">
                          <span>Talep analizi</span>
                          <span className="text-xs font-normal text-[#0f1f1d]/35">
                            Piyasa &amp; profesyonel görünüm
                          </span>
                        </span>
                      </summary>
                      <div className="border-t border-[#0b1917]/6 p-3">
                        {aiCompanionShell}
                      </div>
                    </details>
                  </div>
                </>
              )}
            </div>
          </div>
          </>
        )}
      </div>

      {categorySheet ? (
      <CategorySheet
        mode={categorySheet.mode}
        initialRoot={categorySheet.root}
        roots={browseRoots}
        childrenOf={browseChildrenOf}
        currentCategoryId={activeCategoryId || null}
        currentSubLabel={activeSubcategoryLabel}
        onClose={() => setCategorySheet(null)}
        onEnterRoot={(root) => hybrid.selectBrowseNodeAtColumn(0, root)}
        onPickRoot={(root) => {
          hybrid.selectBrowseNodeAtColumn(0, root);
          lockCategoryFromTile(root);
          setTileStepWalk(
            selectBrowseWalkAtColumn(createBrowseWalkState(), 0, root),
          );
          setDismissedFactKeys([]);
          setCategorySheet(null);
          setAskingFieldKey(null);
          if (!introDecided) startReading();
        }}
        onPickChild={(root, child) => {
          hybrid.selectBrowseNodeAtColumn(1, child);
          lockCategoryFromTile(root);
          setTileStepWalk(
            selectBrowseWalkAtColumn(
              selectBrowseWalkAtColumn(createBrowseWalkState(), 0, root),
              1,
              child,
            ),
          );
          setDismissedFactKeys([]);
          setCategorySheet(null);
          setAskingFieldKey(null);
          if (!introDecided) startReading();
        }}
      />
      ) : null}

      {guestPhotoDraft && (
        <GuestPhotoLogin onContinue={continueGuestLogin} onCancel={() => { setGuestPhotoDraft(null); onReturn?.(); }} />
      )}

      {leaveGuard.confirmOpen ? (
        <div
          className="fixed inset-0 z-[80] flex items-end justify-center bg-[#0f1f1d]/45 px-4 py-6 sm:items-center"
          role="presentation"
          onClick={leaveGuard.stay}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-confirm-title"
            data-testid="leave-confirm"
            className="w-full max-w-md rounded-[28px] border border-[#0f1f1d]/10 bg-white p-6 shadow-[0_24px_64px_rgba(15,31,29,0.18)] sm:p-7"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="leave-confirm-title" className="text-xl font-semibold tracking-tight text-[#0f1f1d]">
              Talebin henüz yayınlanmadı
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#0f1f1d]/60">
              Çıkarsan yazdıkların taslak olarak saklanır. Bu sayfaya döndüğünde
              kaldığın yerden devam edebilirsin.
            </p>
            <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
              <button
                type="button"
                data-testid="leave-confirm-stay"
                autoFocus
                className="rounded-xl bg-[#0f766e] px-4 py-3 text-sm font-semibold text-white"
                onClick={leaveGuard.stay}
              >
                Talebe devam et
              </button>
              <button
                type="button"
                data-testid="leave-confirm-leave"
                className="rounded-xl border border-[#0f1f1d]/15 px-4 py-3 text-sm text-[#0f1f1d]/70"
                onClick={leaveGuard.leave}
              >
                Çık
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {urgencyPromptVersion ? (
        <div
          className={chatFinal ? ac.final : "fixed inset-0 z-[70] flex items-end justify-center bg-[#0f1f1d]/45 px-4 py-6 sm:items-center"}
          role="presentation"
          onClick={chatFinal ? undefined : closeUrgencyPrompt}
        >
          <div
            role={chatFinal ? "region" : "dialog"}
            aria-modal={chatFinal ? undefined : true}
            aria-labelledby="urgency-prompt-title"
            className={chatFinal ? undefined : "flex max-h-[calc(100dvh-48px)] w-full max-w-md flex-col overflow-y-auto overscroll-contain rounded-[28px] border border-[#0f1f1d]/10 bg-white shadow-[0_24px_64px_rgba(15,31,29,0.18)]"}
            onClick={(event) => event.stopPropagation()}
          >
            <div className={chatFinal ? undefined : "min-h-28 overflow-y-auto overscroll-contain p-4 sm:p-6"} tabIndex={chatFinal ? undefined : 0}>
            {chatFinal ? (
              <RequestSteps step={3} basics={() => editFromReview("basics")} details={() => editFromReview()} />
            ) : (
              <div className="hidden h-12 w-12 items-center justify-center rounded-2xl bg-[#f0fdfa] text-[#0f766e] sm:flex">
                <Send className="h-6 w-6" />
              </div>
            )}
            <h2
              id="urgency-prompt-title"
              className="text-lg font-semibold tracking-tight text-[#0f1f1d] sm:mt-4 sm:text-xl"
            >
              {chatFinal ? "Talebinizi kontrol edin" : "Yayınlamadan önce son bir bakış"}
            </h2>
            <p className="mt-1 text-sm leading-6 text-[#4a635f]">
              {chatFinal ? "Firmalar talebinizi böyle görecek." : "Tedarikçiler talebini böyle görecek. Bir şey eksik ya da yanlışsa düzenlemeye dön."}
            </p>

            <div className={chatFinal ? ac.finalCard : undefined}>
            <div className={chatFinal ? undefined : "compose-final"}>
              <div className="compose-cover">
                <RequestGeoCover {...coverLocation} />
              </div>
              {!chatFinal && <div className="p-4">
                {photoReview && <p role="status" className="mb-2 text-sm leading-5 text-teal-900">
                  {requestPhotos.count > 0
                    ? "Yayınlamadan önce görseli ve kapak seçimini kontrol et."
                    : "Görsel ekli değil. Yeniden seçebilir veya görselsiz yayınlayabilirsin."}
                </p>}
                <RequestMediaPicker
                  items={requestPhotos.items}
                  coverId={requestPhotos.coverId}
                  onAdd={requestPhotos.add}
                  onRemove={requestPhotos.remove}
                  onCoverChange={requestPhotos.setCover}
                  disabled={isPublishing}
                  compact
                />
              </div>}
            </div>

            {/*
              YAYIN ÖNİZLEMESİ (kurucu, 2026-11-30). "Talebi yayınla" doğrudan
              acil sorusuna geçiyordu; kişi tedarikçinin göreceği başlığı,
              bilgileri ve açıklamayı yayından önce hiç görmüyordu. Önizleme
              yayına giden değerleri aynı kaynaklardan okur: başlık
              `mergedCommonDraft.title`, satırlar talep kartının dolu
              satırları, açıklama `professionalText`. Yeni bir metin
              üretilmez; burada görünen, yayınlanandır.
            */}
            <section
              data-testid="publish-preview"
              aria-label="Talep önizlemesi"
              className="mt-5 rounded-2xl border border-[#0f1f1d]/10 bg-[#f7faf9] px-4 py-4"
            >
              {categoryConfident && categoryLabelSafe ? (
                <p
                  data-testid="publish-preview-category"
                  className="font-mono text-[10.5px] uppercase tracking-[0.12em] text-[#0f1f1d]/45"
                >
                  {[selectedCategory.label, activeSubcategoryLabel]
                    .filter(Boolean)
                    .join(" › ")}
                </p>
              ) : null}
              <p
                data-testid="publish-preview-title"
                className="mt-1 text-[17px] font-semibold leading-snug tracking-tight text-[#0f1f1d]"
              >
                {mergedCommonDraft.title}
              </p>
              {previewFacts.length > 0 ? (
                <dl
                  data-testid="publish-preview-facts"
                  className="mt-3 divide-y divide-[#0f1f1d]/[0.06] border-t border-[#0f1f1d]/[0.06]"
                >
                  {previewFacts.map((row) => (
                      <div
                        key={row.key}
                        className="flex items-baseline justify-between gap-3 py-1 text-[13px] sm:py-2"
                      >
                        <dt className="shrink-0 text-[#0f1f1d]/50">{row.label}</dt>
                        <dd className="m-0 min-w-0 text-right font-medium text-[#0f1f1d]">
                          {row.value}
                        </dd>
                      </div>
                    ))}
                </dl>
              ) : null}
              {previewText ? (
                <div className="mt-3 border-t border-[#0f1f1d]/[0.06] pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0f1f1d]/40">
                    Açıklama
                  </p>
                  <p
                    data-testid="publish-preview-description"
                    className="mt-1 whitespace-pre-line text-[13.5px] leading-6 text-[#0f1f1d]/75"
                  >
                    {previewText}
                  </p>
                </div>
              ) : null}
              {chatFinal && !selectedPhoto && requestPhotos.items[0] && (
                <figure className="mt-3 flex items-center gap-3 border-t border-teal-900/10 pt-3">
                  <span className="h-14 w-16 shrink-0 rounded-lg bg-cover bg-center"
                    style={{ backgroundImage: "url(" + requestPhotos.items[0].src + ")" }} />
                  <figcaption className="text-sm text-teal-950">Bu fotoğraf talebinizin ayrıntılarında görünecek.</figcaption>
                </figure>
              )}
              {normalizeUserNote(userNote) ? (
                <div className="mt-3 border-t border-[#0f1f1d]/[0.06] pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0f1f1d]/40">
                    Notunuz
                  </p>
                  <p
                    data-testid="publish-preview-note"
                    className="mt-1 whitespace-pre-line text-[13.5px] leading-6 text-[#0f1f1d]/75"
                  >
                    {normalizeUserNote(userNote)}
                  </p>
                </div>
              ) : null}
            </section>
            </div>

            <label className={chatFinal ? ac.urgent + " flex cursor-pointer items-start gap-3 rounded-2xl" : "mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-[#0f1f1d]/10 bg-[#f7faf9] px-4 py-3.5 transition hover:border-[#0f1f1d]/15 hover:bg-[#eef6f4]"}>
              <input
                type="checkbox"
                checked={publishAsUrgent}
                onChange={(event) => setPublishAsUrgent(event.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-[#0f1f1d]/20 text-[#0f766e] focus:ring-[#0f766e]/25"
              />
              <span className="min-w-0">
                <span className="flex items-center gap-1.5 text-sm font-semibold text-[#0f1f1d]">
                  Bu talep acil
                  <Zap className="h-3.5 w-3.5 text-[#0f766e]" />
                </span>
                <span className="mt-0.5 block text-xs leading-5 text-[#0f1f1d]/45">
                  İşaretlerseniz tedarikçilere acil alıcı olarak iletilir.
                </span>
              </span>
            </label>

            {!chatFinal && <p className="mt-3 text-xs leading-5 text-[#0f1f1d]/40">
              * Acil işaretlemek ücretsizdir. Talebiniz keşif listesinde öne
              çıkar; uygun üyeliklere sahip tedarikçiler acil talepleri öncelikli
              görür.
            </p>}

            {publishCategoryCheck ? (
              <div
                data-testid="publish-category-check"
                className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5"
              >
                <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-900/70">
                  {publishCategoryCheck.eyebrow}
                </p>
                <p
                  id="publish-category-check-prompt"
                  className="mt-1 text-sm font-semibold text-[#0f1f1d]"
                >
                  {publishCategoryCheck.prompt}
                </p>
                <p className="mt-1 text-xs leading-5 text-[#0f1f1d]/60">
                  {publishCategoryCheck.helper}
                </p>
                <button
                  type="button"
                  data-testid="publish-category-change"
                  onClick={changeCategoryFromPublishPrompt}
                  className="mt-2 text-xs font-semibold text-[#0f766e] underline underline-offset-2"
                >
                  {publishCategoryCheck.changeLabel}
                </button>
              </div>
            ) : null}

            {similarOpenRequest ? (
              <div
                data-testid="publish-similar-open-request"
                className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-950"
              >
                <p>{similarOpenRequestNotice(similarOpenRequest.title)}</p>
                <a
                  href={`/panel/taleplerim/${similarOpenRequest.id}`}
                  className="mt-1 inline-block font-medium text-[#0f766e] underline"
                >
                  {SIMILAR_OPEN_REQUEST_LINK_LABEL}
                </a>
              </div>
            ) : null}

            {!publishCategoryCheck && publishMissingCategory ? (
              <div
                data-testid="publish-missing-category"
                className="mt-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5"
              >
                <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-900/70">
                  {publishMissingCategory.eyebrow}
                </p>
                <p className="mt-1 text-sm font-semibold text-[#0f1f1d]">
                  {publishMissingCategory.prompt}
                </p>
                <p className="mt-1 text-xs leading-5 text-[#0f1f1d]/60">
                  {publishMissingCategory.helper}
                </p>
                <button
                  type="button"
                  data-testid="publish-missing-category-choose"
                  onClick={changeCategoryFromPublishPrompt}
                  className="mt-3 flex min-h-[44px] w-full items-center justify-center rounded-2xl border border-[#0f766e]/30 bg-white px-4 text-sm font-semibold text-[#0f766e] transition hover:bg-teal-50"
                >
                  {publishMissingCategory.chooseLabel}
                </button>
              </div>
            ) : null}

            </div>
            <div className={chatFinal ? ac.confirm : "shrink-0 space-y-1 border-t border-teal-900/10 px-4 py-2 sm:px-6 sm:py-3"}>
              {publishCategoryCheck ? (
                <>
                  <button
                    type="button"
                    data-testid="publish-category-confirm"
                    aria-describedby="publish-category-check-prompt"
                    onClick={() => confirmPublish(true)}
                    className="flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-[#0f766e] px-4 text-sm font-semibold text-white transition hover:bg-[#0d6a63]"
                  >
                    {publishCategoryCheck.confirmLabel}
                  </button>
                  <button
                    type="button"
                    data-testid="publish-category-unsure"
                    onClick={() => confirmPublish(false)}
                    className="flex min-h-[48px] w-full items-center justify-center rounded-2xl border border-[#0f1f1d]/15 bg-white px-4 text-sm font-semibold text-[#0f1f1d] transition hover:border-[#0f1f1d]/30"
                  >
                    {publishCategoryCheck.unsureLabel}
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => confirmPublish()}
                  className="flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-[#0f766e] px-4 text-sm font-semibold text-white transition hover:bg-[#0d6a63]"
                >
                  {publishMissingCategory ? publishMissingCategory.publishLabel : chatFinal ? <>Talebimi yayımla <ArrowRight size={18} className="ml-2" aria-hidden/></> : "Yayınla"}
                </button>
              )}
              <button
                type="button"
                onClick={chatFinal ? () => editFromReview() : closeUrgencyPrompt}
                className="flex min-h-[44px] w-full items-center justify-center rounded-2xl px-4 text-sm font-medium text-[#0f1f1d]/55 transition hover:text-[#0f1f1d]"
                data-testid="publish-preview-back"
              >
                {chatFinal ? "Talebi düzenle" : "Düzenlemeye dön"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
