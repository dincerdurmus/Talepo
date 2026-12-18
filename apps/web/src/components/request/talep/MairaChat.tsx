"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowUp, ArrowRight, RotateCcw, ChevronDown, ChevronLeft, X, Pencil, ListFilter, Check, Search } from "lucide-react";
import { TURKEY_PROVINCES } from "@/lib/geo/turkey-districts";
import { groups } from "@/lib/printing/catalog";
import {
  begin, chatEditWarning, chatReview, chosen, fold, nextTurn, normalizedReply, placeLabel, productTurn, readPlace, replyOf, productHints, requestFormDraft,
  saveReply, searchProducts, type Conversation, type ChatDraft, type Turn,
} from "@/lib/printing/chat";
import { chatCategory, chatRoots, chooseTile, seedChatWalk } from "@/lib/request-composer/chat-browser";
import { buildTileFollowUp } from "@/lib/request-composer/v2/tile-follow-up";
import { createBrowseWalkState, type BrowseWalkState } from "@/lib/request-composer/ui-helpers";
import type { BrowseNode } from "@/lib/knowledge/types";
import type { PrintProduct } from "@/lib/printing/types";
import { originalBagDetails } from "@/lib/maira/advisor";
import { AdvisorLaunch, AdvisorActions, AdvisorReportView } from "./Advisor";
import { useChatExtras } from "./useChatExtras";
import { MairaCharacter } from "./MairaCharacter";
import { RequestGeoCover } from "@/components/visuals/RequestGeoCover";
import { ConnectImport } from "./ConnectImport";
import css from "./MairaChat.module.css";

type Props = {
  initialText?: string;
  activeIds?: string[];
  initialCategory?: string;
  showSavedDraft?: boolean;
  onExit: () => void;
  onContinue: (draft: ChatDraft, intent?: "review" | "publish") => void;
  preview?: boolean;
  previewActions?: ReactNode;
};

const starters = [
  {id:"real-estate",label:"Kiralık daire",text:"3+1 kiralık daire arıyorum."},
  {id:"technology",label:"Telefon",text:"iPhone 15 Pro arıyorum."},
  {id:"printing",label:"Cepli dosya",text:"1.000 adet cepli dosya bastırmak istiyorum."},
];
const hints = {
  amount:"Miktarı 1.000 adet veya 200 tabaka gibi yazabilirsiniz.",
  time:"Süreyi 1 ile 365 gün arasında belirtin. Örneğin 7 gün veya 2 hafta.",
  location:"Listeden bir il seçin veya il ve ilçeyi birlikte yazın.",
  product:"Ürünü listeden seçin veya ne aradığınızı ilk mesajınızda düzenleyin.",
  partner:"İki seçenekten birini seçin.",
  detail:"Lütfen yanıtınızı yazın veya bir seçenek belirleyin.",
  budget:"Örneğin 25.000 TL yazın veya “Teklifleri görmek istiyorum” seçeneğini kullanın.",
  general:"Bir yanıt yazabilir veya sunulan seçeneklerden birini seçebilirsiniz.",
};

function Sheet({ title, children, close }: {title:string; children:ReactNode; close:()=>void}) {
  const ref=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=ref.current;
    el?.showModal();
    return ()=>el?.close();
  },[]);
  return <dialog ref={ref} className={css.dialog} aria-label={title} onCancel={close}
    onClick={event=>{if(event.target===event.currentTarget) close()}}>
    <div className={css.sheet}>
      <div className={css.sheetTitle}><h3>{title}</h3><button aria-label="Kapat" onClick={close}><X size={21}/></button></div>
      {children}
    </div>
  </dialog>;
}

function ProductPicker({select,initial}:{select:(p:PrintProduct)=>void;initial:string}){
  const [query,setQuery]=useState(initial);
  const [active,setActive]=useState<number>();
  const group=groups.find(g=>g.id===active);
  const rows=query.trim()?searchProducts(query):group?.products;
  return <>
    <label className={css.search}><Search size={18}/><input type="search" aria-label="Ürün ara"
      placeholder="Ürün veya işlem ara" value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <div className={css.pickList}>
      {group&&!query.trim()&&<button className={css.back} onClick={()=>setActive(undefined)}><ChevronLeft size={18}/>Tüm gruplar</button>}
      {rows?rows.map(p=><button key={p.id} onClick={()=>select(p)}>{p.name}<ArrowRight size={17}/></button>):
      groups.map(g=><button key={g.id} onClick={()=>setActive(g.id)}><span>{g.id}. {g.name}</span><ArrowRight size={17}/></button>)}
      {!rows?.length&&<p>Bu adla ürün bulamadım. Daha kısa bir ad deneyin.</p>}
    </div>
  </>;
}

function CategoryPicker({walk, activeIds, select, back, onType}:{
  walk: BrowseWalkState; activeIds?: string[]; select:(node:BrowseNode)=>void; back?:()=>void; onType:()=>void;
}){
  const [query,setQuery]=useState("");
  const items=walk.stack.length ? buildTileFollowUp(walk)?.options ?? [] : chatRoots(activeIds);
  const filtered=query.trim()?items.filter(item=>fold(item.label).includes(fold(query))):items;
  return <>
    {back&&<button className={css.up} onClick={back}><ChevronLeft size={17}/>Geri</button>}
    {items.length>8&&<label className={css.search}><Search size={18}/><input aria-label="Listede ara"
      type="search" placeholder={walk.stack.length?"Listede ara":"Kategori ara"} value={query} onChange={e=>setQuery(e.target.value)}/></label>}
    <div className={css.pickList}>
      {filtered.map(node=><button key={node.id} onClick={()=>select(node)}>{node.label}<ArrowRight size={17}/></button>)}
      {!filtered.length&&<p>Aradığınızı bulamadıysanız ihtiyacınızı yazabilirsiniz.</p>}
    </div>
    <button className={css.typeInstead} onClick={onType}>Kendim yazacağım</button>
  </>;
}

function AllChoices({turn,onPick}:{turn:Turn;onPick:(answer:string)=>void}) {
  const [filter,setFilter]=useState("");
  const labels=[...new Set(turn.options?.map(v=>v.label)??[])].filter(v=>fold(v).includes(fold(filter)));
  return <>
    <label className={css.search}><Search size={18}/><input aria-label="Seçenek ara" type="search"
      placeholder="Seçenek ara" value={filter} onChange={e=>setFilter(e.target.value)}/></label>
    <div className={css.pickList}>
      {labels.map(label=><button key={label} onClick={()=>onPick(label)}>{label}<ArrowRight size={17}/></button>)}
      {!labels.length&&<p>Yanıtınızı sohbette yazabilirsiniz.</p>}
    </div>
  </>;
}

function LocationChoice({value,onSave,required}:{value:string;onSave:(v:string)=>void;required?:boolean}){
  const prev=readPlace(value);
  const [city,setCity]=useState(prev?.city??"");
  const [district,setDistrict]=useState(prev?.district??"");
  const districts=TURKEY_PROVINCES.find(p=>p.il===city)?.ilceler??[];
  return <div className={css.place}>
    <label>İl<select aria-label="İl" value={city} onChange={e=>{setCity(e.target.value);setDistrict("")}}>
      <option value="">İl seçin</option>{TURKEY_PROVINCES.map(p=><option key={p.il}>{p.il}</option>)}</select></label>
    <label>İlçe<select aria-label="İlçe" value={district} disabled={!city} onChange={e=>setDistrict(e.target.value)}>
      <option value="">{required?"İlçe seçin":"İsteğe bağlı"}</option>{districts.map(d=><option key={d}>{d}</option>)}</select></label>
    <button className={css.primary} disabled={!city||(required&&!district)} onClick={()=>onSave(placeLabel(city,district))}>Tamam <Check size={17}/></button>
  </div>;
}

function RequestPreview({draft,optional,replies,category,product,hasProgress}:{
  draft:ChatDraft; hasProgress:boolean; optional:Turn[]; replies:Conversation["replies"]; category:string; product?:PrintProduct;
}){
  const {job,city,district,budget}=draft;
  const original=originalBagDetails(draft.text,job?.productId);
  const place=[district,city].filter(Boolean).join(", ");
  const [subject,...visibleNotes]=draft.text.split(/\r?\n/);
  const fields=replies.filter(r=>r.prompt.kind==="detail" || (r.prompt.kind==="general" &&
    !["g-needDescription","g-productIdentity"].includes(r.prompt.key)));
  const browsed=draft.answers?.filter(a=>a.value!=="skip_optional" && !fields.some(r=>r.prompt.key==="g-"+a.key));
  const topics=optional.slice(0,3).map(t=>t.label).join(" · ");
  return <>
    <article data-testid="maira-request-preview" aria-label="Talep önizlemesi" className={css.proof}>
      <div className={css.cover}>
        <RequestGeoCover city={city} district={district} categorySlug={job?"printing":draft.categoryId}
          labelAtSignal={false} animated eager />
      </div>
      <div className={css.proofBody}>
        <div className={css.meta}>{product?"Matbaa ve Ambalaj":category}</div>
        <h3>{job&&product?job.quantity.toLocaleString("tr-TR")+" "+job.unit+" "+product.name.toLocaleLowerCase("tr-TR"):subject}</h3>
        {original&&<p><strong>{original}</strong></p>}
        <div className={css.facts}>{[place,job&&job.days+" gün içinde",budget].filter(Boolean).join("  ·  ")}</div>
        {!job&&visibleNotes.length>0&&<p>{visibleNotes.join("\n")}</p>}
        {job&&<p>{job.allowPartner?"İş ortağı olabilir":"Firma kendi bünyesinde üretsin"}</p>}
        {browsed?.map(a=><p key={a.key}>{a.label} · {a.display}</p>)}
        {fields.map(({prompt,answer})=><p key={prompt.key}>{prompt.label} · {answer}</p>)}
        {draft.assistantReplies?.map((t,i)=>!t.skipped&&<p key={i}><strong>{t.question}</strong> · {t.answer}</p>)}
        {job&&draft.text&&<details><summary>Talep metni</summary><p>{draft.text}</p></details>}
      </div>
    </article>
    {optional.length>0&&<div className={css.more}>
      <p>{hasProgress ? "Şimdi yayımlayabilir veya bir sonraki soruya geçebilirsiniz." :
        "Bu bilgiler yeterli. İsterseniz "+(optional.length===1?"bir ayrıntı":"birkaç ayrıntı")+" daha ekleyebiliriz."}</p>
      <details key={optional[0].key} onToggle={e=>{
        if(e.currentTarget.open)e.currentTarget.scrollIntoView({block:"nearest"});
      }}>
        <summary aria-label={"İsteğe bağlı sorular. "+topics}>{topics}{optional.length>3?"…":""}<ChevronDown size={16}/></summary>
        <ul>{optional.map(t=><li key={t.key}>{t.question}</li>)}</ul>
      </details>
    </div>}
  </>;
}

export function MairaChat({initialText="",initialCategory,activeIds,showSavedDraft,onContinue,onExit,preview,previewActions}:Props){
  const [s,setState]=useState<Conversation>();
  const [text,setText]=useState(initialText);
  const [error,setError]=useState("");
  const [editing,setEditing]=useState<Turn|"text">();
  const [panel,setPanel]=useState<"products"|"categories"|"summary"|"reset"|"exit"|"choices">();
  const [path,setPath]=useState<BrowseWalkState[]>([]);
  const walk=path.at(-1)??createBrowseWalkState();
  const canPrint=!activeIds||activeIds.includes("printing");

  const [seeded,setSeeded]=useState<string[]>([]);
  const [reading,setBusy]=useState(false);
  const input=useRef<HTMLTextAreaElement>(null);
  const scroll=useRef<HTMLDivElement>(null);
  const latest=useRef<HTMLDivElement>(null);
  const lock=useRef(false);
  const product=s&&chosen(s);
  const [detailing,setDetailing]=useState(false);
  const review=useMemo(()=>s?chatReview(s):null,[s]);
  // The transcript keeps the original message. A corrected location or budget
  // must also be visible in the editable summary and the text sent to the form.
  const currentText=review?.draft?.text??s?.text??"";
  const optional=review?.optional??[];
  const formDraft=useMemo(()=>review?.draft?requestFormDraft(review.draft):null,[review]);
  const advisorInput=useMemo(()=>{
    if(!formDraft)return null;
    const d=formDraft, job=d.job;
    return { text:d.text, category:job?"printing":d.categoryId??"", city:d.city, district:d.district,
      product:product?.name, quantity:job?job.quantity+" "+job.unit:d.quantity,
      delivery:job?job.days+" gün":d.delivery, budget:d.budget, details:d.details,
      answers:(s?.replies??[]).filter(r=>r.answer!=="Şimdilik geç").slice(0,40)
        .map(r=>({ question:r.prompt.label,answer:r.answer })),
    };
  },[formDraft,product,s]);
  const extra=useChatExtras(advisorInput,!preview);
  const busy=reading||extra.waiting;
  const consulting=extra.step!=="preview";
  const question=review?.required??extra.prompt??(detailing?optional[0]:null);
  const prompt=editing==="text"?null:editing??question;
  const draft=useMemo(()=>formDraft&&!editing&&!prompt&&!consulting&&!busy
    ? {...formDraft,assistantReplies:extra.answers}
    : null,[formDraft,editing,prompt,consulting,busy,extra.answers]);
  const printPrompt=prompt?.kind==="product" && canPrint;
  const otherOptions=prompt?.options?.some(v=>!prompt.choices.includes(v.label));
  const placeHint=prompt?.requireDistrict?"İl ve ilçe yazın…":"İl veya ilçe yazın…";
  const replies=s?.replies??[];
  // A skipped question can still be revisited in the transcript, but it
  // isn't a feature the buyer asked for.
  const summaryRows=replies.filter(r=>!(r.prompt.optional&&r.answer==="Şimdilik geç"));
  useEffect(()=>{
    const box=scroll.current;
    if(!box)return;
    const end=latest.current;
    const id=requestAnimationFrame(()=>{
      if(!end||!s)return;
      const bottom=box.scrollHeight-box.clientHeight;
      box.scrollTop=Math.min(bottom,Math.max(0,end.offsetTop-(draft||consulting?10:88)));
    });
    return ()=>cancelAnimationFrame(id);
  },[s,editing,panel,busy,detailing,draft,extra.step,consulting]);
  useEffect(()=>{
    const el=input.current;
    if(el){el.style.height="auto";el.style.height=Math.min(el.scrollHeight,120)+"px"}
  },[text,prompt?.key]);

  function clean(){
    setEditing(undefined);setError("");setPanel(undefined);setText("");
  }
  function edit(t:Turn|"text"){
    if(!s||busy)return;
    clean();extra.dismiss();setEditing(t);
    if(t==="text")setText(currentText);
    else if(!["product","location","partner"].includes(t.kind)){
      const previous=replyOf(s,t.key)??"";
      setText(t.optional&&previous==="Şimdilik geç"?"":previous);
    }
    if(t!=="text"&&t.kind==="product")setPanel("products");
    else if(t==="text"||t.kind!=="location")requestAnimationFrame(()=>input.current?.focus());
  }
  const summary=<>
    <div className={css.subhead}>Talep özeti</div>
    <h2>{product?.name||s?.categoryName||"İhtiyacınız"}</h2>
    <div className={css.summaryRows}>
      {s&&!product&&<button type="button" onClick={()=>edit("text")} aria-label="İlk mesajı değiştir">
        <span><small>{currentText===s.text?"İlk mesajınız":"Talep metni"}</small>{currentText}</span><Pencil size={15}/>
      </button>}
      {summaryRows.map(({prompt:t,answer})=><button type="button" key={t.key} onClick={()=>edit(t)}
        aria-label={t.label+" değiştir"}><span><small>{t.label}</small>{answer}</span><Pencil size={15}/></button>)}
      {extra.answers.map(t=><p key={t.question}><strong>{t.question}</strong> · {t.answer}</p>)}
    </div>
  </>;

  function openWalk(next:BrowseWalkState){
    setPath(old=>next.stack.length ? [...old,next] : []);
    setPanel(next.categoryId==="printing"?"products":"categories");
  }
  function pickNode(node:BrowseNode){
    const next=chooseTile(walk,node);
    if(next.categoryId==="printing"||buildTileFollowUp(next)){openWalk(next);return}
    start(node.label,undefined,next);
  }
  function goUp(){
    setPath(old=>old.slice(0,-1));
    setPanel("categories");
  }
  function start(value:string,pick?:PrintProduct,selection?:BrowseWalkState){
    if(!value.trim()||lock.current)return;
    if(!pick&&!selection){
      const typed=chatCategory(value,activeIds);
      if(typed&&(typed.stack.length===1||typed.categoryId!=="printing")){
        if(buildTileFollowUp(typed)||typed.categoryId==="printing"){
          setPath([typed]);setPanel(typed.categoryId==="printing"?"products":"categories");return;
        }
        selection=typed;
      }
    }
    setBusy(true);lock.current=true;setError("");setPanel(undefined);
    window.setTimeout(()=>{
      try{
        const seed=selection?seedChatWalk(selection):null;
        let next=begin(seed?.text??value.trim(),pick,seed?.state);
        if(activeIds && ((next.category&&!activeIds.includes(next.category)&&!pick) || (!canPrint&&(pick||nextTurn(next)?.kind==="product")))){
          setError("Bu kategori şu anda talep almıyor. İhtiyacınızı yeniden yazabilirsiniz.");return;
        }
        // An exact catalogue name in a printing request is already a choice.
        // Hints and aliases still require confirmation. The summary stays editable.
        if (!pick && !next.blocked && next.category==="printing") {
          const hints=productHints(next.text);
          const exact=hints.length===1 && (" "+fold(next.text)+" ").includes(" "+fold(hints[0].name)+" ");
          if(exact)next=saveReply(next,productTurn(next.text),hints[0].name);
        }
        extra.reset();setDetailing(false);setState(next);setPath([]); setSeeded(next.replies.map(r=>r.prompt.key));clean();
      }catch{
        setError("Bu mesajı okuyamadım. Lütfen tekrar deneyin veya normal talep ekranına dönün.");
      }finally{setBusy(false);lock.current=false}
    },40);
  }
  // A query from the home page has already been submitted. Examples in
  // the standalone review stay editable until the visitor sends them.
  const openHomeRequest=useEffectEvent(()=>{
    if(preview)return;
    if(initialText.trim()){start(initialText);return}
    const root=chatRoots(activeIds).find(n=>n.categoryId===initialCategory);
    if(root)openWalk(chooseTile(createBrowseWalkState(),root));
  });
  useEffect(()=>{
    // Entry is keyed by URL. A refresh of the active list never resets an answer.
    const id=requestAnimationFrame(()=>openHomeRequest());
    return ()=>cancelAnimationFrame(id);
  },[]);
  function answer(value:string){
    if(!prompt||!s||busy)return;
    if(prompt.key==="advice:use"){
      if(!value.trim())return;
      extra.reply(value.trim());
      clean();return;
    }
    const normalized=normalizedReply(prompt,value);
    if(!normalized){
      setError(prompt.kind==="location"&&prompt.requireDistrict?"İl ve ilçeyi birlikte seçin veya yazın.":hints[prompt.kind]);return;
    }
    const warning=chatEditWarning(s,prompt,normalized);
    if(warning){setError(warning);return}
    // Each explicit opt-in opens one question, never the entire remaining list.
    setDetailing(false);
    setState(saveReply(s,prompt,normalized));clean();
  }
  function send(){
    if(editing==="text"&&s&&text.trim()===currentText){clean();return}
    if(!s||editing==="text"){start(text);return}
    if(prompt?.kind==="product"){
      if(prompt.choices.length===1&&["evet","olur","tamam","dogru"].includes(fold(text))){answer(prompt.choices[0]);return}
      const picked=searchProducts(text).find(p=>fold(p.name)===fold(text));
      const suggested=productHints(text);
      if(picked)answer(picked.name);
      else if(suggested.length===1 && prompt.choices.includes(suggested[0].name))answer(suggested[0].name);
      else setPanel("products");
      return;
    }
    answer(text);
  }
  function select(p:PrintProduct){
    if(!s||editing==="text"){
      const entry=chatCategory(text,activeIds) ? "" : text.trim();
      start(entry||p.name+" istiyorum.",p);return;
    }
    extra.reset();setDetailing(false);setState(saveReply(s,productTurn(s.text),p.name));clean();
  }
  const form=<form className={css.composer} onSubmit={e=>{e.preventDefault();send()}}>
    <textarea ref={input} value={text} rows={1} maxLength={!s||editing==="text"?1500:1000} aria-label="Maira’ya yaz"
       placeholder={!s||editing==="text"?"İhtiyacınızı yazın…":prompt?.kind==="product"?"Ürün adı yazın…":
         prompt?.kind==="budget"?"Bütçenizi yazın…":prompt?.kind==="location"?placeHint:"Yanıtınızı yazın…"}
       disabled={busy} onChange={e=>{setText(e.target.value);setError("")}}
       onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send()}}}/>
    <button type="submit" aria-label="Gönder" disabled={!text.trim()||busy}><ArrowUp size={23} strokeWidth={1.8}/></button>
  </form>;
  const avatar=(mood:"merhaba"|"soruyor"|"hazir"|"dusunuyor",large=false)=>
    <MairaCharacter mood={mood} animated={true} shadow={large} className={large?css.portrait:css.avatar}/>;
  const current=editing==="text"?"İlk mesajı düzenlediğinizde soruları yeniden hazırlayacağım.":
    s?.blocked?"Bu mesajı talep olarak işleyemedim. Satın almak istediğiniz ürünü veya hizmeti yazabilir misiniz?":
    prompt?.question??(draft?"Firmalar talebinizi böyle görecek.":"Bilgileri tekrar kontrol edebilir misiniz?");
  const history=replies.filter(r=>!seeded.includes(r.prompt.key)||r.answer==="Şimdilik geç");
  const hasProgress=history.some(r=>r.prompt.optional)||extra.answers.length>0;
  const suggestions=starters.filter(opt=>!activeIds||activeIds.includes(opt.id));
  const closePicker=()=>{setPath([]);setPanel(undefined);if(editing&&editing!=="text"&&editing.kind==="product")clean();};
  const leave=()=>{if(!preview&&(s||text.trim()))setPanel("exit");else onExit()};
  const alone=!s;
  return <section className={css.root} aria-label="Maira ile talep oluştur">
    <div className={css.bar}>
      <button onClick={leave} disabled={busy}><ChevronLeft size={18}/>{preview?"Örnekler":"Normal görünüme dön"}</button>
      <div className={css.right}>{previewActions}
        {!s&&showSavedDraft&&<button onClick={onExit}>Kaydedilen taslak</button>}
      {s&&<button aria-label="Yeni talep" disabled={busy} onClick={()=>setPanel("reset")}><RotateCcw size={17}/><span>Yeni talep</span></button>}
      </div>
    </div>
    {alone?<div className={css.welcome}>
      {avatar(busy?"dusunuyor":"merhaba",true)}
      <h1>Bugün neye ihtiyacınız var?</h1>
      <p>Ben Maira. Ne aradığınızı yazın. Fiyatı etkileyen ayrıntılara birlikte bakalım.</p>
      {form}
      {!text.trim()&&<div className={css.starts}>{suggestions.map(x=><button key={x.id} disabled={busy} onClick={()=>start(x.text)}>{x.label}</button>)}</div>}
      <button className={css.browse} disabled={busy} onClick={()=>openWalk(createBrowseWalkState())}><ListFilter size={17}/>Kategorilere göz at</button>
      {!text.trim()&&!busy&&<ConnectImport onAccept={value=>{setText(value);start(value)}}/>}
      {error&&<p role="alert" className={css.err}>{error}</p>}
    </div>:<div className={css.grid}>
      <div className={css.column}>
        <div className={css.heading}>
          <div>{avatar(busy?"dusunuyor":draft?"hazir":"soruyor")}<span>Maira</span></div>
          <button disabled={busy} onClick={()=>setPanel("summary")}>Talep özeti <ChevronDown size={15}/></button>
        </div>
        <div className={css.transcript} ref={scroll} aria-label="Yazışma">
          <button onClick={()=>edit("text")} className={css.reply} aria-label={"İlk mesajı düzenle. "+s.text}>{s.text} <Pencil size={14}/></button>
          {history.map(({prompt:t,answer:a})=><div className={css.exchange} key={t.key}>
            <div className={css.said}>{t.question}</div>
            <button onClick={()=>edit(t)} className={css.reply} aria-label={t.label+" yanıtını düzenle. "+a}>{a}<Pencil size={14}/></button>
          </div>)}
          <div ref={latest} className={css.active}>
            {editing&&<div className={css.editBar}><span>{editing==="text"?"İlk mesaj":editing.label} düzenleniyor</span><button onClick={clean}>Vazgeç</button></div>}
            {extra.step==="report"?<AdvisorReportView advisor={extra}/>:
             <p aria-live="polite" className={css.said}>{extra.waiting?"Talebinizi inceliyorum. Benzer işler varsa fiyatlarını da karşılaştıracağım…":busy?"Mesajınızı okuyorum…":current}</p>}
            {!busy&&prompt&&<div className={css.options}>
              {prompt.choices.map(v=><button type="button" onClick={()=>answer(v)} key={v}>{v}</button>)}
              {otherOptions&&<button onClick={()=>setPanel("choices")}>Tüm seçenekler</button>}
              {printPrompt&&<>
                <button onClick={()=>setPanel("products")}>Tüm ürünler</button>
                <button onClick={()=>answer("Başka bir ihtiyaç")}>Başka bir ihtiyaç</button>
              </>}
              {prompt.kind==="detail"&&!prompt.choices.includes("Firma önersin")&&
                <button onClick={()=>answer("Firma önersin")}>Firma önersin</button>}
            </div>}
            {prompt?.kind==="location"&&<LocationChoice key={replyOf(s,"location")||prompt.initialCity||"blank"} required={prompt.requireDistrict}
              value={replyOf(s,"location")||prompt.initialCity||""} onSave={answer}/>}
            {!consulting&&!busy&&(s.blocked||(!prompt&&!draft))&&!editing&&<button className={css.browse} onClick={()=>edit("text")}>İlk mesajı düzenle</button>}
            {draft&&<RequestPreview draft={draft} category={s.categoryName} product={product}
              optional={optional} replies={summaryRows} hasProgress={hasProgress}/>}
          </div>
        </div>
        <div className={css.bottom}>
          {error&&<p className={css.err} role="alert">{error}
            {editing!=="text"&&error.includes("ilk mesaj")&&<button type="button"
              className={css.fixMessage} onClick={()=>edit("text")}>İlk mesajı düzenle</button>}
          </p>}
          {draft&&extra.visible&&<div className={css.balance}><AdvisorLaunch advisor={extra}/></div>}
          {draft?<>
            <div className={css.decision}>
              <button className={css.primary} onClick={()=>onContinue(draft,"publish")}>Talebimi yayımla</button>
              {optional.length>0&&<button className={css.secondary} onClick={()=>{
                clean();
                setDetailing(true);
              }}>Sorulara devam et<ArrowRight size={16}/></button>}
            </div>
            <button className={css.backToProof} onClick={()=>onContinue(draft,"review")}>
              {preview?(draft.job?"Örnek firmaları gör":"Talebi incele"):"Kapak ve diğer seçenekler"}
            </button>
          </>:extra.step==="report"?<AdvisorActions advisor={extra}/>:(prompt||editing==="text")&&<>
            {extra.prompt&&<p className={css.balance}>{extra.status} · Ek ücret yok</p>}
            {detailing&&prompt?.optional&&!editing&&<button className={css.backToProof}
              onClick={()=>{clean();extra.dismiss();setDetailing(false)}}><ChevronLeft size={16}/>Önizlemeye dön</button>}
            {form}
          </>}
        </div>
      </div>
      <aside className={css.side}>{summary}</aside>
    </div>}
    {panel==="summary"&&<Sheet title="Talebim" close={()=>setPanel(undefined)}>{summary}</Sheet>}
    {panel==="choices"&&prompt&&<Sheet title={prompt.label} close={()=>setPanel(undefined)}>
      <AllChoices turn={prompt} onPick={answer}/>
    </Sheet>}
    {panel==="categories"&&<Sheet title={walk.stack.at(-1)?.label||"Kategoriler"} close={closePicker}>
      <CategoryPicker key={walk.parentId??"root"} walk={walk} activeIds={activeIds} back={path.length?goUp:undefined}
        select={pickNode} onType={()=>{closePicker();requestAnimationFrame(()=>input.current?.focus())}}/>
    </Sheet>}
    {panel==="exit"&&<Sheet title="Normal görünüme dönülsün mü?" close={()=>setPanel(undefined)}>
      <p>Bu konuşma kaydedilmeyecek. Yanıtlarınızı korumak için sohbeti tamamlayıp önizlemeye geçebilirsiniz.</p>
      <div className={css.actions}><button onClick={()=>setPanel(undefined)}>Sohbette kal</button>
      <button className={css.primary} onClick={onExit}>Normal görünüme dön</button></div>
    </Sheet>}
    {panel==="products"&&canPrint&&<Sheet title="Matbaa ve Ambalaj" close={closePicker}>
      {path.length>0&&<button className={css.up} onClick={goUp}><ChevronLeft size={17}/>Kategoriler</button>}<ProductPicker select={select} initial={prompt?.kind==="product"&&searchProducts(text).length?text:""}/></Sheet>}
    {panel==="reset"&&<Sheet title="Yeni bir talep açılsın mı?" close={()=>setPanel(undefined)}>
      <p>Bu konuşmadaki yanıtlar silinecek.</p>
      <div className={css.actions}><button onClick={()=>setPanel(undefined)}>Vazgeç</button>
        <button className={css.primary} onClick={()=>{extra.reset();setState(undefined);setPath([]);setSeeded([]);setDetailing(false);clean()}}>Yeni talep</button></div>
    </Sheet>}
  </section>;
}
