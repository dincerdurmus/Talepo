"use client";

import { useCompanyCanWrite, CompanyReadOnlyNotice } from "@/components/panel/CompanyWriteScope";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight } from "lucide-react";

import {
  LETTER_SEND_DURATION_MS,
  LetterSendButton,
} from "@/components/panel/LetterSendButton";

type OfferSendCtaProps = {
  href: string;
};

export function OfferSendCta({ href }: OfferSendCtaProps) {
  const canWrite = useCompanyCanWrite();
  const router = useRouter();
  const [sending, setSending] = useState(false);

  function handleClick() {
    if (sending) return;
    setSending(true);
    window.setTimeout(() => {
      router.push(href);
    }, LETTER_SEND_DURATION_MS);
  }

  if (!canWrite) return <CompanyReadOnlyNotice />;

  return (
    <div className="[&_button]:min-h-[50px] [&_button]:rounded-full [&_button]:bg-[#006b5d] [&_button]:bg-none [&_button]:px-4 [&_button]:py-3 [&_button]:shadow-none [&_button:hover]:bg-[#00574b]">
      <LetterSendButton
        sending={sending}
        onClick={handleClick}
        statusLabel="Teklif formu açılıyor…"
        withCloud={false}
      >
        <span className="relative z-10 flex w-full items-center justify-center gap-3 text-base font-[440]">
          Bu talebe teklif ver
          <ArrowRight size={18} className="shrink-0 transition group-hover:translate-x-0.5" aria-hidden />
        </span>
      </LetterSendButton>
    </div>
  );
}
