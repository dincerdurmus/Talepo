import { ArrowRight, Check, ChevronRight, ImagePlus, ListPlus, MapPin, Pencil } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { RequestGeoCover } from "@/components/visuals/RequestGeoCover";
import { chosen, fold, type ChatDraft, type Conversation } from "@/lib/printing/chat";
import { originalBagDetails } from "@/lib/maira/advisor";
import { detailTopics } from "./ChatDetails";
import { RequestSteps } from "./RequestSteps";
import css from "./ChatReview.module.css";

type Props = {
  conversation: Conversation;
  draft: ChatDraft;
  photo?: { name: string; src: string };
  hasAttachment: boolean;
  advisor: ReactNode;
  summaryButton: Ref<HTMLButtonElement>;
  openSummary: () => void;
  editBudget: () => void;
  detail: () => void;
  cover: () => void;
  next: () => void;
  missingPhoto?: boolean;
};

function Option({ title, hint, done, icon, onClick }: {
  title: string; hint: string; done: boolean; icon: ReactNode; onClick: () => void;
}) {
  return <button type="button" className={css.option} onClick={onClick} data-complete={done}>
    <span aria-hidden>{done ? <Check size={21}/> : icon}</span>
    <span><strong>{title}</strong><small>{hint}</small></span>
    <ChevronRight size={19} aria-hidden />
  </button>;
}

export function ChatReview({ conversation, draft, photo, hasAttachment, advisor, summaryButton, openSummary, editBudget, detail, cover, next, missingPhoto }: Props) {
  const { job, city, district, budget } = draft;
  const product = chosen(conversation);
  const place = [district, city].filter(Boolean).join(", ");
  const title = job && product
    ? job.quantity.toLocaleString("tr-TR") + " " + job.unit + " " + product.name.toLocaleLowerCase("tr-TR")
    : draft.text.split(/\r?\n/)[0];
  const rental = draft.categoryId === "real-estate" && /\bkiralik\b/.test(fold(draft.text)) &&
    !/\b(gunluk|haftalik|sezonluk|yillik)\b/.test(fold(draft.text));
  const original = originalBagDetails(draft.text, job?.productId);
  const topics = detailTopics(conversation);
  const answers = conversation.replies.filter(r => !r.seeded && r.prompt.optional &&
    r.answer !== "Şimdilik geç" && topics.some(t => t.key === r.prompt.key));
  const completed = answers.map(r => r.answer).concat(draft.userNote ? ["Not eklendi"] : []);
  const labels = [...new Set(topics.map(t => t.label).filter(Boolean))];
  const floor = topics.some(t => t.key === "g-floor") && topics.some(t => t.key === "g-buildingAge");
  const hint = completed.length ? completed.slice(0, 3).join(" · ") + (completed.length > 3 ? " …" : "")
    : floor ? "Kat ve bina yaşı tercihinizi belirtin."
    : labels.length ? labels.slice(0, 3).join(" · ") : "Firmalara iletmek istediğiniz notu ekleyin.";
  const representative = photo?.name.startsWith("Talepo-temsili-") || photo?.name === "Maira-temsili.jpg";

  return <>
    <RequestSteps step={2} basics={openSummary} preview={next} />
    <div className={css.layout}>
      <div>
        <article className={css.card} data-testid="maira-request-preview" aria-label="Talep önizlemesi">
          <button type="button" className={css.hero} onClick={cover} aria-label="Kapağı düzenle">
            <RequestGeoCover city={city} district={district} categorySlug={job ? "printing" : draft.categoryId}
              coverImageUrl={photo?.src} labelAtSignal={false} eager />
            {place && <span className={css.location}><MapPin size={15} aria-hidden />{place}</span>}
            {representative && <span className={css.sample}>Temsili görsel</span>}
          </button>
          <div className={css.base}>
            <button type="button" ref={summaryButton} onClick={openSummary} className={css.title} aria-label="Talep özetini düzenle">{title}</button>
            {original && <p>{original}</p>}
            {job && <p>{job.days} gün içinde · {job.allowPartner ? "İş ortağı olabilir" : "Firma kendi bünyesinde üretsin"}</p>}
            <div className={css.meta}>
              <span>{rental ? "Aylık bütçem" : "Bütçem"}</span>
              <button type="button" className={css.money} onClick={editBudget}>
                {budget || "Bütçe ekle"}<Pencil size={15} aria-hidden />
              </button>
            </div>
          </div>
        </article>
        <div className={css.optHead}><h2>Talebinize ekleyin</h2><span>Ücretsiz · İsteğe bağlı</span></div>
        <div className={css.options}>
          <Option title={completed.length ? "Detayları düzenle" : "Talebi detaylandır"}
            hint={hint} done={!!completed.length} icon={<ListPlus size={23}/>} onClick={detail} />
          {missingPhoto && <p role="status" className={css.missingPhoto}>Fotoğrafınız bu taslakta saklanmadı. İsterseniz yeniden ekleyebilirsiniz.</p>}
          <Option title={photo ? "Kapak fotoğrafını değiştir" : hasAttachment ? "Fotoğrafı veya kapağı düzenle" : "Kapak fotoğrafı ekle"}
            hint={photo ? representative ? "Temsili görsel seçildi" : "Fotoğrafınız seçildi" : hasAttachment ? "Konum kapağı seçildi. Fotoğrafınız talebe eklendi." : "Yükleyin veya kütüphaneden seçin."}
            done={!!photo || hasAttachment} icon={<ImagePlus size={21}/>} onClick={cover} />
        </div>
      </div>
      <div className={css.right}>
        {advisor}
        {draft.assistantReplies?.map(t => !t.skipped && <p key={t.question} className={css.accepted}><strong>{t.question}</strong> · {t.answer}</p>)}
        <button type="button" className={css.next} onClick={next}>
          Önizlemeye geç<ArrowRight size={18} aria-hidden/>
        </button>
        <p className={css.hint}>Bu adımda talebiniz yayımlanmaz.</p>
      </div>
    </div>
  </>;
}
