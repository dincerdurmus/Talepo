"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { BrowseNode } from "@/lib/knowledge/types";
import {
  readSubmittedText,
  seedTypedCategoryState,
  type TypedCategory,
} from "@/lib/request-composer/v2/typed-category";
import type { RequestCategory } from "@/lib/request-category-engine";
import { applyCategoryAvailability } from "@/lib/request-composer/category-availability";
import {
  type BrowseSelectionInput,
  type BrowsePathStep,
  type CanonicalRequestState,
  type FieldValueKind,
  type HybridQuestionResult,
  composeTextFromBrowseStack,
  createBrowseOnlyState,
  pinBrowseSemanticContext,
  resolveBrowsePath,
  resolveHybridQuestions,
  shouldSkipTextWalkRealign,
  syncFromBrowse,
  syncFromText,
} from "@/lib/request-composer";
import {
  type BrowseWalkState,
  type QuickSelectGroup,
  type UnderstoodFact,
  browseWalkFromPath,
  browseNodeToSelection,
  buildQuickSelectGroups,
  buildUnderstoodFacts,
  createBrowseWalkState,
  listBrowseCascadeColumns,
  selectBrowseWalkAtColumn,
  softFillFromComposerState,
} from "@/lib/request-composer/ui-helpers";
import {
  browseGroupSeedText,
  seedBrowseGroupState,
  seedBrowseSelectionState,
} from "@/lib/request-composer/browse-seed";

const DEBOUNCE_MS = 250;

export type UseHybridRequestComposerOptions = {
  categories?: readonly RequestCategory[];
  selectedCategoryId?: string | null;
  initialText?: string;
  /** A conversation can arrive with answers already applied by the composer. */
  initialState?: CanonicalRequestState;
  debounceMs?: number;
};

export type UseHybridRequestComposerResult = {
  text: string;
  setText: (next: string) => void;
  /** Replace text + reset composer (home handoff / example chips). */
  resetWithText: (next: string, prepared?: CanonicalRequestState) => void;
  state: CanonicalRequestState | null;
  browsePath: BrowsePathStep[];
  questions: HybridQuestionResult | null;
  understoodFacts: UnderstoodFact[];
  quickGroups: QuickSelectGroup[];
  softFillFields: Record<string, string>;
  composerError: boolean;
  browseDegraded: boolean;
  isSyncing: boolean;
  /** Re-run understanding for the current text after a composer error. */
  retrySync: () => void;
  /** Satıcı gibi görünen cümlede "arıyorum" cevabı; verildiği cümleye bağlıdır. */
  setSupplyRole: (next: { role: "BUYER"; text: string } | null) => void;
  applyBrowseSelection: (selection: BrowseSelectionInput) => void;
  /**
   * `kind` verildiğinde `value` YALNIZ kullanıcıya gösterilen etikettir ve
   * kanonik kayda yazılmaz (D3f Dilim 1). "Bilmiyorum" gibi değer taşımayan
   * cevaplar böyle taşınır; `isAny` geriye uyumluluk için korunur.
   */
  applyQuickOption: (
    fieldKey: string,
    value: string,
    isAny?: boolean,
    kind?: FieldValueKind,
  ) => void;
  browseWalk: BrowseWalkState;
  browseColumns: BrowseNode[][];
  openBrowsePanel: boolean;
  setOpenBrowsePanel: (open: boolean) => void;
  selectBrowseNodeAtColumn: (
    columnIndex: number,
    node: BrowseNode,
    baseWalk?: BrowseWalkState,
  ) => void;
  /** Kişi kategori adını yazdı: kutucuğa dokunmuş gibi kurulur. */
  selectTypedCategory: (typed: TypedCategory) => void;
  /**
   * Kişinin son durduğu kutucuk (alt kategori ya da grup). Bir ürün ya da
   * hizmet seçince veya kendi cümlesini yazınca null olur. Konu kuralı
   * (`readRequestSubject`) buna bakar: kutucukta duran kişinin ekranındaki
   * cümle bizim kurduğumuz cümledir, onun sözü değildir.
   */
  tileStopLabel: string | null;
  resetBrowseWalk: () => void;
};

function emptyShell(): CanonicalRequestState {
  return createBrowseOnlyState([]);
}

function pathSignature(path: BrowsePathStep[]): string {
  return path.map((p) => p.id).join(">");
}

export function useHybridRequestComposer(
  options: UseHybridRequestComposerOptions = {},
): UseHybridRequestComposerResult {
  const debounceMs = options.debounceMs ?? DEBOUNCE_MS;
  /* İlk metin bir kez okunur; kategori adıysa kutucuk gibi kurulur. */
  const [initialRead] = useState(() => {
    const initial = options.initialText ?? "";
    if (!initial.trim()) return null;
    try {
      if (options.initialState) return { state: options.initialState, text: initial, typed: null };
      return readSubmittedText(initial);
    } catch {
      return null;
    }
  });
  const [text, setTextState] = useState(
    initialRead?.typed ? initialRead.text : options.initialText ?? "",
  );
  const textRef = useRef(text);
  useEffect(() => {
    textRef.current = text;
  }, [text]);
  const supplyRoleRef = useRef<{ role: "BUYER"; text: string } | null>(null);
  const [rawState, setState] = useState<CanonicalRequestState | null>(
    initialRead?.state ?? null,
  );
  const state = useMemo(() => applyCategoryAvailability(rawState, options.categories, options.selectedCategoryId), [rawState, options.categories, options.selectedCategoryId]);
  const [composerError, setComposerError] = useState(false);
  const [browseDegraded, setBrowseDegraded] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  // Keep the category cascade closed on page load; users open it on demand.
  const [openBrowsePanel, setOpenBrowsePanel] = useState(false);
  const [browseWalk, setBrowseWalk] = useState<BrowseWalkState>(
    () => initialRead?.typed?.walk ?? createBrowseWalkState(),
  );
  const [tileStopLabel, setTileStopLabel] = useState<string | null>(
    () => initialRead?.typed?.child?.label ?? null,
  );

  const stateRef = useRef(state);
  const seqRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingTextBaseRef = useRef<CanonicalRequestState | null>(null);
  const lastComposedRef = useRef<string | undefined>(state?.lastComposedText);
  /** When user clicks columns, skip one text→walk realign cycle. */
  const skipPathWalkSyncRef = useRef(false);
  const lastPathSigRef = useRef("");
  const browseWalkRef = useRef(browseWalk);
  /**
   * "Son değer" ref kalıbı: yazım render sırasında değil commit sonrası
   * yapılır (react-hooks/refs). Tüketiciler kullanıcı olaylarında ve
   * zamanlayıcılarda okur; effect her commit'te koştuğu için davranış aynı.
   */
  useEffect(() => {
    stateRef.current = state;
    browseWalkRef.current = browseWalk;
  }, [state, browseWalk]);

  const applyState = useCallback((next: CanonicalRequestState | null) => {
    stateRef.current = next;
    lastComposedRef.current = next?.lastComposedText;
    setState(next);
  }, []);

  const runSyncFromText = useCallback(
    (raw: string, expectedToken: number, previous = stateRef.current) => {
      if (expectedToken !== seqRef.current) return;
      setIsSyncing(true);
      try {
        /* Cevap yalnız verildiği cümle okunurken geçerlidir. */
        const role = supplyRoleRef.current;
        const result = syncFromText(
          previous,
          raw,
          role && role.text === raw.trim() ? { supplyRole: role.role, force: true } : undefined,
        );
        if (expectedToken !== seqRef.current) return;
        if (result.clearedStaleBrowse) {
          skipPathWalkSyncRef.current = false;
          lastPathSigRef.current = "";
        }
        applyState(result.state);
        setComposerError(false);
        setBrowseDegraded(false);
      } catch (error) {
        console.error("[hybrid-composer] syncFromText failed", error);
        if (expectedToken !== seqRef.current) return;
        // Keep the user's text; drop stale structured understanding.
        applyState(null);
        setComposerError(true);
        setBrowseDegraded(true);
      } finally {
        if (expectedToken === seqRef.current) setIsSyncing(false);
      }
    },
    [applyState],
  );

  const setText = useCallback(
    (next: string) => {
      setTextState(next);
      /* Kişi kendi cümlesini yazıyor: kutucukta durmuş sayılmaz. */
      setTileStopLabel(null);
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);

      // Invalidate any in-flight / pending sync (latest keystroke wins).
      const token = ++seqRef.current;
      const trimmed = next.trim();

      if (!trimmed) {
        pendingTextBaseRef.current = null;
        debounceTimerRef.current = null;
        applyState(null);
        setBrowseWalk(createBrowseWalkState());
        lastPathSigRef.current = "";
        setIsSyncing(false);
        setComposerError(false);
        setBrowseDegraded(false);
        return;
      }

      // Hide stale facts while typing, but keep the last committed state as the
      // input to the engine's field-level transition rules across rapid edits.
      const previous = stateRef.current ?? pendingTextBaseRef.current;
      pendingTextBaseRef.current = previous;
      setIsSyncing(true);
      applyState(null);

      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        runSyncFromText(next, token, previous);
        pendingTextBaseRef.current = null;
      }, debounceMs);
    },
    [applyState, debounceMs, runSyncFromText],
  );

  const resetWithText = useCallback(
    (next: string, prepared?: CanonicalRequestState) => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
      pendingTextBaseRef.current = null;
      setTextState(next);
      setTileStopLabel(null);
      setBrowseWalk(createBrowseWalkState());
      lastPathSigRef.current = "";
      const token = ++seqRef.current;
      const trimmed = next.trim();
      if (!trimmed) {
        applyState(null);
        setIsSyncing(false);
        setComposerError(false);
        setBrowseDegraded(false);
        return;
      }
      setIsSyncing(true);
      applyState(null);
      try {
        if (prepared) {
          applyState(prepared);
          setComposerError(false);
          setBrowseDegraded(false);
          return;
        }
        const read = readSubmittedText(next);
        if (token !== seqRef.current) return;
        applyState(read.state);
        if (read.typed) {
          skipPathWalkSyncRef.current = true;
          setBrowseWalk(read.typed.walk);
          setTextState(read.text);
          setTileStopLabel(read.typed.child?.label ?? null);
        }
        setComposerError(false);
        setBrowseDegraded(false);
      } catch (error) {
        console.error("[hybrid-composer] resetWithText failed", error);
        if (token !== seqRef.current) return;
        applyState(null);
        setComposerError(true);
        setBrowseDegraded(true);
      } finally {
        if (token === seqRef.current) setIsSyncing(false);
      }
    },
    [applyState],
  );

  /**
   * Satıcı gibi görünen cümlede kişinin "arıyorum" cevabı (kurucu, 2026-12-02).
   * Cevap verildiği cümleye bağlanır ve yalnız o cümle okunurken geçerlidir;
   * cümle değişince kendiliğinden düşer. Cevap gelince aynı metin yeniden okunur.
   */
  const setSupplyRole = useCallback(
    (next: { role: "BUYER"; text: string } | null) => {
      supplyRoleRef.current = next;
      if (!textRef.current.trim()) return;
      const token = ++seqRef.current;
      runSyncFromText(textRef.current, token);
    },
    [runSyncFromText],
  );

  const retrySync = useCallback(() => {
    const token = ++seqRef.current;
    setComposerError(false);
    setIsSyncing(true);
    runSyncFromText(text, token);
  }, [runSyncFromText, text]);

  const applyBrowseSelection = useCallback(
    (selection: BrowseSelectionInput) => {
      try {
        const previous = stateRef.current ?? emptyShell();
        const result = syncFromBrowse(previous, selection);
        applyState(result.state);
        setTextState(result.composedText);
        setComposerError(false);
        setBrowseDegraded(false);
      } catch (error) {
        console.error("[hybrid-composer] syncFromBrowse failed", error);
        setBrowseDegraded(true);
      }
    },
    [applyState],
  );

  const applyQuickOption = useCallback(
    (fieldKey: string, value: string, isAny?: boolean, kind?: FieldValueKind) => {
      const preservedRawInput = textRef.current;
      try {
        const previous = stateRef.current ?? emptyShell();
        const result = syncFromBrowse(previous, {
          key: fieldKey,
          value,
          isAny: Boolean(isAny),
          kind,
        });
        applyState(result.state);
        // Free-text rawInput must stay the user's original wording.
        // Never replace it with a generated title/composed description.
        if (preservedRawInput.trim()) {
          setTextState(preservedRawInput);
        } else {
          setTextState(result.composedText);
        }
        setComposerError(false);
        setBrowseDegraded(false);
      } catch (error) {
        console.error("[hybrid-composer] applyQuickOption failed", error);
        setBrowseDegraded(true);
      }
    },
    [applyState],
  );

  const selectBrowseNodeAtColumn = useCallback(
    (columnIndex: number, node: BrowseNode, baseWalk?: BrowseWalkState) => {
      skipPathWalkSyncRef.current = true;

      /* "Hangisi" adımı kendi yürüyüşünü taşır: metin okununca kancanın
         yürüyüşü yeniden hizalanabilir, seçim ise kutucuğun yolunda kalmalı. */
      const nextWalk = selectBrowseWalkAtColumn(
        baseWalk ?? browseWalk,
        columnIndex,
        node,
      );
      setBrowseWalk(nextWalk);

      const walkCategoryId =
        nextWalk.categoryId ||
        (node.kind === "category" ? node.categoryId || node.id : null);
      const walkSubSlug =
        nextWalk.subcategorySlug ??
        (node.kind === "subcategory" && node.meta?.subcategorySlug
          ? String(node.meta.subcategorySlug)
          : null);

      const stackLabels = () =>
        composeTextFromBrowseStack(
          nextWalk.stack.map((n) => ({ kind: n.kind, label: n.label })),
          {
            categoryId: nextWalk.categoryId,
            subcategorySlug: nextWalk.subcategorySlug,
          },
        );

      // Pin semantic role as soon as subcategory (or deeper) is known.
      if (walkCategoryId && walkSubSlug && stateRef.current) {
        const pinned = pinBrowseSemanticContext(stateRef.current, {
          categoryId: walkCategoryId,
          subcategorySlug: walkSubSlug,
        });
        applyState(pinned);
      }

      const selection = browseNodeToSelection(node);
      if (selection) {
        try {
          const picked = seedBrowseSelectionState({
            previous: stateRef.current,
            selection,
            stackText: stackLabels(),
            leafLabel:
              node.kind === "product_type" || node.kind === "service_type"
                ? node.label
                : undefined,
            walkCategoryId,
            walkSubSlug,
          });
          applyState(picked.state);
          setTextState(picked.text);
          /* Ürün ya da hizmet seçildi: konu artık bellidir. İşlem ve marka
             gibi seçimler konuyu adlandırmaz, durulan kutucuk değişmez. */
          if (node.kind === "product_type" || node.kind === "service_type") {
            setTileStopLabel(null);
          }
          setComposerError(false);
          setBrowseDegraded(false);
        } catch (error) {
          console.error("[hybrid-composer] browse selection failed", error);
          setBrowseDegraded(true);
        }
        return;
      }

      // Category / subcategory / group: pour selection into the textarea
      if (
        node.kind === "category" ||
        node.kind === "subcategory" ||
        node.kind === "group"
      ) {
        // Category root alone is not a vehicle-purchase request.
        if (node.kind === "category" && !walkSubSlug) {
          const previous = stateRef.current ?? emptyShell();
          const pinned = pinBrowseSemanticContext(previous, {
            categoryId: walkCategoryId,
            subcategorySlug: null,
          });
          applyState({
            ...pinned,
            categoryId: node.categoryId || node.id,
            subcategorySlug: null,
            lastUserAction: "browse",
          });
          setComposerError(false);
          setBrowseDegraded(false);
          return;
        }
        const seed = browseGroupSeedText(node, stackLabels());
        try {
          const nextState = seedBrowseGroupState({
            seed,
            node,
            walkCategoryId,
            walkSubSlug,
          });
          applyState(nextState);
          setTextState(nextState.lastComposedText ?? seed);
          setTileStopLabel(node.label);
          setComposerError(false);
          setBrowseDegraded(false);
        } catch {
          setTextState(seed);
          setTileStopLabel(node.label);
          setBrowseDegraded(true);
        }
      }
    },
    [applyState, browseWalk],
  );

  const selectTypedCategory = useCallback(
    (typed: TypedCategory) => {
      /* Bekleyen metin okuması kutucuk seçimini ezmesin: yazılan ad artık
         bir seçimdir, okuma sonucu değil. */
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
      pendingTextBaseRef.current = null;
      seqRef.current += 1;
      skipPathWalkSyncRef.current = true;
      try {
        const seeded = seedTypedCategoryState({ text: textRef.current, typed });
        setBrowseWalk(typed.walk);
        applyState(seeded.state);
        setTextState(seeded.text);
        setTileStopLabel(typed.child?.label ?? null);
        setComposerError(false);
        setBrowseDegraded(false);
      } catch (error) {
        console.error("[hybrid-composer] typed category failed", error);
        setBrowseDegraded(true);
      } finally {
        setIsSyncing(false);
      }
    },
    [applyState],
  );

  const resetBrowseWalk = useCallback(() => {
    skipPathWalkSyncRef.current = true;
    setBrowseWalk(createBrowseWalkState());
    lastPathSigRef.current = "";
  }, []);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, []);

  const browsePath = useMemo(() => {
    if (!state || browseDegraded) return [] as BrowsePathStep[];
    try {
      return resolveBrowsePath(state);
    } catch {
      return [];
    }
  }, [browseDegraded, state]);

  // Text → columns: keep walk aligned with understood path
  useEffect(() => {
    if (browseDegraded || isSyncing) return;
    const sig = pathSignature(browsePath);
    if (
      shouldSkipTextWalkRealign({
        skipOnce: skipPathWalkSyncRef.current,
        walkCategoryId: browseWalkRef.current.categoryId,
        path: browsePath,
      })
    ) {
      skipPathWalkSyncRef.current = false;
      lastPathSigRef.current = sig;
      return;
    }
    skipPathWalkSyncRef.current = false;
    if (sig === lastPathSigRef.current) return;
    lastPathSigRef.current = sig;
    if (browsePath.length === 0) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- metin otoritesi → sütun yürüyüşü senkronu; sig koruması döngüyü keser
      setBrowseWalk(createBrowseWalkState());
      return;
    }
    try {
       
      setBrowseWalk(browseWalkFromPath(browsePath));
    } catch {
      // keep current walk
    }
  }, [browseDegraded, browsePath, isSyncing]);

  const questions = useMemo(() => {
    if (!state || isSyncing) return null;
    try {
      return resolveHybridQuestions(state);
    } catch {
      return null;
    }
  }, [isSyncing, state]);

  const understoodFacts = useMemo(
    () => (browseDegraded || isSyncing ? [] : buildUnderstoodFacts(state)),
    [browseDegraded, isSyncing, state],
  );

  const quickGroups = useMemo(
    () => (browseDegraded || isSyncing ? [] : buildQuickSelectGroups(state, 2)),
    [browseDegraded, isSyncing, state],
  );

  const softFillFields = useMemo(
    () => softFillFromComposerState(state),
    [state],
  );

  const availableBrowseWalk = useMemo(() =>
    options.categories && browseWalk.categoryId && !options.categories.some((category) => category.id === browseWalk.categoryId)
      ? createBrowseWalkState() : browseWalk,
  [browseWalk, options.categories]);

  const browseColumns = useMemo(
    () => {
      const columns = listBrowseCascadeColumns(availableBrowseWalk);
      if (!options.categories) return columns;
      const allowed = new Set(options.categories.map((category) => category.id));
      return columns.map((column, index) => {
        const visible = column.filter((node) => allowed.has(node.categoryId || node.id));
        if (index !== 0) return visible;
        return options.categories!.map((category): BrowseNode => ({
          ...(visible.find((node) => node.categoryId === category.id) ?? {
            id: category.id, kind: "category", categoryId: category.id, hasChildren: false,
          }),
          label: category.label,
        }));
      });
    },
    [availableBrowseWalk, options.categories],
  );

  return {
    text,
    setText,
    resetWithText,
    state,
    browsePath,
    questions,
    understoodFacts,
    quickGroups,
    softFillFields,
    composerError,
    browseDegraded,
    isSyncing,
    retrySync,
    setSupplyRole,
    applyBrowseSelection,
    applyQuickOption,
    browseWalk: availableBrowseWalk,
    browseColumns,
    openBrowsePanel,
    setOpenBrowsePanel,
    selectBrowseNodeAtColumn,
    selectTypedCategory,
    tileStopLabel,
    resetBrowseWalk,
  };
}
