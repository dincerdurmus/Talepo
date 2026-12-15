"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { REORDER_INTERVALS, type SavedPurchase } from "@/lib/request/reorder";
import type { loadReorderSettings } from "@/server/request/reorder";

const secondary = "inline-flex min-h-10 items-center justify-center rounded-xl border border-teal-900/15 bg-white px-3 py-2 text-sm font-medium text-teal-900 hover:bg-teal-50 disabled:opacity-50";
const primary = "inline-flex min-h-10 items-center justify-center rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50";
const panel = "rounded-2xl border border-teal-900/10 bg-white px-5 py-4 text-sm leading-6 text-teal-950";

type Action = "repeat" | "use" | "save" | "forget" | "remind" | "cancel" | "invite";
const success: Record<Action, string> = {
  repeat: "Taslak açılıyor…", use: "Taslak açılıyor…",
  save: "Seçtiklerin kaydedildi. Maira her kullanımda sana soracak.",
  forget: "Maira bu seçimi unuttu. Önceki talebin korunuyor.",
  remind: "Hatırlatman kaydedildi.", cancel: "Hatırlatma kapatıldı.",
  invite: "Firma yeni talebine teklif vermek üzere davet edildi.",
};

function useReorder(requestId: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const retry = useRef<{ selection: string; id: string } | null>(null);
  async function run(action: Action, data?: { keys?: string[]; days?: string }) {
    if (busy) return false;
    setBusy(true);
    setMessage("");
    try {
      const body = JSON.stringify({ requestId, action, ...data });
      if (retry.current?.selection !== body) {
        retry.current = { selection: body, id: crypto.randomUUID() };
      }
      const response = await fetch("/api/buyer/reorder", {
        method: "POST", body,
        headers: { "Content-Type": "application/json", "Idempotency-Key": retry.current.id },
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        setMessage(result.message || "İşlem tamamlanamadı. Tekrar dene.");
        setBusy(false);
        return false;
      }
      setMessage(success[action]);
      if (result.draftId) {
        router.push("/panel/taleplerim/" + result.draftId + "/duzenle?yeni=1");
      } else {
        router.refresh();
        setBusy(false);
      }
      return true;
    } catch {
      setMessage("Bağlantı kurulamadı. Tekrar dene.");
      setBusy(false);
      return false;
    }
  }
  return { run, busy, feedback: <p role="status" className="font-medium text-teal-900">{message}</p> };
}

type Settings = NonNullable<Awaited<ReturnType<typeof loadReorderSettings>>>;

export function BuyerReorder({ data }: { data: Settings }) {
  const { requestId, fields, saved, savedKeys, days, next } = data;
  const [keys, setKeys] = useState(saved ? savedKeys : fields.map((f) => f.key));
  const [interval, setIntervalDays] = useState(String(days || 30));
  const { run, busy, feedback } = useReorder(requestId);
  return (
    <section id="tekrar" className={panel + " mt-5 grid scroll-mt-24 gap-3"}>
      <div>
        <h2 className="text-lg font-semibold">Tekrar teklif al</h2>
        <p className="text-teal-950/75">
          {fields.length ? "Seçtiğin özelliklerle" : "Aynı kategoride"} düzenlenebilir bir taslak açılır.
          Fiyat, teslim tarihi, adres ve eski açıklama taşınmaz. Yayımladıktan sonra uygun olan önceki firmayı da davet edebilirsin.
        </p>
      </div>
      {fields.length > 0 && (
        <fieldset disabled={busy}>
          <legend className="mb-2 font-semibold">Yeni talebinde hangileri kalsın?</legend>
          <div className="flex flex-wrap gap-2">
            {fields.map(({ key, label, value }) => (
              <label key={key} className="inline-flex min-h-10 max-w-full cursor-pointer items-center gap-2 rounded-xl bg-teal-50 px-3 py-2">
                <input type="checkbox" className="size-4 shrink-0 accent-teal-700" checked={keys.includes(key)}
                  onChange={(e) => setKeys(e.target.checked ? [...keys, key] : keys.filter((k) => k !== key))} />
                <span className="break-words [overflow-wrap:anywhere]"><span className="text-teal-900/70">{label}</span> · {value}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div>
        <button type="button" className={primary} disabled={busy} onClick={() => run("repeat", { keys })}>
          Yeni taslak oluştur
        </button>
      </div>
      {!!(fields.length || saved) && (
        <div className="border-t border-teal-900/10 pt-3">
          <h3 className="font-semibold">{saved ? "Maira’nın hatırladığı özellikler" : "Maira bu özellikleri hatırlasın mı?"}</h3>
          <p className="text-teal-950/75">
            {saved ? savedKeys.length ? fields.filter((f) => savedKeys.includes(f.key)).map((f) => f.label).join(" · ")
              : "Önceki seçim değişmiş. Tekrar kullanmak için yeni özellikleri seçip kaydet."
              : "Kaydedersen Maira yeni bir talebe başlarken bu seçimi kullanmak isteyip istemediğini sorar."}
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" className={secondary} disabled={busy || !keys.length} onClick={() => run("save", { keys })}>
              {saved ? "Seçimimi güncelle" : "Maira seçtiklerimi hatırlasın"}
            </button>
            {saved && <button type="button" className={secondary} disabled={busy} onClick={() => run("forget")}>Maira bu seçimi unutsun</button>}
          </div>
        </div>
      )}
      <div className="border-t border-teal-900/10 pt-3">
        <h3 className="font-semibold">Düzenli alım hatırlatması</h3>
        <p className="text-teal-950/75">
          {days && next ? `Her ${days} günde bir · Sıradaki bildirim ${new Date(next).toLocaleDateString("tr-TR", { timeZone: "Europe/Istanbul" })}.`
            : "Açarsan seçtiğin aralıkta yalnızca uygulama içi bildirim alırsın."} Otomatik talep oluşturulmaz.
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <select aria-label="Hatırlatma aralığı" className={secondary} value={interval} disabled={busy} onChange={(e) => setIntervalDays(e.target.value)}>
            {REORDER_INTERVALS.map((n) => <option value={n} key={n}>{n} günde bir</option>)}
          </select>
          <button type="button" className={secondary} disabled={busy || interval === String(days)} onClick={() => run("remind", { days: interval })}>
            {days ? "Aralığı güncelle" : "Hatırlatmayı aç"}
          </button>
          {days && <button type="button" className={secondary} disabled={busy} onClick={() => run("cancel")}>Hatırlatmayı kapat</button>}
        </div>
      </div>
      {feedback}
    </section>
  );
}

export function InvitePreviousSupplier({ requestId, name }: { requestId: string; name: string }) {
  const [sent, setSent] = useState(false);
  const { run, busy, feedback } = useReorder(requestId);
  return (
    <div className="mt-3 grid justify-items-start gap-1">
      <p>Yeni talep piyasaya açık kalır. Önceki firmaya uygulama içi davet gönderebilirsin.</p>
      {!sent && <button type="button" className={secondary} disabled={busy}
        onClick={async () => { if (await run("invite")) setSent(true); }}>
        {name} firmasını davet et
      </button>}
      {feedback}
    </div>
  );
}

function SavedPurchaseRow({ purchase }: { purchase: SavedPurchase }) {
  const { requestId, name, fields, days, saved } = purchase;
  const { run, busy, feedback } = useReorder(requestId);
  return (
    <li className="grid gap-2 border-t border-teal-900/10 py-3 last:pb-0">
      <h3 className="font-semibold">{name}{days && ` · ${days} günde bir hatırlatma`}</h3>
      {saved && <p className="[overflow-wrap:anywhere]">{fields.length
        ? fields.map((f) => f.label + " · " + f.value).join(" / ") : "Özellikler değişmiş. Önce seçimini güncelle."}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {!!fields.length && <button type="button" disabled={busy} className={primary}
          onClick={() => run("use", { keys: fields.map((f) => f.key) })}>Bu tercihlerle taslak aç</button>}
        <Link className={secondary} href={`/panel/taleplerim/${requestId}#tekrar`}>Tercihleri düzenle</Link>
        {saved && <button type="button" disabled={busy} className={secondary} onClick={() => run("forget")}>Maira unutsun</button>}
        {days && <button type="button" disabled={busy} className={secondary} onClick={() => run("cancel")}>Hatırlatmayı kapat</button>}
      </div>
      {feedback}
    </li>
  );
}

const Memory = createContext<SavedPurchase[]>([]);

export function PurchaseMemoryProvider({ purchases, children }: { purchases: SavedPurchase[]; children: ReactNode }) {
  return <Memory.Provider value={purchases}>{children}</Memory.Provider>;
}

export function PurchaseMemory({ purchases }: { purchases?: SavedPurchase[] }) {
  const memory = useContext(Memory);
  const rows = purchases ?? memory;
  if (!rows.length) return null;
  return (
    <details className={panel + (purchases ? " mb-4" : " bg-teal-50")}>
      <summary className="cursor-pointer font-semibold">
        {purchases ? "Alım tercihlerim ve hatırlatmalarım" : "Maira’nın hatırladığı tercihleri kullanmak ister misin?"}
      </summary>
      <ul className="mt-2">
        {rows.map((purchase) => <SavedPurchaseRow key={purchase.requestId} purchase={purchase} />)}
      </ul>
    </details>
  );
}
