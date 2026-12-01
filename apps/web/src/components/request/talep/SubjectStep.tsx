"use client";

/**
 * "NE ARIYORSUN?" ADIMI (kurucu, 2026-12-01: "emlakta ne emlak?").
 *
 * Talebin konusu yokken sıradaki sorunun yerinde durur. Bu dosya KARAR
 * VERMEZ: konunun olup olmadığı ve kişiye ne söyleneceği kanonik kuraldan
 * (`request-subject`) gelir; burada yalnız çizilir ve yazılan cümle sayfaya
 * verilir. Görünüm "Hangisi?" adımıyla aynıdır.
 */

import { useState } from "react";

import { SUBJECT_STEP_HEADING } from "@/lib/request-composer/v2/request-subject";

export function SubjectStep(props: {
  hint: string;
  onSubmit: (text: string) => void;
}) {
  const [value, setValue] = useState("");
  const ready = value.trim().length >= 2;
  return (
    <section
      data-testid="talep-subject-step"
      aria-labelledby="talep-subject-step-heading"
      className="mt-2 grid gap-3.5"
    >
      <div>
        <h3
          id="talep-subject-step-heading"
          className="m-0 text-[26px] font-semibold leading-[1.12] tracking-[-0.035em] text-[#0f1f1d] sm:text-[30px] lg:text-[32px]"
        >
          {SUBJECT_STEP_HEADING}
        </h3>
        <p data-testid="talep-subject-step-hint" className="mt-1.5 text-[15px] leading-6 text-[#0f1f1d]/50">
          {props.hint}
        </p>
      </div>
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) props.onSubmit(value.trim());
        }}
      >
        <label htmlFor="talep-subject-step-input" className="sr-only">
          Ne arıyorsun
        </label>
        <input
          id="talep-subject-step-input"
          data-testid="talep-subject-step-input"
          type="text"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder="Örneğin: 2 kişilik çekyat, 12.000 BTU klima"
          autoComplete="off"
          className="min-h-[58px] w-full rounded-[22px] bg-white px-[18px] text-[16px] text-[#0f1f1d] shadow-[0_0_0_1px_rgba(11,25,23,0.07)] outline-none placeholder:text-[#a0afac] focus:shadow-[0_0_0_2px_#0f766e]"
        />
        <button
          type="submit"
          data-testid="talep-subject-step-submit"
          disabled={!ready}
          className="min-h-12 justify-self-start rounded-full bg-[#0f766e] px-6 text-[15px] font-semibold text-white disabled:opacity-40"
        >
          Devam et
        </button>
      </form>
    </section>
  );
}
