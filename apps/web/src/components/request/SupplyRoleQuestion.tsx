"use client";

import { useMemo } from "react";

import {
  OUT_OF_SCOPE_EDIT_ACTION,
  OUT_OF_SCOPE_SUPPLY_NOTICE,
} from "@/lib/request-composer/v2/publish-readiness";
import {
  SUPPLY_ROLE_OWNER_LABEL,
  SUPPLY_ROLE_QUESTION,
  SUPPLY_ROLE_SEEKER_LABEL,
  SUPPLY_SEEKER_EDIT_LABEL,
  SUPPLY_SEEKER_KEEP_LABEL,
  SUPPLY_SEEKER_NOTICE,
  buyerRewriteFor,
  type SupplyAnswer,
} from "@/lib/request-composer/v2/supply-role";

/**
 * Satıcı gibi görünen cümlede iki seçenekli soru (kurucu, 2026-12-02).
 * Sahibiyim: talep açılmaz, metni düzenleme yolu kalır. Sahibinden
 * arıyorum: cümle "arıyorum" diye düzeltilir ya da bu hâliyle devam edilir
 * ve talep yayından önce incelemeye düşer.
 */
export function SupplyRoleQuestion(props: {
  text: string;
  answer: SupplyAnswer | null;
  onAnswer: (answer: SupplyAnswer) => void;
  onEdit: () => void;
  onRewrite: (rewritten: string) => void;
}) {
  const rewrite = useMemo(
    () => (props.answer === "SEEKER" ? buyerRewriteFor(props.text) : null),
    [props.answer, props.text],
  );
  const button =
    "min-h-10 rounded-lg px-3 text-sm font-medium";
  const primary = `${button} bg-[#0f766e] text-white`;
  const secondary = `${button} border border-amber-300 bg-white text-amber-950`;

  return (
    <div
      data-testid="composer-supply-role"
      className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-950"
    >
      {props.answer === "OWNER" ? (
        <>
          <p data-testid="composer-supply-owner-notice">{OUT_OF_SCOPE_SUPPLY_NOTICE}</p>
          <button type="button" data-testid="composer-out-of-scope-edit" className={`mt-2 ${primary}`} onClick={props.onEdit}>
            {OUT_OF_SCOPE_EDIT_ACTION}
          </button>
        </>
      ) : props.answer === "SEEKER" ? (
        <>
          <p data-testid="composer-supply-seeker-notice">{SUPPLY_SEEKER_NOTICE}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {rewrite ? (
              <button
                type="button"
                data-testid="composer-supply-rewrite"
                className={primary}
                onClick={() => props.onRewrite(rewrite)}
              >
                “{rewrite}” yaz
              </button>
            ) : null}
            <button type="button" data-testid="composer-supply-edit" className={rewrite ? secondary : primary} onClick={props.onEdit}>
              {SUPPLY_SEEKER_EDIT_LABEL}
            </button>
            <button type="button" data-testid="composer-supply-keep" className={secondary} onClick={() => props.onAnswer("BUYER")}>
              {SUPPLY_SEEKER_KEEP_LABEL}
            </button>
          </div>
        </>
      ) : (
        <>
          <p data-testid="composer-supply-question">{SUPPLY_ROLE_QUESTION}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" data-testid="composer-supply-owner" className={secondary} onClick={() => props.onAnswer("OWNER")}>
              {SUPPLY_ROLE_OWNER_LABEL}
            </button>
            <button type="button" data-testid="composer-supply-seeker" className={primary} onClick={() => props.onAnswer("SEEKER")}>
              {SUPPLY_ROLE_SEEKER_LABEL}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
