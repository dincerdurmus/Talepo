import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { EntitlementError } from "@/lib/membership/types";
import { DomainError } from "@/lib/observability/errors";
import { prisma } from "@/lib/prisma";
import { buyerRecoveryTips, recoveryStage } from "@/lib/request/no-offer-recovery";
import { requireUser } from "@/server/auth/require-user";
import { assertUserCanAct } from "@/server/auth/assert-user-can-act";
import { assertSelectedCompanyWriteAccess } from "@/server/company/company-write-access";
import { getDeclineCounts } from "@/server/request/decline-feedback";
import { decideRecoveryCategory, pendingCategory } from "@/server/request/no-offer-actions";
import { ownerCanWrite, recoveryRequest, recoveryVersion, REMATCH_LIMIT } from "@/server/request/no-offer-recovery";

async function decide(form: FormData) {
  "use server";
  const user = await requireUser();
  const id = String(form.get("requestId") ?? "");
  const decision = form.get("decision");
  if (!id || (decision !== "approve" && decision !== "decline")) return;
  const path = "/panel/taleplerim/" + encodeURIComponent(id);
  let done = false;
  try {
    await assertUserCanAct(user.id);
    await assertSelectedCompanyWriteAccess(user.id);
    done = await decideRecoveryCategory(user.id, id, String(form.get("version") ?? ""),
      String(form.get("categoryId") ?? ""), decision);
  } catch (error) {
    if (!(error instanceof EntitlementError || error instanceof DomainError)) throw error;
  }
  revalidatePath(path);
  revalidatePath("/panel/taleplerim");
  revalidatePath("/admin/requests/" + encodeURIComponent(id));
  redirect(path + "?recovery=" + (done ? decision : "stale") + "#talep-onerileri");
}

export async function BuyerRecovery({ requestId, userId, result }: {
  requestId: string;
  userId: string;
  result?: string;
}) {
  const now = new Date();
  const request = await recoveryRequest(prisma, requestId, now, { ownerId: userId });
  const stage = recoveryStage(request?.publishedAt ?? null, now);
  const message = result === "approve" ? "Kategori güncellendi. Yeni uygun firmalar için eşleşmeler kontrol edildi."
    : result === "decline" ? "Talebinizin kategorisi korundu."
    : result === "stale" ? "Öneri uygulanamadı. Talebin güncel durumunu ve düzenleme yetkinizi kontrol edin." : "";
  if (!request || !stage) return message ? <p id="talep-onerileri" role="status">{message}</p> : null;

  const [counts, proposal, editable] = await Promise.all([
    getDeclineCounts(prisma, [requestId]), pendingCategory(prisma, request), ownerCanWrite(prisma, request),
  ]);
  const tips = buyerRecoveryTips(counts.get(requestId) ?? {});
  const noMatches = request._count.matches === 0;
  const path = "/panel/taleplerim/" + encodeURIComponent(requestId);
  return <section id="talep-onerileri" className="my-4 grid gap-3 rounded-2xl border border-teal-900/10 bg-teal-50/70 p-5 text-sm leading-relaxed text-teal-950">
    {message && <p role="status" className="font-semibold">{message}</p>}
    <div>
      <h2 className="text-base font-semibold">{noMatches ? "Henüz bir firma eşleşmedi" : "İlk teklifi beklerken"}</h2>
      <p>{noMatches ? "Talebiniz yayında. Kategori ve teslim yerinin ihtiyacınızla örtüştüğünü kontrol edin."
        : stage >= 12 ? "Firmaların fiyat verebilmesi için miktarı, teslim tarihini ve ürün özelliklerini açıkça yazın."
        : stage >= 6 ? "Talebiniz için henüz teklif gelmedi. Alternatif ürünleri kabul ediyorsanız talebinizde belirtin."
        : "Talebiniz firmalarla eşleşti. Teklif geldiğinde buradan karşılaştırabilirsiniz."}</p>
    </div>
    {tips.length > 0 && <div>
      <h3 className="font-semibold">Ortak firma geri bildirimlerine göre öneriler</h3>
      <ul className="list-disc space-y-1 pl-5">{tips.map(tip => <li key={tip}>{tip}</li>)}</ul>
    </div>}
    {stage >= 48 && request.city && <p>İki gündür teklif gelmedi. Teslim bölgeniz esnekse düzenleme ekranında değiştirebilirsiniz. Siz kaydetmedikçe bölgeniz değişmez.</p>}
    {editable && <Link href={path + "/duzenle"} className="w-fit font-semibold underline underline-offset-4">Talebi düzenle</Link>}
    {proposal && editable && <form action={decide} className="grid gap-3 border-t border-teal-900/15 pt-3">
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="version" value={recoveryVersion(request)} />
      <input type="hidden" name="categoryId" value={proposal.id} />
      <h3 className="font-semibold">Talepo ekibinin kategori önerisi</h3>
      <p>Mevcut kategori “{request.category.name}”. Onaylarsanız kategori “{proposal.name}” olarak güncellenir ve koşullarınıza uyan en fazla {REMATCH_LIMIT} yeni firmaya davet gider. Talep metniniz, teslim bölgeniz ve yayın süreniz korunur.</p>
      <div className="flex flex-wrap gap-2">
        <button name="decision" value="approve" className="min-h-11 rounded-xl bg-teal-800 px-4 font-semibold text-white">Kategoriyi değiştir ve eşleştir</button>
        <button name="decision" value="decline" className="min-h-11 rounded-xl border border-teal-800/20 px-4 font-semibold">Mevcut kategoriyi koru</button>
      </div>
    </form>}
  </section>;
}
