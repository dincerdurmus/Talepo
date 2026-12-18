"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { Images, WandSparkles } from "lucide-react";
import { MAIRA_COSTS } from "@/lib/maira/credits";
import { prepareRequestPhoto } from "@/lib/request/request-media-client";
import { illustrationPrompt, visualFacts } from "@/lib/request/illustration";

async function labelledFile(blob:Blob) {
  const bitmap=await createImageBitmap(blob);
  const canvas=document.createElement("canvas");
  canvas.width=bitmap.width;
  canvas.height=bitmap.height;
  const ctx=canvas.getContext("2d")!;
  ctx.drawImage(bitmap,0,0);
  bitmap.close();
  ctx.fillStyle="rgba(10,33,31,.82)";
  ctx.fillRect(20,canvas.height-208,345,54);
  ctx.fillStyle="white";
  ctx.font="25px sans-serif";
  ctx.fillText("Maira · Temsili görsel",38,canvas.height-172);
  const jpeg=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(),"image/jpeg",0.9));
  return prepareRequestPhoto(new File([jpeg],"Maira-temsili.jpg",{type:"image/jpeg"}));
}

export function IllustrationPreview({facts,disabled,onAdd,draft}:{
  facts:unknown;disabled:boolean;onAdd:(files:File[])=>void|Promise<void>;draft:()=>string;
}) {
  const [busy, setBusy] = useState(false);
  const [checked, setChecked] = useState(false);
  const [canGenerate, setCanGenerate] = useState(false);
  const [choices, setChoices] = useState<{ file: File; url: string; receipt: string }[]>([]);
  const [remaining, setRemaining] = useState(1);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const attempt = useRef("");

  async function chooseImage() {
    if (pending.current || disabled || (checked && !canGenerate)) return;
    pending.current = true;
    setBusy(true);
    setError("");
    const action = !checked ? "lookup" : choices.length ? "variant" : "generate";
    try {
      // Retain this operation id on a lost response, so a network retry cannot
      // spend a second time for the same generation.
      if (checked && !attempt.current) attempt.current = crypto.randomUUID();
      const response = await fetch("/api/requests/illustration", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ facts: visualFacts(facts), draft: draft(), action, attempt: attempt.current }),
      });
      if (!response.ok) {
        const data = await response.json();
        if (data.code === "PROFESSIONAL_REQUIRED") {
          setCanGenerate(false);
          setChecked(true);
          return;
        }
        if (response.status === 409) setChecked(false);
        setError(data.message || "Görsel hazırlanamadı.");
        return;
      }
      setCanGenerate(response.headers.get("X-Maira-Can-Generate") === "1");
      if (response.status === 204) {
        setChecked(true);
        return;
      }
      const file = await labelledFile(await response.blob());
      const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject();
        reader.readAsDataURL(file);
      });
      const receipt = response.headers.get("X-Maira-Receipt") ?? "";
      setChoices(old => [...old, { file, url, receipt }]);
      setChecked(true);
      setRemaining(Number(response.headers.get("X-Remaining")));
      attempt.current = "";
    } catch {
      setError("Görsel alınamadı. Fotoğraf yükleyebilir veya görselsiz devam edebilirsiniz.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  if (!illustrationPrompt(facts)) return null;
  return <div className="grid min-w-0 gap-2">
    <p className="m-0 text-xs leading-5 text-slate-600" aria-live="polite">
      {!checked ? "Ürün özelliklerinize uyan temsili bir görsel varsa ücretsiz kullanabilirsiniz."
        : choices.length ? "Renk ve ölçüleri kontrol edin. Yalnızca seçtiğiniz görsel talebe eklenir."
        : "Kütüphanede eşleşme bulunamadı. Kendi fotoğrafınızı yükleyebilirsiniz."}
    </p>
    {choices.map(({url, file, receipt}, i) => <button type="button" key={i} disabled={disabled || busy}
      onClick={() => void onAdd([file])} className="overflow-hidden rounded-2xl border border-teal-700/20 text-sm font-semibold text-teal-800">
      {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
      <img src={url} alt="Maira tarafından hazırlanan temsili ürün" className="aspect-square w-full object-contain"/>
      <span className="block pt-2 text-xs font-normal text-slate-600">
        {receipt === "library" ? "Kütüphaneden · Ücretsiz" : receipt && "Kalan Maira kredisi " + receipt}
      </span>
      <span className="block py-3">Bu görseli ekle</span>
    </button>)}
    {checked && !canGenerate && <p className="m-0 text-xs leading-5 text-slate-600">
      Maira ile yeni görsel oluşturmak için{" "}
      <Link href="/panel/plan" target="_blank" rel="noopener noreferrer"
        className="font-semibold text-teal-800 underline underline-offset-2">
        Profesyonel üyeliği inceleyin
      </Link>.
    </p>}
    {remaining > 0 && (!checked || canGenerate) && <>
      <button type="button" disabled={disabled || busy} onClick={chooseImage}
        className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-[#e2f5ef] px-3 text-sm font-semibold text-[#105e56] disabled:opacity-60">
        {checked ? <WandSparkles size={17} aria-hidden/> : <Images size={17} aria-hidden/>}
        {busy ? (checked ? "Maira hazırlıyor…" : "Kütüphanede aranıyor…")
          : !checked ? "Kütüphanede ara · Ücretsiz"
          : (choices.length ? "Başka bir görsel oluştur" : "Maira ile oluştur") + " · " + MAIRA_COSTS.illustration + " kredi"}
      </button>
      {checked && <p className="m-0 text-xs leading-5 text-slate-600">
        Yeni görsel için ürün özellikleri OpenAI’a iletilir.
        Katalog bilgileriyle hazırlanan temsili görsel kütüphaneye eklenebilir.
      </p>}
    </>}
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
  </div>;
}
