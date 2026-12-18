"use client";

import { useId, useRef, useState } from "react";
import { Check, ChevronDown, Copy } from "lucide-react";
import { assistantInstruction } from "@/lib/request/connect";
import { publishOutcomeFrom } from "@/lib/request/publish-result-status";

type Publication = {
  requestId?: string | null;
  status?: string | null;
  publishedAt?: string | null;
};

/** Only the receipt of a confirmed publication can offer this optional next step. */
export function PostPublishConnect({requestId, status, publishedAt}: Publication) {
  const [dismissed, setDismissed] = useState(false);
  const [copy, setCopy] = useState<"idle" | "busy" | "done" | "manual">("idle");
  const field = useRef<HTMLTextAreaElement>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const title = useId();
  if (dismissed || publishOutcomeFrom({ requestId, status, publishedAt }).kind !== "published") return null;

  async function copyInstruction() {
    setCopy("busy");
    try {
      // Never include the request, its identifier, or any account data.
      await navigator.clipboard.writeText(assistantInstruction);
      setCopy("done");
    } catch {
      if (!details.current || !field.current) return;
      details.current.open = true;
      field.current.focus();
      field.current.select();
      setCopy("manual");
    }
  }

  return (
    <section aria-labelledby={title} className="connect-after" data-testid="connect-after-publish">
      <span>Talepo Connect</span>
      <h2 id={title}>Bir sonraki talebinizi asistanınız hazırlasın mı?</h2>
      <p>Bu komutu kullandığınız yapay zekâ asistanlarına verebilirsiniz.
        Bir ürün veya hizmet aradığınızda asistanınız size Talepo’da talep açmayı önersin.</p>
      <div className="connect-after-actions">
        <button type="button" onClick={copyInstruction} disabled={copy === "busy"}>
          {copy === "done" ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
          {copy === "done" ? "Kopyalandı" : "Komutu kopyala"}
        </button>
        <button type="button" onClick={() => setDismissed(true)}>Şimdi değil</button>
      </div>
      <p role="status">{copy === "manual" ? "Panoya erişilemedi. Seçili komutu elle kopyalayabilirsiniz." :
        copy === "done" ? "Komutu sohbetinize yapıştırın. Sonraki sohbetlerde de kullanmak için asistanınız destekliyorsa özel talimatlara ekleyin." : ""}</p>
      <details ref={details}>
        <summary>Komutu incele <ChevronDown size={15} aria-hidden /></summary>
        <textarea readOnly ref={field} aria-label="Asistan komutu" rows={6} value={assistantInstruction} />
        <p>Komut hesabınıza erişim vermez. Asistanınız yayın yapamıyorsa hazırladığı metni yeni bir talepte “Taslak aktar” ile kullanabilirsiniz.</p>
      </details>
    </section>
  );
}
