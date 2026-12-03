"use client";

/**
 * YOL ÇİZGİSİ: YAZDINIZ, KONTROL EDİN, YAYINLAYIN (kurucu, 2026-12-03).
 *
 * Kurucu: "İnsanlar ilk girdikleri zaman, alışılmış bir site değil bu;
 * yardımcı olmamız lazım. Hâlâ soruları doldurmak zorundaymış gibi
 * düşünebilir." İlk kez gelen kişi nerede olduğunu ve sırada yalnız
 * yayınlamanın kaldığını tek satırda görür.
 *
 * YALNIZ GÖSTERİR. Karar taşımaz, veri okumaz: cümle yazılmıştır (birinci
 * adım biter), kişi kartı kontrol ediyordur (ikinci adım sürer), yayın
 * sıradadır. Yayın kapısının kendisi `computeComposerPublishReadiness`tedir.
 */

import { Check } from "lucide-react";

const STEPS = ["Yazdınız", "Kontrol edin", "Yayınlayın"] as const;

export function JourneySteps() {
  return (
    <ol
      data-testid="talep-journey-steps"
      aria-label="Talep adımları"
      className="m-0 flex list-none items-center gap-2 p-0 text-[13px] font-medium"
    >
      {STEPS.map((label, index) => {
        const done = index === 0;
        const current = index === 1;
        return (
          <li
            key={label}
            data-step-state={done ? "done" : current ? "current" : "next"}
            aria-current={current ? "step" : undefined}
            className={`flex items-center gap-2 ${index > 0 ? "flex-1" : ""}`}
          >
            {index > 0 ? (
              <span
                aria-hidden
                className={`h-0.5 min-w-4 flex-1 rounded-full ${current ? "bg-[#0f766e]" : "bg-[#0b1917]/15"}`}
              />
            ) : null}
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 ${
                done ? "text-[#3a4c49]" : current ? "font-semibold text-[#0f1f1d]" : "text-[#0f1f1d]/60"
              }`}
            >
              {done ? (
                <span aria-hidden className="grid h-[18px] w-[18px] place-items-center rounded-full bg-[#0f766e]">
                  <Check className="h-3 w-3 text-white" strokeWidth={3} />
                </span>
              ) : (
                <span
                  aria-hidden
                  className={`h-[18px] w-[18px] rounded-full bg-white ${
                    current ? "border-[5px] border-[#0f766e]" : "border-2 border-[#0f766e]/35"
                  }`}
                />
              )}
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
