import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hasAdminPermission, type PlatformRole } from "@/lib/auth/platform-admin";
import { prisma } from "@/lib/prisma";
import { DECLINE_REASONS, type DeclineReason } from "@/lib/request/decline-reasons";
import { RECOVERY_STEPS, recoveryStage } from "@/lib/request/no-offer-recovery";
import { REVIEW_CATEGORY_WHERE } from "@/lib/request/review-correction";
import { canInspectCommerce } from "@/server/admin/content-visibility";
import { requirePlatformAdmin } from "@/server/auth/require-platform-admin";
import { getDeclineCounts } from "@/server/request/decline-feedback";
import { categoryProposal, interveneOnRequest, RECOVERY_ACTIONS } from "@/server/request/no-offer-actions";
import { recoveryCompanies, recoveryRequest, recoveryVersion, REMATCH_LIMIT } from "@/server/request/no-offer-recovery";

async function intervene(form: FormData) {
  "use server";
  const admin = await requirePlatformAdmin("moderation.manage");
  const requestId = String(form.get("requestId") ?? "");
  const action = String(form.get("action") ?? "");
  if (!requestId || !Object.hasOwn(RECOVERY_ACTIONS, action)) return;
  const ok = await interveneOnRequest(admin, {
    requestId, action: action as keyof typeof RECOVERY_ACTIONS,
    reason: String(form.get("reason") ?? ""), version: String(form.get("version") ?? ""),
    targetId: String(form.get("targetId") ?? ""),
    expectedMatches: form.has("expectedMatches") ? Number(form.get("expectedMatches")) : undefined,
  });
  const path = "/admin/requests/" + encodeURIComponent(requestId);
  revalidatePath(path);
  revalidatePath("/admin/requests");
  revalidatePath("/panel/taleplerim/" + encodeURIComponent(requestId));
  redirect(path + "?result=" + (ok ? "saved" : "stale"));
}

function Intervention({ requestId, version, action, label, children }: {
  requestId: string;
  version: string;
  action: keyof typeof RECOVERY_ACTIONS;
  label: string;
  children: React.ReactNode;
}) {
  return <details className="border-t border-border pt-3">
    <summary className="cursor-pointer font-semibold text-primary">{label}</summary>
    <form action={intervene} className="mt-3 grid gap-3">
      <input type="hidden" name="requestId" value={requestId} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="action" value={action} />
      {children}
      <label>İşlem gerekçesi
        <textarea name="reason" required minLength={5} maxLength={500}
          className="mt-1 block w-full rounded-lg border border-border bg-background p-3" />
      </label>
      <button className="min-h-11 rounded-xl bg-primary px-4 text-primary-foreground">{label}</button>
    </form>
  </details>;
}

export async function RequestRecovery({ id, actor }: {
  id: string;
  actor: { id: string; platformRole: PlatformRole };
}) {
  if (!canInspectCommerce(actor.platformRole) || !hasAdminPermission(actor.platformRole, "moderation.manage")) return null;
  const now = new Date();
  const request = await recoveryRequest(prisma, id, now);
  const stage = recoveryStage(request?.publishedAt ?? null, now);
  if (!request || !stage || request.createdById === actor.id) return null;
  const [companies, counts, categories, proposal] = await Promise.all([
    recoveryCompanies(prisma, request, now),
    getDeclineCounts(prisma, [id]),
    hasAdminPermission(actor.platformRole, "categories.manage") ? prisma.category.findMany({
      where: { ...REVIEW_CATEGORY_WHERE, id: { not: request.categoryId } },
      select: { id: true, name: true }, orderBy: { name: "asc" },
    }) : [],
    categoryProposal(prisma, request),
  ]);
  const fresh = companies.filter(company => !company.matched).length;
  const feedback = Object.entries(counts.get(id) ?? {});
  const props = { requestId: id, version: recoveryVersion(request) };
  const control = "mt-1 block min-h-11 w-full max-w-full rounded-lg border border-border bg-background px-2";
  return <section className="grid min-w-0 gap-4 rounded-2xl border border-border bg-card p-5 text-sm [overflow-wrap:anywhere]">
    <div>
      <h2 className="text-lg font-semibold">Teklif bekleyen talep</h2>
      <p className="text-muted-foreground">{request.category.name} · {request.city || "İl sınırı yok"}
        {request.district && !request.city?.includes(request.district) ? " / " + request.district : ""}</p>
    </div>
    <ol className="grid gap-2 sm:grid-cols-5">
      {RECOVERY_STEPS.map(step => <li key={step.hours} aria-current={stage === step.hours ? "step" : undefined}
        className={stage === step.hours ? "rounded-lg bg-primary p-2 text-primary-foreground" : "rounded-lg bg-muted p-2"}>
        <span className="block font-semibold">{step.hours}. saat</span>{step.label}
      </li>)}
    </ol>
    <div>
      <p>{request._count.matches} kayıtlı eşleşme · {fresh} yeni uygun firma</p>
      {stage >= 24 && <p className="mt-1 font-medium">Talep en az bir gündür teklif almadı. Kategoriyi ve teslim bölgesini kontrol edin.</p>}
      {feedback.length > 0 && <p className="mt-1">Firmaların bildirdiği nedenler · {feedback.map(([key, count]) =>
        DECLINE_REASONS[key as DeclineReason] + " (" + count + ")").join(" · ")}</p>}
      <p className="mt-2 text-muted-foreground">İşlemler yönetim geçmişine kaydedilir. Davetler yalnızca uygulama içinden gider. Teslim bölgesi değişmez.</p>
    </div>
    {fresh > 0 && <Intervention {...props} action="REMATCH" label="Yeni firmalarla eşleştir">
      <input type="hidden" name="expectedMatches" value={request._count.matches} />
      <p>Mevcut kategori ve bölge içinde {Math.min(REMATCH_LIMIT, fresh)} yeni firmaya davet gider. Önceki eşleşmelere tekrar bildirim gönderilmez.</p>
    </Intervention>}
    {stage >= 6 && (companies.length ? <Intervention {...props} action="INVITE" label="Seçtiğim firmayı davet et">
      <label>Uygun tedarikçi
        <select className={control} name="targetId" defaultValue="" required>
          <option value="" disabled>Firma seçin</option>
          {companies.map(firm => <option key={firm.id} value={firm.id}>
            {firm.name} · {firm.city || "İl belirtilmedi"} · {firm.matched ? "Önceden eşleşti" : "Yeni"}
          </option>)}
        </select>
      </label>
      <p>Seçilen firmanın bir yetkilisi davet alır. Teklif vermeyeceğini bildiren firmalar listelenmez.</p>
    </Intervention> : <p>Mevcut koşullara uygun başka bir firma bulunamadı.</p>)}
    {proposal?.state === "pending" && <p role="status">“{proposal.category.name}” kategorisi önerildi. Alıcının kararı bekleniyor.</p>}
    {proposal?.state === "declined" && <p role="status">Alıcı mevcut kategoriyi korumayı seçti.</p>}
    {proposal?.state === "closed" && <p role="status">Önceki kategori önerisi artık geçerli değil.</p>}
    {!proposal &&
      categories.length > 0 && <Intervention {...props} action="SUGGEST_CATEGORY" label="Alıcıya kategori düzeltmesi öner">
        <label>Önerilen kategori
          <select className={control} name="targetId" defaultValue="" required>
            <option value="" disabled>Kategori seçin</option>
            {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
        </label>
        <p>Kategori yalnızca alıcı onaylarsa değişir. Talep metni ve yayın süresi korunur.</p>
      </Intervention>}
  </section>;
}
