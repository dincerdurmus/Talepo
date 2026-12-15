import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requirePlatformAdmin } from "@/server/auth/require-platform-admin";
import { canInspectCommerce, changeContentVisibility } from "@/server/admin/content-visibility";
import { REVIEW_HOLD_STATUS } from "@/lib/request/review-hold";
import { RequestRecovery } from "./RequestRecovery";

async function moderate(form: FormData) {
  "use server";
  const admin = await requirePlatformAdmin("moderation.manage");
  const requestId = String(form.get("requestId") ?? "");
  const offerId = form.has("offerId") ? String(form.get("offerId")) : null;
  const action = form.get("action");
  if (!requestId || !["hide", "restore"].includes(String(action))) return;
  const ok = await changeContentVisibility(admin, requestId, offerId, action === "hide", String(form.get("reason") ?? ""));
  const path = "/admin/requests/" + encodeURIComponent(requestId);
  revalidatePath(path);
  revalidatePath("/admin/requests");
  revalidatePath("/admin/offers");
  redirect(path + "?result=" + (ok ? "saved" : "stale") + (offerId ? "&offer=" + encodeURIComponent(offerId) : ""));
}

function Control({requestId, offerId, hidden, reason}: {
  requestId:string; offerId?:string; hidden:boolean; reason:string|null;
}) {
  const label = (offerId ? "Teklifi" : "Talebi") + (hidden ? " yeniden göster" : " gizle");
  return <div className="mt-4 border-t border-border pt-3 text-sm">
    {hidden && <p className="mb-2 font-medium">Gizlendi · {reason}</p>}
    <details>
      <summary className="cursor-pointer font-medium text-primary">{label}</summary>
      <form action={moderate} className="mt-3 grid gap-3">
        <input type="hidden" name="requestId" value={requestId}/>
        {offerId && <input type="hidden" name="offerId" value={offerId}/>}
        <label>İşlem gerekçesi
          <textarea required minLength={5} maxLength={500} name="reason" className="mt-1 block w-full rounded-lg border border-border bg-background p-3"/>
        </label>
        <p>İşlem yönetim geçmişine kaydedilir. Metin ve ticari durum korunur.</p>
        <button name="action" value={hidden ? "restore" : "hide"} className="min-h-11 rounded-xl bg-primary px-4 text-primary-foreground">{label} ve kaydet</button>
      </form>
    </details>
  </div>;
}
const person = {name:true, email:true} as const;
const when = (date:Date) => date.toLocaleString("tr-TR",{timeZone:"Europe/Istanbul",dateStyle:"medium",timeStyle:"short"});
const states:Record<string,string> = {DRAFT:"Taslak",SUBMITTED:"Gönderildi",VIEWED:"Görüldü",ACCEPTED:"Kabul edildi",REJECTED:"Reddedildi",EXPIRED:"Süresi doldu",WITHDRAWN:"Geri çekildi",PENDING:"Bekliyor",CANCELLED:"İptal edildi"};

export async function Review({id, offer, page, result}: {id:string; offer?:string; page?:string; result?:string}) {
  const admin = await requirePlatformAdmin("sensitive.view");
  if (!canInspectCommerce(admin.platformRole)) return null;
  const n = Math.max(1, Math.min(100000, Math.trunc(Number(page)) || 1));
  const request = await prisma.request.findFirst({where:{id, deletedAt:null},select:{
    createdBy:{select:person}, createdAt:true, company:{select:{name:true}}, rawInput:true, description:true,
    isModerationHidden:true, moderationReason:true, moderationHiddenById:true, status:true,
    offers:{where:offer ? {id:offer} : {}, take:21, skip:offer ? 0 : (n-1)*20, orderBy:[{createdAt:"desc"},{id:"desc"}],
      select:{id:true,title:true,description:true,submittedBy:{select:person},company:{select:{name:true}},
        createdAt:true,amount:true,currency:true,status:true,isModerationHidden:true,moderationReason:true,
        deliveryDays:true, validUntil:true,
        negotiations:{orderBy:{createdAt:"asc"},select:{proposedBy:{select:person},amount:true,currency:true,status:true,createdAt:true,id:true}}
      }}
  }});
  if (!request) return <p role="status">Bu kayıt artık görüntülenemiyor.</p>;
  const held = request.status === REVIEW_HOLD_STATUS;
  const path = "/admin/requests/" + encodeURIComponent(id);
  const card = "min-w-0 rounded-2xl border border-border bg-card p-5 [overflow-wrap:anywhere]";
  return <section className="mt-6 grid min-w-0 gap-4">
    {result && <p role="status">{result==="saved" ? "İşlem kaydedildi." : "İşlem yapılmadı. Güncel durumu ve gerekçeyi kontrol edin."}</p>}
    <article className={card}>
      <h2 className="text-lg font-semibold">{request.createdBy.name || request.createdBy.email} {request.company?.name}</h2>
      <p className="text-sm text-muted-foreground">{request.createdBy.email} · {when(request.createdAt)}</p>
      <h3 className="mt-4 font-medium">Talep metni</h3>
      <p className="whitespace-pre-wrap">{request.rawInput || request.description}</p>
      {request.rawInput && request.description !== request.rawInput && <details className="mt-3"><summary>İlan açıklaması</summary><p className="whitespace-pre-wrap">{request.description}</p></details>}
      {held && request.moderationHiddenById ? <p className="mt-3 text-rose-800">Yayın reddedildi · {request.moderationReason}</p> : held ? <Link className="text-primary" href={"/admin/inceleme?request=" + encodeURIComponent(id)}>Bekleyen incelemeyi aç</Link> :
        <Control requestId={id} hidden={request.isModerationHidden} reason={request.moderationReason}/>}
    </article>
    {!held && !offer && <RequestRecovery id={id} actor={admin} />}
    <div className="flex flex-wrap justify-between gap-3"><h2 className="text-xl font-semibold">{offer ? "Seçilen teklif" : "Teklifler"}</h2>
      {offer && <Link className="text-primary" href={path}>Tüm teklifleri göster</Link>}
    </div>
    {!request.offers.length && <p>{offer ? "Teklif bulunamadı." : "Bu sayfada teklif yok."}</p>}
    {request.offers.slice(0,20).map(o => <article key={o.id} id={"offer-"+o.id} className={card+" scroll-mt-20"}>
      <div className="flex flex-wrap justify-between gap-2"><h3 className="font-semibold">{o.submittedBy.name || o.submittedBy.email} {o.company?.name}</h3>
        <strong className="text-primary">{o.amount.toNumber().toLocaleString("tr-TR")} {o.currency}</strong></div>
      <p className="text-sm text-muted-foreground">{o.submittedBy.email} · {when(o.createdAt)} · {states[o.status] ?? o.status}</p>
      {(o.deliveryDays != null || o.validUntil) && <p className="mt-2 text-sm">
        {[o.deliveryDays != null && `Teslim süresi: ${o.deliveryDays} gün`, o.validUntil && `Son geçerlilik: ${when(o.validUntil)}`].filter(Boolean).join(" · ")}
      </p>}
      <p className="mt-3 font-medium">{o.title}</p><p className="whitespace-pre-wrap">{o.description}</p>
      {o.negotiations.length > 0 && <details className="mt-4"><summary>Pazarlık geçmişi ({o.negotiations.length})</summary>
        {o.negotiations.map(x=><p key={x.id} className="mt-2 text-sm">{when(x.createdAt)} · {x.proposedBy.name || x.proposedBy.email} · {x.amount.toString()} {x.currency} · {states[x.status] ?? x.status}</p>)}
      </details>}
      {!held && <Control requestId={id} offerId={o.id} hidden={o.isModerationHidden} reason={o.moderationReason}/>}
    </article>)}
    {!offer && <nav className="flex gap-5 text-primary">
      {n>1 && <Link href={path+"?page="+(n-1)}>Önceki teklifler</Link>}
      {request.offers.length>20 && <Link href={path+"?page="+(n+1)}>Sonraki teklifler</Link>}
    </nav>}
  </section>;
}
