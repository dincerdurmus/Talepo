import { test, expect } from "@playwright/test";

test.use({launchOptions:{executablePath:process.env.TALEPO_CHROMIUM_PATH,args:["--disable-gpu"]}});
for(const [width,height] of [[360,800],[390,844],[768,1024],[1440,900]]){
  test("Kraft kutu, çevrimdışı soru akışı ve etiketler "+width,async({page,baseURL})=>{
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
    await page.goto("/talep",{waitUntil:"domcontentloaded"});
    const chat = page.getByRole("region",{name:"Maira ile talep oluştur"});
    await expect(chat.getByRole("button",{name:"Normal görünüme dön"})).toBeVisible({timeout:30000});
    const message=chat.getByRole("textbox",{name:"Maira’ya yaz"});
    await message.fill("Matbaam için kurumsal bir web sitesi yaptırmak istiyorum.");
    await chat.getByRole("button",{name:"Gönder",exact:true}).click();
    await chat.getByRole("button",{name:"Uzaktan",exact:true}).click();
    await chat.getByRole("button",{name:"Teklifleri görmek istiyorum",exact:true}).click();
    await expect(chat.getByTestId("maira-request-preview")).toBeVisible();
    await expect(chat.getByTestId("advisor-open")).toHaveCount(0);
    await expect(chat.getByRole("button",{name:"Talebimi yayımla",exact:true})).toHaveCount(0);
    await expect(chat.getByRole("navigation",{name:"Talep adımları"})).toContainText("Detaylar");
    await expect(chat.getByRole("button",{name:/^Talebi detaylandır/})).toBeVisible();
    await expect(chat.getByRole("button",{name:/^Kapak fotoğrafı ekle/})).toBeVisible();
    await expect(chat.getByRole("button",{name:"Önizlemeye geç",exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    await chat.getByRole("button",{name:"Normal görünüme dön"}).click();
    await page.getByRole("dialog").getByRole("button",{name:"Normal görünüme dön",exact:true}).click();
    await expect(chat).toHaveCount(0);
    const input=page.locator("textarea:visible").first();
    await input.fill("10.000 adet kraft kutu");
    await expect(page.getByTestId("talep-start-detected")).toContainText(/kraft kutu/i,{timeout:30000});
    await page.evaluate(()=>document.fonts.ready.then(()=>true));
    await page.getByTestId("composer-intro-continue").click();
    const label=page.getByTestId("maira-reading-entity").locator("span[aria-hidden]").filter({hasText:"Miktar"}).first();
    await expect(label).toBeVisible();
    const problems=await label.evaluate(el=>{
      const labels=Array.from(document.querySelectorAll('[data-testid="maira-reading-entity"] > span[aria-hidden]'))
        .filter(x=>x.textContent?.trim()).map(x=>x.getBoundingClientRect());
      const line=el.closest("p")!.getBoundingClientRect();
      if(labels.length<2) return -1;
      return labels.filter((a,i)=>a.left<line.left-1||a.right>line.right+1||labels.some((b,j)=>
        i!==j && Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 &&
        Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1)).length;
    });
    expect(problems).toBe(0);
    await expect(page.getByTestId("composer-questions")).toBeVisible({timeout:30000});
    await expect(page.getByTestId("talep-card-header")).toContainText(/Matbaa|Karton Kutu/i);
    await expect(page.getByTestId("talep-card-change-category")).toHaveCount(0);
    await expect(page.getByTestId("request-media-count")).toContainText(/0\s*\/\s*1/);
    await expect(page.getByTestId("composer-question-prompt").first()).not.toContainText(/marka/i);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    await expect(page.getByRole("button",{name:"Kütüphanede ara · Ücretsiz",exact:true}).first()).toBeAttached();
    await expect(page.getByRole("button",{name:/Maira ile oluştur/})).toHaveCount(0);
    expect(interrupted).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });
}
