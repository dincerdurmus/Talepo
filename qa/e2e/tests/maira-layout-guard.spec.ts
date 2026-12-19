import { test, expect, type Locator } from "@playwright/test";

async function checkLayout(root:Locator) {
  expect(await root.evaluate(el=>el.scrollWidth-el.clientWidth)).toBeLessThanOrEqual(1);
  const collisions=await root.getByRole("button").evaluateAll(buttons=>{
    const boxes=buttons.map(b=>b.getBoundingClientRect()).filter(r=>r.width&&r.height);
    return boxes.filter((a,i)=>boxes.some((b,j)=>i!==j&&
      Math.min(a.right,b.right)-Math.max(a.left,b.left)>1&&
      Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)).length;
  });
  expect(collisions).toBe(0);
}

test.use({launchOptions:{executablePath:process.env.TALEPO_CHROMIUM_PATH,args:["--disable-gpu"]}});
for(const [width,height] of [[360,800],[390,844],[768,1024],[1440,900]]){
  test("Maira, varsayımsız başlangıçlar ve çevrimdışı soru akışı "+width,async({page,baseURL})=>{
    const base=new URL(baseURL!);
    expect(["127.0.0.1","localhost"]).toContain(base.hostname);
    await page.setViewportSize({width,height});
    const errors:string[]=[];
    let interrupted=0;
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==base.origin)return route.abort();
      if(/^\/api\/request-(assistant|route)/.test(url.pathname)){
        interrupted++;
        return route.fulfill({status:503,json:{ok:false}});
      }
      return route.continue();
    });
    await page.goto(width===360 ? "/talep?sohbet=0" : "/talep",{waitUntil:"domcontentloaded"});
    const chat = page.getByRole("region",{name:"Maira ile talep oluştur"});
    await expect(chat.getByRole("heading",{name:"Bugün neye ihtiyacınız var?"})).toBeVisible({timeout:30000});
    const switchView=page.getByRole("button",{name:/normal görünüme|standart görünüme|normal devam/i});
    await expect(switchView).toHaveCount(0);
    const button=(name:string)=>chat.getByRole("button",{name,exact:true});
    const dialog=page.getByRole("dialog");
    const question=dialog.and(page.getByTestId("maira-question"));
    const next=question.getByRole("button",{name:"Devam et",exact:true});
    const radio=(name:string)=>question.getByRole("radio",{name,exact:true});
    const reply=question.getByRole("textbox",{name:"Yanıtınız",exact:true});
    const city=question.getByRole("combobox",{name:"İl",exact:true});
    const firstMessage=chat.getByRole("button",{name:/^İlk mesajı düzenle/});
    async function choose(name:string) {
      await radio(name).click();
      await expect(radio(name)).toBeChecked();
      await next.click();
    }
    async function dismiss() {
      await question.getByRole("button",{name:"Kapat",exact:true}).click();
      await expect(question).toBeHidden();
      await expect(button("Seçenekleri aç")).toBeVisible();
    }
    async function reset(){
      await button("Yeni talep").click();
      await page.getByRole("dialog").getByRole("button",{name:"Yeni talep",exact:true}).click();
      await expect(button("Telefon")).toBeVisible();
      await expect(switchView).toHaveCount(0);
    }
    const message=chat.getByRole("textbox",{name:"Maira’ya yaz"});
    await message.fill("Matbaam için kurumsal bir web sitesi yaptırmak istiyorum.");
    await chat.getByRole("button",{name:"Gönder",exact:true}).click();
    await choose("Uzaktan");
    await choose("Teklifleri görmek istiyorum");
    await expect(chat.getByTestId("maira-request-preview")).toBeVisible();
    await expect(question).toBeHidden();
    await expect(chat.getByTestId("advisor-open")).toHaveCount(0);
    await expect(chat.getByRole("button",{name:"Talebimi yayımla",exact:true})).toHaveCount(0);
    await expect(chat.getByRole("navigation",{name:"Talep adımları"})).toContainText("Detaylar");
    await expect(chat.getByRole("button",{name:/^Talebi detaylandır/})).toBeVisible();
    await expect(chat.getByRole("button",{name:/^Kapak fotoğrafı ekle/})).toBeVisible();
    await expect(chat.getByRole("button",{name:"Önizlemeye geç",exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    await expect(switchView).toHaveCount(0);
    await button("Kapak fotoğrafı ekle Yükleyin veya kütüphaneden seçin.").click();
    await expect(dialog.getByRole("button",{name:/Kütüphaneden seç.*Ücretsiz/})).toBeVisible();
    await expect(dialog.getByRole("button",{name:/Fotoğraf yükle/})).toBeVisible();
    await expect(dialog.getByRole("button",{name:/Maira ile oluştur/})).toHaveCount(0);
    await dialog.getByRole("button",{name:"Kapat"}).click();
    await reset();

    await button("Telefon").click();
    await expect(question).toContainText("Belirli bir marka veya model arıyor musunuz?");
    await expect(reply).toHaveValue("");
    await reply.fill("Samsung Galaxy S24");
    await next.click();
    await expect(city).toBeVisible();
    await dismiss();
    await expect(chat).not.toContainText(/iPhone 15 Pro/i);
    await expect(chat).toContainText("Samsung Galaxy S24");
    await reset();

    await button("Kiralık daire").click();
    await expect(question).toContainText("Oda sayısı tercihiniz nedir?");
    await expect(dialog).toHaveCount(1);
    await expect(question.getByRole("radio",{checked:true})).toHaveCount(0);
    await expect(next).toBeDisabled();
    await checkLayout(question);
    await page.keyboard.press("Escape");
    await expect(question).toBeHidden();
    await expect(firstMessage).not.toContainText("3+1");
    await expect(button("2+1")).toHaveCount(0);
    await button("Seçenekleri aç").click();
    await radio("1+1").click();
    await expect(radio("1+1")).toBeChecked();
    await radio("2+1").click();
    await expect(radio("1+1")).not.toBeChecked();
    await expect(radio("2+1")).toBeChecked();
    await next.click();
    await city.selectOption({label:"İstanbul"});
    await expect(next).toBeDisabled();
    await question.getByRole("combobox",{name:"İlçe",exact:true}).selectOption({label:"Bağcılar"});
    await next.click();
    await reply.pressSequentially("35000");
    await expect(reply).toHaveValue("35.000");
    await next.click();
    const preview=chat.getByTestId("maira-request-preview");
    await expect(preview).toContainText("35.000");
    await expect(preview).toContainText("Bağcılar");
    await expect(question).toBeHidden();
    await reset();

    // A concrete request can be outside the catalogue, either from the
    // start or after a clarification. Don't reopen the description dialog.
    await message.fill("Gelinlik arıyorum");
    await button("Gönder").click();
    await expect(question).toContainText("Gelinlik için hangisini düşünüyorsunuz?");
    await expect(question.getByRole("radio",{checked:true})).toHaveCount(0);
    await choose("Kiralamak");
    await checkLayout(question);
    await choose("A kesim");
    await choose("38");
    await expect(question).toContainText("hangi tarihler arasında");
    await reply.fill("12–15 Haziran 2027");
    await next.click();
    await expect(city).toBeVisible();
    await city.selectOption({label:"İstanbul"});
    await next.click();
    await choose("Teklifleri görmek istiyorum");
    for(const value of ["Kiralamak","A kesim","38","12–15 Haziran 2027"]) await expect(chat).toContainText(value);
    await reset();
    await message.fill("Bir şey arıyorum.");
    await button("Gönder").click();
    await reply.fill("Bilmiyorum");
    await next.click();
    await expect(question.getByRole("alert")).toContainText("Ürün veya hizmet adını");
    await reply.fill("Düğünümde giymek için gelinlik");
    await next.click();
    await choose("Özel dikim");
    await choose("Prenses");
    await choose("Atölyeye gidebilirim");
    await expect(question).toContainText("en geç ne zaman");
    await question.getByRole("button",{name:"Şimdilik geç",exact:true}).click();
    await city.selectOption({label:"İstanbul"});
    await next.click();
    await choose("Teklifleri görmek istiyorum");
    await expect(preview).toContainText("Düğünümde giymek için gelinlik");
    await expect(preview).not.toContainText("Bilmiyorum");
    await expect(question).toBeHidden();
    await reset();

    await button("Cepli dosya").click();
    await expect(question).toContainText("Kaç adet cepli dosya bastırmak istiyorsunuz?");
    await expect(question.getByRole("radio",{checked:true})).toHaveCount(0);
    await reply.fill("750");
    await next.click();
    await expect(city).toBeVisible();
    await dismiss();
    await expect(firstMessage).not.toContainText(/\d/);
    await expect(chat).toContainText("750 adet");
    await expect(switchView).toHaveCount(0);
    await reset();

    // Explicitly typed amounts stay attached to the buyer's own request.
    await message.fill("10.000 adet kraft kutu");
    await button("Gönder").click();
    await choose("Geçme kapaklı ürün kutusu");
    await expect(city).toBeVisible();
    await page.evaluate(()=>document.fonts.ready.then(()=>true));
    await checkLayout(question);
    await dismiss();
    await expect(firstMessage).toContainText("10.000 adet kraft kutu");
    await expect(chat.getByText(/Ne kadar gerekiyor|marka veya model/i)).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    await checkLayout(chat);
    expect(interrupted).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
}
