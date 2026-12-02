# Bilinen kırıklar

Yeşil olmayan ama bilerek taşınan doğrulama hataları. Kural: bir verifier
kırmızıysa ya düzeltilir ya buraya yazılır — sessizce geçilmez. Her satır
"hangi kontrol / ne bekleniyordu / ne oluyor / ne zamandan beri / sahibi"
sorularını cevaplamak zorundadır, yoksa kayıt geçersizdir.

---

## ÖLÇÜM TABANI — 2026-08-27, `008a4ac` (projection değerinin KAYNAĞI artık kaydediliyor)

Commit: `008a4ac` — *feat(requests): preserve authority in discovery projection*
(parent `50ab671`). Bu bölüm aşağıdaki `7aa6990` tabanını **silmez ve yerine
geçmez**; o taban marka güven eksenini ölçer, bu taban generic projection
otorite eksenini kapatır. İki ayrı yüzeydir ve sayıları birbirinin yerine
kullanılamaz.

```
npx --yes tsx scripts/verify-projection-authority-v1.ts        # yeni
npx --yes tsx scripts/verify-matching-v3-shadow.ts
npx --yes tsx scripts/verify-snapshot-internal-evidence-v1.ts
npx --yes tsx scripts/verify-publish-inference-authority-v1.ts
npx --yes tsx scripts/verify-inference-confirmation-priority-v1.ts
npx --yes tsx scripts/verify-inference-question-authority-v2.ts
npx --yes tsx scripts/verify-readiness-brand-authority-v1.ts
npx --yes tsx scripts/verify-category-coverage-v1.ts
```

### Kapatılan kusur

`discoveryProjection.attributes` ve `constraints` torbaları çıplak değer
taşıyordu. Bir değerin kullanıcının kendi beyanı mı, çağrılabilir bir katalog
otoritesinin doğruladığı bilgi mi, yoksa Talepo'nun kendi tahmini mi olduğu
yayın anında kayboluyordu. Otorite kaynakta VARDI
(`CanonicalFieldState.provenance`) ve kurucu ile projection arasındaki tek
adımda düşüyordu.

Kaybın somut bedeli: Matching V3'ün `attributeHit` hesabı tahmini kullanıcı
beyanıyla aynı ağırlıkta okuyor, panel ve admin yüzeyleri "kullanıcı söyledi"
diye gösterebiliyor, soru katmanı ise değeri zaten cevaplanmış sayabiliyordu.

### Ölçülen evren — 510 kimlik, `senaryo/alan/yüzey`

Kimlik biçimi yüzeyi İÇERİR. Yüzey kimliğin parçasıdır çünkü aynı alan iki
yüzeyde birden yaşayabilir ve ayrışabilir: değer taşımayan `mode:"ANY"` bir
constraint YALNIZ `constraints` yüzeyinde vardır.

| Yüzey | UNKNOWN | INFERRED | VERIFIED | USER_EXPLICIT | Kimlik |
| --- | --- | --- | --- | --- | --- |
| `attributes` | **0** | **56** | **17** | **182** | **255** |
| `constraints` | **0** | **56** | **17** | **182** | **255** |
| **Toplam** | **0** | **112** | **34** | **364** | **510** |

```
SCENARIOS=108
FROZEN_IDENTITIES=510        MEASURED_IDENTITIES=510
IDENTITY_MISSING=0           IDENTITY_UNEXPECTED=0      IDENTITY_DUPLICATE=0
AUTHORITY_MISMATCH=0         CROSS_SURFACE_DISAGREEMENT=0
PAYLOAD_SIGNATURE_DRIFT=0    INTERNAL_EVIDENCE_LEAK=0
```

`56 / 17 / 182` dağılımı `111b412` tabanında ölçülen dağılımın AYNISIDIR;
değişen sayı değil, o değerlerin artık otorite işareti taşımasıdır. Kalan
`INFERRED` alan dağılımı da değişmedi: `needType` 45 · `solutionType` 5 ·
`usageArea` 4 · `condition` 2.

Taban `scripts/fixtures/projection-authority-v1.ts` içinde import içermeyen
bağımsız veri otoritesi olarak donduruldu. Karşılaştırma iki yönlüdür: kaybolan
kimlik de, açıklanamayan yeni kimlik de, otoritesi sessizce değişen kimlik de
kırmızıdır. Toplam sayı tek başına başarı sayılmaz.

### Test-first — kırmızı kanıt üretim düzeltmesinden ÖNCE alındı

Kırmızı test commit'i oluşturulmadı; kırmızı, oturumda kanıt olarak ölçüldü ve
test ile üretim düzeltmesi tek atomik commit oldu.

| Kırmızı kanıt | Düzeltme öncesi | Düzeltme sonrası |
| --- | --- | --- |
| `fieldAuthority` taşıyan projection | **0/108** | 108/108 |
| Otoritesi okunamayan kimlik | **510** | **0** |
| Browse `condition` / `mode:"ANY"` | **UNKNOWN** | **USER_EXPLICIT** |
| TypeScript `projectionAuthorityOf` ihracı | **yok (TS2305)** | var |
| TypeScript `ProjectionAuthoritySurface` ihracı | **yok (TS2305)** | var |

Kapının canlı olduğu üç mutasyonla ayrıca gösterildi; mutasyonlar geçiciydi ve
commit'e girmedi: `INFERRED → VERIFIED` **112** uyuşmazlık, `VERIFIED →
INFERRED` **34**, `USER_EXPLICIT → INFERRED` **364**. Üçünde de
`PAYLOAD_SIGNATURE_DRIFT` **0** kaldı — otorite ekseni değer ekseninden
gerçekten ayrıktır.

### Belgeye geçen sözleşme

1. `RequestDiscoveryProjection.fieldAuthority` **additive ve OPSİYONELDİR**.
2. Mevcut `attributes` / `constraints` değer şekli **DEĞİŞMEZ**.
3. Her GERÇEK yüzey kendi otorite değerini taşır; var olmayan yüzeye otorite
   yazılmaz.
4. Otorite YALNIZ mevcut kanonik merdivenden gelir:
   `UNKNOWN < INFERRED < VERIFIED < USER_EXPLICIT`.
5. Yeni enum, yeni rank tablosu ve yeni "doğrulanmış kaynak" listesi
   **YOKTUR**.
6. Değer taşımayan fakat kullanıcının gezinmeden AÇIKÇA seçtiği `ANY`
   constraint'i **`USER_EXPLICIT`**'tir.
7. Metadata'sı olmayan ya da bozuk legacy kayıt **`UNKNOWN`** okunur; güvenilir
   otorite **uydurulmaz**.
8. `brandCandidate` / `brandEvidence` `internalEvidence` sınırında kalır;
   generic `fieldAuthority` haritasına **geri girmez**.
9. `fieldAuthority` **AÇIKLAYICI provenance metadata'sıdır**; tek başına
   güvenlik ya da izin kanıtı **DEĞİLDİR**.
10. Bu commit Matching V3 skorunu, filtrelemeyi, routing'i ve mevcut projection
    değerlerini **DEĞİŞTİRMEDİ**.
11. Migration ve backfill **YAPILMADI**; JSON şekli additive olduğu için eski
    kayıtlar okunmaya devam eder.
12. **Production deploy YOKTUR**; canlı davranış iddiası yoktur.
13. **Tarayıcı testi YAPILMADI.** Bu bir serialization / tip / doğrulayıcı
    sözleşmesidir; kanıt sınıfı `CODE-VERIFIED`.

### Browse-ANY kararı — neden `UNKNOWN` değil

`classifyAnswerAuthority` yalnız `kind === "VALUE"` alanlara bakar ve tasarımı
gereği ötekilere `UNKNOWN` der; onun cevapladığı soru "bu değer soruyu
kapatabilir mi" sorusudur. Projection'ın sorduğu soru BAŞKADIR: bu kaydı kim
koydu. Kullanıcının gezinmeden seçtiği "Fark etmez" `kind: "ANY"` ve
`provenance: "EXPLICIT_BROWSE"` taşır; bilinçli bir cevaptır ve Talepo'nun
bilgisizliğiyle aynı kovaya düşemez. Bu yüzden değer yokken merdivenin AYNI
modülündeki dar görünüm (`answerAuthorityOfProvenance`) okunur — yeni bir
merdiven değil, aynı sözleşmenin ikinci kapısı.

Bu aynı zamanda serbest metin corpusunda HİÇ görünmeyen gerçek
constraints-only vakadır ve `CROSS_SURFACE_DISAGREEMENT = 0` tabanının neden
yalnız o corpus için geçerli olduğunu gösterir. Doğrulayıcı bu vakayı ayrı bir
kanarya olarak ölçer ve corpus sayısına karıştırmaz.

### Legacy okuma — eksik metadata güvenilir sayılmaz

Okuma tek sınırdan yapılır: `projectionAuthorityOf(projection, key, surface)`.
Tüketiciler kendi varsayılanını, kendi tip kontrolünü ve kendi güvenilirlik
eşiğini kurmaz. `discoveryProjection` bir JSON kolonudur ve içine her şey
yazılmış olabilir; ölçülen dokuz bozuk şekil (tanınmayan otorite adı, küçük
harfli ad, sayı, `null`, harita yerine metin, harita yerine dizi, girdi yerine
metin, girdi yerine dizi, `fieldAuthority` yerine `null`) **throw etmedi** ve
hiçbiri güvenilir sayılmadı; hepsi `UNKNOWN` döndü. Otorite adının geçerliliği
kanonik `authorityRank` tablosuna sorulur; ikinci bir string allowlist
tutulmaz. Eksik metadata hiçbir koşulda `USER_EXPLICIT` ya da `VERIFIED`
sayılamaz. Metadata'sı olmayan eski kayıt parse'tan **byte-birebir** geçer ve
parse idempotent kalır.

### Korunan ölçümler (`008a4ac` — hepsi yeniden koşuldu, kopyalanmadı)

```
projection authority : 510 kimlik · missing 0 · unexpected 0 · duplicate 0
                       mismatch 0 · capraz 0 · drift 0 · sizinti 0
matching golden      : 117 passed · 0 failed
ic kanit (D3c-b)     : 36/36 · sizinti 0
publish-inference    : 85 / 0 / 0 · 23 / 23 / 0
D3b                  : duran 35 · dusen 0
D2                   : 0 / 20 / 49 / 3 / 0 / 4 · kaybolan 0
readiness brand      : present 16 · unknown 0 · inferred 9 · verified 7 ·
                       user_explicit 0 · trusted 7 · missing 0 · unexpected 0
coverage             : 99 pass · 9 known_fail · 0 fail · 0 xpass
talep beyni          : %92   (DEGISMEDI — yalniz 108 senaryoluk corpus)
Pro hatti            : %21   (DEGISMEDI — yalniz olculen bes bilesenli hat)
tsc / scoped eslint  : exit 0 / 0 hata
iki verifier kosusu  : byte-birebir
```

### Bu tabanda AÇIK kalanlar — kapanmış gösterilmez

- **İSTEMCİ KAYNAKLI METADATA İÇİN SUNUCU GÜVEN SINIRI YOKTUR.**
  `fieldAuthority` bugün yalnız açıklayıcıdır ve hiçbir skor, filtre ya da
  yetki kararına girmez; bu yüzden bugün zarar üretmez. Fakat
  `update-request.ts` istemciden gelen projection'ı parse etmeden yazar ve
  `create-request.ts` istemci projection'ını kabul eder. `fieldAuthority`
  skorlamada ya da yönlendirmede kullanılmadan ÖNCE sunucu tarafında yeniden
  türetilmesi veya doğrulanması gerekir; aksi hâlde istemci sahte `VERIFIED` /
  `USER_EXPLICIT` yazabilir. Bu bir ön koşuldur, öneri değildir.
- **9 brand evidence provenance tutarsızlığı AÇIK** (`tech-02` · `tech-03` ·
  `tech-10` · `print-07` · `appl-04` · `appl-06` · `appl-07` · `mach-03` ·
  `mach-07`) — kanıt DEĞERİ `VERIFIED_CATALOG` / `USER_ASSERTED` anlamı
  taşırken kaydın `source`'u `DETERMINISTIC_INFERENCE`. Ayrı eksendir, bu turda
  ele alınmadı ve bu 9 kayıt güvenilir ilan edilmedi.
- **Düzenleme/güncelleme yolu sunucuda doğrulanmıyor ve yenilenmiyor** —
  `update-request.ts` istemci projection'ını parse etmeden persist eder;
  snapshot yenilenmez.
- **Forma elle yazılan `dynamicValues` projection'a girmiyor** —
  `EditRequestForm` projection'ı `createTextOnlyState(metin)` ile yeniden kurar,
  bu yüzden kullanıcının forma elle yazdığı değer projection'da hiç temsil
  edilmez ve orada `USER_EXPLICIT` olarak işaretlenemez.
- **`clone-request-as-draft` ham JSON'u parse etmeden kopyalar** — legacy şekil
  kopyalarda yaşamaya devam eder; okuma `UNKNOWN` olduğu için güvenlidir.
- **Legacy constraint metadata'sı taşınmıyor** — iç kanıt ayrımında `mode` /
  `strength` / `include` / `preferred` düşer; bilinçli indirgemedir.
- **`NOT_MEASURED` payda politikası** — `REQUEST_BRAIN` ile Pro metriğinin
  yaklaşımı farklıdır; ayrı bir ölçüm-politikası kararıdır ve bu turda
  değiştirilmedi.
- **Matching V3 `SHADOW`'dur** ve canlı fanout'a bağlı değildir; tedarikçi
  yetkinliği ve canlı bildirim teslimatı **ölçülmemiştir**.
- **Bağımsız inceleme kapısı koşulamadı** — `ecc:typescript-reviewer` ve
  `ecc:security-reviewer` bu worktree'de kayıtlı ajan türleri değildir. Yerine
  başka bir ajan ECC diye adlandırılmadı; yapılan kendi gözden geçirmesidir ve
  bağımsız ECC incelemesi olarak anlatılamaz.
- **Production deploy yoktur.**

---

## ÖLÇÜM TABANI — 2026-08-27, `83f3b3e` + `aa2f2e1` (projection otoritesi artık SUNUCUDA yeniden türetiliyor)

Bu taban `008a4ac`'nin bıraktığı ÖN KOŞULU kapatır. `008a4ac` bir değerin
kaynağını projection'a YAZDI; kaynağın kim tarafından yazıldığını
doğrulamadı. Aynı belgede açıkça yazılıydı: *"skorlamada veya yönlendirmede
kullanılmadan ÖNCE sunucu tarafında yeniden türetilmesi ya da doğrulanması
gerekir"*. İki commit bunu kapatır.

### Kapatılan kusur

Salt-okunur saldırı probu (2026-08-27, `db1f91a` üzerinde, DB yazımı yok)
istemciden gelen `discoveryProjection.fieldAuthority` haritasının create,
update ve clone sınırlarından **değişmeden** geçtiğini ölçtü:

| Saldırı | `db1f91a` davranışı |
| --- | --- |
| Metinde hiç geçmeyen `condition` için `VERIFIED` gönder | `VERIFIED` aynen kaydedildi |
| Çıkarımdan gelen değere `USER_EXPLICIT` damgası vur | `USER_EXPLICIT` aynen kaydedildi |
| Projection'da hiçbir yüzeyi olmayan uydurma alan anahtarı ekle | Haritada kaldı, okuma sınırından okundu |
| Değeri değiştir, eski otorite metadata'sını bırak | Öksüz otorite `USER_EXPLICIT` okundu |
| `constructor` / `prototype` anahtarı yaz | İstemcinin yazdığı seviye döndü |
| İç kanıt (`brandCandidate`/`brandEvidence`) için otorite yaz | Değer generic torbadan ayrıldı ama **otorite haritasında kaldı** |

Bozuk şekiller (dizi, metin, sayı, tanınmayan seviye, küçük harf) ve
metadata'sız legacy kayıt zaten `UNKNOWN` okunuyordu; kusur iyi biçimli
YALANA karşıydı.

### Test-first — kırmızı kanıt üretim düzeltmesinden ÖNCE alındı

Kırmızı test commit'i oluşturulmadı. Kırmızı, üretim davranışı geçici olarak
düzeltme öncesine çevrilerek oturumda ölçüldü:

| Dilim | Kırmızı ölçüm |
| --- | --- |
| `83f3b3e` | **63 ihlal · 47 otorite uyuşmazlığı** · `EDIT_END_TO_END_DRIFT=1` |
| `aa2f2e1` | **7 ihlal** · `S22/brand/constraints` kimliği tamamen KAYBOLDU · `S20/brand/constraints` `USER_EXPLICIT` yerine `UNKNOWN` |

### Ölçülen evren — 78 → 123 kimlik (KAPSAM genişledi, otorite DEĞİŞMEDİ)

`83f3b3e` tabanı **78 kimlik** taşıyordu. `aa2f2e1` structured cevap modu
sözleşmesini eklerken **5 yeni senaryo × 9 kimlik = 45** kimlik ekledi
(`S20`, `S21`, `S22`, `S27a`, `S27b`). 78 + 45 = **123**.

> **Bu artış bir regresyon ya da otorite değişimi DEĞİLDİR.** Hiçbir mevcut
> kimliğin seviyesi değişmedi; ölçüm kapsamı büyüdü. 78 sayısı `83f3b3e`'nin
> tarihsel tabanı olarak burada korunuyor ki iki sayı arasındaki fark yarın
> gerileme sanılmasın.

| Taban | Kimlik | UNKNOWN | INFERRED | VERIFIED | USER_EXPLICIT |
| --- | --- | --- | --- | --- | --- |
| `83f3b3e` (tarihsel) | 78 | 7 | 8 | 18 | 45 |
| `aa2f2e1` (bugün geçerli) | **123** | **9** | **28** | **18** | **68** |

`aa2f2e1`: missing 0 · unexpected 0 · mismatch 0 · edit kanalı drift 0 ·
edit uçtan uca drift 0 · exit 0, iki deterministik koşuda aynı.
Kontrol: `scripts/verify-projection-server-authority-v1.ts`.

### Belgeye geçen sözleşme

1. **Yeni create ve update yazımlarında istemcinin `fieldAuthority` etiketi
   güvenilmezdir ve TAMAMEN yok sayılır.** Hiçbir seviye doğrudan kabul
   edilmez, hiçbir seviye istemci etiketine bakılarak korunmaz.
2. Sunucu otoriteyi SIFIRDAN, yalnız kendi sahip olduğu iki girdiden yeniden
   türetir: kalıcılaştırdığı `rawInput` üzerinde YENİDEN koşturulan üretim
   anlama beyni, ve `RequestFieldValue` olarak sakladığı süzülmüş structured
   cevap kanalı (`fields[]`).
3. **`VERIFIED` yalnız sunucunun katalog / kanonik çözümünden gelir.** Cevap
   kanalıyla ezilmez: metinden `VERIFIED` türeyen bir değer (C200 →
   Mercedes-Benz) yalnız `fields[]` listesinde göründüğü için kullanıcı
   beyanına dönüşmez.
4. **`INFERRED` yalnız sunucunun kendi çıkarımından gelir.**
5. **`USER_EXPLICIT` yalnız açık metinden ya da geçerli structured kullanıcı
   cevabından gelir.**
6. **Türetilemeyen değer `UNKNOWN`'a düşer; istek ENGELLENMEZ.** Sahte etiket
   yayını durdurmaz, yalnız güvenilirliğini kaybeder — bu bir kullanıcı hatası
   değil istemci artefaktı olabilir ve talebin kaybolması yanlış etiketten
   pahalıdır.
7. **Düzenleme ekranının `fields[]` listesi artık kanonik yayın süzgecinden
   geçer** (`buildPublishFieldValues`). Kullanıcının dokunmadığı çıkarım
   kullanıcı cevabına yükselmez. Bu süzgeç `/talep` yayın yolunun kullandığı
   süzgecin AYNISIDIR; ikinci bir süzgeç yazılmadı.
8. **Clone kaynak kaydın otorite etiketine güvenmez;** otoriteyi kaynağın
   kendi `rawInput`'undan yeniden türetir ve cevap kanalı BİLİNÇLİ olarak
   verilmez — klonlama kendi başına yeni bir kullanıcı beyanı üretmez.
9. **`RequestFieldInput.mode` additive ve opsiyoneldir**; kanonik
   `FieldValueKind`tir, yeni enum değildir. `mode` yoksa legacy `VALUE`
   davranışı birebir korunur; tanınmayan `mode` cevap kanalına hiç girmez.
10. **Gerçek `ANY` seçimi `constraints` yüzeyinde `USER_EXPLICIT`tir.** Karar
    yerelleştirilmiş `"Fark etmez"` etiketine değil kanonik `mode`a bakar;
    değer taşımayan cevap `attributes` yüzeyini ASLA onaylayamaz.
11. **`rawInput`'a sentetik cevap yazılmaz.** Cevaplar yalnız kanonik duruma
    uygulanır (`applyPublishAnswersToState`, üretimin kendi `syncFromBrowse`
    yolundan); metne hiçbir ifade eklenmez.
12. **Mevcut `attributes` / `constraints` değer payload'ları değişmedi;**
    Matching, filtreleme, routing ve skor davranışı değişmedi.
13. **İç kanıt anahtarları generic otorite haritasına giremez** — yazma
    sınırında elenir, okuma sınırında (`projectionAuthorityOf`) her koşulda
    `UNKNOWN` döner. Aynı eleme `__proto__` / `constructor` / `prototype` için
    de geçerlidir.
14. **Bu kapanış YALNIZ yeni server-write yolları içindir.** Eski veritabanı
    kayıtlarına **backfill YAPILMADI**.
15. **Production deploy ya da canlı başarı iddiası YOKTUR.**

### `ANY` nerede kayboluyordu — ölçülen kök neden

`UnderstoodFactsBoard` → `onDontCareFact` → `applyQuickOption(key, …, isAny)`
kanonik durumda `kind:"ANY", value:null, provenance:"EXPLICIT_BROWSE"` üretir
ve `useHybridRequestComposer` `rawInput`'u BİLEREK korur ("Free-text rawInput
must stay the user's original wording"). Cevap kanalı `fields[]` yalnız
`{ key, value: string }` taşıdığı için sunucuya YALNIZ yerelleştirilmiş
`"Fark etmez"` etiketi ulaşıyordu; kanonik mod ulaşmıyordu. Sunucu sınırında
constraint iddiası `ANY|`, cevabın aradığı imza `VALUE|Fark etmez` olduğu için
hiçbir zaman eşleşemiyor ve gerçek kullanıcı tercihi `UNKNOWN`'a düşüyordu.

Düzenleme yolunda kayıp daha derindi: `EditRequestForm` projection'ı yalnız
`createTextOnlyState(metin)` ile kuruyordu, bu yüzden **ANY constraint'in
KENDİSİ** de kaydedildiği anda projection'dan düşüyordu. Bu kusur `83f3b3e`
öncesinden beri vardı ve `aa2f2e1` ile kapandı.

### Korunan ölçümler (`aa2f2e1` — hepsi yeniden koşuldu, kopyalanmadı)

| Ölçüm | Sonuç |
| --- | --- |
| Projection authority (`verify-projection-authority-v1`) | 510/510 · `attributes` ve `constraints` `UNKNOWN 0 · INFERRED 56 · VERIFIED 17 · USER_EXPLICIT 182` · payload drift 0 · iç kanıt sızması 0 · exit 0 |
| Matching golden (`verify-matching-v3-shadow`) | 117 passed, 0 failed |
| İç kanıt (`verify-snapshot-internal-evidence-v1`) | 36/36 · exit 0 |
| Publish inference (`verify-publish-inference-authority-v1`) | 85/0/0 + 23/23/0 · `USER_EXPLICIT_DROPPED 0` · `VERIFIED_DROPPED 0` · exit 0 |
| D3b (`verify-inference-confirmation-priority-v1`) | 35 / yanlış tekrar 0 · exit 0 |
| **D2 kabul testi** (`verify-inference-question-authority-v2`) | `0 / 20 / 49 / 3 / 0 / 4` · kaybolan 0 · **exit 0** |
| **D1 taban ölçümü** (`verify-question-suppression-authority-v1`) | `not_measured = 8` · **exit 3 — PASS DEĞİLDİR** |
| Kapsam (`verify-category-coverage-v1`) | 99 / 9 / 0 · talep beyni ≈%92 |
| Ölçüm otoritesi (`verify-readiness-brand-authority-v1`) | present 16 / trusted 7 · Pro ≈%21 |
| TypeScript | `tsc --noEmit -p tsconfig.json` **exit 0**; yeni ve değişen dört script **exit 0** |
| Lint | Değişen dosyalarda **0 hata** |

> **D1 ve D2 AYNI ŞEY DEĞİLDİR — isim düzeltmesi.** `0/20/49/3/0/4` sayaçları
> **D2 kabul testine** (`verify-inference-question-authority-v2`,
> `not_measured 4`, exit 0) aittir. `not_measured = 8` ve `exit 3` ise **D1
> taban ölçümüne** (`verify-question-suppression-authority-v1`) aittir. İki
> doğrulayıcı farklı eksen ve farklı payda ölçer; D1'in `exit 3`'ü yeşil ya da
> PASS diye okunamaz. Bu belgedeki tarihsel satırlar bu ayrımı zaten doğru
> yapıyordu ve DEĞİŞTİRİLMEDİ; yanlış atıf yalnız 2026-08-27 oturum raporunda
> geçmişti ve burada **DÜZELTİLDİ / YERİNE GEÇTİ**.

### Bu tabanda AÇIK kalanlar — kapanmış gösterilmez

- **`UNKNOWN` bugün iki ayrı anlamı ayıramıyor.** Kanonik modelde
  `kind:"UNKNOWN"` cevaplanmamış HER alanın varsayılanıdır — 108 senaryoluk
  kapsam tabanında **988 alan** `UNKNOWN`. Bu yüzden "kullanıcı bilmiyorum
  dedi" ile "hiç sorulmadı" aynı kovadadır ve **explicit `UNKNOWN` authority
  KAPATILMADI**. Damgalamak, ölçülmemişi ölçülmüş göstermek olurdu.
- **`NOT_APPLICABLE` için projection yüzeyi YOK.**
  `buildDiscoveryProjectionFromState` yalnız `ANY` ve değer taşıyan `VALUE`
  için constraint yazar; sözleşme bu modu taşısa da damgalanabileceği bir
  yüzey yoktur, **authority üretilemiyor**. Doğrulayıcı bu sınırı `M6`
  kanaryasıyla kilitler: yüzey davranışı değişirse taban ve payload drift
  yeniden gözden geçirilmelidir.
- **`applyBrowseSelectionToState` içindeki `__NOT_APPLICABLE__` sentineli
  `kind:"VALUE"`ya dönüşüyor** (ölçüldü). `isAny` kontrolü var,
  `isNotApplicableSentinel` kontrolü yok. AYRI bir kusurdur ve bu dilimde
  çözülmedi.
- **`"Fark etmez"` etiketi `RequestFieldValue` içinde display değeri gibi
  persist edilmeye devam ediyor;** kanonik `mode` ayrı taşınır. Kalıcılaştırma
  davranışı bu dilimde bilinçli olarak değiştirilmedi.
- **Legacy kayıtlar backfill'siz.** Güven sınırından ÖNCE yazılmış iyi biçimli
  sahte otorite metadata'sı veritabanında kalabilir. Okuma sınırı yalnız iç
  kanıt ve nesne modeli anahtarlarını `UNKNOWN`'a çevirir; eski sahte
  `VERIFIED` etiketleri yerinde durur.
- **Şu an üretimde `fieldAuthority` tüketicisi YOK;** Matching V3 `SHADOW`.
  `projectionAuthorityOf`'un tek çağıranı doğrulayıcılardır.
- **D1 `exit 3` / `not_measured = 8` AÇIK.**
- **Bağımsız inceleme kapısı koşulamadı** — `ecc:typescript-reviewer` ve
  `ecc:security-reviewer` bu worktree'de kayıtlı ajan türleri değildir. Yerine
  başka bir ajan ECC diye adlandırılmadı.
- **Snapshot yenilemesi ve önceki tabanların diğer açıkları çözülmüş
  GÖSTERİLMEZ:** `provenance_mismatch = 69` etiket ekseni, 9 brand evidence
  provenance tutarsızlığı, `NOT_MEASURED` payda politikası — hepsi AÇIK.
- **Production deploy yoktur.**

---

## ÖLÇÜM TABANI — 2026-08-27, `7aa6990` (güvenilir marka kanonik otorite merdiveninden ölçülüyor)

Commit: `7aa6990` — *test(eval): measure trusted brand through typed evidence*
(parent `8c16147`). **Yalnız ölçüm otoritesi düzeltmesidir**: ürün kodu, 108
senaryoluk fixture, senaryo beklentileri ve readiness formülü DEĞİŞMEDİ. Bu
bölüm aşağıdaki `111b412` tabanını silmez; o tabanın **tek bir satırının**
(`Pro hattı %22`) yerine geçer ve marka güven eksenindeki bütün önceki
yüzdeleri yürürlükten kaldırır.

```
npx --yes tsx scripts/verify-readiness-brand-authority-v1.ts   # marka otoritesi (yeni)
npx --yes tsx scripts/verify-category-coverage-v1.ts           # kapsam + readiness
```

### İKİ AYRI KAVRAM — bir daha tek sayıya sıkıştırılamaz

| Kavram | Sayaç | Ne demek |
| --- | --- | --- |
| **Marka kanıtı MEVCUT** | `BRAND_EVIDENCE_PRESENT = 16/108` | Talepo'nun marka muhasebesinde bir kanıt KAYDI var. Tek başına güven anlamına **GELMEZ**. |
| **Marka yönlendirmede GÜVENİLİR** | `BRAND_ROUTABLE_TRUSTED = 7/108` | Routing envelope'a marka çıkıyor **VE** kanıt kanonik otorite merdiveninde en az `VERIFIED`. Pro formülüne **YALNIZ bu** girer. |

Güven kararı `request-understanding/provenance.ts` içindeki tek kanonik
merdivenden okunur (`Authority` / `AUTHORITY_RANK` / `isAtLeastAuthority`;
`UNKNOWN < INFERRED < VERIFIED < USER_EXPLICIT`). Eşik
`isAtLeastAuthority(·, "VERIFIED")`. İkinci bir rank tablosu, ikinci bir
"doğrulanmış kaynak" listesi ve ikinci bir provenance enumu **kurulmadı**.

- **`INFERRED` kayıtlar trusted SAYILMAZ.** Talepo'nun kendi çıkarımı,
  kullanıcıya doğrulatılmadığı sürece firmalara yönlendirme sinyali değildir.
- **Provenance'ı olmayan eski (legacy) kayıtlar da trusted SAYILMAZ.** D3c-b
  öncesi yazılmış snapshot'larda değer `attributes.brandEvidence` içindedir ve
  otorite bilgisi HİÇ yoktur; uydurulamaz. Kanonik legacy normalizer
  (`normalizeSnapshotInternalEvidence`) değeri tipli kanala taşır, otoritesi
  `UNKNOWN` kalır ve `UNKNOWN` güvenilir değildir.

### Ölçülen marka kanıtı evreni — 16 kimlik

```
BRAND_PRESENT               = 15/108   (envelope'a marka çıkan senaryo)
BRAND_EVIDENCE_PRESENT      = 16/108   (kanıt kaydı bulunan senaryo)
BRAND_EVIDENCE_UNKNOWN      = 0
BRAND_EVIDENCE_INFERRED     = 9
BRAND_EVIDENCE_VERIFIED     = 7
BRAND_EVIDENCE_USER_EXPLICIT= 0
BRAND_ROUTABLE_TRUSTED      = 7/108
```

Kovalar `BRAND_EVIDENCE_PRESENT`'i tam olarak böler (0 + 9 + 7 + 0 = 16).

**Trusted kimlikler (çift yönlü donduruldu, `missing = 0` · `unexpected = 0`):**
`auto-01` · `auto-02` · `auto-03` · `auto-04` · `auto-07` · `auto-08` ·
`auto-10`. Yedisi de katalog zenginleştirmesinden geçer ve kayıt
`source: FUTURE_KNOWLEDGE` taşır; merdivende `VERIFIED` seviyesindedir.

**16 ≠ 15 ≠ 7 farkı kasıtlıdır.** `mach-07` kanıt taşır ama envelope'a marka
çıkmaz (16 → 15); kalan 15 markanın 9'unun kanıtı `INFERRED` olduğu için
yönlendirmede güvenilir sayılmaz (15 → 7).

### ÜÇ AYRI ÖLÇÜM — birbirinin yerine geçmez

| Ölçüm | Commit | Güvenilir marka | Pro | Durum |
| --- | --- | --- | --- | --- |
| Tarihsel | `eb317dc` | 15/108 (anahtar **varlığı** trusted sanıldı) | ≈**%22** | **YERİNE GEÇTİ / SUPERSEDED** — geçerli readiness otoritesi DEĞİLDİR |
| Bayat | `111b412` → `8c16147` | 0/108 (doğrulayıcı eski generic `attributes` yoluna baktı) | ≈**%19** | **BAYAT ÖLÇÜM / YERİNE GEÇTİ** — ürün gerilemesi DEĞİLDİ |
| Güncel | `7aa6990` | 7/108 (kanonik merdiven) | ≈**%21** | **GEÇERLİ** |

- **≈%22 neden görülüyordu.** Ölçüm, `snapshot.attributes.brandEvidence`
  anahtarının VARLIĞINI güven sayıyordu. Kural `3f66adb` tabanında yazılmıştı:
  "routing envelope'a ulaşan HER marka denetlenebilir kanıt etiketi taşıyor".
  Bu kural Talepo'nun kendi çıkarımını da trusted yapıyordu; sayı sahte olarak
  yüksekti. **Ölçümün kendisi tarihsel kayıt olarak korunur, silinmez.**
- **≈%19 neden görüldü.** `111b412` (D3c-b) iç kanıtı tipli `internalEvidence`
  kanalına taşıdı. Doğrulayıcı hâlâ generic `attributes` yolunu okuduğu için
  kanıtı hiç göremedi ve sayaç 0'a düştü. **Bu bir ürün gerilemesi değildi**;
  kör bir ölçüm aracıydı. Bu tabanda gerçek kodla yeniden koşularak ölçüldü:
  eski yolun gördüğü kanıt `0/108`, tipli kanalınki `16/108`.
- **≈%21 neden geçerli.** Okuma önce tipli `internalEvidence.brandEvidence`
  kanalından yapılır, eski kayıtlar için kanonik legacy normalizer aynı kanala
  taşır, güven kararı merdivenden okunur.

**Tarihsel `%22`, bayat `%19` ve güncel `%21` üç ayrı ölçümdür ve birbirinin
yerine geçmez.** `%22` ve `%19` bu turda kopyalanmadı — ikisi de gerçek kodla
yeniden koşularak ölçüldü.

### Güncel readiness — ham formül ve yuvarlama

```
REQUEST_BRAIN_MEASURED_READINESS ≈ 92
  formül: 100 × PASS / ölçülen senaryo = 100 × 99 / 108

PRO_END_TO_END_MEASURED_READINESS ≈ 21
  bileşenler: envelope kategori erişimi 104/108 · GÜVENİLİR marka 7/108 ·
              ürün türü erişimi 0/108 · matching resolvedEntities okuması 0 ·
              tedarikçi yeteneği 0 (CAPABILITY_NOT_MEASURED)
  ham formül: 100 × ((104/108) + (7/108) + (0/108) + 0 + 0) / 5
  ham değer : 20.555555555555554
  yuvarlanmış: 21
```

**`%21` BÜTÜN TALEPO'NUN HAZIRLIK YÜZDESİ DEĞİLDİR.** Yalnız mevcut BEŞ
bileşenli, **ölçülen** Pro hattı metriğidir. Düşük olması marka düzeltmesinin
başarısızlığı değildir; product routing, matching entegrasyonu, tedarikçi
yeteneği ve canlı bildirim bileşenleri hâlâ ölçülmemiş/0 durumdadır. Aynı
biçimde `%92` de yalnız 108 senaryoluk talep-beyni corpus'unun ölçümüdür.

### Bu tabanda AÇIK kalanlar — kapanmış gösterilmez

- **9 kayıtta kanıt DEĞERİ ile kaydın OTORİTESİ çelişiyor (KNOWN-OPEN).**
  `tech-02` · `tech-03` · `tech-10` · `print-07` · `appl-04` · `appl-06` ·
  `appl-07` · `mach-03` · `mach-07` kayıtlarında değer `VERIFIED_CATALOG` ya da
  `USER_ASSERTED` anlamı taşırken kaydın kendi `provenance` / `source` bilgisi
  `INFERRED` / `DETERMINISTIC_INFERENCE` olarak yazılmıştır
  (`understand-request.ts`). Mevcut kanonik merdivende bu kayıtlar `INFERRED`
  seviyesindedir, bu yüzden **trusted sayılmadılar**. Ölçüm değer dizesinden
  ikinci bir güven kaynağı türetmez. **Bu turda ürün kodu düzeltilmedi ve bu 9
  kayıt güvenilir ilan edilmedi.** Doğrulayıcı sayıyı dondurur ve yayınlar
  (`KNOWN_OPEN_value_claims_more_than_record = 9`).
- **`REQUEST_BRAIN` ile Pro metriğinin `NOT_MEASURED` payda yaklaşımı
  FARKLIDIR.** `REQUEST_BRAIN` paydadan `SCENARIO_NOT_MEASURED` düşer; Pro
  metriği ölçülemeyen bileşeni paydada tutup 0 katkı verir. Bu ayrı bir
  **ölçüm-politikası kararıdır** ve bu turda değiştirilmedi.
- **Product routing `0/108`** — envelope'a ürün türü çıkmıyor.
- **Matching `resolvedEntities` okuması `0`**, tedarikçi yetkinliği `0`
  (`CAPABILITY_NOT_MEASURED`); **canlı bildirim teslimatı ölçülmemiştir.**
- **Matching V3 hâlâ `SHADOW`** ve canlı fanout'a bağlı değildir.
- **Production deploy yoktur**; `PRODUCTION-DEPLOYED` iddiası bu tabanda da
  YOKTUR.

### Korunan ölçümler (`7aa6990`)

```
readiness brand   : present 16 · unknown 0 · inferred 9 · verified 7 · user_explicit 0 · trusted 7
coverage          : 99 pass · 9 known_fail · 0 fail
publish-inference : 85 / 0 / 0 · 23 / 23 / 0
iç kanıt (D3c-b)  : 36 / 36
matching golden   : 117 passed · 0 failed
talep beyni       : %92   (yalnız 108 senaryoluk corpus)
Pro hattı         : %21   (yalnız ölçülen beş bileşenli hat)
```

Kapılar: iki deterministik coverage koşusu **byte-birebir aynı**; trusted
kimlik kümesi fixture ile **çift yönlü** (`missing = 0`, `unexpected = 0`);
gerçek snapshot üzerinde `INFERRED → VERIFIED` mutasyonu sayacı 7 → 8 çıkardı
ve geri alınca 7'ye döndü; `VERIFIED → INFERRED` mutasyonu 6'ya düşürdü;
provenance'sız legacy `VERIFIED_CATALOG` değeri `UNKNOWN` okundu ve trusted
sayılmadı; `tsc` çıkışı 0; kapsamlı lint 0 hata.

Kanıt sınıfı **`CODE-VERIFIED`**: ölçüm gerçek üretim kurucularıyla yapıldı.
Bu dilim için **tarayıcı ölçümü YAPILMADI**, yeni `BROWSER-MEASURED` iddiası
yoktur. **`PRODUCTION-DEPLOYED` DEĞİLDİR.** Bu dilimin kazanımı yüzdeye değil
şu cümleye kaydedilir: **"markayı gördük" ile "bu markaya güvenip firmaları
yönlendirebiliriz" artık iki ayrı sayıdır.**

---

## ÖLÇÜM TABANI — 2026-08-27, `111b412` (iç kanıt kullanıcı attribute'undan ayrıldı)

Commit: `111b412` — *fix(requests): separate internal evidence from user
attributes* (parent `77648d2`). Bu bölüm aşağıdaki `83be90b` tabanını **silmez
ve yerine geçmez**; o tabanın yalnız **iki cümlesinin** yerine geçer (aşağıda
adlarıyla listeleniyor) ve İKİ yüzeyi ilk kez ölçer: **snapshot/projection iç
kanıt ad alanı** ve **eski kayıtların okuma sınırı**.

Ara commit `77648d2` — *test(requests): freeze publish inference authority
baseline* — yalnız doğrulayıcı ve fixture içerir; üretim davranışı
değiştirmez. D3c-a'nın 85/23 ölçüm evrenini dondurulmuş, iki yönlü bir veri
otoritesine bağlar (kaybolan kimlik de açıklanamayan yeni kimlik de kırmızı).

```
npx --yes tsx scripts/verify-snapshot-internal-evidence-v1.ts   # D3c-b — iç kanıt ayrımı
```

### Ölçülen iç kanıt evreni — 36 kimlik

`brandCandidate` ve `brandEvidence`, Talepo'nun kendi marka tahmin
muhasebesidir; kullanıcı beyanı değildir. 108 senaryoluk tabanda ölçülen
kimlik sayısı **36**'dır ve sınıflar kanonik merdivenden okunur
(`classifyAnswerAuthority`, ikinci merdiven kurulmaz):

| Sınıf | Kimlik |
| --- | --- |
| `INFERRED` `brandCandidate` | **20** |
| `INFERRED` `brandEvidence` | **9** |
| `VERIFIED` `brandEvidence` (katalog doğrulaması, kaynak `FUTURE_KNOWLEDGE`) | **7** |
| **Toplam ölçülen iç kanıt** | **36** |

**`home-06/brandCandidate` — iki ölçüm yüzeyi karıştırılmaz.** `NOT_MEASURED`
bir kimliğin değil, **(kimlik × ölçüm yüzeyi)** çiftinin statüsüdür:

| Yüzey | Statü |
| --- | --- |
| D1 kategori/soru ölçümü (`verify-question-suppression-authority-v1`) | `category_unresolved` → **`NOT_MEASURED`** — DEĞİŞMEDİ |
| D3c-b serileştirme ölçümü (`verify-snapshot-internal-evidence-v1`) | iki ardışık koşuda **deterministik olarak ÖLÇÜLDÜ** (değer `Kürek`, `INFERRED`, güven 0.3) |

İki cümle aynı anda doğrudur. Tarihsel D1 fixture'ı, D1 kaydı ve D1'in
`not_measured = 4` sayısı **değiştirilmedi**. Kimlik ayrıca **sahte marka adayı
kanaryası** olarak adlandırıldı: "Kürek" bir ürün kelimesidir, marka değildir;
anlama katmanı bunu bir gün düzelttiğinde D3c-b tabanı kırmızıya döner ve fark
karar gerekçesiyle düşülür.

> **`83be90b` tabanının YERİNE GEÇEN iki cümlesi:** (1) "Ölçülmüş iç kanıt
> kimliği **28**'dir (19 `brandCandidate` + 9 `brandEvidence`)" → bugünkü
> serileştirme yüzeyi ölçümü **36**'dır (20 + 9 + 7); (2) "`home-06`
> … ölçülmüş 20. brandCandidate sayılmaz" → bu cümle **yalnız D1 yüzeyi için**
> geçerlidir; serileştirme yüzeyinde kimlik ölçülür. Eski satırlar tarihli
> kanıt olarak silinmeden duruyor.

### Yeni yazımlarda generic sızıntı — kimlik bazında kapandı

| Ölçüm (108 senaryo) | `111b412` öncesi | `111b412` |
| --- | --- | --- |
| `snapshot.attributes` içinde kullanıcı attribute'u gibi duran | **36** | **0** |
| `projection.attributes` içinde | **36** | **0** |
| `projection.constraints` içinde | **36** | **0** |
| Routing envelope generic `attributes` torbasında | **36** | **0** |
| `payload.fields` yayın torbasında | 0 | **0** |
| Soru adayı olarak render edilen | 0 | **0** |
| Tipli `internalEvidence` kanalında korunan | 0 | **36 / 36** |
| `provenance` / `source` / `confidence` kaybı | — | **0** |

Yeni tipli kanal `internalEvidence`'dır: additive, opsiyonel ve mevcut kanonik
`UnderstandingProvenance` / `UnderstandingSource` tiplerinden okur — **yeni bir
otorite merdiveni ya da paralel provenance enum'u kurulmadı**. Anahtar listesi
tek otoritedir (`INTERNAL_EVIDENCE_ATTRIBUTE_KEYS`).

### Eski kayıtların okuma sınırı — ilk kez ölçüldü

D3c-b öncesi yazılmış kayıtlar iç kanıtı `attributes` içinde taşır ve bu şekil
**veritabanında olduğu gibi kalır**: migration yoktur, backfill yapılmadı, yeni
Prisma kolonu açılmadı (`discoveryProjection` ve snapshot JSON kolonlarıdır).
Güvenli yorumlama tek kanonik normalizer'da, okuma sınırında yapılır
(`parseUnderstandingSnapshot` / `parseDiscoveryProjection`) — bu sınırdan
projeksiyonu okuyan bütün yollar geçer (workspace facts alanı,
`evaluateDiscoveryFilter`, fırsat akışı, kişisel/alarm eşleşmesi, routing
envelope).

| Legacy kapısı | `111b412` |
| --- | --- |
| Parser eski şekli kabul ediyor | **1** (kabul) |
| Tipli kanala ayrılan anahtar | **2 / 2** |
| Generic kullanıcı torbasında kalan | **0** |
| Filtre / `mustIncludes` eşleşmesi üreten | **0** |
| Kişisel takip eşleşmesi üreten | **0** |
| Okuma sınırında girdi mutasyonu | **0** |
| Gerçek kullanıcı attribute'u (`color`) düşmesi | **0** |

### Commit içinde kapatılan sessiz kayıp — çıplak projection yolu

Snapshot **her zaman eklenmiyor**: sunucu yeniden kurulumu
(`create-request.ts`, istemci geçerli projection göndermediğinde) ve
`talep/page.tsx`in `hybrid.state == null` dalı **çıplak** projection persist
eder. İlk uygulamada iç kanıt bu iki yolda hiçbir kalıcı kanala yazılmıyordu —
yani "taşı, silme" sözleşmesi orada **sessiz silmeye** dönüşüyordu.

| Ölçüm | Düzeltme öncesi | `111b412` |
| --- | --- | --- |
| Çıplak projection yolunda kayıp kimlik | **36 / 36** | **0** |
| Çıplak yoldan kurulan envelope'ta kayıp | **36 / 36** | **0** |
| Persist edilen dokümanda tekil kopya dışı durum (0 = kayıp, 2 = çift) | — | **0** |

Bu bulgu commit'e **girmedi**: iki salt-okunur inceleme (geriye uyumluluk ·
sessiz veri kaybı/çift kanıt) sırasında yakalandı, kırmızı kapıyla ölçüldü ve
aynı commit içinde kapatıldı. İncelemelerin diğer üç bulgusu da kapatıldı:
okuma normalizer'ı güvenilmez istemci JSON'unda non-string değerle artık
fırlatmaz, koruma koşulu varlık yerine **değer** üzerinden okunur (boş tipli
girdi gerçek değeri düşüremez) ve legacy taşıma trim disiplinini paylaşır.

> **Bunlar ECC aracı değildir.** Gerçek `ecc:database-reviewer` ve
> `ecc:silent-failure-hunter` araçları bu oturumda mevcut değildi; yapılan
> inceleme salt-okunur ikame incelemedir ve ECC diye adlandırılmaz.

### Matching V3 gölge skor etkisi — önce/sonra ölçüldü

Aynı corpus üzerinde **3.888** talep × tedarikçi çifti (108 senaryo × 36
sentetik tedarikçi) önce ve sonra ölçüldü:

| Ölçüm | Sonuç |
| --- | --- |
| Değişen çift | **11** |
| Etkilenen talep | **3** (`auto-05`, `auto-11`, `svc-06`) |
| Değişimin nedeni | **tamamı** yalnız `attributeHit` kaybı — tam **−8** puan |
| Beklenmedik / ilgisiz skor değişimi | **0** |
| Tier değişimi | `auto-05` / `sup-auto-clio`: **NEAR → REVIEW** · `svc-06` / `sup-services-logo`: **NEAR → REVIEW** |
| Golden corpus | **117 / 0** — hiçbir beklenti değiştirilmedi |

Kaybolan puanın kaynağı: `attributeHit` generic `envelope.attributes`
torbasından beslenir ve oraya yazılan tahminler alakasız kelime eşleşmesi
üretiyordu — `auto-11`'in "Araba" tahmini **dokuz bebek arabası tedarikçisiyle**
puan üretiyordu (hepsi zaten `NO_MATCH`), `auto-05` "Araç", `svc-06`
"Uzaktan". İç kanıt kaybolmadı: envelope'un tipli kanalında 36/36 duruyor.
**Matching V3 hâlâ `SHADOW`'dur ve canlı fanout'a bağlı değildir.**

### Projection otoritesi YENİDEN ÖLÇÜLDÜ — 85 değil, **56**

`83be90b` tabanındaki "`discoveryProjection.attributes/constraints` hâlâ **85**
`INFERRED` değeri provenance/otorite işareti olmadan taşıyor" cümlesi o tarihte
doğruydu ve **tarihsel ölçüm olarak siliniyor değildir**; `111b412` ile
daralmıştır. Sayı kopyalanmadı, gerçek kodla iki deterministik koşuda yeniden
ölçüldü:

| Ölçüm (108 senaryo) | Kimlik |
| --- | --- |
| Kanonik durumda `INFERRED` (değişmedi) | **85** |
| Bunlardan generic `projection.attributes`/`constraints` içinde **kalan** | **56** |
| `111b412` ile tipli `internalEvidence` kanalına **ayrılan** | **29** (20 `brandCandidate` + 9 `INFERRED` `brandEvidence`) |
| Hiçbirinde olmayan | **0** |

Kalan 56'nın alan dağılımı: `needType` **45** · `solutionType` **5** ·
`usageArea` **4** · `condition` **2**. Aynı generic torbada ayrıca 182
`USER_EXPLICIT` ve 17 `VERIFIED` değer de otorite işareti olmadan durur —
provenance boşluğu yalnız `INFERRED` değerlere özgü değildir.

**Bu satır projection otoritesi sorununu çözülmüş göstermez.** D3c-b yalnız iç
kanıt ailesini ayırdı; kalan 56 `INFERRED` kimlik generic okuma modelinde
otorite işareti olmadan durmaya devam ediyor ve **D3c'nin bütünü kapanmış
değildir**.

> **YERİNE GEÇİLDİ (`008a4ac`, 2026-08-27).** Cümle `111b412` tabanında
> doğruydu. Generic projection otorite ekseni `008a4ac` ile kapandı; ölçülen
> 56 / 17 / 182 dağılımı DEĞİŞMEDİ, o değerler artık `fieldAuthority`
> haritasında kaynağıyla duruyor. D3c'nin bütünü yine de kapanmış sayılmaz:
> istemci kaynaklı metadata için sunucu güven sınırı ve düzenleme yolunun
> sunucu doğrulaması AÇIKTIR. Tarihsel cümle silinmedi.

### Bu tabanda AÇIK kalanlar — kapanmış gösterilmez

- **Generic projection'da provenance/otorite boşluğu AÇIK** — yukarıdaki 56
  `INFERRED` kimlik (ve 199 diğer otoriteli değer) hâlâ işaretsiz. Ayrı karar
  dilimi; bkz. `04-CANONICAL` provenance boşluğu.
  > **KAPANDI (`008a4ac`, 2026-08-27).** Bu madde `111b412` tabanında doğruydu;
  > `008a4ac` ile kapandı. 56 `INFERRED` + 17 `VERIFIED` + 182 `USER_EXPLICIT`,
  > iki yüzeyde toplam 510 kimlik olarak `fieldAuthority` haritasında otorite
  > işareti taşıyor. Tarihsel madde silinmedi.
- **Düzenleme yolu snapshot'ı yenilemiyor** (`update-request.ts`) — düzenlenen
  talep eski anlamda kalır; bu dilimde ele alınmadı.
- **`clone-request-as-draft` ham JSON'u parse etmeden kopyalar** — normalizer
  idempotent olduğu için okuma güvenlidir, fakat legacy şekil kopyalarda
  yaşamaya devam eder.
- **Legacy constraint metadata'sı taşınmıyor** — `mode` / `strength` /
  `include` / `preferred` alanları ayrımda düşer; yalnız değer tipli kanala
  geçer. İç kanıtın constraint semantiği yoktur; bu bilinçli bir indirgemedir.
- **Eski DB kayıtlarına backfill YAPILMADI** — migration yok, DB yazımı yok.
- **Matching V3 canlı fanout'a bağlı değildir**; tedarikçi yetkinliği ve canlı
  bildirim teslimatı **ölçülmemiştir**.
- **Production deploy yoktur.**

### Korunan ölçümler (`111b412`)

```
publish-inference : 85 / 0 / 0 · 23 / 23 / 0 (dondurulmuş taban)
D3b               : duran 35 · düşen 0
D2                : 0 / 20 / 49 / 3 / 0 / 4 · kaybolan 0
authority ladder  : 11/11
user-choice       : 8/8
invariants        : 121 passed · 2 failed · 1 known_fail  (I22/I23 bilinen kırmızı)
coverage          : 99 pass · 9 known_fail · 0 fail
matching golden   : 117 passed · 0 failed
talep beyni       : %92   (yalnız 108 senaryoluk corpus)
Pro hattı         : %22   (yalnız ölçülen uçtan uca hat)   ← BAYAT, bkz. aşağıdaki düzeltme
```

> **BU SATIRIN YERİNE GEÇİLDİ (`7aa6990`, 2026-08-27).** Buradaki `Pro hattı
> %22` yeniden ölçülmemiş, önceki tabandan kopyalanmıştı; aşağıdaki "Yüzdeler
> oynatılmadı" cümlesi de bu yüzden yanlıştır. Bu commit'te aynı formüllü
> resmî doğrulayıcı gerçekte **≈%19** üretiyordu: D3c-b iç kanıtı tipli
> `internalEvidence` kanalına taşıdıktan sonra doğrulayıcı eski generic
> `attributes` yolunu okumaya devam etti ve güvenilir marka sayacını `0/108`
> gördü. **Bu bir ürün gerilemesi değildi**, kör bir ölçüm aracıydı ve ≈%19 de
> ≈%22 gibi **BAYAT ÖLÇÜM / YERİNE GEÇTİ** sayılır. Geçerli değer `7aa6990`
> tabanındadır: güvenilir marka `7/108`, Pro **≈%21**. Bu satır tarihsel kayıt
> olarak silinmeden bırakılmıştır.

Kanıt sınıfı **`CODE-VERIFIED`**: ölçüm gerçek üretim kurucularıyla yapıldı; bu
dilim için **tarayıcı ölçümü YAPILMADI**, yeni `BROWSER-MEASURED` iddiası
yoktur. **`PRODUCTION-DEPLOYED` DEĞİLDİR.** Yüzdeler oynatılmadı: aynı formüllü
resmî doğrulayıcılar başka bir sayı üretmedi. Bu dilimin kazanımı yüzdeye
değil şu cümleye kaydedilir: **Talepo'nun kendi marka tahmini artık kullanıcı
beyanı kanallarında taşınmıyor — ne yeni kayıtlarda ne eski kayıtların
okunmasında.**

---

## ÖLÇÜM TABANI — 2026-08-27, `83be90b` (onaysız çıkarım yayın kanalından çıkarıldı)

Commit: `83be90b` — *fix(requests): keep unconfirmed inference out of publish
fields* (parent `62a6bc5`). Bu bölüm aşağıdaki `b12ce53` tabanını **silmez ve
yerine geçmez**: soru yüzeyi sayılarının tamamı bu commit üzerinde yeniden
koşuldu ve **birebir aynı çıktı** (D2 `0 / 20 / 49 / 3 / 0 / 4` · kaybolan 0 ·
D1 `FIRST_SCREEN` high_risk 0 / inference_re_asked 20, `exit 3` yeşil kapanış
değildir · D3b duran 35 / düşen 0 · ladder 11/11 · user-choice 8/8 · invariants
`121 / 2 / 1` · kapsama `99 / 9 / 0`). Bu taban yalnız İLK KEZ ölçülen bir
yüzeyi ekler: **kullanıcı-cevabı yayın kanalı**.

```
npx --yes tsx scripts/verify-publish-inference-authority-v1.ts   # D3c-a — yayın kanalı
```

### Yayın kanalı — ilk kez ölçülen sızıntı ve kapanışı

`/talep` yayın payload'ının `fields[]` kanalı (sunucuda `fieldValues` olarak
kalıcılaşır ve firmalara talebin CEVAPLARI olarak görünür) `dynamicValues`
torbasından okunuyordu; `softFillFromComposerState` çıkarım değerlerini de o
torbaya kopyaladığı için tahmin, kullanıcı beyanı gibi yayına gidiyordu.

| Ölçüm (108 senaryo, kullanıcı dokunuşu yok) | `83be90b` öncesi | `83be90b` |
| --- | --- | --- |
| `INFERRED` otoriteli kimlik | 85 | 85 — kanonik durumda korunuyor |
| Kanala dolu değerle sızan kimlik | **23** | **0** |
| Öneri (`inferredSuggestion`) olarak görünen | 35 | **35** — D3b görünürlüğü korunuyor |
| `VERIFIED` / `USER_EXPLICIT` değer kaybı | 0 | **0** (206 kanarya) |

Sızan 23 benzersiz kimlik (`scenarioId/fieldKey`), kapanış kimlik bazında:
`auto-02/condition` · `furn-01/usageArea` · `furn-04/usageArea` ·
`furn-07/usageArea` · `health-03/usageArea` · `mach-01/needType` ·
`mach-02/needType` · `mach-03/needType` · `mach-07/needType` ·
`mach-08/needType` · `print-07/needType` · `tech-01/needType` ·
`tech-01/solutionType` · `tech-02/solutionType` · `tech-03/needType` ·
`tech-03/solutionType` · `tech-05/needType` · `tech-06/needType` ·
`tech-07/needType` · `tech-08/needType` · `tech-10/needType` ·
`tech-10/solutionType` · `tech-11/needType`.

Doğrulayıcı `scripts/verify-publish-inference-authority-v1.ts` önce mevcut
kodda tam bu 23 kimlikle kırmızı koştu; düzeltme sonrası 23/23 yeşil, iki
ardışık koşu birebir aynı. Süzme ölçütü kanonik cevap otoritesidir
(`isInferenceOnlyAnswer` + kullanıcı dokunuş listesi); alan, kategori ya da
senaryo adına özel dal yoktur. Kullanıcı dokunuş listesi understanding
snapshot'ının `confirmedFieldKeys` girdisiyle AYNI diziden kurulur. Ölçülen
kanaryalar: kullanıcı önerilen değerle AYNI değeri açıkça seçerse değer
`USER_EXPLICIT` olarak yayınlanır; alanı temizleyen/reddeden kullanıcıya
çıkarım `payload.fields` içine geri sızmaz; `rawInput` ve kanonik durum
mutate edilmez (frozen-girdi kanıtı). Ortak üretim girdisi kurulumu
`scripts/lib/talep-production-inputs-v1.ts` modülüne alındı; D3b doğrulayıcısı
ve yayın doğrulayıcısı aynı kurucuyu kullanır, ikinci kopya yoktur.

Kanıt sınıfı **`CODE-VERIFIED`**: yayın kanalı ölçümü gerçek yayın kurucularıyla
yapıldı; bu düzeltme için ayrıca tarayıcı ölçümü YAPILMADI, yeni
`BROWSER-MEASURED` iddiası yoktur. **Production deploy yoktur.**

### Bu tabanda AÇIK kalanlar — kapanmış gösterilmez

- **`discoveryProjection.attributes/constraints` hâlâ 85 `INFERRED` değeri
  provenance/otorite işareti olmadan taşıyor.** Kullanıcı-cevabı kanalı
  kapandı; firmaların/Matching V3'ün okuma modeli olan projection ekseni ayrı
  bir karar dilimidir (bkz. `04-CANONICAL` provenance boşluğu).
  > **KAPANDI (`008a4ac`, 2026-08-27).** Madde `83be90b` tabanında doğruydu.
  > Ayrı karar dilimi olarak ele alındı ve kapandı; ayrıntı için bu belgenin
  > başındaki `008a4ac` ölçüm tabanı. Tarihsel madde silinmedi.
- **`brandCandidate` / `brandEvidence` snapshot ana `attributes` ad alanında
  duruyor** — D3c-b henüz yapılmadı. Ölçülmüş iç kanıt kimliği **28**'dir
  (19 `brandCandidate` + 9 `brandEvidence`); `home-06/brandCandidate` ayrıca
  `NOT-MEASURED = 1` olarak durur ve ölçülmüş 20. brandCandidate sayılmaz.
  Yayın doğrulayıcısı bu alanların kullanıcı sorusuna dönüşmediğini ölçer;
  ad alanı temizliğini ölçmez.
- Profil tanımı olmayan `needType` / `usageArea` / `solutionType` sınıflarının
  tamamı kapanmış DEĞİLDİR; kapanan yalnız kullanıcı-cevabı yayın kanalıdır.
- Matching V3 canlı fanout'a bağlı değildir; tedarikçi yetkinliği ve canlı
  bildirim teslimatı ölçülmemiştir.

**`REQUEST_BRAIN_MEASURED_READINESS ≈ %92`** — değişmedi (100 × 99/108, yalnız
corpus). **`PRO_END_TO_END_MEASURED_READINESS ≈ %22` — değişmedi**: aynı
formüllü resmî doğrulayıcı `%23` üretmediği için yüzde oynatılmadı.

> **YERİNE GEÇTİ / SUPERSEDED (`7aa6990`, 2026-08-27).** Bu tabandaki (ve
> `eb317dc` ile belgeye geçen) `≈%22`, güvenilir markayı `15/108` sayan
> ölçümdür: `snapshot.attributes.brandEvidence` **anahtarının varlığı** güven
> sayılıyordu, bu yüzden Talepo'nun kendi `INFERRED` çıkarımı da trusted
> oluyordu. Ölçüm tarihsel kayıt olarak korunur; **artık geçerli readiness
> otoritesi DEĞİLDİR.** Geçerli değer: güvenilir marka `7/108`, Pro **≈%21**
> (bkz. bu belgenin başındaki `7aa6990` ölçüm tabanı).

Bu dilimin
kazanımı yüzdeye değil şu cümleye kaydedilir: **kullanıcı-cevabı yayın kanalı
kapandı** — onaysız çıkarım artık `fieldValues` içinde kullanıcı beyanı gibi
görünmüyor.

---

## ÖLÇÜM TABANI — 2026-08-26, `b12ce53` (çıkarım onaysız öneridir; üç yüzeyde ölçüldü)

Commit: `b12ce53` — *fix(requests): require confirmation for inferred answers*
(parent `d3a64c7`). Bu bölüm aşağıdaki `3d5b2a5` tabanını **silmez**; yalnız
iki noktasının **yerine geçer** ve bir yüzeyi ilk kez ölçer. Bütün sayılar bu
commit üzerinde yeniden koşularak yazıldı.

```
npx --yes tsx scripts/verify-inference-confirmation-priority-v1.ts   # D3b — üç yüzey
npx --yes tsx scripts/verify-question-suppression-authority-v1.ts    # D1 ölçüm
npx --yes tsx scripts/verify-inference-question-authority-v2.ts      # D2 kabul
```

### `3d5b2a5` tabanının yerine geçen iki nokta

| Nokta | `3d5b2a5` | `b12ce53` |
| --- | --- | --- |
| `FIRST_SCREEN` · `high_risk_silent_suppression` | **1** (`auto-02/condition@FIRST_SCREEN`) | **0** — aynı kayıt `inference_re_asked` sınıfına geçti |
| `FIRST_SCREEN` · `inference_re_asked` | 19 | **20** |

`3d5b2a5` bölümündeki "ilk ekranda bir kaydın hâlâ bu sınıfta görünmesi üç
görünür soru sınırının bir sonucudur" cümlesi **artık geçerli değildir**: kayıt
sınıra değil, **öncelik kaybına** takılıyordu. Doğrulama soruları artık kuyruğun
önüne alınıyor. `FULL_QUEUE` ekseninde hiçbir sayı değişmedi.

### D3b — üç yüzey ilk kez ayrı ölçüldü

Motor kuyruğunun doğru olması, kullanıcının o soruyu gördüğü anlamına gelmiyordu.
Doğrulayıcı bu yüzden üç yüzeyi ayrı ölçer:

| Yüzey | Kaynak |
| --- | --- |
| `next` | `resolveHybridQuestions(state).next` — motorun iç kuyruğu |
| `candidates` | `resolveHybridQuestions(state, üretimSeçenekleri).candidates` — sıralanmış, görünür sınıra kesilmiş liste |
| `renderableCandidates` | `filterRenderableCandidates(...)` — `/talep` ekranının GERÇEKTEN render ettiği liste |

`auto-02/condition@FIRST_SCREEN` — girdi
`2020 model dizel otomatik Volkswagen Passat arıyorum`:

| | değer |
| --- | --- |
| `condition` | `İkinci el` |
| provenance / authority | `INFERRED` / `INFERRED` |
| `mayCloseQuestion` | **false** — kullanıcı cevabı değildir, soruyu kapatamaz |
| Önce | ilk ekranda **yok**; motor kuyruğunda 2. dalgaya düşüyordu, nihai render süzgecinden ise **tamamen** siliniyordu |
| Şimdi | `next` = `["condition","needType","generation"]` · `candidates` = aynı · `renderable` ilk üçü = `["budget","city","condition"]` |

### Nihai UI süzgeci — bu dilimde ilk kez ölçülen sessiz kayıp

`/talep` ekranı, aday listesini render etmeden önce kendi içinde bir kez daha
süzüyordu ve bu süzgeç hiçbir doğrulayıcı tarafından ölçülmüyordu. Ölçüldüğünde:

| Ölçüm | Düzeltme öncesi | `b12ce53` |
| --- | --- | --- |
| Nihai render yüzeyinden sessizce düşen çıkarım kimliği | **35** | **0** |
| Nihai render yüzeyinde duran çıkarım doğrulaması | 0 | **35** |
| Etkilenen benzersiz senaryo | **30** | — |
| Senaryo başına dağılım | 25 senaryoda 1 · 5 senaryoda 2 (25×1 + 5×2 = 35) | — |
| `USER_EXPLICIT` / kapatmaya yetkili `VERIFIED` yanlış tekrar | 0 | **0** |

Kök neden bir alan hatası değildi: süzgeç, kullanıcı metninden **ikinci kez**
"bu zaten cevaplanmış" kararı üretiyordu. O karar tek yerde verilir — anlama
katmanının alana yazdığı `provenance`. Süzgeç `page.tsx` içinden
`ui-helpers.ts` → `filterRenderableCandidates` altına taşındı; taşıma davranışı
değiştirmedi (108 senaryoda tek fark istenen düzeltmedir) ve bağlantı
`page.tsx`in AST'si üzerinden kanıtlanır.

### Kanonik öneri sözleşmesi — `QuestionCandidate.inferredSuggestion`

Öneri, arayüz kabuğunun prop zincirinde değil **sorunun kendi sözleşmesinde**
taşınır:

| Alan | Değer | Zorlayan |
| --- | --- | --- |
| `value` | gösterilecek tahmin metni | — |
| `authority` | yalnız `INFERRED` | `Extract<Authority, "INFERRED">` (tip) |
| `confirmed` | yalnız `false` | literal `false` (tip) |

Öneri bir kullanıcı cevabı, bir seçim ya da kalıcı bir otorite **değildir**;
seçili durum yalnız taslaktan türetilir. `TalepoAiPanel.tsx`'e özel bir prop
zinciri **kurulmadı** ve o dosya bu commit'te **değişmedi** — bugünkü panel ile
onun yerini alacak arayüz aynı kanonik soru adayını tüketebilir.

> **Maira uygulanmış değildir.** Bu yalnız arayüzün gelecekte
> değiştirilebilmesini sağlayan bir sözleşmedir; Maira ne uygulanmıştır ne de
> `BRANCH-WIRED` sayılır.

### Tarayıcı kanıtı — `BROWSER-MEASURED-LOCAL · PASS`

2026-08-26, yerel çalışma kopyası, boş portta ayrı sunucu. **Publish/create
POST'u ve veritabanı yazımı yok.** Production ya da canlı başarı iddiası
**yoktur**.

**`auto-02`** — `2020 model dizel otomatik Volkswagen Passat arıyorum`:

- `Talepo önerisi · İkinci el · Henüz seçmedik` görünür; `aria-describedby`
  ile seçenek grubuna bağlı (kimlik React `useId` üretimi).
- Başlangıçta üç seçenek de `aria-checked="false"`, seçili stil yok.
- Seçeneğe tıklamak **yalnız taslağı** seçer; soru açık kalır, listede durur.
- `Ekle`/onay **öncesi** authority `INFERRED`; **sonrası** `USER_EXPLICIT`.
- `rawInput` her aşamada birebir aynı kaldı.
- Onaydan sonra soru kapandı, çoğalmadı; `Renk tercihi` ve
  `Kasa / hasar durumu` sonraki dalgada durmaya devam etti.

**`furn-01`** — `Koltuk takımı arıyorum`:

- `Talepo önerisi · Ev · Henüz seçmedik`; hiçbir seçenek seçili değil.
- `Ekle` başlangıçta **disabled** — taslak boş, yani cevap yok.
- Açık seçim ve onaydan sonra değer cevap olur ve soru kapanır.

> **Düzeltme öncesi ölçülen kırmızı.** Aynı iki senaryoda tahmin
> `aria-checked="true"` ve seçili mavi stille geliyordu: `auto-02` → `İkinci el`,
> `furn-01` → `Ev`. Yani kullanıcı hiçbir şeye dokunmadan onaylamış görünüyordu.

### B1 — commit öncesi kapatılan regresyon

Bu dilimin **ilk** uygulaması yeni bir hata üretmişti: `updateDynamicField`
kanonik duruma yazmadığı için, kullanıcının "Bilgileri düzenle" panelinden
girdiği değer (`manualValues`) chip yeniden açıldığında taslaktan **siliniyor**
ve kullanıcının reddettiği tahmin ona **yeniden öneriliyordu**.

Kural genelleştirildi: ekrandaki değer tahminden **farklıysa** o değer
kullanıcıya aittir — taslakta korunur ve öneri üretilmez. İki kalıcı test
vakasıyla kilitlendi:

| Vaka | Beklenen |
| --- | --- |
| `INFERRED` + ekranda farklı değer (`Sıfır`) | taslak `Sıfır`, öneri yok |
| `INFERRED` + ekranda değer yok | taslak boş, öneri `İkinci el` |

Regresyon commit'e **girmedi**.

### Korunan ölçümler (`b12ce53`)

```
D1 FIRST_SCREEN : high_risk_silent_suppression 0 · inference_re_asked 20
D2              : 0 / 20 / 49 / 3 / 0 / 4 · kaybolan 0
FULL_QUEUE      : 942 kimlik — değişmedi
authority ladder: 11/11
invariants      : 121 passed · 2 failed · 1 known_fail
coverage        : 99 pass · 9 known_fail · 0 fail
talep beyni     : %92   (yalnız 108 senaryoluk corpus)
Pro hattı       : %22   (yalnız ölçülen uçtan uca hat)
```

### Bu dilimde KAPANMAYANLAR — gizlenmiyor

- **`budget` / `engine` / `specs` / `technicalSpecs` sabit elemesi.** Nihai
  süzgeçte alan adına özel, `b12ce53`'ten **önce de var olan** bir eleme,
  doğrulama kontrolünden ÖNCE çalışır: bu dört alan yalnız çıkarımdan gelen bir
  değer taşırsa doğrulama sorusu üretilmez. Ölçüldü: 108 senaryoluk tabanda
  tetiklenen kimlik **0**. Kural bu dört alan için evrensel **değildir** ve
  belgede öyle gösterilmiyor.
- **`hybrid.isSyncing` sırasında `canonicalFields = null`.** O render turunda
  doğrulama önceliği kapanır; geçicidir, senkron bitince düzelir, **ölçülmedi**.
- **AST doğrulayıcısının binding/alias sınırı.** Kapılar isim eşleştirmelidir;
  tip denetleyici tabanlı binding çözümlemesi yoktur. Gölgeleme ya da alias'lı
  import yanlış negatif/pozitif üretebilir.
- **Profil tanımı olmayan 50 çıkarım değeri.** 108 senaryoda hiçbir dalgada
  sorulmayan, yalnız çıkarımdan gelen 50 alan değeri duruyor (ör.
  `re-01/brandCandidate`). Bu dilimde ne düzeltildi ne çözülmüş gösterildi.
- **Kapasite kanaryası `NOT-MEASURED`.** Public üretim API'siyle üçten fazla
  eşzamanlı çıkarım doğrulaması üretilemedi (15 girdi denendi, tavan 2).
  Sonuç zorlanmadı.
- **Matching V3 canlı fanout'a bağlı değildir**; tedarikçi yetkinliği ve canlı
  bildirim teslimatı **ölçülmemiştir**; **production deploy yoktur**.

Bu değişiklik `BRANCH-WIRED` · `CODE-VERIFIED` · `BROWSER-MEASURED-LOCAL`'dır.
**`PRODUCTION-DEPLOYED` DEĞİLDİR.**

---

## ÖLÇÜM TABANI — 2026-08-26, `3d5b2a5` (çıkarım öneridir, kullanıcı cevabı değildir)

Commit: `3d5b2a5` — *fix(requests): treat inference as suggestion, never as
user answer* (parent `2a5b587`). Bu bölüm, aşağıdaki `47df572` tabanının
**yerine geçer**; o bölüm tarihli kanıt olarak silinmeden duruyor. Ölçümler bu
commit üzerinde yeniden koşularak yazıldı; hiçbiri önceki rapordan
kopyalanmadı.

```
npx --yes tsx scripts/verify-question-suppression-authority-v1.ts   # D1 ölçüm
npx --yes tsx scripts/verify-inference-question-authority-v2.ts     # D2 kabul
npx --yes tsx scripts/verify-geo-evidence-authority-v1.ts           # coğrafi kanıt
npx --yes tsx scripts/verify-user-choice-authority-v1.ts            # seçim otoritesi
```

### Soru bastırma ölçümü — `3d5b2a5`

| Sonuç | `FIRST_SCREEN` | `FULL_QUEUE` (kapanış ufku) |
| --- | --- | --- |
| `correctly_suppressed` | 49 | **49** |
| **`wrongly_repeated`** | **0** | **0** |
| `high_risk_silent_suppression` | 1 | **0** |
| `missing_required_question` | 377 | 366 |
| `authority_suppressed` | 3 | **3** |
| `not_measured` | 4 | **4** |
| *(bilgi)* `inference_re_asked` | 19 | **20** |
| *(bilgi)* `correctly_asked` | 61 | 148 |
| *(bilgi)* `optional_not_asked` | 213 | 137 |
| *(bilgi)* `OUT_OF_SCOPE` | 218 | 218 |
| *ayrı eksen:* `provenance_mismatch` | 69 | **69** |

**`FIRST_SCREEN`'de `high_risk_silent_suppression = 1` kaldı ve bu sayı
gizlenmiyor.** Kapanış ölçüsü yalnız `FULL_QUEUE`'dur (doğrulayıcı başka ufku
fonksiyon düzeyinde reddeder); ilk ekran ölçümü "bastırıldı" ile "sıraya
girdi"yi ayıramadığı için kapanış iddiası oradan kurulamaz. İlk ekranda bir
kaydın hâlâ bu sınıfta görünmesi, üç görünür soru sınırının bir sonucudur;
`FULL_QUEUE`'da aynı kayıt `inference_re_asked`'a düşer.

**Çıkış kodu hâlâ `3` ve bu YEŞİL DEĞİLDİR.** `0` = ölçüm tamamlandı · `1` =
doğrulayıcı sözleşmesi bozuk · `3` = sözleşme sağlam **fakat kapanış
tamamlanmadı**. Bu tabanda 8 kayıt (4 `scenarioId/fieldKey` × 2 ufuk)
`category_unresolved` nedeniyle ölçülemedi: `health-07/__scenario__`,
`health-08/__scenario__`, `tech-12/__scenario__`, `home-06/brandCandidate`.
`3`'ü "başarılı" diye okumak ölçülemeyeni ölçülmüş saymaktır.

### D2 kabul ölçümü — kayıt kimliği düzeyinde

`verify-inference-question-authority-v2` çıkışı (exit 0):

```
ASKED denkligi: D1 sorulan 142 + D1 sessiz bastirilan 20 = 162
                D2 sorulan 168 · aciklanamayan yeni 6 · kaybolan 0
```

D1'de sorulan 142 kaydın **hiçbiri** düşmedi. Fazladan sorulan 6 kayıt tek tek
listelenir ve `needType` cevaplandıktan sonra görünür hâle gelen alanlardır:
`mach-06/{brand,condition,model}` ve `print-06/{brand,condition,model}`.

### `authority_suppressed = 3` — değişmedi

| Kayıt | Otorite | Kanonik kimlik |
| --- | --- | --- |
| `auto-10/brand@FULL_QUEUE` | `findModelInText(text).record.brand_id -> brandById` | `brand_mercedes-benz` |
| `tech-02/brand@FULL_QUEUE` | `findBrand(text, TECHNOLOGY_BRANDS)` | `brand:Apple` |
| `tech-10/brand@FULL_QUEUE` | `findBrand(text, TECHNOLOGY_BRANDS)` | `brand:Apple` |

### `ce464eb` — otorite merdiveni tekilleştirildi (davranış değişmedi)

Bu taban `3d5b2a5` üzerine kurulmuştur. `ce464eb` (D3a) yalnız **yapıyı**
değiştirdi: aynı otorite sırası dört ayrı biçimde yaşıyordu
(`provenance.ts` rank tablosu + `AttributeAuthority`, besteci tarafında
`AnswerAuthority`, `mapRuProvenance` içinde elle yazılmış doğrulanmış-kaynak
çifti, `preferExplicit`'in ikili kuralı) ve hiçbiri diğerinden türemiyordu.
Artık tek `Authority` tipi ve tek `AUTHORITY_RANK` tablosu
`request-understanding/provenance.ts` içindedir; answer katmanı bağımsız bir
merdiven değil, ondan türeyen dar bir görünümdür. Doğrulanmış kaynak listesi
TypeScript denetimindedir ve enum'da bulunmayan ölü `CATALOG` / `TAXONOMY`
girdileri kaldırıldı.

**Bu turda hiçbir sayı değişmedi.** D2 `0 / 20 / 49 / 3 / 0 / 4`, kaybolan `0`,
D1 `exit 3`, invariant `121/2/1`, kapsama `99 pass` aynen ölçüldü.
`provenance_mismatch` 69'da kaldı ve 69 kaydın **kimlik listesi refactor
öncesiyle birebir aynı** (`diff` ile doğrulandı) — sayı zorla düşürülmedi,
hiçbir fixture beklentisi değiştirilmedi. Kontrol:
`verify-authority-ladder-v1` (11/11). Ayrıntı ve kod gerçeği:
`docs/ai-handoff/11-DECISION-LOG.md` → **Karar H3 uygulama durumu**.

### Bu tabanda AÇIK kalanlar (KNOWN-OPEN)

- **`provenance_mismatch = 69`** — soru kararından bağımsız etiket ekseni. Bu
  dilimde **düzeltilmedi** ve olduğundan iyi gösterilmiyor. `ce464eb` sonrası
  da kapanmadı: kimlikler değişmedi ve **bugünkü davranışsal etkisi
  ölçülmemiştir**, çünkü yayın hattı provenance okumuyor (aşağıdaki D3c
  satırı). Açık ölçüm/etiket farkı olarak duruyor.
- **D3c — yayın projection ve snapshot provenance taşımıyor.**
  `build-projection.ts` içinde `provenance` hiç geçmez; snapshot yalnız
  `confidence` taşır. Bir değerin kullanıcı beyanı mı, katalog doğrulaması mı,
  çıkarım mı olduğu yayın verisinde okunamaz. **AÇIK.**
- **D3b — `auto-02/condition@FIRST_SCREEN` riski.** Çıkarımla dolan
  `condition` (`İkinci el`, importance `optional`) ilk ekranda görünmüyor;
  kullanıcı bu soruyu hiç görmeden review/publish'e ulaşabiliyor, çünkü kapıyı
  yalnız bütçe, konum ve çıkarım taşıyan `routing_critical` alanlar kilitler.
  `FULL_QUEUE`'da `inference_re_asked`. **AÇIK.**
- **`not_measured = 4`** (ufuk başına; iki ufukta 8 kayıt) — gerçek
  ölçülemezlik, yeşile boyanmadı.
- **`MoneyRangeControl` sabit `id="budget-amount"` kullanıyor.** Aynı anda iki
  bütçe kontrolü render edilirse DOM kimliği çakışır. Ölçülmedi, düzeltilmedi.
- **Sekme kapanınca cevap ve taslak kalıcı değildir.** Açık seçim oturum
  state'inde yaşar; kalıcılık bu dilimin kapsamı dışındaydı.
- **Matching V3 canlı fanout'a bağlı değildir.**
- **Tedarikçi yetkinliği ve canlı bildirim teslimatı ölçülmemiştir.**
- **Production deploy yoktur.**

### Diğer bataryalar — `3d5b2a5`

- **Anlama invariant bataryası:** `121 passed · 2 failed · 1 known_fail`.
  Kırmızılar YALNIZ **I22** (KB-11) ve **I23** (KB-14); known_fail YALNIZ
  **I25d**. Üçü de bu tabanda açık kaldı.
- **Kategori kapsama corpus'u:** `TOTAL=108 · PASS=99 · KNOWN_FAIL=9 · FAIL=0 ·
  XPASS=0`.
- **`verify-geo-evidence-authority-v1`:** 9 vaka × 2 katman, exit 0.
- **`verify-user-choice-authority-v1`:** exit 0.

**`REQUEST_BRAIN_MEASURED_READINESS ≈ %92`** (formül: 100 × 99/108) — bu sayı
YALNIZ 108 senaryoluk **talep-beyni corpus'unun** ölçümüdür.
**Bütün Talepo'nun %92 hazır olduğu anlamına GELMEZ.**

**`PRO_END_TO_END_MEASURED_READINESS ≈ %22` — değişmedi.** Bu, YALNIZ
**ölçülen** Pro uçtan uca hattıdır; beş bileşen: envelope kategori erişimi
(104/108), güvenilir marka (15/108), ürün türü erişimi (0/108), matching'in
`resolvedEntities` okuması (0), tedarikçi yeteneği (0,
`CAPABILITY_NOT_MEASURED`). **Ürünün genel olarak %22 hazır olduğu anlamına
GELMEZ.**

---

## ÖLÇÜM TABANI — 2026-08-25, `47df572` (verilen cevabın soru akışında korunması) — **YERİNE GEÇTİ**

> **Yerine geçti:** bu bölümün sayıları 2026-08-26 tarihli `3d5b2a5` ölçümüyle
> güncellendi (yukarı bakın). Tarihli kanıt olarak korunuyor; bugünün gerçeği
> olarak okunmamalıdır.

Commit: `47df572` — *fix(requests): preserve resolved answers across question
flow* (parent `757508a`). Bu bölüm, aşağıdaki `a44c23d` tabanının **yerine
geçer**; o bölüm tarihli kanıt olarak silinmeden duruyor.

**Kategori kapsama corpus'u (108 gerçek talep senaryosu):**
`TOTAL=108 · PASS=99 · KNOWN_FAIL=9 · FAIL=0 · XPASS=0` (iki deterministik
koşu, aynı sonuç). Sayılar `a44c23d` ölçümüyle **aynı**: bu dilim soru
kalitesini düzeltti, corpus senaryo sonucunu değiştirmedi.

**Anlama invariant bataryası:** `121 passed · 2 failed · 1 known_fail` —
kırmızılar YALNIZ **I22** (KB-11'in kalan başlık yarısı) ve **I23** (KB-14);
known_fail YALNIZ **I25d**. Batarya 102 passed ölçümünden 121 passed ölçümüne
çıktı: **I49** (yazılan değerin alana bağlanması), **I50** (tüm soru kuyruğu
ve kompozit ölçü sözleşmesi) ve **I51** (kanonik ürün kimliğinin yayın
zincirinde yaşaması, sunum tekilliği) satırları eklendi.

### Tekrar sorulan soru ölçümü — İKİ AYRI ÖLÇÜM

Bu iki sayı **birbirinin yerine kullanılamaz**. İlk ekran ölçümü iyimserdir:
"kullanıcı ölçüyü yazdı ama iki dalga sonra en/boy soruldu" sınıfını
göremez. Bu yüzden ikisi ayrı isimle tutulur.

> **YERİNE GEÇTİ — bkz. "SORU BASTIRMA ÖLÇÜM OTORİTESİ V1" (aşağıda).**
> Aşağıdaki tablo **2026-08-25 tarihli, ölçüm aracı repoya kaydedilmemiş,
> tek eksenli tarihsel sonuçtur; yeni sınıflarla karşılaştırılamaz.**
> Bu adları (`wrongly_suppressed`, `FIRST_SCREEN`, `FULL_QUEUE`,
> `correctly_suppressed`) üreten hiçbir script, fixture veya kaynak dosya
> repoda yoktu; sayılar komutla yeniden üretilemiyordu. Tarihli kanıt olarak
> silinmeden duruyor, **bugünün gerçeği olarak okunmamalıdır.**

| | `FIRST_SCREEN` | `FULL_QUEUE` |
| --- | --- | --- |
| measured | 240 | 406 |
| correctly_suppressed | 106 | 106 |
| correctly_asked | 89 | 255 |
| **wrongly_repeated** | **0** | **0** |
| wrongly_suppressed | 45 | 45 |
| not_measured | 986 | 861 |
| accuracy | ≈ %81 | ≈ %89 |

`wrongly_repeated = 0` iddiası metriğe değil **invariant'a** bağlıdır
(`I50g`: açık provenance ile dolan hiçbir alan hiçbir dalgada tekrar
sorulamaz). Metrik yarın daralırsa iddia sessizce doğru görünmez.

### SORU BASTIRMA ÖLÇÜM OTORİTESİ V1 — yeniden üretilebilir ölçüm (D1)

```
npx --yes tsx scripts/verify-question-suppression-authority-v1.ts
```

**Ölçüm anı:** 2026-08-26, **D1 soru bastırma ölçüm otoritesi commit'i (bu
commit)**. Bir commit kendi nihai SHA'sını içeriğinde taşıyamayacağı için
burada SHA yazılmaz; kayıt kalıcı olarak commit'in kendisine işaret eder.

**Çıkış kodu 3 — YEŞİL KAPANIŞ DEĞİLDİR.** Sözleşme: `0` = ölçüm tamamlandı ve
sözleşme sağlam · `1` = doğrulayıcının sözleşmesi/determinizmi bozuk · `3` =
**ölçüm sözleşmesi sağlam FAKAT kapanış tamamlanmadı** (gerçek `not_measured`
kayıtları var). Bu taban `3` verir: **8 kayıt** (4 `scenarioId/fieldKey` × 2
ufuk) `category_unresolved` nedeniyle ölçülemedi. `3`'ü "başarılı" ya da
"yeşil" diye okumak, ölçülemeyeni ölçülmüş saymaktır — kaydın var oluş
nedeninin tam tersi.

**Ölçüm birimi:** `scenarioId/fieldKey@horizon`. 108 senaryo → **1890 kayıt**
(her `scenarioId/fieldKey` için iki ufuk). İki ardışık koşu **byte-birebir
aynı**; doğrulayıcı ölçümü kendi içinde de iki kez üretip karşılaştırır.

**İKİ AYRI EKSEN.** Ham kanıt (`provenance` etiketinden KOPYALANMAZ; kanıtın
kendisi aranır) ve soru kararı ayrı ölçülür. Bu yüzden aynı kayıt hem
`correctly_suppressed` hem `provenance_mismatch` olabilir.

| Sonuç | `FIRST_SCREEN` | `FULL_QUEUE` |
| --- | --- | --- |
| `correctly_suppressed` | 49 | 49 |
| **`wrongly_repeated`** | **0** | **0** |
| `high_risk_silent_suppression` | 20 | 20 |
| `missing_required_question` | 373 | 368 |
| `authority_suppressed` | 3 | 3 |
| `not_measured` | 4 | 4 |
| *(bilgi)* `correctly_asked` | 67 | 142 |
| *(bilgi)* `optional_not_asked` | 211 | 141 |
| *(bilgi)* `OUT_OF_SCOPE` | 218 | 218 |
| *ayrı eksen:* `provenance_mismatch` | 69 | 69 |

**`FIRST_SCREEN` KAPANIŞ ÖLÇÜSÜ DEĞİLDİR.** Scheduler aynı anda en çok üç soru
gösterdiği için ilk ekrandaki "sorulmadı", *bastırıldı* ile *sıraya girdi*'yi
karıştırır. Kapanış ölçüsü **yalnız `FULL_QUEUE`**'dur ve doğrulayıcıda
fonksiyon düzeyinde kapatılmıştır (başka ufuk istenirse fırlatır).

**`missing_required_question` bir BASTIRMA hatası DEĞİLDİR.** Alan evreni
(`question-profiles` + `global-core`) ile soru kararı otoritesi
(`resolveHybridQuestions`) **ayrı otoritelerdir**; bu sayı, karar otoritesinin
alan evrenini ne kadar kapsadığını gösteren bir **kapsama** göstergesidir.
Kırılım (`FULL_QUEUE`): `publish_required` 208 · `quote_critical` 157 ·
`routing_critical` 3. Gerçek bastırma ölçüsü YALNIZ değer taşıyan alanlardır:
`correctly_suppressed` 49 · `high_risk_silent_suppression` 20 ·
`authority_suppressed` 3 · `wrongly_repeated` 0.

**`high_risk_silent_suppression = 20` (FULL_QUEUE)** — kullanıcının yazmadığı
ve hiçbir çağrılabilir otoritenin doğrulamadığı bir değer soruyu sessizce
kapatıyor. Alan dağılımı: **`needType` 18**, `condition` 2. Bu, KB-17'nin
ölçülebilir çekirdeğidir.

**`authority_suppressed = 3`** — tarafsız sınıf; her kayıt çağrılan otoriteyi
ve döndürdüğü kanonik kimliği taşır:

| Kayıt | Otorite | Kanonik kimlik |
| --- | --- | --- |
| `auto-10/brand@FULL_QUEUE` | `findModelInText(text).record.brand_id -> brandById` | `brand_mercedes-benz` |
| `tech-02/brand@FULL_QUEUE` | `findBrand(text, TECHNOLOGY_BRANDS)` | `brand:Apple` |
| `tech-10/brand@FULL_QUEUE` | `findBrand(text, TECHNOLOGY_BRANDS)` | `brand:Apple` |

**`not_measured = 4` (ufuk başına; iki ufukta toplam 8 kayıt)** — hepsi
`category_unresolved`:
`health-07/__scenario__`, `health-08/__scenario__`, `tech-12/__scenario__`,
`home-06/brandCandidate`.

**`provenance_mismatch = 69`** — soru kararından bağımsız **etiket** ekseni.
En görünür sınıf: kullanıcının metninde birebir bulunan `model` değerleri
(`auto-01`, `auto-02`, `auto-03`, `auto-04`, `auto-07` …) `CATALOG_ENRICHED`
etiketi taşıyor. Bu bir davranış değil etiket hatasıdır ve KB-17 kapanış
ölçüsü #3 ile aynı bulgudur — bu ölçüm onu **bağımsız olarak** yeniden üretti.

> **ESKİ 45 İLE MATEMATİKSEL KARŞILAŞTIRMA YAPILMAZ.** Eski sayı tek eksenli
> bir sayımdı; buradaki yedi sonuç iki ayrı eksenden türer. Aradaki fark bir
> "iyileşme" ya da "kötüleşme" **değildir** — farklı şeyler ölçülmektedir.

**`REQUEST_BRAIN_MEASURED_READINESS ≈ %92`** (formül: 100 × 99/108) — bu sayı
YALNIZ 108 senaryoluk **talep-beyni corpus'unun** ölçümüdür.
**Bütün Talepo'nun %92 hazır olduğu anlamına GELMEZ.**

**`PRO_END_TO_END_MEASURED_READINESS ≈ %22` — değişmedi.** Bu, **ölçülen** Pro
uçtan uca hattıdır; beş bileşen: envelope kategori erişimi (104/108),
güvenilir marka (15/108), ürün türü erişimi (0/108), matching'in
`resolvedEntities` okuması (0), tedarikçi yeteneği (0,
`CAPABILITY_NOT_MEASURED`). **Ürünün genel olarak %22 hazır olduğu anlamına
GELMEZ.** Sınırlar aynen duruyor: **Matching V3 canlı fanout'a bağlı
değildir**, **tedarikçi yetkinliği tamamlanmış ve ölçülmüş değildir**, **canlı
bildirim teslimatı ölçülmemiştir**, **production deploy yoktur**.

### Bu tabanda kapanan ölçülmüş davranışlar

Ayrıntı ve kapanmayan yarısı için bkz. **KB-15 — KISMEN ÇÖZÜLDÜ**.

---

## ÖLÇÜM TABANI — 2026-08-25, `a44c23d` (talep niyeti / arz ilanı ayrımı) — **YERİNE GEÇTİ**

> **Yerine geçti:** bu bölümün corpus, invariant ve hazırlık sayıları
> 2026-08-25 tarihli `47df572` ölçümüyle güncellendi (yukarı bakın). Tarihli
> kanıt olarak korunuyor; bugünün gerçeği olarak okunmamalıdır.

Commit: `a44c23d` — *fix(requests): separate demand intent from supply
listings* (parent `2facc3c`). Bu bölüm, aşağıdaki `3eed002` tabanının
**yerine geçer**; o bölüm tarihli kanıt olarak silinmeden duruyor.

**Kategori kapsama corpus'u (108 gerçek talep senaryosu):**
`TOTAL=108 · PASS=99 · KNOWN_FAIL=9 · FAIL=0 · XPASS=0` (iki deterministik
koşu, aynı sonuç). Önceki `PASS=95 · KNOWN_FAIL=13` ölçümü (2026-08-25,
`3eed002`) bu ölçümle **yer değiştirdi**; silinmedi.

**Kalan 9 KNOWN_FAIL'in dağılımı:** `CATEGORY_SPECIFIC=5 · RC_SPLIT=3 ·
RC_NUMBER=1`. **`RC_RENT` satırı artık yok** — ailenin dört senaryosu
(`auto-05`, `auto-06`, `mach-04`, `health-02`) XPASS olarak ölçüldü, ardından
fixture'daki `knownIssue` kayıtları kaldırıldı ve üçüne `expectedIntent`
beklentisi eklendi. Bkz. **KB-16 — ÇÖZÜLDÜ**.

**Anlama invariant bataryası:** `102 passed · 2 failed · 1 known_fail` —
kırmızılar YALNIZ **I22** (KB-11'in kalan başlık yarısı) ve **I23** (KB-14);
known_fail YALNIZ **I25d**. Üçü de bu turda yeniden ölçüldü, **açık kaldı**.
Batarya 79 passed ölçümünden 102 passed ölçümüne çıktı: **I46** (işlem türü
kanıt önceliği), **I47** (Talepo kapsamı) ve **I48** (kapsam kapılarının
kapanışı) satırları eklendi.

**`REQUEST_BRAIN_MEASURED_READINESS ≈ %92`** (formül: 100 × 99/108) — bu sayı
YALNIZ 108 senaryoluk **talep-beyni corpus'unun** ölçümüdür.
**Bütün Talepo'nun %92 hazır olduğu anlamına GELMEZ.**

**`PRO_END_TO_END_MEASURED_READINESS ≈ %22` — değişmedi.** Beş bileşen:
envelope kategori erişimi (104/108), güvenilir marka (15/108), ürün türü
erişimi (0/108), matching'in `resolvedEntities` okuması (0), tedarikçi
yeteneği (0, `CAPABILITY_NOT_MEASURED`). **Ürünün genel olarak %22 hazır
olduğu anlamına GELMEZ.** Sınırlar bu turda da aynen duruyor: **Matching V3
üretime bağlı değil**, **tedarikçi yetkinliği ölçülmedi**, **canlı bildirim
teslimatı ölçülmedi**, **ürün/varlık sinyalleri canlı matching tarafından
okunmuyor**, **production deploy yok**.

### Kapsam kararının uygulama durumu (`a44c23d`, `BRANCH-WIRED`)

Talepo'nun yalnız talep tarafını kabul ettiği kurucu kararı (bkz.
`docs/ai-handoff/11-DECISION-LOG.md` → **Karar F**) bu commit'te tipli bir
`RequestScope` kararıyla temsil edildi: `DEMAND | UNSUPPORTED_SUPPLY`.
Ölçülen kod gerçeği:

| Sözleşme | Durum |
| --- | --- |
| Karar tek yerde, uzlaştırılmış işlem türünden okunur (`SELL` → kapsam dışı) | Uygulanmış |
| Publish snapshot alanı **additive ve opsiyonel** (`requestScope?`) | Uygulanmış — alan yoksa eski snapshot `DEMAND` gibi okunur, **Prisma kolonu ve migration gerekmedi** |
| Snapshot **denetim bilgisidir, karar yetkisi değildir** | Uygulanmış — sunucu kararı `rawInput`, yoksa `description` üzerinden **yeniden türetir**; istemcinin `DEMAND` diyen snapshot'ı kapıyı açamaz |
| Create, rawInput taşımayan legacy create ve update yolları korunur | Uygulanmış — kapı `parseCreateRequestInput` içinde, `createRequest` çağrılmadan önce |
| Kapsam dışında soru / review / publish kapalı | Uygulanmış |
| Kullanıcı metnini düzenlemeye yönlendirilir | Uygulanmış — açıklama metni ve "Metnimi düzenle" eylemi; tarayıcıda DOM ile doğrulandı |
| Fanout ve bildirime erişilemez | **Yapısal** — Request satırı hiç oluşmaz; `distributeRequestToCompanies` ve `tx.notification.create` yalnız var olan bir Request satırı üzerinden çalışır |

**Bu bölüm hiçbir production iddiası taşımaz.** Yukarıdaki satırlar
`BRANCH-WIRED` kod gerçeğidir; **deploy edilmedi**, **canlı Pro teslim
başarısı ölçülmedi**.

### Yeni bir KB kaydı AÇILMADI

*"Aracımı satmak istiyorum"* girdisinin kategori ve konu türü çözmemesi bir
hata **değildir**: ürün politikası gereği ölçülmüş `UNSUPPORTED_SUPPLY`
sonucudur. Kapsam dışı bir girdinin yönlendirilecek bir talebi yoktur; bu
yüzden kategori ve konu bilerek `UNKNOWN` bırakılır ve gerekçe kanıt olarak
yazılır. Bu turda **hiçbir yeni KB kaydı açılmadı**, **bir KB kaydı kapandı**
(KB-16).

---

## ÖLÇÜM TABANI — 2026-08-25, `3eed002` (istenen hedef / kullanım bağlamı ayrımı) — **YERİNE GEÇTİ**

> **Yerine geçti:** bu bölümün corpus ve invariant sayıları 2026-08-25
> tarihli `a44c23d` ölçümüyle güncellendi (yukarı bakın). Tarihli kanıt
> olarak korunuyor; bugünün gerçeği olarak okunmamalıdır.

Commit: `3eed002` — *fix(requests): distinguish requested target from usage
context* (parent `658dea2`). Bu bölüm, aşağıdaki `80f2bcf` tabanının
**yerine geçer**; o bölüm tarihli kanıt olarak silinmeden duruyor.

**Kategori kapsama corpus'u (108 gerçek talep senaryosu):**
`TOTAL=108 · PASS=95 · KNOWN_FAIL=13 · FAIL=0 · XPASS=0` (iki deterministik
koşu, aynı sonuç). Önceki `PASS=93 · KNOWN_FAIL=15` ölçümü (2026-08-25,
`80f2bcf`) bu ölçümle **yer değiştirdi**; silinmedi.

**Kalan 13 KNOWN_FAIL'in dağılımı:** `RC_RENT=4 · CATEGORY_SPECIFIC=5 ·
RC_SPLIT=3 · RC_NUMBER=1`. `RC_RENT` üçten dörde çıktı: bu bir gerileme
değil, `auto-06`'nın gerçek kusurunun **ilk kez ölçülür hâle gelmesidir**
(aşağıya bakın).

**Anlama invariant bataryası:** `79 passed · 2 failed · 1 known_fail` —
kırmızılar YALNIZ **I22** (KB-11'in kalan başlık yarısı) ve **I23** (KB-14);
known_fail YALNIZ **I25d**. Üçü de bu turda yeniden ölçüldü, **açık kaldı**.

**`REQUEST_BRAIN_MEASURED_READINESS ≈ %88`** (formül: 100 × 95/108) — bu sayı
YALNIZ 108 senaryoluk **talep-beyni corpus'unun** ölçümüdür.
**Bütün Talepo'nun %88 hazır olduğu anlamına GELMEZ.**

**`PRO_END_TO_END_MEASURED_READINESS ≈ %22` — değişmedi.** Beş bileşen:
envelope kategori erişimi (104/108), güvenilir marka (15/108), ürün türü
erişimi (0/108), matching'in `resolvedEntities` okuması (0), tedarikçi
yeteneği (0, `CAPABILITY_NOT_MEASURED`). **Ürünün genel olarak %22 hazır
olduğu anlamına GELMEZ.** Sınırlar bu turda da aynen duruyor: **Matching V3
üretime bağlı değil** (`buildRequestRoutingEnvelope`'un `matching-v3/` dışında
üretim çağrısı yok), **tedarikçi yetkinliği ölçülmedi**, **canlı bildirim
teslimatı ölçülmedi**, **ürün/varlık sinyalleri canlı matching tarafından
okunmuyor**.

### `auto-06` — kategori doğru, işlem türü hâlâ yanlış (RC_RENT KNOWN_FAIL)

Girdi: *"Şirketim için 10 araçlık filo kiralama arıyorum"* (aynı sınıf:
*"10 Clio kiralamak istiyorum"*). Yeniden ölçüm (`3eed002`):
`category = automotive` ✅, `kind = VEHICLE` ✅, **`intent = BUY`** ❌ —
beklenen `RENT`. Cümledeki "kiralama" adı işlem türünü belirlemiyor, sondaki
"arıyorum" fiili kazanıyor.

Bu senaryo S2A ile geçici olarak XPASS verdi, çünkü corpus **niyet eksenini
hiç ölçmüyordu**. Sözleşmeye en dar biçimde `expectedIntent` beklentisi ve
`intentEquals` imzası eklendi; senaryo artık **PASS ya da XPASS DEĞİL**,
`RC_RENT` kök nedeniyle **KNOWN_FAIL**. **Kiralama davranışı üretim kodunda
düzeltilmedi** — bkz. **KB-16**.

Bu satır, `80f2bcf` tabanındaki "auto-06 … `kind` hâlâ PART" satırının
yerine geçer: `kind` düzeldi, kusur işlem türüne kaydı.

### `print-04` ve `print-12` — yalnız kategori/rol tarafı kapandı

| Senaryo | Kapanan | AÇIK kalan |
| --- | --- | --- |
| `print-04` *E-ticaret için karton kutu ürettirmek* | Yanlış `technology` yönlendirmesi düzeldi: `category = printing`, `kind = MANUFACTURED_ITEM`. Legacy kategori fanout'u talebi artık matbaa/ambalaj firmalarına tarıyor — **gerçek kazanım** | `productType` alanı boş kaldığı için kullanıcının yazdığı "karton kutu" bilgisi **tekrar sorulabiliyor** |
| `print-12` *Ambalaj için özel kesim kutu, ölçüler 20x15x10* | `kind` PART → **PRODUCT**, `category = printing`, ürün ifadesi profesyonel metinde korunuyor | `dimensions` alanı boş kaldığı için **"20x15x10" kullanıcıya yeniden soruluyor** |

İkisinde de kapanan şey **kategori/rol kararıdır**; **uçtan uca kullanıcı
deneyimi kapanmadı**. Yazılan değerin alana bağlanmaması ayrı bir kusurdur ve
**KB-15** olarak kayıtlıdır.

**Bu turda kapatılan KB kaydı yok.** İki yeni kayıt açıldı: **KB-15** (yazılı
değer alana bağlanmadığı için soru tekrar soruluyor) ve **KB-16** (kiralama
işlem türü modellenmemiş). Buradaki her sayı **yerel doğrulayıcı ölçümüdür**;
bu bölüm production, deploy ya da gerçek Pro bildirim başarısı hakkında
hiçbir iddia taşımaz.

---

## ÖLÇÜM TABANI — 2026-08-25, `80f2bcf` (tipli sayı-birim otoritesi) — **YERİNE GEÇTİ**

> **Yerine geçti:** bu bölümün corpus ve invariant sayıları 2026-08-25
> tarihli `3eed002` ölçümüyle güncellendi (yukarı bakın). Tarihli kanıt
> olarak korunuyor; bugünün gerçeği olarak okunmamalıdır.

Commit: `80f2bcf` — *fix(requests): classify numeric roles before model
identity* (parent `1042721`). Bu bölüm, aşağıdaki `3f66adb` tabanının
**yerine geçer**; o bölüm tarihli kanıt olarak silinmeden duruyor.

**Kategori kapsama corpus'u (108 gerçek talep senaryosu):**
`TOTAL=108 · PASS=93 · KNOWN_FAIL=15 · FAIL=0 · XPASS=0` (iki deterministik
koşu, aynı sonuç). Önceki `PASS=91 · KNOWN_FAIL=17` ölçümü (2026-08-25,
`3f66adb`) bu ölçümle **yer değiştirdi**; silinmedi.

**Kalan 15 KNOWN_FAIL'in dağılımı:** `CATEGORY_SPECIFIC=8 · RC_RENT=3 ·
RC_SPLIT=3 · RC_NUMBER=1` — her biri fixture'da kök neden + makine
doğrulanabilir imzayla kayıtlı.

**Tam kapanan iki senaryo:** `baby-02` (*Oto koltuğu arıyorum 9-36 kg* —
ağırlık aralığı artık ekran boyutu üretmiyor, başlık "9"a bozulmuyor) ve
`health-04` (*Klinik için steril eldiven arıyorum, 100 kutu* — miktar birimi
üretim talebi kurmuyor; `kind=PRODUCT`, `quantity=100`). İkisi de XPASS
olarak ölçüldü, ardından fixture'daki `knownIssue` kayıtları kaldırıldı.
**Bu iki senaryo bir KB kaydına karşılık gelmiyor:** belge KB-1…KB-14
kayıtlarında `screenSize`, "9-36 kg", "100 kutu" ve MANUFACTURED_ITEM
sınıfları arandı, eşleşen kayıt bulunamadı. Bu turda **hiçbir KB kaydı
kapatılmadı** — isim benzerliğiyle kapatma yapılmadı.

**Kısmen iyileşen ama AÇIK kalan beş senaryo** (yüzdenin arkasına
saklanmamalıdır; hiçbiri ÇÖZÜLDÜ değildir):

| Senaryo | Bu commit'te düzelen | AÇIK kalan gerçek kök |
| --- | --- | --- |
| `auto-11` *Araba lastiği arıyorum 205/55 R16* | `envelope.model` sızıntısı temizlendi, `tireSize = "205/55 R16"` doldu | Taksonomi alias'ı ("lastiği" → Lastik düğümü) ve lastik ailesinin `kind` kararı — hâlâ VEHICLE |
| `furn-07` *Yemek masası arıyorum 6 kişilik ahşap* | Yanlış `model="6"` ve "6" başlığı temizlendi, `seatingCapacity` tutuluyor | "ahşap" malzeme çıkarımı yok; malzeme kullanıcıya yeniden soruluyor |
| `auto-06` *Şirketim için 10 araçlık filo kiralama* | `quantity = 10` yakalanıyor | Kiralama işlem türü modellenmemiş; `kind` hâlâ PART |
| `appl-02` *İnverter klima arıyorum 12000 BTU* | `capacityBtu = 12000` tutuluyor | "İnverter" hâlâ parça alanına yazılıyor |
| `mach-05` *Torna tezgahı için yedek parça* | `model="tezgahı"` sızıntısı temizlendi | Machinery taksonomi boşluğu + kategori yönlendirmesi (automotive'e gidiyor) |

**Marka güven metrikleri (değişmedi):** `BRAND_PRESENT = 15/108` ve
`BRAND_ROUTABLE_TRUSTED = 15/108`. Yeni model sızıntısı: **0**. Katalog
modeli kaybı: **0**. `USER_ASSERTED` marka kaybı: **0**.

**`REQUEST_BRAIN_MEASURED_READINESS ≈ %86`** (formül: 100 × 93/108) — bu
sayı YALNIZ 108 senaryoluk **talep-beyni corpus'unun** ölçümüdür.
**Bütün Talepo'nun hazırlık yüzdesi DEĞİLDİR.**

**`PRO_END_TO_END_MEASURED_READINESS ≈ %22` — değişmedi.** Beş bileşenli
ölçülen Pro hattı metriği: envelope kategori erişimi (104/108), güvenilir
marka (15/108), ürün türü erişimi (0/108), matching'in `resolvedEntities`
okuması (0) ve tedarikçi yeteneği (0, `CAPABILITY_NOT_MEASURED`). Sayı-birim
dilimi bu bileşenlerin hiçbirine dokunmadı; bu yüzden sabit kalması
beklenen sonuçtur. **Ürünün genel olarak %22 hazır olduğu anlamına
gelmez.** Matching entegrasyonu, tedarikçi yetkinliği ve bildirim teslimatı
hâlâ **ölçülmemiş / bağlanmamış** durumdadır.

**Anlama invariant bataryası:** `74 passed · 2 failed · 1 known_fail` —
kırmızılar YALNIZ **I22** (KB-11'in kalan başlık yarısı) ve **I23** (KB-14,
"ön ön far" bitişik tekrarı); known_fail YALNIZ **I25d**. Üçü de bu turda
yeniden ölçüldü ve **açık kaldı**; bu dilimin kapsamına girmediler.

**Bu turda testlerle kilitlenen kalıcı sözleşmeler:**

- **I44a — sayı-birim truth table:** bir sayının görevini bağlamı ve birimi
  belirler. Ayrışan roller: `tireSize`, oturma/kişi kapasitesi (`seating`),
  `quantity`, BTU kapasitesi, ağırlık, `screenSize`, `modelYear` ve
  doğrulanmış model jetonu.
- **I44b:** aynı sayı span'i çelişen iki exact role yazılamaz.
- **I44c/I44e:** miktar, ağırlık, kapasite veya ölçü span'i `envelope.model`
  olamaz; birim/bağlam yokken `screenSize` oluşamaz; çıplak sayı exact model
  olamaz.
- **I44d:** gerçek modeller korunur — `C180`, `SM 74`, `Goody Plus`,
  `A55 D`, `Clio` (ve `Passat`, `iPhone 15 Pro`).
- **I44f:** miktar biriminin ürün adı ("100 kutu" içindeki *kutu*) üretim
  niyeti kuramaz; açık üretim fiili davranışı korunur.
- **I44g:** doğrulanmış bir markayı izleyen ürün veya parça kelimesi, sırf
  markadan sonra geldiği için model olamaz ("Bosch pompa" → `model = null`,
  marka ve parça alanları korunur).

Buradaki her sayı **yerel doğrulayıcı ölçümüdür**; bu bölüm production,
deploy ya da gerçek Pro bildirim başarısı hakkında hiçbir iddia taşımaz.

---

## ÖLÇÜM TABANI — 2026-08-25, `3f66adb` (kanıta dayalı marka otoritesi) — **YERİNE GEÇTİ**

> **Yerine geçti:** bu bölümün corpus ve invariant sayıları 2026-08-25
> tarihli `80f2bcf` ölçümüyle güncellendi (yukarı bakın). Tarihli kanıt
> olarak korunuyor; bugünün gerçeği olarak okunmamalıdır.

Commit: `3f66adb` — *fix(requests): govern brand evidence without losing
intent* (parent `c440f69` = 108 senaryoluk kategori kapsama tabanı,
`verify-category-coverage-v1`).

**Kategori kapsama corpus'u (108 gerçek talep senaryosu):**
`TOTAL=108 · PASS=91 · KNOWN_FAIL=17 · FAIL=0 · XPASS=0`

**Kapanan kök neden aileleri:** `RC_BRAND = 0` (sahte marka üretimi — RAM,
Ticari, Torna, Kompresör, Tekerlekli, Toptan, Kürek, Çelik, Logolu,
E-ticaret artık kesin marka olamıyor) ve `RC_COMPOSER = 0` (bağlaçsız
cümlede öznesiz profesyonel metin). **Kalan 17 KNOWN_FAIL'in dağılımı:**
`CATEGORY_SPECIFIC=9 · RC_RENT=3 · RC_SPLIT=3 · RC_NUMBER=2` — her biri
fixture'da kök neden + makine-doğrulanabilir imzayla kayıtlı.

**Marka güven metrikleri:** `BRAND_PRESENT = 15/108` ve
`BRAND_ROUTABLE_TRUSTED = 15/108` — routing envelope'a ulaşan HER marka
denetlenebilir kanıt etiketi taşıyor (`VERIFIED_CATALOG` ya da
`USER_ASSERTED`). Katalog markası kaybı: **0**. Kullanıcı beyanlı marka
kaybı: **0** ("eufy marka bebek arabası" küçük harfe rağmen USER_ASSERTED
çözülüyor; sözdizimsiz "Nordex klima" tasarım gereği yalnız CANDIDATE
kalır ve metinden silinmez).

> **BU KURAL YERİNE GEÇTİ / SUPERSEDED (`7aa6990`, 2026-08-27).** Yukarıdaki
> "routing envelope'a ulaşan HER marka denetlenebilir kanıt etiketi taşıyor"
> cümlesi, `BRAND_ROUTABLE_TRUSTED`'ın **anahtar varlığıyla** sayılmasının
> kaynağıdır ve Talepo'nun kendi `INFERRED` çıkarımını da trusted yapıyordu.
> Kanıtın MEVCUT olması ile yönlendirmede GÜVENİLİR olması **iki ayrı
> metriktir**; güven kanonik otorite merdiveninden okunur. Tarihsel ölçüm
> silinmedi; **artık geçerli readiness otoritesi DEĞİLDİR.** Geçerli değer:
> `BRAND_EVIDENCE_PRESENT = 16/108`, `BRAND_ROUTABLE_TRUSTED = 7/108`.

**`REQUEST_BRAIN_MEASURED_READINESS ≈ %84`** — bu, YALNIZ 108 senaryoluk
talep-beyni corpus'unun ölçümüdür (formül: 100 × 91/108; KNOWN_FAIL paya
girmez). **Bütün Talepo'nun hazırlık yüzdesi DEĞİLDİR.**

**`PRO_END_TO_END_MEASURED_READINESS ≈ %22`** — beş bileşenli ölçülen Pro
hattı metriğidir: envelope kategori erişimi (104/108), güvenilir marka
(15/108), ürün türü erişimi (0/108), matching'in `resolvedEntities`
okuması (0) ve tedarikçi yeteneği (0, `CAPABILITY_NOT_MEASURED`). Düşük
olması marka düzeltmesinin başarısızlığı değildir; product routing,
matching entegrasyonu, tedarikçi yeteneği ve canlı bildirim bileşenlerinin
henüz ölçülmemiş/0 olmasındandır. **Ürünün genel olarak %22 hazır olduğu
anlamına gelmez.**

**Anlama invariant bataryası:** `67 passed · 2 failed · 1 known_fail` —
kırmızılar YALNIZ **I22** (KB-11'in kalan başlık yarısı) ve **I23**
(KB-14, "ön ön far" bitişik tekrarı); known_fail YALNIZ **I25d**'nin
"koltuk destek mekanizması" yarısı ("destek ayağı" yarısı bu commit'le
kapandı).

**Yerine geçme notu:** 2026-08-24 tarihli KB-11/KB-12/KB-13 durum satırları
ve TRIAGE'daki `verify-semantic-request-subject` satırı bu ölçümle
**güncellendi** (aşağıda kayıt içlerinde); o günkü ölçümler silinmedi,
tarihli kanıt olarak duruyor. Production/deploy durumu hakkında bu bölüm
hiçbir iddia taşımaz — buradaki her sayı yerel doğrulayıcı ölçümüdür.

---

## KB-1 — Yedek parça talebinde uyumlu araç kimliği kayboluyor

| Alan | Değer |
| --- | --- |
| Doğrulayıcı | `apps/web/scripts/verify-browse-semantic-closure-v1.ts` |
| Kırık kontroller | `B facts uyumlu marka/model` (satır 240), `B parent entity VEHICLE (compatibility)` (satır 246) |
| Bugünkü sonuç | `pass=37 fail=2` — **yeniden ölçüm 2026-08-25, HEAD `7bbe0c9`: değişmedi**, aynı iki kontrol kırmızı |
| Ne zamandan beri | `b0e9a22` — *feat(requests): add guided request composer v2*, 2026-08-21. Bir önceki commit `0975ab9`'da doğrulayıcı `pass=39 fail=0` idi (2026-08-23'te bisect ile ölçüldü: 192 commit'lik aralık ikili aramayla daraltıldı). |
| Kapanış ölçüsü | `verify-browse-semantic-closure-v1` → **`pass=39 fail=0`** (regresyon öncesi `0975ab9`'da ölçülen değer). Ayrıca browse yolunda `requestSubject.parentEntity.kind = VEHICLE`, uyumluluk **markası ve modeli** görünür, istenen parça ile üst araç rolleri karışmaz. |
| Kapsam | Yalnız otomotiv "yedek parça" akışı. Marka kolonları, taksonomi ve talep yayınlama yollarıyla ilgisi yok. |

**Beklenen:** Alfa Romeo 156 için yedek parça talebinde, tekrar okunan durumda
(a) anlaşılan bilgiler tablosunda `brand` ve `model` satırları "Uyumlu …"
etiketiyle görünmeli, (b) `state.understanding.requestSubject.parentEntity.kind`
`"VEHICLE"` olmalı.

**Gözlenen:** Tabloda yalnız `Talep türü=Yedek parça; Uyumlu marka=Alfa Romeo;
Parça=yedek parça` var — `model` satırı hiç üretilmiyor; `parentEntity` de
`VEHICLE` değil. Yani parçanın uyumlu olduğu aracın modeli, yeniden okumada
düşüyor.

**Şüpheli alan (doğrulanmadı):** `b0e9a22` composer v2 ile birlikte
`src/lib/request-composer/build-state.ts` (parentEntity → alan eşlemesi,
satır 245-253) ve `src/lib/request-understanding/semantic-subject.ts`
(`parentEntity` üretimi, satır 398-402) değişti. Kök neden aranmadı.

**Durum:** Açık, ayrı iş kalemi. Bu kayıt 2026-08-23'te marka kolonu çalışması
sırasında düşüldü; o çalışmanın kapsamına girmiyor ve onun sebep olduğu bir
gerileme değil (aynı hata `c5562bd` öncesinde de vardı).

## KB-2 — Hybrid UI doğrulayıcısı eski ağaç şeklini bekliyor

> **KAPANDI (2026-09-01, 98+ Faz I).** `verify-talep-hybrid-ui-v1` artık
> **97 passed / 0 failed**. KB-2a/2b bayat beklentileri yeni ağaca ve
> gerçek etikete güncellendi (Donanım hoist yolları, cep-telefonu yaprağı,
> "Fark etmez" fact değeri, laptop marka kolonu pazar-verisi otoritesine
> hizalandı — Dell pazar kaynağında yok, metin yolunda çıkarımı sürüyor).
> KB-2c (Bosch çift "için") beklenti DEĞİŞTİRİLMEDEN yeşile döndü —
> compose zincirindeki önceki eksen düzeltmeleri metni onarmış; kayıt
> sözleşmesi gereği kapandı.

| Alan | Değer |
| --- | --- |
| Doğrulayıcı | `apps/web/scripts/verify-talep-hybrid-ui-v1.ts` |
| Bugünkü sonuç | `91 passed, 6 failed` |

Altı hata iki ayrı sınıftan geliyor ve bunlar **aynı işlem görmemelidir**
(kurucu, 2026-08-23): bayat beklenti kodun doğruluğu hakkında hiçbir şey
söylemez, ürün hatası ise düzeltilmesi gereken gerçek bir kusurdur. Beklenti
güncellemesiyle aynı commit'e gömülen bir ürün hatası, güncelleme sırasında
sessizce yeşile döner. Bu yüzden aşağıda ayrı kayıtlar hâlinde duruyorlar.

### KB-2a — Donanım hoist'i sonrası eskimiş beklentiler (kod doğru)

| Alan | Değer |
| --- | --- |
| Kırık kontroller | `32 TV brands include Samsung/LG/Tümü`, `32 phone brands include Apple/Samsung`, `32 laptop brands include HP/Dell/Lenovo`, `32 phone leaf is Cep Telefonu not Akıllı telefon` |
| Ne zamandan beri | `3cf4d74` (2026-08-23, *feat(browse): hoist Donanım groups, product-relevant brand columns*). Bir önceki commit `bf63264`'te doğrulayıcı `95 passed, 2 failed` idi. |
| Sınıf | Bayat beklenti — ürün hatası **değil** |

Marka kontrolleri bugün marka değil kategori grubu listesi görüyor ("Yazılım
Geliştirme, Web Sitesi, Ağ ve Modem…"), çünkü Donanım hoist edildikten sonra o
seviyede marka kolonu yok — kolon artık ürün yaprağının altında açılıyor. Ağaç
şekli bilerek değişti; doğrulayıcı eski şekli arıyor.

**Yapılacak:** Beklentiler yeni ağaca göre güncellenir — kontroller marka
kolonunu ürün yaprağının (`…:tv-ve-goruntu:televizyon` gibi) altında aramalı.
Kolonun o üst seviyeye geri getirilmesi düşünülmüyor.

### KB-2b — "Farketmez" etiketi "Tümü" oldu (kod doğru)

| Alan | Değer |
| --- | --- |
| Kırık kontrol | `6 ANY visual Farketmez` |
| Ne zamandan beri | En az `6d6bfb7` (2026-08-22); daha eskisi ölçülmedi |
| Sınıf | Bayat beklenti — ürün hatası **değil** |

Etiket kurucu kararıyla "Tümü" olarak değiştirildi, doğrulayıcı eski etiketi
arıyor. **Yapılacak:** beklenti "Tümü"ye güncellenir.

### KB-2c — Bosch cümlesinde marka ve "için" iki kez üretiliyor (GERÇEK ÜRÜN HATASI)

| Alan | Değer |
| --- | --- |
| Kırık kontrol | `37 Bosch compose no duplicate pompa clause` |
| Ne zamandan beri | En az `6d6bfb7` (2026-08-22); daha eskisi ölçülmedi |
| Sınıf | **Ürün hatası** — beklenti güncellemesine gömülmeyecek |

**Beklenen:** Bosch marka + çamaşır makinesi + pompa parçası seçildiğinde
üretilen talep metni markayı bir kez, "için" bağlacını bir kez içermeli.

**Gözlenen:** `bosch için bosch çamaşır makinesi için pompa arıyorum` — marka
iki kez, "için" iki kez. Kullanıcının gördüğü metin bu.

**Durum:** Açık, ayrı iş kalemi. Marka kolonu çalışmasının kapsamına girmiyor;
onun sebep olduğu bir gerileme de değil. KB-2a/2b beklentileri güncellenirken
bu kontrol **kırmızı bırakılacak** — yeşile dönerse metin gerçekten düzelmiş
demektir, o zaman bu kayıt kapanır.

**Durum (KB-2 geneli):** `c5562bd` commit mesajındaki "full battery green"
ifadesi bu iki doğrulayıcıyı (`verify-talep-hybrid-ui-v1`,
`verify-browse-semantic-closure-v1`) kapsamıyordu.

## KB-3 — Tek gerçek pazar verisinin üreteci depoda yok

| Alan | Değer |
| --- | --- |
| Etkilenen dosya | `data/taxonomy-sources/mediamarkt-product-brands.json` (çıktı olarak commit edilmiş) |
| Kayıp üreteç | `build-product-brands.mjs` — depoda hiçbir yerde yok |
| Tespit | 2026-08-23, marka kolonu denetimi |
| Sahibi | Açık; kurucu kararına kadar yeniden yazılmayacak |

**Ne var:** Dosya 42.498 MediaMarkt ürününden türetilmiş, **35 ürün tipi** için
gerçek marka dağılımı taşıyor. Sistemdeki ürün tipi bazlı tek gerçek pazar
verisi budur; `product-brands.ts` bütünüyle bu dosyayı okur.

**Ne yok:** Bu dosyayı üreten script. Bunun üç somut sonucu var:

1. **Envanter güncellenemez.** MediaMarkt kataloğu değiştiğinde dosya elle
   düzenlenmedikçe eskimeye devam eder ve eskidiği hiçbir yerde görünmez.
2. **Yöntem başka kaynağa uygulanamaz.** e-bebek / Koçtaş / Makinecim
   hasatlarında ürün tipi → marka kırılımı eksik olduğu için o kategorilerde
   kolon küratörlü listelerden besleniyor. Aynı çıkarımı o kaynaklara uygulamak
   isteseydik, uygulanacak kod elimizde değil.
3. **Türetme kuralları denetlenemez.** Hangi eşik altında marka elendi, ürün
   adı hangi kurala göre ürün tipine bağlandı, "toplam" alanı neyi sayıyor —
   hiçbiri doğrulanabilir değil. Dosyadaki sayılar bugün tek başına otorite.

**Bu tek dosyaya bağlı olan (ölçüm 2026-08-23):**

| Kategori | Ürün yaprağı | MediaMarkt kolonu | Küratörlü kolon |
| --- | --- | --- | --- |
| technology | 113 | **41** | 0 |
| appliances | 97 | **19** | 0 |
| home-kitchen | 141 | 0 | 28 |
| baby | 128 | 0 | 38 |
| furniture | 236 | 0 | 134 |
| machinery | 305 | 0 | 135 |

Yani `technology` ve `appliances` kategorilerinin marka kolonu **tamamen** bu
dosyaya bağlı (60 yaprak); dosya kaybolursa bu iki kategoride kolon toptan
kapanır. `home-kitchen` kuralları `product-brands.ts`'te tanımlı olsa da
(buzdolabı, fırın, süpürge…) o yaprakların hiçbiri MediaMarkt anahtarına
düşmüyor — bu kategorideki 28 kolonun tamamı küratörlü.

**Durum:** Açık, ayrı iş kalemi. Kurucu kararı (2026-08-23): script şimdi
yeniden yazılmayacak, önce kayıp olduğu kayda geçecek.

## KB-4 — "Uydu ve Kablo TV" yaprağı ürün değil, alan adı

| Alan | Değer |
| --- | --- |
| Düğüm | `tax:technology:donanim:tv-ve-goruntu:uydu-ve-kablo-tv` |
| Bugünkü tip | `PRODUCT_TYPE`, çocuğu yok |
| Kaynak | `google-product-taxonomy-tr`, *kurucu onayı 2026-08-23* (`29a004e`) |
| Tespit | 2026-08-23, ağaç geneli hizmet yaprağı taraması |
| Bu turda yapılan | Yanlış marka kolonu kapatıldı (aşağıya bak) |
| Bu turda YAPILMAYAN | Yaprağın düşürülüp gerçek çocuklarının eklenmesi |

**Sorun.** Google TR taksonomisinde bu düğümün altında iki gerçek ürün var
(uydu alıcısı, kablo TV kutusu); bize **yapraksız alan adı** olarak indi.
Kendisi satın alınabilir bir nesne değil, bir abonelik/donanım alanının adı.

**Yarısı düzeltildi (bu turda, `product-brands.ts`).** Türkçe baş isim kuralı
adın sonunu tuttuğu için yaprak `"tv"` kalıbına düşüyor ve **televizyonun
MediaMarkt marka listesinin birebir aynısını** alıyordu: Samsung, LG, TCL, Onvo,
Philips, Grundig, Peaq, Axen, İsy, Sony, Vestel, Xiaomi, Havit. Samsung uydu
aboneliği satmaz. Çıplak `"tv"` kalıbı kaldırıldı; ölçüm, bu kalıbın tüm ağaçta
yalnız bu yaprağı tuttuğunu ve gerçek televizyon yaprağının `"televizyon"`
kalıbıyla zaten eşleştiğini gösterdi — kaldırmanın maliyeti yok. Koruyucu:
`I11h`.

**Kalan iş.** Yaprağı düşürüp Google'daki iki gerçek çocuğunu ürün olarak
eklemek. Bu bir **taksonomi değişikliğidir** ve düğüm sayılarını (2151/1862)
oynatır; bu yüzden marka kolonu turundan ayrı tutuldu (kurucu, 2026-08-23).

**Sınıf tanımı — ikinci örnek için aranacak şey (KB-4).** Bu tek bir yaprak hatası
değil, bir sınıfın ilk örneği: **baş ismi bir ürün pazarıyla çakışan, kendisi
ürün olmayan yaprak.** Türkçede tamlamanın başı sonda olduğu için böyle bir ad
ürün eşleştiricisinin kalıbına tam oturur ve o pazarın markalarını sessizce
devralır. Ağaç geneli tarama bugün **başka örnek bulamadı** (hizmet/abonelik
yapraklarının tamamı doğru tiplenmiş `SERVICE_TYPE` ve doğru ebeveyn altında).
Bu yüzden invariant sınıf düzeyinde **yazılmadı** — tek örnekli bir sınıfa kural
yazmak erken (kurucu kararı). `I11h` şimdilik yalnız bu yaprağı tutuyor. İkinci
örnek çıktığında sınıf invariantı yazılır.

## KB-5 — Bildirim doğrulayıcısı çağrının metnini arıyor, davranışını değil

| Alan | Değer |
| --- | --- |
| Doğrulayıcı | `apps/web/scripts/verify-notifications-v1.ts` |
| Kırık kontrol | `single mark read before redirect` (satır 224-227) |
| Bugünkü sonuç | `50 passed, 1 failed` |
| Ne zamandan beri | `3f67103` — *fix(dev): unbreak npm run dev and render-time revalidation*, 2026-08-22. Bir önceki commit `48e2b09` yeşildi (bisect ile ölçüldü, sınır iki uçta da doğrudan doğrulandı). |
| Sınıf | **Bayat beklenti** — kod doğru |

**Beklenen:** Bildirime tıklanınca yönlendirmeden önce okundu işareti tam bir
kez atılmalı.

**Gözlenen:** Davranış aynen böyle; kırılan yalnız kontrolün kendisi. Kontrol
kaynak metninde birebir `markNotificationAsRead(user.id, notification.id)`
dizisini arıyor. `3f67103` render sırasında `revalidatePath` çağrısını
kaldırmak için çağrıya üçüncü bir argüman ekledi:
`markNotificationAsRead(user.id, notification.id, { revalidate: false })`.
Dizi artık birebir tutmuyor, çağrı hâlâ tek ve hâlâ yönlendirmeden önce.

**Kök neden (doğrulandı):** Kontrol davranışı değil kaynak metnini ölçüyor.
Argüman eklemek gibi zararsız bir değişiklik onu kırıyor.

**Yapılacak:** Beklenti `markNotificationAsRead(user.id, notification.id`
öneki (veya çağrı sayımı) hâline getirilir. İkinci sözleşme — "Pro sessizce
kaçmasın" — bu kırmızıdan **etkilenmiyor**; tıklama akışı sağlam.

## KB-6 — Faz 4C faturalama: iki kırmızı, iki AYRI sınıf

| Alan | Değer |
| --- | --- |
| Doğrulayıcı | `apps/web/scripts/verify-phase4c-billing-v1.ts` |
| Bugünkü sonuç | `33 passed, 2 failed` |

İki hata aynı işlem görmemelidir (KB-2'deki gerekçenin aynısı): biri gerçek bir
ödeme yolu kusuru, diğeri yalnız boşluk hassasiyeti.

### KB-6a — ~~GERÇEK HATA~~ → **BAYAT BEKLENTİ** (yeniden sınıflandırıldı, ÇÖZÜLDÜ)

| Alan | Değer |
| --- | --- |
| Kırık kontrol | `2 plan mapping` |
| Ne zamandan beri | `d7839b0` (2026-08-16); sınır iki uçta doğrudan doğrulandı |
| İlk sınıflandırma | ~~Ürün hatası — ödeme yolu~~ **YANLIŞTI** |
| Doğru sınıf | **Bayat beklenti** — kod doğru |
| Durum | **Kapandı** 2026-08-23: beklenti güncellendi, kontrol yeşil |

**Neden yanlış sınıflandırıldı.** `resolvePlanTierFromProviderPriceId` mock
dalı `d7839b0`'da üç tier'dan yalnız `PROFESSIONAL`'a daraltılmıştı ve
**yanında gerekçe yoktu**. Bisect bunu "ödeme yolunda gerileme" gibi gösterdi;
kayda öyle geçti ve düzeltme onayı alındı. Kurucu düzeltmeyi durdurdu:

> **Premium ve Kurumsal paketler üründen kaldırıldı; tek paket var, o da
> Profesyonel.** `d7839b0`'daki daraltma kaza değil, bu kararın kod
> karşılığıydı.

Yani `mock_price_PREMIUM` için `null` dönmesi **doğru davranıştır**. Kırık olan
doğrulayıcının beklentisiydi — hâlâ üç paketli dünyayı bekliyordu.

**Yapılan:** `plan-mapping.ts`'e **dokunulmadı** (değişiklik geri alındı).
`verify-phase4c-billing-v1` "2 plan mapping" tek Profesyonel paketi bekleyecek
şekilde güncellendi ve kaldırılan tier'ların `null` dönmesini açıkça sınıyor —
böylece paketlerin sessizce geri gelmesi de gerileme sayılır.

**Asıl kusur burada değil, kayıttaydı.** Karar 2026-08-16'da hiçbir yere
yazılmamıştı; kodda yalnız gerekçesiz bir daraltma kaldı. Bu yüzden altı gün
sonra hata sanıldı ve kaldırılan iki paket az kalsın ürüne geri döndü. Karar
şimdi `docs/ai-handoff/11-DECISION-LOG.md` → *Karar D* olarak mühürlendi.

**Ders (genel):** Gerekçesiz bir daraltma, altı ay sonra biri tarafından
"düzeltilir". Kapsam kaldıran her ürün kararı karar kaydına, kod karşılığı
(commit) ile birlikte yazılmalıdır.

### KB-6b — Şema kontrolü boşluk hizalamasına takılıyor (kod doğru)

| Alan | Değer |
| --- | --- |
| Kırık kontrol | `23 duplicate credit event` (satır 200-205) |
| Ne zamandan beri | `0db561c` — *feat(admin): integrate recovered operations foundation*, 2026-08-16. `0db561c^` (`43068a7`) yeşildi. |
| Sınıf | **Bayat/kırılgan beklenti** — kod doğru |

**Beklenen:** `prisma/schema.prisma` içinde `providerEventId String? @unique`.

**Gözlenen:** Şemada alan **var ve gerçekten `@unique`**, yalnız prisma format
hizalamasıyla araya boşluk girmiş:
`providerEventId String?               @unique`. Yani mükerrer kredi olayını
engelleyen benzersiz indeks yerinde; kırılan yalnız birebir dize araması.

**Yapılacak:** Beklenti boşluğa duyarsız hâle getirilir (regex ya da şema
parse). Garanti zaten sağlanıyor.

## KB-7 — Talep yayınlama doğrulayıcısı veritabanı olmadan asla yeşil olamaz

| Alan | Değer |
| --- | --- |
| Doğrulayıcı | `apps/web/scripts/verify-request-publish-v1.ts` |
| Kırık kontrol | `live createRequest` (satır 260-264) |
| Bugünkü sonuç | `16 passed, 1 failed` |
| Ne zamandan beri | **ÖLÇÜLMEDİ — ve bisect anlamsız** (aşağıya bak) |
| Sınıf | **Ortam eksiği** — kod hakkında bilgi vermiyor |

**Gözlenen:** `PrismaClientKnownRequestError: connect ECONNREFUSED
postgresql://…`. `DATABASE_URL` tanımlı ama veritabanı ayakta değil.

**Neden bisect edilmedi (kurucuya not).** Bu kontrol her commit'te kırmızı
olur; ölçtüğü şey kodun değil, çalıştıran makinenin durumudur. Bisect yalnız
"veritabanının ne zaman kapandığını" bulurdu. Kurucunun bu doğrulayıcıya
yüklediği **birinci sözleşme — "alıcı engellenmesin"** bu yüzden bugün
**ölçülmüyor**: yerelde bu satır sözleşme hakkında hiçbir şey söylemiyor.

**İkinci kusur (asıl mesele).** Doğrulayıcı veritabanı yokken de **başarısız
sayıyor**, atlamıyor:

```ts
if (!hasDb) {
  check("live publish skipped (no DATABASE_URL)", false, "env missing");
  return;
}
```

Yani bu script tanım gereği veritabanı olmadan yeşil olamaz. Bir doğrulayıcının
"ölçemedim" ile "ölçtüm, bozuk" durumlarını aynı renge boyaması, bu deponun
ölçüm dürüstlüğü kuralının ihlalidir — atlanan kontrol *atlandı* diye
raporlanmalı, `fail` diye değil.

**Yapılacak:** (1) Canlı bölüm `skipped` olarak raporlanır, `fail` olarak
değil; (2) sözleşmenin gerçekten ölçülmesi için veritabanlı bir koşu ortamı
gerekir. İkisi de ayrı iş kalemi.

## KB-8 — Bir doğrulayıcı izlenen bir dosyaya yazıyor

| Alan | Değer |
| --- | --- |
| Doğrulayıcı | `apps/web/scripts/verify-catalog-transmissions-v2c.ts` (satır 500-509, `allowNetwork: true` ile canlı sonda) |
| Yazdığı dosya | `data/catalog-ingestion/sources/registry.status.json` (git tarafından izleniyor) |
| Yazma yolu | `src/lib/knowledge/ingestion/adapters/automotive-epa-fueleconomy.ts:225` → `markSourceStatus("auto-epa-fueleconomy", "ACTIVE", { persist: true })` → `source-registry.ts:498` `writeFileSync` |
| Tespit | 2026-08-23, taban ölçümü sırasında |
| Sınıf | **Doğrulayıcı hijyeni** — ürün hatası değil |

**Ne oluyor:** Canlı sonda ağa çıkabildiğinde EPA kaynağını `ACTIVE` işaretler
ve durum dosyasını yeni `updatedAt` / `lastCheckedAt` damgalarıyla diske yazar.
Ağ engelliyse yazmaz — yani **her koşuda değil, bazen**.

**Neden kayda değer (kurucu, 2026-08-23): doğrulayıcı read-only olmalıdır.**
Bugün bu durum taban ölçümünü az kalsın bozuyordu: mevcut iş `git stash` ile
kenara alınıp batarya `c5562bd`'de yeniden çalıştırıldı; o koşu bu dosyayı
değiştirdi ve `stash pop` sonrası değişiklik çalışma ağacına karıştı. Fark
yalnız zaman damgası olduğu için görülüp geri alındı, ama içerik farkı olsaydı
sessizce commit'e girebilirdi. Yazan bir doğrulayıcı, "bu kırmızı benden mi
geldi" sorusunun cevabını üreten yöntemin ta kendisini kirletir.

**Yapılacak:** Canlı sonda `persist` olmadan çalışmalı (ya da doğrulayıcı
koşularında persist kapatan bir bayrak). Ayrı iş kalemi.

## KB-9 — Doğrulayıcılar ortak veritabanına yazabiliyordu (KAPATILDI)

| Alan | Değer |
| --- | --- |
| Etkilenen | `verify-request-publish-v1`, `verify-my-requests-surface-v1`, `verify-personal-saved-search-alert-ownership-v1`, `verify-offer-inbox-scope-v1`, `verify-phase4b-soft-launch-v1` |
| Mekanizma | `src/lib/verification/db-guard.ts` |
| Koruyucu | `I15` |
| Durum | **Kapandı** 2026-08-23 |

**Neydi.** `apps/web/.env` Tuğrul ile **ortak kullanılan Supabase pooler'ına**
bakıyor. Yukarıdaki beş doğrulayıcı gerçek prisma istemcisiyle `Request`,
`User`, `Company`, `SavedSearch` satırları oluşturuyordu. Veritabanı
2026-08-23 sabahına kadar kapalıydı (`ECONNREFUSED`), bu yüzden yazımlar
sessizce başarısız oluyordu — **bizi koruyan şey bir kural değil, bir
arızaydı.** Veritabanı gün içinde açıldı.

**Kapatma biçimi: konvansiyon değil mekanizma.** Üç koşul birden aranır; biri
eksikse prisma **import bile edilmez**, bağlantı denenmez, sonuç NOT-MEASURED
olur:

1. `TALEPO_VERIFY_ALLOW_DB=1` açıkça verilmiş,
2. host bir test kalıbına uyuyor (`localhost`, `127.0.0.1`, `*test*`, `*staging*`),
3. host yasak listede değil — `pooler.supabase.com`, `supabase.co`, `rds.amazonaws.com`, `neon.tech`, `prod`, `production` **adıyla** listede.

Bayrak verilse bile ortak host reddedilir; red gerekçesi yasak host'u adıyla
söyler. `verify-fanout-telemetry-v1` taramada çıktı ama **yanlış pozitif**:
sahte bağlantı dizgisi kurup kaynak metni üzerinde dize kontrolü yapıyor.

**`verify-offer-inbox-scope-v1` hakkında — bu bir gerileme DEĞİLDİR.**
Sayı `48 passed` → `0 passed, ÖLÇÜLMEDİ` oldu. O 48 kontrol **ortak veriye
yazarak** yeşil oluyordu; yani meşru kapsam zaten **0**'dı ve 48 sayısı
gerçekte var olmayan bir güvenceyi temsil ediyordu. Kaybedilen kapsam değil,
geri alınan sahte güvencedir. Gerçek kapsam ancak bir test veritabanı
bağlandığında **ilk kez** oluşacaktır.

**Kalan iş:** test veritabanı (ayrı Supabase test projesi/branch). Bağlanana
kadar bu beş doğrulayıcının canlı bölümleri ölçülmez — ve bu, ortak veriye
yazmaktan iyidir.

## KB-10 — Beyaz eşya parçasında cihaz adı cümleden düşüyor — **ÇÖZÜLDÜ**

| Alan | Değer |
| --- | --- |
| Sınıf | **GERÇEK ÜRÜN HATASI** — bayat beklenti değil |
| Ne zamandan beri | **ÖLÇÜLMEDİ** (bisect yapılmadı) |
| Tespit | 2026-08-24, KB-2c düzeltmesi sırasında görünür oldu |
| **Durum** | **ÇÖZÜLDÜ** — `bac6d20d56c0f44f1ae80c5509cf185a4df3caf7` |
| Koruyucu | `I17` (`verify-understanding-invariants-v1`) |

**Beklenen:** "Bosch çamaşır makinesi için pompa arıyorum" girdisinde üretilen
metin, parçanın hangi cihaza ait olduğunu taşımalı.

**Gözlenen (düzeltmeden önce):** `Bosch için pompa arıyorum.` — "çamaşır
makinesi" düşüyordu.

### Kök neden — ilk kayıt YANLIŞTI, ölçümle düzeltildi

> ⚠️ Bu kaydın ilk hâli kök nedeni **`compose-text.ts:533`** (o günkü
> numaralandırmayla `compatibility_part` dalı) diye gösteriyordu. **Bu yanlış ve
> eksikti** ve kod okunarak yazılmıştı, ölçülerek değil. Ölçüm bunu çürüttü;
> o kayda dayanan aday düzeltme uygulansaydı **hata düzelmezdi.**

Ölçülen gerçek (2026-08-24):

| Girdi | `composeDomainId` | `compositionMode` | Gerçek rota |
| --- | --- | --- | --- |
| `Bosch çamaşır makinesi için pompa arıyorum` | `appliances` | **`generic`** | genel `isAutoPart → composeAutoPart` yolu |
| `Mercedes C180 için su pompası arıyorum` | `automotive` | `compatibility_part` | `compatibility_part` dalı |

Bosch vakasının `compositionMode`'u `compatibility_part` **değil `generic`**
olduğu için o dala **hiç girilmiyordu**; bozulma, aşağıdaki genel düşüş
yolundaydı:

```ts
if (isAutoPart(state)) return composeAutoPart(state);   // kategoriye bakmıyor
```

`isAutoPart()` (bugün `compose-text.ts:64`) her `needType === "part"` için
`true` döner — kategori beyaz eşya veya makine olsa bile. `composeAutoPart`
(bugün `:304`) ise `composeCompatibilityPartSentence`'a `parentProduct`
**geçmez**: otomotivde ebeveyn araçtır ve marka/model üzerinden taşınır.
Beyaz eşyada ebeveyn `applianceType` alanındadır ve o yol hiç okunmaz.

`compatibility_part` dalı bozulmanın **kaynağı değildi**, ama aynı
kategori-otoritesi eksikliğini taşıyordu (`state.categoryId === "automotive" ||
isAutoPart(state)`); bu yüzden ikisi **birlikte** sertleştirildi.

**Neden bugün fark edildi.** Daha önce "çamaşır makinesi" cümlede görünüyordu,
ama **yalnızca bozuk parça adının içinde** (`part = "Bosch çamaşır makinesi
için pompa"` — KB-2c). Bilgi, hatanın kazasıyla oradaydı. KB-2c kapanınca parça
adı doğru şekilde `"pompa"`ya indi ve ebeveynin hiçbir zaman düzgün taşınmadığı
ortaya çıktı: gerileme değil, **maskesi kalkmış eski bir eksik**.

### Uygulanan düzeltme — iki parça, birlikte

Yalnız rotayı kapatmak **yetmez, kötüleştirir**: kategori gövdesine düşen talep
`part` alanını hiç okumaz ve pompa **tamamen** kaybolur (ölçüldü). Bu yüzden:

**A — Kategori sınırı.** Otomotiv bestecisi yalnız canonical alan otomotivken
yetkili: `isAutomotiveDomain(state)` = `composeDomainId(state) === "automotive"`
(`:366`). `composeDomainId` bu dosyanın **mevcut** kategori otoritesidir
(`isFurniture`/`isAppliances` de ona dayanır); yeni otorite uydurulmadı. Her iki
rota da buna bağlandı (`:599` ve `:627`). Tek başına `needType === "part"`,
`requestSubject.kind === "PART"`, "parça" kelimesi, ürün adı veya ham metin
otomotiv kanıtı sayılmaz.

**B — Otomotiv dışı uyumluluk yolu.** `composeNonAutomotiveCompatibilityPart`
(`:405`): alan otomotiv değilse ve gerçek `part` varsa marka, model/family,
generation, **üst ürün** ve parça birlikte korunur.

**Üst ürün zinciri tek kaynakta.** `compatibilityParentProduct` (`:382`) —
`applianceType → productType → machineType`. İlk denemede bu zincir iki rotada
ayrı yazılmıştı ve `compatibility_part` dalı `machineType`'ı okumuyordu; o
daldan geçen **sanayi makinesi** parçası üst makine adını yine kaybediyordu.
Zincir artık üç `parentProduct` çağrısının tamamında tek yardımcıdan gelir.
Kategoriye özel metin yok.

### Çözüm kanıtı

| Girdi | Önce | Sonra |
| --- | --- | --- |
| `Bosch çamaşır makinesi için pompa arıyorum` | `Bosch için pompa arıyorum.` | **`Bosch Çamaşır Makinesi için pompa arıyorum.`** |
| `Mercedes C180 için su pompası arıyorum` | `Mercedes C180 için devirdaim pompası arıyorum.` | değişmedi |
| `Alfa Romeo 156 için fren balatası arıyorum` | `Alfa Romeo için fren balatası arıyorum.` | değişmedi |
| `Golf 7 için debriyaj seti arıyorum` | `Volkswagen Golf VII için debriyaj seti arıyorum.` | değişmedi |

`verify-understanding-invariants-v1`: **30 passed, 0 failed**.
`I16` (fazla tekrar koruması) yeşil kaldı — KB-2c tekrarı geri gelmedi.
`I17` hem beyaz eşya hem sanayi makinesi senaryosunu, hem de her iki rotayı
ayrı ayrı tutuyor; makine senaryosu kontrollü canonical state fixture ile
sınanır (doğal dil `machineType`'ı bugün güvenilir doldurmuyor).

**Not:** `I16` bu sınıfı yakalamaz ve yakalaması beklenmez — I16 fazladan
tekrarı, `I17` eksik bilgiyi kovalar. İkisi birlikte çalışır.

## KB-11 — "için" içeren cümlede çok kelimeli parça adı kısalıyor — **KISMEN ÇÖZÜLDÜ**

| Alan | Değer |
| --- | --- |
| Dosya | `apps/web/src/lib/request-composer/build-state.ts` (parça adı zenginleştirme) |
| Sınıf | **GERÇEK ÜRÜN HATASI** — bilgi kaybı |
| Ne zamandan beri | **ÖLÇÜLMEDİ** (bisect yapılmadı) |
| Tespit | 2026-08-24, KB-10 ölçümü sırasında |
| Durum | **Kısmen çözüldü** (ölçüm 2026-08-25, HEAD `3f66adb`) — cümle ve `part` alanı çözüldü (`e564b7d`, baştaki bağlacı kırpan kural); **başlık kısmı AÇIK** |
| Son doğrulama | 2026-08-25, HEAD `80f2bcf` — I22 **hâlâ kırmızı**; sayı-birim dilimi bu kaydın kapsamına girmedi |

**2026-08-25 yeniden ölçümü (aynı girdi):**
`Heidelberg SM 74 için nemlendirme pompası arıyorum`
→ `part = "nemlendirme pompası"`, cümle `Heidelberg SM 74 için nemlendirme
pompası arıyorum.` — kayıt açıldığındaki cümle kaybı **kapandı** ve
`verify-understanding-invariants-v1` I17/I25c ile kilitli.
→ **Başlık hâlâ** `Heidelberg SM 74 için pompa` — "nemlendirme" başlıkta
kayıp. Bu kalan yarı, bataryada **I22 kırmızısı** olarak izleniyor
("başlık zenginleştirilmiş parça adını kaybetmez (KB-11 başlık)") ve bu
kayıt kapatılmadan yeşil sayılamaz.

**Girdi:** `Heidelberg SM 74 için nemlendirme pompası arıyorum`
**Gözlenen:** `Heidelberg SM 74 için pompa arıyorum.` — **"nemlendirme" kayıp.**
**Beklenen:** parça adı `nemlendirme pompası` olarak korunmalı.

**`için` içermeyen biçim bugün DOĞRU çalışıyor:**
`Heidelberg SM 74 nemlendirme pompası` → `Heidelberg SM 74 için nemlendirme
pompası arıyorum.` (`part = "nemlendirme pompası"`). Yani hata, cümlede
uyumluluk bağlacı bulunmasına bağlı.

**Kök neden — ŞÜPHE, kanıtlanmadı.** Parça adını zenginleştiren geri yayılma
kalıbı ham metinden `"için nemlendirme pompası"` adayını üretiyor olabilir;
KB-2c kuralı adayda bağlaç görünce **adayın tamamını** reddediyor ve ham
`"pompa"`ya düşüyor olabilir. Bu okuma kod incelemesine dayanır; **ölçülerek
doğrulanmadı** ve KB-2c öncesi davranış bu makinede karşılaştırmalı olarak
çalıştırılmadı. Düzeltme dilimi önce bunu ölçmelidir.

**Olası yön (karar verilmedi):** adaydan **baştaki** bağlacı kırpıp bağlaç /
ebeveyn-kelime kontrolünü ondan sonra uygulamak. Bu, Heidelberg'i kurtarırken
Bosch'u reddetmeye devam eder (`"Bosch çamaşır makinesi için pompa"` adayında
başta bağlaç yok, ebeveyn kelimeleri var). Denenmedi.

**Kapsam notu:** KB-10 düzeltmesi bu davranışı **değiştirmedi** — önce ve sonra
çıktı aynı ölçüldü, kötüleşme yok.

## KB-12 — Beyaz eşya parçası model/identity alanına düşüyor, cümleden kayboluyor — **ÇÖZÜLDÜ**

| Alan | Değer |
| --- | --- |
| Katman | **Anlama / identity** — besteci değil |
| Sınıf | **GERÇEK ÜRÜN HATASI** |
| Ne zamandan beri | **ÖLÇÜLMEDİ** |
| Tespit | 2026-08-24, KB-10 ölçümü sırasında |
| Durum | **ÇÖZÜLDÜ** (`1186070` — istenen şey üst ürünün modeli olamaz kuralı; yeniden ölçüm 2026-08-25, HEAD `3f66adb`) |

**2026-08-25 yeniden ölçümü — iki vaka da aynı girdilerle:**
(a) `Arçelik bulaşık makinesi için rezistans arıyorum`
→ `part = "rezistans"`, `model = null`, `subject = PART`, cümle
`Arçelik Bulaşık Makinesi için rezistans arıyorum.` — parça artık modele
düşmüyor ve cümlede.
(b) `Siemens ankastre fırın için termostat lazım`
→ `part = "termostat"`, `model = null`, cümle `Siemens Fırın için termostat
arıyorum.` — bağlaç da geri geldi.
**Kilit:** `verify-understanding-invariants-v1` I19/I25c (rol kuralı +
uyumluluk yüzeyleri) ve kategori kapsama corpus'u `appl-06`
(`requiredBrand: Arçelik`, `requiredSurfaceTerms: rezistans`). Hata geri
gelirse bu iki doğrulayıcı kırmızıya düşer.

**2026-08-25 ek kilit (`80f2bcf`).** Aynı sınıfın "istenen şey model olamaz"
kuralı artık tipli model kanıt kapısıyla da korunuyor: **I44g** doğrulanmış
markayı izleyen ürün/parça kelimesinin (`Bosch pompa`, `Siemens fırın için
termostat`) model alanına düşemeyeceğini ölçerek kilitler. Bu, KB-12'nin
durumunu değiştirmez — kayıt zaten ÇÖZÜLDÜ; yalnız geri dönüş yolu bir
doğrulayıcı daha ile kapatıldı.

İki ayrı ağırlıkta, aynı kök:

**(a) Parça tamamen kayboluyor.**
`Arçelik bulaşık makinesi için rezistans arıyorum`
→ `Arçelik Bulaşık Makinesi arıyorum.`
Ölçülen state: `part = null`, `subject = PRODUCT` (PART değil),
`model = "rezistans"`. Yani "rezistans" parça olarak hiç tanınmıyor, **model**
alanına düşüyor ve cümleye hiç girmiyor. Tedarikçi ne istendiğini göremiyor.

**(b) Parça korunuyor ama cümle kusurlu.**
`Siemens ankastre fırın için termostat lazım`
→ KB-10 **öncesi**: `Siemens Fırın arıyorum.` (termostat kayıp)
→ KB-10 **sonrası**: `Siemens Fırın termostat arıyorum.`
Burada `part = "Termostat"` dolu olduğu için KB-10'un genel kuralı parçayı
cümlede tutuyor — bu bir iyileşme. Ama `model` alanına da `"termostat"`
düştüğü için cümle bağlaçsız kalıyor ("Fırın **için** termostat" değil).

**Kök neden.** Besteci değil: her iki vakada da hata, `part` alanının
doldurulmasında ve "rezistans"/"termostat" gibi parça adlarının `model` alanına
atanmasındadır. Bu, `request-understanding` / identity katmanının işidir.

**Kapsam notu.** KB-10 bu kaydı **çözmez**. (a) hiç değişmedi; (b) yalnız
parçanın cümlede kalmasını sağladı, kök nedeni gidermedi. Düzeltme ayrı dilim.

## KB-13 — `verify-semantic-request-subject`: C180 başlığında yasaklı marka — **ÇÖZÜLDÜ**

| Alan | Değer |
| --- | --- |
| Doğrulayıcı | `apps/web/scripts/verify-semantic-request-subject.ts` |
| Kırık kontrol | `C180 ön far` — *headline contains forbidden Mercedes* |
| 2026-08-25 sonucu | **`VERIFY SEMANTIC REQUEST SUBJECT: PASS`** (HEAD `3f66adb`) |
| Ne zamandan beri | **ÖLÇÜLMEDİ** |
| Tespit | 2026-08-24 |
| Durum | **ÇÖZÜLDÜ** (`1186070` — çıkarımla eklenen marka başlıkta kesin gerçek gibi görünemez; yeniden ölçüm 2026-08-25: başlık `C180 için ön far`, "Mercedes" yok) |

**Aynı senaryoda yeni görünür olan AYRI açık:** cümle `Mercedes-Benz C180
için ön ön far arıyorum.` — konum belirteci **"ön" bitişik iki kez**
üretiliyor. Bu, KB-13'ün konusu (başlıkta yasaklı marka) değil; ayrı kayıt:
**KB-14**.

## KB-14 — Konum belirteci parça adına bitişik iki kez ekleniyor

| Alan | Değer |
| --- | --- |
| Katman | Besteci / parça adı birleştirme |
| Kırık kontrol | `verify-understanding-invariants-v1` → **I23** |
| Gözlenen | `C180 ön far` → cümle `Mercedes-Benz C180 için ön ön far arıyorum.` |
| Beklenen | `… için ön far arıyorum.` — belirteç tek kez |
| Ne zamandan beri | **ÖLÇÜLMEDİ** (KB-13 ölçümü sırasında görünür oldu) |
| Tespit | 2026-08-25 |
| Durum | **Açık** — bataryada I23 kırmızısı olarak izleniyor |
| Son doğrulama | 2026-08-25, HEAD `80f2bcf` — I23 **hâlâ kırmızı**; sayı-birim dilimi bu kaydın kapsamına girmedi |

**Senaryo:** Kullanıcı yalnız `C180 ön far` yazıyor; "Mercedes" yazmıyor.
Doğrulayıcı, üretilen başlığın **"Mercedes" içermemesini** şart koşuyor
(`headlineExcludes: ["Mercedes"]`) — marka çıkarımla eklenmiş olsa bile
kullanıcının yazmadığı bir marka başlıkta görünmemeli. Bugün görünüyor.

**KB-10 ile ilgisi YOK — kanıt.** Bu doğrulayıcı `compose-text.ts`'i
**hiç import etmiyor**; kullandıkları: `understand-request`,
`activation-bridge` (başlık buradan gelir), `question-priority`,
`human-question-layer`, `request-category-engine`, `price-strategy-registry`.
`bac6d20` yalnız `compose-text.ts` ve invariant dosyasını değiştirdi; bu
doğrulayıcıya ulaşan bir yol yok. **Mevcut taban kırmızısıdır.**

**Neden bugüne kadar kayıtlı değildi.** Bu script'in özet satırı
(`VERIFY SEMANTIC REQUEST SUBJECT: FAIL`) önceki batarya taramalarında
kullanılan `passed|pass=` desenine takılmıyordu, bu yüzden hem KB kayıtlarına
hem TRIAGE tablosuna girmemişti. Yeni bir hata değil, **yeni görünür oldu**.

## KB-15 — Kullanıcının yazdığı değer alana bağlanmadığı için soru tekrar soruluyor — **KISMEN ÇÖZÜLDÜ**

| Alan | Değer |
| --- | --- |
| Katman | Anlama → besteci alan eşlemesi (`build-state` / soru otoritesi girdisi) |
| Sınıf | **GERÇEK ÜRÜN HATASI** — kullanıcı deneyimi; bilgi ekranda kayboluyor |
| Kırık kontrol | Artık kalıcı: `verify-understanding-invariants-v1` → **I49**, **I50**, **I51** satırları |
| Ne zamandan beri | **ÖLÇÜLMEDİ** (bisect yapılmadı) |
| Tespit | 2026-08-25, S2A ölçümü sırasında (HEAD `3eed002`) |
| **Durum** | **KISMEN ÇÖZÜLDÜ** — `47df572` (2026-08-25, parent `757508a`): **ölçülen** tekrar vakaları kapandı; **sistemin tamamı ölçülmedi** |

### Kapanan ölçülmüş davranışlar (`47df572`)

- Yazılmış toplu ölçü, **sonraki dalgalarda da** en/boy/derinlik sorularını
  sözleşmeye göre kapatır. İlk ekranı ölçen bir kontrol bunu göremiyordu.
- **İki bileşenli** ölçü (`20x15`) en ve boy kapsamı sağlar.
- **Üç bileşenli** ölçü (`20x15x10`) ayrıca derinlik kapsamı da sağlar.
- **Eksen sırası uydurulmaz:** hangi sayının en olduğu şemada tanımlı
  olmadığı için eksen alanlarına değer yazılmaz; karşılama tipli bir kapsama
  kararıyla (`coveredByAggregate`) kurulur.
- **Yazılmamış birim uydurulmaz.** Yazılmış birim korunur (`20x15x10 cm`).
- `Karton kutu` kullanıcıya **etiket** olarak görünür; kanonik değer
  `karton-kutu` ayrı tipli rolde taşınır ve koşullu alanlar onu okur.
- `Toplantı Masası` soruyu kapatırken değer **hem** kanonik `productType`
  **hem de** legacy `furnitureType` alanında kalıcılıkta taşınır.
- **Legacy furniture filtre round-trip eşleşir** (`RequestFieldValue.textValue
  = "Toplantı Masası"`, filtre `input=text` → `contains`).
- **Matching V3 üretim çağrı yolu `discoveryProjection`'ı okur**; envelope
  ürün kimliği `Toplantı Masası` olur. (Önceki bir raporda `product=null`
  yazılmıştı; o **ölçüm hatasıydı** — probe projeksiyonu geçirmiyordu.)
- **Aynı Signal fact iki kez gösterilmez**; çakışmada kanonik alan görünür,
  uyumluluk alanı kalıcılıkta kalır.
- Beş ölçülmüş full-queue senaryosunda **`wrongly_repeated = 0`**.

### Neden TAM kapanmadı

`FULL_QUEUE` ölçümünde **`NOT_MEASURED = 861`** alan-senaryo çifti var. Bu
yüzden **bütün kategori/alan birleşimleri için "tekrar yok" iddiası
üretilemez**; kapanan şey ölçülebilen kısımdır.

Ayrıca **KB-17 ters yöndeki ayrı risktir**: bu kayıt "gereken soru tekrar
soruluyor" kusurudur; KB-17 ise "gereken soru sessiz çıkarımla kapatılıyor"
kusurudur. KB-15'in kapanması KB-17'yi kapatmaz.

**Ölçülen üç vaka (aynı kök, `resolveHybridQuestions` gerçek `/talep` soru
otoritesinden okundu):**

| Girdi | Kullanıcının yazdığı | Alan | Yine de sorulan |
| --- | --- | --- | --- |
| `Ambalaj için özel kesim kutu arıyorum, ölçüler 20x15x10` | `20x15x10` | `dimensions = null` | `dimensions` |
| `E-ticaret için karton kutu ürettirmek istiyorum` | `karton kutu` | `productType = null` | `productType` |
| `Yemek masası arıyorum 6 kişilik ahşap` | `ahşap` | `material = null` | `material` |

**Beklenen:** yazılı değer ilgili alana bağlanmalı ve o soru sorulmamalı.
**Gözlenen:** değer serbest metinde duruyor ama alan boş; soru motoru alanı
"eksik zorunlu" sayıp tekrar soruyor. Kurucunun kuralı gereği bu bir soru
kalitesi kusurudur: kullanıcı yazdığı şeyi ikinci kez yazmak zorunda kalıyor.

**Kapsam notu — S2A ile KARIŞTIRILMAMALI.** `print-04` ve `print-12`de
kategori ve rol kararı `3eed002` ile düzeldi; bu kayıt onların **açık kalan
uçtan uca UX yarısıdır**. Kategori düzelmesi bu kaydı kapatmaz.

**Bu kayıt kapanmadan önce gerekenler:** düzeltme dilimi, sayı/ölçü ve nitelik
span'lerini kanonik alanlara bağlayan tek otoriteyi kullanmalı (ayrı bir
çıkarıcı kurulmamalı) ve kapanış kalıcı bir invariant satırıyla kilitlenmeli.

## KB-16 — Kiralama işlem türü modellenmemiş; arama fiili niyeti ele geçiriyor — **ÇÖZÜLDÜ**

| Alan | Değer |
| --- | --- |
| Katman | Anlama / niyet (`intent-signals`) |
| Sınıf | **GERÇEK ÜRÜN HATASI** — yanlış teklif havuzu |
| Kırık kontrol | `verify-category-coverage-v1` → `auto-06` (`RC_RENT`, imza `intentEquals: "BUY"`) |
| Ne zamandan beri | **ÖLÇÜLMEDİ** (bisect yapılmadı) |
| Tespit | 2026-08-25, S2A ölçümü sırasında (HEAD `3eed002`) |
| **Durum** | **ÇÖZÜLDÜ** — `a44c23d` (2026-08-25, parent `2facc3c`) |
| Koruyucu | `I46a`–`I46f` (`verify-understanding-invariants-v1`) + corpus'ta dört senaryonun `expectedIntent` beklentisi |

### Kapanış kanıtı (yeniden ölçüm, `a44c23d`)

`RC_RENT` ailesinin **dört senaryosu da PASS**; ölçüm sırası: dördü önce XPASS
verdi, ardından fixture'daki `knownIssue` kayıtları kaldırıldı.

| Senaryo | Düzeltme öncesi | Düzeltme sonrası |
| --- | --- | --- |
| `auto-05` *Araç kiralamak istiyorum İstanbul'da* | `RENT` / **`REAL_ESTATE`** / automotive | `RENT` / **`VEHICLE`** / automotive |
| `auto-06` *Şirketim için 10 araçlık filo kiralama arıyorum* | **`BUY`** / `VEHICLE` / automotive | **`RENT`** / `VEHICLE` / automotive |
| `mach-04` *Forklift kiralamak istiyorum* | `RENT` / **`REAL_ESTATE`** / machinery | `RENT` / **`INDUSTRIAL_EQUIPMENT`** / machinery |
| `health-02` *Hasta yatağı arıyorum kiralık* | `RENT` / **`REAL_ESTATE`** / **real-estate** | `RENT` / **`PRODUCT`** / **health** |

Corpus: `TOTAL=108 · PASS=99 · KNOWN_FAIL=9 · FAIL=0 · XPASS=0`; kök neden
dağılımında **`RC_RENT` satırı kalmadı** ve fixture'da hiçbir `RC_RENT`
`knownIssue` kaydı yok. Invariant bataryası: `102 passed · 2 failed ·
1 known_fail`; kırmızılar **yalnız önceden açık olan I22 ve I23**.

### Kök neden — ilk kayıttaki ŞÜPHE doğrulandı, ama EKSİKTİ

Kaydın ilk hâli kökü "kiralama bir AD olarak geçiyor, sondaki `arıyorum` BUY
desenini tetikliyor" diye gösteriyor ve bunun **kod incelemesine dayandığını,
ölçülmediğini** açıkça yazıyordu. Ölçüm bu okumayı **doğruladı** fakat kusurun
yalnız bir parçası olduğunu gösterdi. Ölçülen dört kök:

1. Sözlük düz eşleşmeydi: `kiralama` (ad biçimi) hiç tanınmıyordu.
2. `intent === "RENT"` konu türünü doğrudan gayrimenkul yapıyordu
   (`semantic-subject`), nesne kanıtı yokken `"gayrimenkul"` uyduruluyordu.
3. `extractListingType` kullanıcının yazmadığı sözü `USER_EXPLICIT` kanıt
   gibi kaydediyor, bu uydurma kanıt 2. maddeyi besliyordu.
4. `kiralık` / `satılık` real-estate **kategori anahtar kelimesiydi**.

Düzeltme kelimeye özel yama değildir: işlem ekseninde kanıt sınıfı önceliği
kuruldu (açık işlem ifadesi > ilan sıfatı > genel arama fiili) ve kullanım
bağlamındaki işlem belirtecinin karar verememesi mevcut
`readUsageContextSplit` otoritesinden okundu, ayrı bir çözümleyici
kurulmadı.

### Ölçümde çıkan, kayıtta OLMAYAN iki kusur da kapandı

Ailenin dışında, corpus'ta hiç bulunmayan iki vaka ölçümde görüldü:
*"Satılık araç arıyorum"* `SELL` / `REAL_ESTATE` / real-estate veriyordu (araç
alıcısı emlak havuzuna gidiyordu) ve *"Aracımı satmak istiyorum"* konu türünü
`REAL_ESTATE` yapıyordu. İkisi de aynı kökün ürünüydü ve aynı düzeltmeyle
kapandı.

### Kapsam dışı bırakılanlar

Birinci sınıf bir `LET` niyeti eklenmedi; arz yönü mevcut `SELL` üzerinden
temsil ediliyor ve hangi ilanın verildiği `listingType` alanında korunuyor.
`SELL` talebinde konu türü çözülmüyor — önceki **yanlış** `REAL_ESTATE`
değeri yerine **iddiasız** kalıyor.

### Kaydın açıkken taşıdığı ölçüm (tarihli kanıt — `3eed002`)

Aşağıdaki satırlar kayıt **açıkken** ölçülmüştü; silinmiyor, kapanışın neyi
düzelttiğini gösterdiği için duruyor.

**Girdi:** `Şirketim için 10 araçlık filo kiralama arıyorum` (aynı sınıf:
`10 Clio kiralamak istiyorum`).
**Ölçülen (`3eed002`):** `category = automotive` ✅, `kind = VEHICLE` ✅,
`intent = BUY` ❌. **Beklenen:** `intent = RENT`.

**Neden bugüne kadar görünmüyordu.** Corpus **niyet eksenini hiç ölçmüyordu**;
`auto-06` yalnız kategori ve konu türüyle değerlendiriliyordu ve S2A'dan sonra
bu iki eksen düzelince senaryo XPASS verdi. `3eed002` ile sözleşmeye
`expectedIntent` beklentisi ve `intentEquals` imzası eklendi; senaryo o
noktada **PASS veya XPASS sayılmıyordu**. Yeni bir hata değildi, **yeni
ölçülür olmuştu**.

**Aynı ailedeki diğer kayıtlar (`3eed002` ölçümü):** `auto-05` (*Araç
kiralamak istiyorum İstanbul'da*), `mach-04` (*Forklift kiralamak
istiyorum*), `health-02` (*Hasta yatağı arıyorum kiralık*) — üçünde
`intent = RENT` doğru çözülüyor ama konu türü `REAL_ESTATE`'e düşüyordu.
Toplam `RC_RENT = 4` idi. Kaydın o günkü talebi ("düzeltme dilimi bu dördünü
birlikte ele almalıdır") `a44c23d` ile karşılandı: dördü tek dilimde ele
alındı ve dördü birden PASS oldu.

---

## KB-17 — Çıkarılan değer kullanıcıya gösterilmeden soruyu kapatıyor — **KISMEN ÇÖZÜLDÜ**

| Alan | Değer |
| --- | --- |
| Katman | Besteci alan durumu → soru otoritesi (`build-state` / `resolveHybridQuestions`) |
| Sınıf | **GERÇEK ÜRÜN HATASI** — sessiz varsayım; kullanıcı göremediği bir değerin belirlediği havuza gider |
| Kırık kontrol | `scripts/verify-question-suppression-authority-v1.ts` → `high_risk_silent_suppression` (`FULL_QUEUE`) |
| Kapanış kontrolü | `scripts/verify-inference-question-authority-v2.ts` (kayıt kimliği düzeyinde) · `scripts/verify-inference-confirmation-priority-v1.ts` (üç yüzey: `next` / `candidates` / nihai render) · `scripts/verify-publish-inference-authority-v1.ts` (yayın kanalı) · `scripts/verify-snapshot-internal-evidence-v1.ts` (iç kanıt ad alanı + eski kayıt okuma sınırı) · `scripts/verify-readiness-brand-authority-v1.ts` (ölçüm otoritesi: güvenilir marka) · `scripts/verify-projection-authority-v1.ts` (generic projection otoritesi: 510 kimlik) · `scripts/verify-projection-server-authority-v1.ts` (**sunucu güven sınırı + structured cevap modu: 123 kimlik**) |
| Ne zamandan beri | **ÖLÇÜLMEDİ** (bisect yapılmadı) |
| Tespit | 2026-08-25, KB-15 dilimi sırasında ölçülür hâle geldi |
| Yeniden üretilebilir ölçüm | 2026-08-26 (D1) — önceki ölçümün aracı repoda kayıtlı değildi |
| Durum | **KISMEN ÇÖZÜLDÜ — `FULL_QUEUE` 20 kayıt `3d5b2a5`, `FIRST_SCREEN` ve nihai render yüzeyi `b12ce53`, kullanıcı-cevabı yayın kanalı `83be90b`, iç kanıt ad alanı ve eski kayıt okuma sınırı `111b412`, ölçüm otoritesi yüzeyi `7aa6990`, generic projection otorite yüzeyi `008a4ac`, sunucu güven sınırı `83f3b3e` ve structured cevap modu `aa2f2e1` ile kapandı; etiket ekseni (`provenance_mismatch = 69`), explicit `UNKNOWN` / `NOT_APPLICABLE` otoritesi, legacy kayıt backfill'i ve ölçülemeyenler AÇIK** |

> **DOKUZUNCU YÜZEY — sunucu güven sınırı (`83f3b3e`) ve structured cevap modu
> (`aa2f2e1`), 2026-08-27.** Sekizinci yüzey (`008a4ac`) bir değerin kaynağını
> projection'a YAZDI ama o kaydın kim tarafından yazıldığını doğrulamadı;
> istemci kendi payload'ına `VERIFIED` yazıp Talepo'nun tahminini kullanıcı
> beyanı gibi gösterebiliyordu. Artık istemcinin `fieldAuthority` etiketi yeni
> create/update yazımlarında TAMAMEN yok sayılıyor ve otorite sunucunun kendi
> `rawInput` çözümünden ve süzülmüş structured cevap kanalından yeniden
> türetiliyor. Aynı dilim düzenleme ekranını kanonik yayın süzgecine bağladı
> (dokunulmamış çıkarım artık kullanıcı cevabına yükselmiyor) ve kullanıcının
> UI'den seçtiği "Fark etmez" tercihini kanonik `mode` ile sunucuya taşıdı.
> Ölçüm: 123 kimlik, `missing 0 · unexpected 0 · mismatch 0`. **Bu kapanış
> yalnız YENİ server-write yolları içindir; eski kayıtlara backfill
> yapılmadı.** Ayrıntı ve açık kalanlar: bu belgedeki `83f3b3e` + `aa2f2e1`
> ölçüm tabanı. Ürün kararı: `11-DECISION-LOG.md` → **Karar H, H11**.

### Ölçülen çekirdek KAPANDI — 20 kayıt, kimlikleriyle (`3d5b2a5`)

D1 tabanında `high_risk_silent_suppression` sınıfındaki 20 `FULL_QUEUE` kaydının
**her biri** ayrı ayrı `inference_re_asked` sınıfına taşındı. Toplamın tutması
kapanış sayılmadı; kimlikler tek tek eşleştirildi:

| # | Kayıt kimliği | Alan | D1 sınıfı | `3d5b2a5` sınıfı |
| --- | --- | --- | --- | --- |
| 1 | `auto-01/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 2 | `auto-02/condition@FULL_QUEUE` | `condition` | `high_risk_silent_suppression` | `inference_re_asked` |
| 3 | `auto-02/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 4 | `auto-03/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 5 | `auto-04/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 6 | `auto-05/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 7 | `auto-06/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 8 | `auto-07/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 9 | `auto-08/condition@FULL_QUEUE` | `condition` | `high_risk_silent_suppression` | `inference_re_asked` |
| 10 | `auto-08/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 11 | `auto-09/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 12 | `auto-10/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 13 | `auto-11/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 14 | `mach-01/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 15 | `mach-02/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 16 | `mach-03/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 17 | `mach-05/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 18 | `mach-07/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 19 | `mach-08/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |
| 20 | `print-07/needType@FULL_QUEUE` | `needType` | `high_risk_silent_suppression` | `inference_re_asked` |

Alan dağılımı: `needType` 18 · `condition` 2 — D1'deki dağılımla birebir aynı.

### İlk ekran ve nihai render yüzeyi de KAPANDI (`b12ce53`, 2026-08-26)

**Yeni KB açılmadı.** Bu bulgu KB-17'nin kök nedeninin aynısıdır — Talepo'nun
kendi çıkarımı kullanıcı cevabı gibi davranıyor — yalnız iki yeni yüzeyde
görülmüştür. İsim benzerliğiyle değil kök nedenle eşleştiği için kayıt
genişletildi.

`3d5b2a5` kapanışı yalnız `FULL_QUEUE` ufkunu kanıtlıyordu. İki yüzey
ölçülmemişti ve ikisi de kırıktı:

| Yüzey | `3d5b2a5` | `b12ce53` |
| --- | --- | --- |
| `FIRST_SCREEN` (motor kuyruğu) | `auto-02/condition@FIRST_SCREEN` → `high_risk_silent_suppression` = **1** | **0** — aynı kayıt `inference_re_asked` |
| Nihai render (`/talep` ekranı) | **ölçülmüyordu**; 30 senaryoda 35 çıkarım kimliği sessizce düşüyordu | düşen **0**, duran **35** |

`auto-02/condition@FIRST_SCREEN` — girdi
`2020 model dizel otomatik Volkswagen Passat arıyorum`; `condition = İkinci el`,
provenance ve authority `INFERRED`, `mayCloseQuestion = false`. Kullanıcı cevabı
değildir ve soruyu kapatamaz. Artık `next`, `candidates` ve nihai
`renderableCandidates` yüzeylerinin **üçünde de** ilk üç görünür soru içinde,
doğrulama olarak duruyor.

Nihai süzgeçteki kök neden bir alan hatası değildi: süzgeç kullanıcı metninden
**ikinci kez** "bu zaten cevaplanmış" kararı üretiyordu. Karar artık tek yerde
verilir — kanonik cevap otoritesi. Ayrıntı ve tarayıcı kanıtı için bu belgenin
başındaki **`b12ce53` ölçüm tabanı** bölümüne bakın.

**Kapanış ölçüsündeki maddeler yeniden değerlendirildi:**

| Kapanış ölçüsü | `3d5b2a5` | `b12ce53` |
| --- | --- | --- |
| 1. Otoritesiz değer soruyu sessizce kapatamaz | KARŞILANDI (`FULL_QUEUE`) | **KARŞILANDI — üç yüzeyde birden** |
| 2. `U = 0` | AÇIK (`not_measured = 4`) | **AÇIK** — değişmedi |
| 3. A1 provenance etiketi | AÇIK (`provenance_mismatch = 69`) | **AÇIK** — değişmedi |
| 4. A2 kayıtları Signal facts'te görünmeli | ÖLÇÜLMEDİ | **ÖLÇÜLMEDİ** — değişmedi |
| 5. Kapanan kayıtlar kimliğiyle listelensin | KARŞILANDI | **KARŞILANDI** — 35 kimlik doğrulayıcı çıktısında tek tek basılır |

Kayıt bir bütün olarak hâlâ **KISMEN ÇÖZÜLDÜ**: 2, 3 ve 4 numaralı maddeler bu
dilimde ele alınmadı ve olduğundan iyi gösterilmiyor.

**Bu dilimde kapanmayan, aynı aileye ait açık kalemler:** nihai süzgeçteki
`budget` / `engine` / `specs` / `technicalSpecs` sabit elemesi (corpus'ta
tetiklenen kimlik **0**, parent `d3a64c7`'te de mevcut), `hybrid.isSyncing`
sırasındaki geçici `canonicalFields = null` render, AST doğrulayıcısının
binding/alias sınırı, profil tanımı olmayan **50** çıkarım değeri ve
`NOT-MEASURED` kapasite kanaryası.

### Kullanıcı-cevabı yayın kanalı da KAPANDI (`83be90b`, 2026-08-27)

**Yeni KB açılmadı.** Bu bulgu da KB-17'nin kök nedeninin aynısıdır —
Talepo'nun kendi çıkarımı kullanıcı cevabı gibi davranıyor — yalnız DÖRDÜNCÜ
bir yüzeyde görülmüştür: soru sorulsa bile değer, kullanıcı hiç dokunmadan
yayın payload'ının `fields[]` kanalına yazılıyor ve sunucuda `fieldValues`
olarak firmalara "talebin cevabı" diye görünüyordu. Kök neden eşleştiği için
kayıt yine genişletildi.

Ölçüm ve kapanış: 108 senaryoda 85 `INFERRED` kimlikten **23**'ü kanala dolu
değerle sızıyordu; `83be90b` ile **23/23 kapandı, sızan 0**. Kimlik listesi,
kanaryalar (aynı-değer onayı → `USER_EXPLICIT` yayını; temizleme/red sonrası
geri sızıntı yok; `VERIFIED`/`USER_EXPLICIT` kaybı 0; `rawInput`/kanonik durum
mutasyonsuz) ve doğrulayıcı için bu belgenin başındaki **`83be90b` ölçüm
tabanı** bölümüne bakın. Düzeltme alan/kategori dalı kullanmaz; tek ölçüt
kanonik cevap otoritesi + kullanıcı dokunuş kanıtıdır ve tahmin kanonik
durumda ve `QuestionCandidate.inferredSuggestion` önerisinde korunur
(D3b'nin 35 kimliği aynen duruyor). Ürün kararı: `11-DECISION-LOG.md` →
**Karar H, H7**.

### İç kanıt ad alanı ve eski kayıt okuma sınırı da KAPANDI (`111b412`, 2026-08-27)

**Yeni KB açılmadı.** Bu bulgu da KB-17'nin kök nedeninin aynısıdır —
Talepo'nun kendi çıkarımı kullanıcı beyanı gibi davranıyor — yalnız BEŞİNCİ ve
ALTINCI bir yüzeyde görülmüştür: (a) marka tahmin muhasebesi
(`brandCandidate` / `brandEvidence`) snapshot ve projection'ın **kullanıcı
attribute'u ad alanında** duruyordu, oradan routing envelope'un generic
torbasına ve `attributeHit` puanına geçiyordu; (b) D3c-b öncesi yazılmış eski
kayıtlarda aynı anahtarlar, projeksiyonu okuyan **her yola** (workspace facts
alanı, `evaluateDiscoveryFilter`, fırsat akışı, kişisel/alarm eşleşmesi)
kullanıcı özelliği gibi görünmeye devam ediyordu. İsim benzerliğiyle değil kök
nedenle eşleştiği için kayıt yine genişletildi; ayrı bir KB açılmadı.

Ölçüm ve kapanış: 108 senaryoda **36** iç kanıt kimliği (20 `INFERRED`
`brandCandidate` + 9 `INFERRED` `brandEvidence` + 7 `VERIFIED`
`brandEvidence`) dört generic kanalda birden duruyordu; `111b412` ile dördü de
**0**, tipli `internalEvidence` kanalında korunan **36/36**, provenance kaybı
**0**. Eski şekil kapıları: kabul 1, ayrılan 2/2, generic torbada kalan 0,
filtre eşleşmesi 0, kişisel eşleşme 0, mutasyon 0. Aynı commit içinde,
inceleme sırasında yakalanan çıplak-projection sessiz kaybı da kapatıldı
(36/36 → 0). Kimlik listeleri, gölge skor farkı (11 çift / 3 talep, tamamı
−8 `attributeHit`, iki `NEAR → REVIEW`) ve doğrulayıcı için bu belgenin
başındaki **`111b412` ölçüm tabanı** bölümüne bakın. Ürün kararı:
`11-DECISION-LOG.md` → **Karar H, H8**.

### ÖLÇÜM otoritesi yüzeyi de KAPANDI (`7aa6990`, 2026-08-27)

**Yeni KB açılmadı.** Bu bulgu da KB-17'nin kök nedeninin aynısıdır —
Talepo'nun kendi çıkarımı kullanıcı/katalog düzeyinde otorite gibi davranıyor —
yalnız YEDİNCİ bir yüzeyde görülmüştür: **readiness ölçüm aracının kendisinde.**
`BRAND_ROUTABLE_TRUSTED`, `snapshot.attributes.brandEvidence` **anahtarının
varlığını** güven sayıyordu; böylece `INFERRED` marka kanıtı da "firmalara
güvenle yönlendirilebilir marka" olarak sayılıyor ve Pro hazırlığı sahte olarak
yüksek çıkıyordu (`15/108`, ≈%22). İsim benzerliğiyle değil kök nedenle
eşleştiği için kayıt yine genişletildi.

Bu yüzey bir **ölçüm** yüzeyidir; kullanıcının gördüğü davranışı değiştirmez.
Bu yüzden kaydın `KISMEN ÇÖZÜLDÜ` durumu ve açık eksenleri **değişmedi** —
kapanan şey, kaydın kendi ilerlemesini yanlış raporlayan sayaçtır.

Ölçüm ve kapanış: güven kararı artık kanonik merdivenden okunur
(`Authority` / `AUTHORITY_RANK` / `isAtLeastAuthority`; eşik `VERIFIED`).
108 senaryoda kanıt kaydı **16**, kovalar `UNKNOWN 0 · INFERRED 9 · VERIFIED 7 ·
USER_EXPLICIT 0`, güvenilir marka **7/108**, Pro **≈%21**. `INFERRED` ve
provenance'sız legacy kayıtlar trusted sayılmaz. Ayrıntı, kimlik listesi ve üç
ölçümün (`≈%22` / `≈%19` / `≈%21`) uzlaştırması için bu belgenin başındaki
**`7aa6990` ölçüm tabanı** bölümüne bakın. Ürün kararı:
`11-DECISION-LOG.md` → **Karar H, H9**.

### Generic projection otorite yüzeyi de KAPANDI (`008a4ac`, 2026-08-27)

**Yeni KB açılmadı.** Bu bulgu da KB-17'nin kök nedeninin aynısıdır —
Talepo'nun kendi çıkarımı kullanıcı beyanı gibi davranıyor — yalnız SEKİZİNCİ
bir yüzeyde görülmüştür: `discoveryProjection.attributes` ve `constraints`
torbaları çıplak değer taşıdığı için, o torbaları okuyan hiçbir katman değerin
kaynağını göremiyordu. Bu yüzey kaydın kendisinde zaten adı geçen açık
eksendi (`7aa6990` bölümündeki "generic projection'da kalan 56 `INFERRED`
kimlik de otorite işareti taşımıyor" cümlesi). İsim benzerliğiyle değil kök
nedenle eşleştiği için kayıt yine genişletildi; ayrı bir KB açılmadı.

Otorite kaynakta VARDI (`CanonicalFieldState.provenance`) ve kurucu ile
projection arasındaki tek adımda düşüyordu. Somut bedeli: Matching V3'ün
`attributeHit` hesabı tahmini kullanıcı beyanıyla aynı ağırlıkta okuyor, panel
ve admin yüzeyleri "kullanıcı söyledi" diye gösterebiliyordu.

Ölçüm ve kapanış: 108 senaryoda `senaryo/alan/yüzey` biçiminde **510** kimlik
donduruldu ve iki yönlü karşılaştırıldı. `attributes` yüzeyinde `UNKNOWN 0 ·
INFERRED 56 · VERIFIED 17 · USER_EXPLICIT 182`, `constraints` yüzeyinde aynı
dağılım; missing 0, unexpected 0, duplicate 0, otorite uyuşmazlığı 0, çapraz
yüzey uyuşmazlığı 0, iç kanıt sızması 0. Düzeltme öncesi aynı 510 kimliğin
otoritesi okunamıyordu (`fieldAuthority` 0/108). Değer payload'ları
değişmedi: düzeltme öncesi 108 imza donduruldu ve drift **0** ölçüldü.

Sayı dağılımı `111b412` tabanındakiyle AYNIDIR; kapanan şey sayı değil, o
değerlerin artık otorite işareti taşımasıdır.

Kullanıcının gezinmeden açıkça seçtiği "Fark etmez" (`mode:"ANY"`,
`provenance: "EXPLICIT_BROWSE"`) `constraints` yüzeyinde `USER_EXPLICIT`
sayılır; değer taşımadığı için `attributes` yüzeyinde hiç görünmez. Metadata'sı
olmayan ve bozuk legacy kayıtlar `UNKNOWN` okunur ve hiçbir koşulda
`USER_EXPLICIT` / `VERIFIED` sayılmaz. Ayrıntı, mutasyon kanıtları ve
doğrulayıcı için bu belgenin başındaki **`008a4ac` ölçüm tabanı** bölümüne
bakın. Ürün kararı: `11-DECISION-LOG.md` → **Karar H, H10**.

**Kaydın durumu DEĞİŞMEDİ.** Bu yüzey kapandı ama kapanış ölçüsündeki 2, 3 ve
4 numaralı maddeler bu dilimde de ele alınmadı; `provenance_mismatch = 69`
etiket ekseni duruyor. Kayıt bir bütün olarak **KISMEN ÇÖZÜLDÜ** kalmaya devam
eder.

**AYRI KÖK NEDEN — bu kayda yazılmaz.** `fieldAuthority` istemciden gelen bir
payload'da da bulunabilir ve `update-request.ts` istemci projection'ını parse
etmeden persist eder. Bu bir güven sınırı boşluğudur, çıkarım otoritesi sorunu
değildir. Bugün zarar üretmez çünkü `fieldAuthority` hiçbir skor, filtre ya da
yetki kararına girmez; fakat girmeden ÖNCE sunucu tarafında yeniden türetilmesi
ya da doğrulanması gerekir. `008a4ac` tabanında KNOWN-OPEN olarak kayıtlıdır.

**AYRI KÖK NEDEN — karıştırılmasın.** Aynı düzeltmede ortaya çıkan iki başka
bulgu KB-17'nin kök nedeni DEĞİLDİR ve bu kayda yazılmaz:
(a) doğrulayıcının D3c-b sonrası eski generic `attributes` yolunu okumaya devam
etmesi bir **bayat ölçüm aracı** sorunudur, çıkarım otoritesi sorunu değil;
(b) 9 kayıtta kanıt değerinin `VERIFIED_CATALOG` derken kaydın kendi
`source`'unun `DETERMINISTIC_INFERENCE` yazılması, otoritenin **eksik
kaydedilmesidir** — çıkarımın fazla güvenilmesi değil. İkisi de `7aa6990`
tabanında KNOWN-OPEN olarak kayıtlıdır.

**Kapanış ölçüsü #3 (etiket ekseni) hâlâ AÇIK** — `provenance_mismatch = 69`
bu dilimde ele alınmadı; generic projection'da kalan **56** `INFERRED` kimlik
de otorite işareti taşımıyor. Kayıt bir bütün olarak **KISMEN ÇÖZÜLDÜ**
kalmaya devam eder.

> **KISMEN YERİNE GEÇİLDİ (`008a4ac`, 2026-08-27).** Yukarıdaki iki cümleden
> generic projection kısmı artık geçerli DEĞİLDİR: 56 `INFERRED` kimlik (ve
> aynı torbadaki 17 `VERIFIED` ile 182 `USER_EXPLICIT`) `fieldAuthority`
> haritasıyla otorite işareti taşıyor. Bkz. bu belgenin başındaki `008a4ac`
> ölçüm tabanı ve yukarıdaki sekizinci yüzey bölümü. **`provenance_mismatch =
> 69` etiket ekseni AYRI bir eksendir ve DEĞİŞMEDİ; hâlâ AÇIKTIR.** Tarihsel
> cümle silinmedi.

**Bu dilimde de kapanmayan eksen:** `discoveryProjection.attributes/constraints`
85 `INFERRED` değeri otorite işareti olmadan taşımaya devam ediyor; snapshot
`attributes` içindeki `brandCandidate` / `brandEvidence` ad alanı (ölçülmüş 28
kimlik; `home-06/brandCandidate` ayrıca `NOT-MEASURED = 1`) D3c-b'ye kaldı.

> **YERİNE GEÇİLDİ.** Marka ad alanı kısmı `111b412` ile, projection otorite
> işareti kısmı `008a4ac` ile kapandı. Cümle o tarihlerdeki gerçek ölçümdür ve
> tarihsel kayıt olarak korunur.


**Kayıt bir bütün olarak ÇÖZÜLDÜ sayılmıyor.** Kapanış ölçüsündeki beş
maddeden yalnız birincisi kanıtlandı:

| Kapanış ölçüsü | Durum |
| --- | --- |
| 1. Otoritesiz değer soruyu sessizce kapatamaz | **KARŞILANDI** — `high_risk_silent_suppression` (`FULL_QUEUE`) 20 → **0** |
| 2. `U = 0` — her kayıt kanıtla sınıflandırılabilir | **AÇIK** — `not_measured = 4` (ufuk başına), hepsi `category_unresolved` |
| 3. A1 kayıtlarının provenance'ı kullanıcı metnine uygun olmalı | **AÇIK** — `provenance_mismatch = 69`, bu dilimde düzeltilmedi |
| 4. A2 kayıtları Signal facts içinde kullanıcıya görünmeli | **ÖLÇÜLMEDİ** — bu dilimde ele alınmadı |
| 5. Kapanan kayıtlar kimliğiyle listelenmeli | **KARŞILANDI** — yukarıdaki tablo |

**Düzeltmenin kökü.** Serbest metinden ÇIKARILAN alt kategori, gezinme seçimi
gibi davranıp "Araç mı, parça mı?" sorusunu siliyordu. İğne artık soruyu ancak
kullanıcı koyduysa kapatır. Değeri yalnız çıkarımdan gelen alanlar için
doğrulama sorusu üretilir ve kuyruğun başına konur. Ayrıntı için ürün kararı:
`docs/ai-handoff/11-DECISION-LOG.md` → **Karar H**.

**KB-15'in TERSİ yönü.** KB-15 "gereken soru tekrar soruluyor" der; bu kayıt
"gereken soru sessiz çıkarımla kapatılıyor" der. İkisi ayrı risklerdir ve
biri kapanınca diğeri kapanmaz.

### Kırık kontrol — YENİ, YENİDEN ÜRETİLEBİLİR ÖLÇÜM (D1)

```
npx --yes tsx scripts/verify-question-suppression-authority-v1.ts
```

2026-08-26, **D1 soru bastırma ölçüm otoritesi commit'i (bu commit)**. Kapanış
ufku `FULL_QUEUE`; iki ardışık koşu byte-birebir aynı. Çıkış kodu **3** —
ölçüm sözleşmesi sağlam, **kapanış tamamlanmadı** (8 kayıt = 4
scenarioId/fieldKey × 2 ufuk, hepsi `category_unresolved`);
yeşil kapanış değildir.

```
high_risk_silent_suppression = 20      (KB-17'nin ölçülebilir çekirdeği)
  needType                   = 18
  condition                  =  2
authority_suppressed         =  3      (tarafsız; otorite + kanonik kimlik taşır)
correctly_suppressed         = 49
wrongly_repeated             =  0
not_measured                 =  4      (hepsi category_unresolved)
provenance_mismatch          = 69      (AYRI eksen — soru kararından bağımsız)
```

Ayrıntı, kayıt kimlikleri ve otorite tablosu için bu belgenin başındaki
**"SORU BASTIRMA ÖLÇÜM OTORİTESİ V1"** bölümüne bakın.

### Kırık kontrol — ESKİ ölçüm (`47df572`) — **TARİHSEL, YENİDEN ÜRETİLEMEZ**

> **2026-08-25 tarihli, ölçüm aracı repoya kaydedilmemiş, tek eksenli tarihsel
> sonuç; yukarıdaki yeni sınıflarla karşılaştırılamaz.** Bu sayıları üreten
> script repoda mevcut değildir; `A1 / A2 / B / U` sınıflandırması komutla
> yeniden üretilemez. Silinmiyor — tarihli kanıt olarak duruyor; **bugünün
> gerçeği olarak okunmamalıdır** ve yeni sonuçlarla aritmetik olarak
> karşılaştırılmamalıdır.

```
wrongly_suppressed = 45
  A1 EXACT_TEXT                    = 9
  A2 AUTHORITY_VERIFIED_EQUIVALENT = 2
  B  HIGH_RISK_SILENT_INFERENCE    = 34
  U  NOT_MEASURED / AMBIGUOUS      = 0
  A1 + A2 + B + U = 45 == wrongly_suppressed
```

`FIRST_SCREEN` ve `FULL_QUEUE` ölçümlerinde aynı 45 kayıt görülür.

**Dağılımlar (toplam 45 ile tutar):**

| Provenance | | Kategori | | Alan | |
| --- | --- | --- | --- | --- | --- |
| `INFERRED` | 36 | automotive | 23 | `needType` | 26 |
| `CATALOG_ENRICHED` | 9 | technology | 12 | `model` | 6 |
| | | machinery | 6 | `solutionType` | 4 |
| | | furniture | 3 | `usageArea` | 4 |
| | | health | 1 | `condition` | 2 |
| | | | | `part` | 2 |
| | | | | `brand` | 1 |

### Sınıf sözleşmesi

- **A1 — EXACT_TEXT:** normalize edilmiş tam değer kullanıcı metninde açıkça
  bulunur. Tek ortak sözcük ya da substring **yeterli değildir**.
- **A2 — AUTHORITY_VERIFIED_EQUIVALENT:** değer metinde birebir yoktur, ancak
  **çağrılabilir** bir katalog / taksonomi / alias otoritesi dönüşümü açıkça
  doğrular. Kayıt, kullanılan otoritenin adını ve varsa varlık kimliğini
  taşımak zorundadır. Anlam benzerliği veya gündelik çıkarım kanıt sayılmaz.
- **B — HIGH_RISK_SILENT_INFERENCE:** değer metinde yoktur ve doğrulanmış bir
  otorite yoktur; buna rağmen soru kapanır.
- **U — NOT_MEASURED / AMBIGUOUS:** A1/A2/B için yeterli kanıt yoktur. Zorla
  sınıflandırma yapılmaz.

### A2 kanıt örnekleri (ikisi de gerçek otoriteyle doğrulandı)

| Kayıt | Dönüşüm | Otorite |
| --- | --- | --- |
| `auto-04/part` | `su pompası` → `devirdaim pompası` | `resolveTaxonomyAlias("su pompası")` → `tax:automotive:yedek-parca:cooling:cooling:devirdaim-pompasi` (`PART_TYPE`); ayrıca `data/catalogs/automotive/automotive-part-aliases-tr.json` → `"devirdaim pompası": ["su pompası", "water pump"]` |
| `auto-10/brand` | `C200` → `Mercedes-Benz` | `findModelInText("C200 …")` → `model_mercedes-benz_c-serisi` (`brand_id = brand_mercedes-benz`) → `data/catalogs/automotive/automotive-brands.json` → `"name": "Mercedes-Benz"` |

> **Uyarı — yorum satırı veri değildir.** `AUTOMOTIVE_MODEL_TOKENS` içindeki
> `// Mercedes` başlığı markayı **veri olarak taşımaz**; C200 → Mercedes-Benz
> bağı yalnız katalogdaki `brand_id` alanıdır. İlk ölçümde bu otorite
> çağrılmadığı için kayıt **yanlışlıkla B** sayılmıştı. Yanlış B, yanlış A2
> kadar zararlıdır: kapanmış bir açığı açık gösterir.

### B örnekleri

- `iPhone 15 Pro` → `solutionType = "cep telefonu"` — teknoloji ürün kataloğu
  yalnız `canonical / brand / aliases` taşır, **ürün türü alanı yoktur**.
- `MacBook Pro` → `solutionType = "dizüstü bilgisayar"` — aynı gerekçe.
- `Tekerlekli sandalye arıyorum` → `usageArea = "Ev"`.
- `BMW için ekspertiz arıyorum` → `condition = "İkinci el"`.
- Kullanıcının yazmadığı **`needType`** değerleri (26 kayıtla listenin başı).

### Kapanış ölçüsü

1. **B = 0** — kullanıcının yazmadığı ve hiçbir otoritenin doğrulamadığı
   hiçbir değer soruyu sessizce kapatamaz; böyle bir değer ya doğrulama
   kulvarına ("Bunu doğru anladık mı? · Onayla · Düzenle") düşer ya da soru
   sorulmaya devam eder.
2. **U = 0** — her kayıt kanıtla sınıflandırılabilir olmalıdır.
3. **A1 kayıtlarının provenance'ı kullanıcı metnine uygun olmalıdır**
   (kullanıcı yazdıysa `EXPLICIT_TEXT`). Bugün 9 A1 kaydının tamamı
   `CATALOG_ENRICHED` / `INFERRED` etiketi taşıyor; bu bir davranış değil
   **etiket** hatasıdır.
4. **A2 kayıtlarının her biri typed authority kanıtı taşımalı ve Signal facts
   içinde kullanıcıya görünmelidir** — "su pompası yazdınız, devirdaim
   pompası olarak anladık" görünmeden kapatılamaz.
5. Kapanış raporunda `A1 + A2 + B + U = wrongly_suppressed` eşitliği
   gösterilmeli ve kapanan kayıtlar **`scenarioId/fieldKey`** kimliğiyle
   listelenmelidir.

---

## KB-18 — **GEÇERSİZ: KB-1'in kopyası olarak açıldı, geri çekildi**

| Alan | Değer |
| --- | --- |
| Durum | **GEÇERSİZ — yeni bir kusur değil.** Aynı doğrulayıcı, aynı iki kırık kontrol ve aynı sonuç **KB-1** olarak 2026-08-23'ten beri kayıtlı |
| Doğru kayıt | **KB-1 — Yedek parça talebinde uyumlu araç kimliği kayboluyor** |
| Geri çekilme | 2026-08-25, HEAD `7bbe0c9` üzerinde yeniden ölçüm sırasında |

**Nasıl oluştu ve neden burada duruyor.** 2026-08-25'te
`verify-browse-semantic-closure-v1` kırmızı ölçüldü (`pass=37 fail=2`) ve
belgede kayıtlı olup olmadığı kontrol edilirken **grep çıktısı yanlış
okundu**: sayaç `2` döndüğü hâlde "kayıtlı değil" diye yorumlandı. Bunun
üzerine kayıt hem KB-18 olarak açıldı hem de TRIAGE tablosuna "kayıtsız
kırmızı" satırı eklendi. **İkisi de yanlıştı.** KB-1 zaten aynı iki kontrolü
(`B facts uyumlu marka/model`, `B parent entity VEHICLE (compatibility)`),
aynı beklenen/gözlenen ayrıntısını ve **bisect ile bulunmuş regresyon
noktasını** (`b0e9a22`; öncesi `0975ab9` = `pass=39 fail=0`) taşıyordu.

Kayıt **silinmiyor**: numaranın bir kez kullanıldığı ve neden geri çekildiği
görünür kalsın diye duruyor. Yeni bir KB-18 açılmamalıdır.

**`39/0` ile `37/2` çelişkisinin çözümü.** İkisi de doğrudur ve farklı şeyleri
söyler: **`pass=37 fail=2` bugünkü ölçümdür** (2026-08-25, HEAD `7bbe0c9` —
yeniden ölçüldü, değişmedi); **`pass=39 fail=0` ise regresyon öncesi
`0975ab9`'da ölçülen değerdir** ve bu yüzden aynı zamanda KB-1'in kapanış
ölçüsüdür. Doğrulayıcıda toplam 39 kontrol vardır (37 + 2), dolayısıyla iki
sayı aritmetik olarak da tutarlıdır.

---

## KB-19 — Select filtrelerinde kullanıcı etiketi ile kanonik seçenek değeri eşleşmiyor

| Alan | Değer |
| --- | --- |
| Katman | Besteci alan değeri → yayınlanan `RequestFieldValue` → Pro explore filtresi |
| Sınıf | **ÖLÇÜLMÜŞ SINIR** — Pro tarafında talep kaçabilir |
| Kırık kontrol | **NOT-MEASURED** — bu kayda özel bir doğrulayıcı **henüz yok** |
| Ne zamandan beri | **ÖLÇÜLMEDİ** (bisect yapılmadı) |
| Tespit | 2026-08-25, KB-15 dilimi sırasında filtre round-trip ölçülürken |
| Durum | **AÇIK — ölçülmüş sınır; bu turda düzeltilmedi** |

**Kanıt (elle ölçüldü, sayı üretilmedi).** Kullanıcı `ahşap` yazar; talep
`material = "ahşap"` değerini **kullanıcının kendi sözcüğüyle** korur — bu
doğru sözleşmedir. Ancak Pro explore filtresinde `material` alanı
`input = select` olduğu için karşılaştırma **eşitliktir**; Pro kanonik
seçenekten (`Masif ahşap`) filtrelediğinde `"ahşap" !== "Masif ahşap"` olur ve
ilgili talep **filtre sonucunda kaçar**.

Kullanıcının metnini değiştirmek doğru değildir; eksik olan, **kanonik filtre
değerinin ayrı bir rolde taşınmamasıdır**. (`text` girdili filtreler
`contains` karşılaştırdığı için etkilenmez; ölçülen `furnitureType` ve
`material` round-trip'lerinden yalnız select olan bu sınıra takılır.)

**Bu kayıt için sahte pass/fail sayısı üretilmedi.** Doğrulayıcı yazılana
kadar durumu **NOT-MEASURED**'dır; NOT-MEASURED bir sonuç değildir, ne PASS ne
FAIL sayılır (bkz. KB-7).

**Önerilen kapanış ölçüsü:**

- Görünen etiket / profesyonel metin **kullanıcının ifadesini korur**.
- Kanonik filtre değeri mevcut registry / taksonomi otoritesinden gelir
  (yeni bir liste kurulmaz).
- **Select filtre round-trip testi eşleşir** ve kalıcı bir doğrulayıcı satırı
  olarak kaydedilir.
- Kayıt dışı bir değer görünürlük (`visibleWhen`) veya filtre koşullarını
  **sessizce bozmaz**.
- Kullanıcının yazmadığı bir `material` değeri **uydurulmaz**.


> **Paket kalıntıları** (PREMIUM / CORPORATE'ten kalanlar; kasıtlı legacy ile
> gerçek kalıntı ayrımı dahil): bkz. `docs/ai-handoff/11-DECISION-LOG.md` →
> **Karar D**.

---

## KB-20 — Çıplak ilçe adı kullanıcı konumu sayılıyor — **ÇÖZÜLDÜ**

| Alan | Değer |
| --- | --- |
| Katman | Coğrafi eşleştirme → anlama konum otoritesi (`turkey-districts` / `understand-request`) |
| Sınıf | **GERÇEK ÜRÜN HATASI** — kullanıcının yazmadığı bir şehir EXPLICIT kanıtla dolduruluyordu |
| Kırık kontrol | `scripts/verify-geo-evidence-authority-v1.ts` (bu kayıtla birlikte açıldı) |
| Ne zamandan beri | **ÖLÇÜLMEDİ** (bisect yapılmadı); `2a5b587` üzerinde ölçülerek doğrulandı |
| Tespit | 2026-08-26, D2 dilimi sırasında tarayıcı doğrulaması yapılırken |
| Durum | **ÇÖZÜLDÜ — `3d5b2a5`, `BRANCH-WIRED`** |

**Neden yeni bir numara aldı.** Belgede bu davranışı taşıyan bir kayıt yoktu;
`Kastamonu`, `ilçe adı`, `coğraf`, `findProvinceAndDistrict` ve
`textMentionsPlace` aramalarının hiçbiri eşleşmedi. Ad benzerliğiyle mevcut bir
kayıt kapatılmadı.

**Ölçülen kusur (D2'den BAĞIMSIZ; `2a5b587` üzerinde de üretiliyordu).**
Türkiye'de bazı ilçe adları gündelik Türkçe sözcüklerdir. `Araç`, Kastamonu'nun
ilçesidir. Eşleştirici bir ilçe adını metnin herhangi bir yerinde görünce, il
adı hiç geçmese ve cümlede hiçbir yer ifadesi olmasa bile konumu çözülmüş
sayıyordu:

```
"Araç kiralamak istiyorum"          → Kastamonu / Araç   (provenance EXPLICIT, source USER_EXPLICIT)
"Aracın bakımı için servis arıyorum" → Kastamonu / Araç
```

İkinci satırın ayrı bir nedeni vardı: `normalizeUnderstandingInput` eksik
Türkçe harfleri tamamlarken `aracın` ifadesini `araçın` yapıyor, böylece ilçe
adı bulunma ekiyle geçmiş gibi görünüyordu. Yani sistemin kendi normalizasyonu
olmayan bir kanıt üretiyordu — KB-17 ile aynı kusur sınıfı: sistemin ürettiği
şey kullanıcının beyanı sayılıyor.

**Düzeltme (anahtara özel değil).** `Araç` sözcüğü için yama yazılmadı. İki
genel kural kondu:

1. İl adı geçmiyorsa, bir ilçe adı ancak **açık bir yer ifadesi** taşıyorsa
   kullanıcı kanıtı sayılır: hâl eki (`Kadıköy'de`) ya da komşu idari birim
   sözcüğü (`Araç ilçesinde`). Çıplak ilçe adı tek başına kanıt değildir.
2. Yer kanıtı **ham metinden** okunur, normalize edilmiş metinden değil.
   Normalizasyon marka/ürün eşleştirmesi için doğrudur ama yer adında olmayan
   bir kanıt üretebilir.

**Kapanış ölçümü (`3d5b2a5`, exit 0).** 9 vaka, iki katmanda ayrı ayrı
(`findProvinceAndDistrictInText` ve `understanding.location.city`):

| Girdi | Beklenen | Sonuç |
| --- | --- | --- |
| `Araç kiralamak istiyorum` | konum yok | PASS |
| `Aracın bakımı için servis arıyorum` | konum yok | PASS |
| `Kastamonu Araç ilçesinde araç kiralamak istiyorum` | `Kastamonu / Araç` | PASS |
| `Kastamonu/Araç'ta araç arıyorum` | `Kastamonu / Araç` | PASS |
| `Kadıköy'de 2+1 daire arıyorum` | `İstanbul / Kadıköy` | PASS |
| `Çankaya ilçesinde ofis arıyorum` | `Ankara / Çankaya` | PASS |
| `Ankara Çankaya'da kiralık 3+1 daire arıyorum` | `Ankara / Çankaya` | PASS |
| `İstanbul / Kadıköy'de fotokopi makinesi arıyorum` | `İstanbul / Kadıköy` | PASS |
| `İzmir'de satılık arsa arıyorum` | `İzmir` | PASS |

Doğrulayıcı ayrıca eşleştirici mantığında herhangi bir il/ilçe adının **sabit
olarak** geçmediğini sınar; kurala özel bir yama eklenirse satır kırmızıya
döner. Kategori kapsama corpus'unda (108 senaryo) ham metin ile normalize
edilmiş metin okumaları arasında **tek bir fark ölçülmedi**.

**Bu kaydın kapsamadığı.** Diyakritiksiz yazılan ilçe adları (`cankayada`)
hiçbir okumada çözülmüyordu ve hâlâ çözülmüyor; bu ayrı bir eksiktir, bu
kayıtla kapanmadı.

---

## KB-21 — Üyelik dönüşünde yayın niyeti sessizce düşüyor — **ÇÖZÜLDÜ**

| Alan | Değer |
| --- | --- |
| Katman | Talep sayfası üyelik dönüşü / yayın niyeti latch'i (`talep/page.tsx`) |
| Sınıf | **GERÇEK ÜRÜN HATASI** — kullanıcının açık yayınlama niyeti hiçbir geri bildirim üretmeden kayboluyordu |
| Kırık kontrol | `scripts/verify-publish-resume-v1.ts` (bu kayıtla birlikte açıldı) |
| Ne zamandan beri | `8c9a036` (2026-08-23, *anonymous drafts survive sign-up and auto-resume publishing*) — kusurlu koşul bu commit ile geldi; blame ile doğrulandı, `f7aca7a` tabanının atası |
| Tespit | 2026-08-26, `talep/page.tsx` içindeki üç miras `set-state-in-effect` lint hatası denetlenirken |
| Durum | **ÇÖZÜLDÜ — `afc23a3` + `3279dc7` + `e02179c`, `BRANCH-WIRED`, `CODE-VERIFIED`** |
| Tarayıcı doğrulaması | **BROWSER-MEASURED-LOCAL · PASS** — en güncel ölçüm 2026-08-26, ölçülen HEAD `e02179c`, mobil 375×812; önceki ölçüm aynı gün `3a90eb4` (yerel integration çalışma kopyası). **`PRODUCTION-DEPLOYED` DEĞİL** |

**Neden yeni bir numara aldı.** Belgede bu senaryoyu taşıyan bir kayıt yoktu;
`üyelik`, `sign-in`, `sign-up`, `resume publish`, `resumePublishPending`,
`pendingPublish`, `PENDING_DRAFT` ve `niyet` aramalarının hiçbiri bu davranışa
ait bir kayıt döndürmedi. Ad benzerliğiyle mevcut bir kayıt kapatılmadı.

**Ölçülen kusur.** Anonim kullanıcı talebini yazıp "yayınla" dediğinde üyelik
adımına yönlendirilir; taslağı ve yayınlama niyeti `localStorage`'a bırakılır.
Dönüşte niyet bir latch (`resumePublishPending`) olarak geri yüklenir ve
anlama motoru metni sindirir sindirmez tek bir yayın denemesi başlaması
gerekir. Eski davranışta deneme **yalnız talep zaten yayına uygunsa**
başlıyordu:

```
if ((understanding.rawInput ?? "").trim() !== requestText.trim()) return;
setResumePublishPending(false);          // latch her hâlükârda sönüyor
if (composerReadiness.canReview) {       // ← kusurlu önkoşul
  handlePublishAttempt();
}
```

Bütçe ya da konum eksikse (`publish-readiness.ts` → `canReview = false`) latch
söndürülüyor ama `handlePublishAttempt` hiç çağrılmıyordu. Kullanıcı yayınlama
niyetiyle üye olup geri dönüyor ve **ne yayın ne de eksik alan rehberliği**
görüyordu. Latch de söndüğü için ikinci şans kalmıyordu. Oysa
`handlePublishAttempt` tam bu durumda companion'ı açıp eksik etiketleri
gösterecek şekilde yazılmıştı; yani rehberlik zaten vardı, ona hiç
ulaşılmıyordu.

Bu, KB-17 ve KB-20 ile aynı aileden değildir — orada sistemin kendi çıkarımı
kullanıcı beyanı sayılıyordu; burada kullanıcının **açık** beyanı sessizce
düşürülüyordu.

**Düzeltme.** Karar sayfanın effect gövdesinden saf bir yardımcıya alındı
(`src/lib/request-composer/resume-publish.ts`). Hazır olma yalnız metnin
sindirilmiş olmasına bakar; yayına uygunluk **kararın girdisi değildir**,
çünkü eksik alan denemeyi iptal etme sebebi değil denemenin göstereceği
rehberliğin ta kendisidir. Latch yalnız gerçek deneme başlatılırken kapanır:
beklerken açık kalır (niyet kaybolmaz), denemeden sonra erken dönüş tekrarı
engeller. Hiçbir talep otomatik olarak yayına gitmez; `rawInput`, kullanıcı
cevapları, projection ve snapshot sözleşmelerine dokunulmadı.

**Kapanış ölçümü (`afc23a3`, exit 0) — 15 passed.** Doğrulayıcı kaynak metni
grep'lemez ve sayaç fixture'ı kullanmaz; iki katmanda ölçer:

1. **Saf davranış (9 iddia).** Karar fonksiyonu ve uygulayıcısı doğrudan
   çağrılır, hangi çağrının yapıldığı gerçek çağrı kaydıyla okunur: bekleme
   hâlleri latch'i söndürmez, sindirilmiş metinde `closeLatch → attemptPublish`
   sırası üretilir, deneme sonrası ikinci tur yeni deneme üretmez, baş/son
   boşluk farkı denemeyi engellemez, kullanıcı metni değiştirdiyse eski
   analizle yayın denenmez.
2. **Production wiring sözleşmesi (6 iddia, TypeScript AST).** `page.tsx`
   AST olarak okunur — satır numarası ya da kırılgan substring araması yoktur.
   Sınanan: helper sayfada tam bir kez çağrılıyor; çağrı bir `useEffect`
   gövdesinde; çağrı effect'in **ilk çalışan ifadesi** (önünde duran her
   `if`/`return` bir önkoşuldur); effect gövdesinde `canReview`/`canPublish`
   identifier'ı hiç geçmiyor; `closeLatch` ve `attemptPublish` handler'ları
   veriliyor; `setResumePublishPending(false)` yalnız `closeLatch` handler'ının
   alt ağacında bulunuyor.

Kırmızı kanıtı iki eksende ayrı ayrı alındı. Eski `canReview` önkoşulu
yardımcıya geçici olarak geri konduğunda saf katman **4 ihlalle** kırmızıya
döndü ("eksik alan durumunda deneme başlamadı — niyet sessizce kayboluyor");
aynı önkoşul `page.tsx`'e geri konduğunda wiring katmanı **2 ihlalle** kırmızıya
döndü ("effect'in ilk ifadesi helper çağrısı değil: IfStatement" ve "readiness
referansları geri gelmiş: canReview"). Her iki geçici değişiklik de tamamen
kaldırıldı; fixture, beklenen değer veya sayaç yeşile boyamak için
değiştirilmedi.

**Tarayıcı ölçümü — 2026-08-26, `3a90eb4`, `BROWSER-MEASURED-LOCAL · PASS`.**
Senaryo, `3a90eb4` ileri alınmış **yerel integration çalışma kopyası** üzerinde
çalıştırılan geliştirme sunucusunda ölçüldü. `PENDING_DRAFT_KEY`
(`talepo:pending-request-draft:v1`) sözleşmesi ve payload biçimi koddan
okundu; **bütçe ve konum alanları boş** bırakılmış gerçek bir üyelik dönüşü
payload'ı yerleştirilip sayfa yenilendi.

| Şart | Sonuç |
| --- | --- |
| Talep metni eksiksiz geri yüklendi | PASS |
| Anlama senkronizasyonu tamamlandı | PASS — kategori, ürün ve adet çözüldü |
| `handlePublishAttempt` yolu gerçekten çalıştı | PASS |
| Bütçe · Şehir/bölge · Ürün türü rehberliği açıldı | PASS — üç eksik alan adlandırılarak |
| Gerçek talep yayınlanmadı | PASS |
| Create / publish / notification DB yazımı | PASS — hiçbiri yok |
| `rawInput` değişmedi | PASS |
| `localStorage` anahtarı tek sefer tüketildi | PASS |
| İkinci yenilemede taslak tekrar çalışmadı | PASS |
| Console / hydration hatası | PASS — 0 |

**Negatif kontrol (panelin kaynağını ayrıştırır).** Aynı metin **pending draft
olmadan** girildiğinde anlama yine çalıştı ve bütçe sorusu yine göründü, ancak
yayın rehberliği paneli **açılmadı**. Panel yalnız `publishGuidance.attempted`
doğruyken render edilir ve o bayrak yalnız `handlePublishAttempt` içinde
kurulur; dolayısıyla açılan rehberlik, sayfanın olağan durumundan değil
**üyelik dönüşü publish-attempt yolundan** gelmiştir.

**Bu ölçümün sınırı.** Doğrulama **DOM ve ağ kayıtları** üzerinden yapıldı;
görsel ekran görüntüsü alınamadı. Ölçüm **yerel bir çalışma kopyasındadır**:
`PRODUCTION-DEPLOYED` değildir, canlı bir başarı iddiası taşımaz ve gerçek
kimlik doğrulama sağlayıcısı ile uçtan uca üyelik akışı ölçülmemiştir —
üyelik dönüşü, sözleşmesi koddan okunan payload ile kontrollü olarak
canlandırılmıştır. Kaydın `BRANCH-WIRED` ve `CODE-VERIFIED` dayanakları
(`afc23a3`, doğrulayıcı 15/15) bu ölçümden bağımsız olarak geçerlidir.

**Bu kaydın kapsamadığı — dürüstçe açık kalan.** *(Aşağıdaki tarayıcı
değerlendirmesi 2026-08-26 tarihli yerel ölçümle **YERİNE GEÇTİ**; tarihli
kanıt olarak silinmeden duruyor.)* Senaryo o gün **tarayıcıda ölçülmemişti**:
üyelik dönüşü + eksik bütçe/konum rehberliği akışı gerçek kimlik doğrulama ve
veritabanı gerektiriyordu ve çalışılan dalda bu ortam kurulmamıştı.
`NOT-MEASURED` bir başarı değildir ve "rehberlik ekranda göründü" diye
okunamaz — o aşamada kanıt yalnız kod düzeyindeydi. **Hâlâ açık olan:** wiring
sözleşmesi effect'in **içindeki** önkoşulu yakalar; helper'ın kendisi bir gün
readiness alacak biçimde değiştirilirse bunu saf katman yakalar, ama çağrının
tamamen başka bir dosyaya taşınması hâlinde her iki katman da yeniden
kurulmak zorundadır. Gerçek kimlik doğrulama sağlayıcısıyla uçtan uca üyelik
akışı da ölçülmemiş durumdadır.

**Kod dayanağı genişledi — `3279dc7` ve `e02179c` (2026-08-26).** Kayıt
açıldığında tek dayanak `afc23a3` idi. Aynı gün iki commit daha aynı üretim
sözleşmesine eklendi; bu kayıt artık üçünü birden kapsar ve önceki dayanak
silinmedi.

| Commit | Bu kayda kattığı | Doğrulayıcı |
| --- | --- | --- |
| `afc23a3` | Yayın niyeti latch'i yayına uygunluk önkoşuluyla düşürülmez; karar saf yardımcıya alındı | `verify-publish-resume-v1` 15 passed |
| `3279dc7` | Kapsam kapısı (`UNSUPPORTED_SUPPLY` → `blocked`; publish/create hiç çağrılmaz), tek yayınlama hata otoritesi (`surfacePublishFailure`), `role="alert"` ile görünür hata yüzeyi, kanonik retry yolu (`handlePublishAttempt`) | 34 bağımsız üretim wiring iddiası |
| `e02179c` | Eksik alan **veya** gerçek `publishError` varken mobil companion görünürlüğü: dış `<details>` ve iç panel tek türetilmiş kararı (`publishSignalDemandsAttention`) kullanır | 42 passed, exit 0 |

**Mobil tarayıcı kabulü — 2026-08-26, ölçülen HEAD `e02179c`, 375×812,
`BROWSER-MEASURED-LOCAL · PASS`.** Ölçüm yerel integration çalışma kopyasında
alındı.

| # | Senaryo | Sonuç | Ölçülen |
| --- | --- | --- | --- |
| A | Eksik alanlı üyelik dönüşü | **PASS** | `rawInput` değişmedi; rehberlik `innerText` içinde ve görünür; dış `details` açık; iç companion görünür; latch bir kez tüketildi; ikinci yenilemede tekrar açılmadı |
| B | Kapsam dışı arz ilanı | **PASS** | `UNSUPPORTED_SUPPLY`; publish/create çağrısı yok; kapsam dışı bildirim `details` **dışında zaten görünür**; companion gereksiz yere zorla açılmadı |
| C | Kontrollü 500 | **PASS** | `POST /api/requests` tarayıcıda kesilerek 500 döndürüldü — gerçek backend'e ve veritabanına ulaşmadı; mobilde tek görünür `role="alert"`; çift hata kopyası yok; otomatik retry yok; manuel retry kanonik `handlePublishAttempt` yoluna döndü |
| D | Negatif kontrol | **PASS** | Companion zorla açılmadı; rehberlik, latch ve publish isteği oluşmadı |

Konsolda uygulama/hydration hatası **0**.

**ÖNEMLİ DÜZELTME — kapsam dışı bildirimi hakkında üretilmeyen iddia.** "Kapsam
dışı bildirim mobilde görünmüyordu ve `e02179c` ile düzeldi" **denemez; bu kayıt
böyle bir iddia taşımaz.** O tespit, önceki ölçümün **yanlış pozitifiydi**:
bildirim `<details>` ağacının dışında, ana composer kartında çizilir ve her iki
kapıdan bağımsız olarak zaten görünürdü. `e02179c` yalnız **gerçek eksik-alan ve
`publishError` sinyallerinin** mobil görünürlüğünü düzeltir. `outOfScopeNotice`,
`publishSignalDemandsAttention` hesabına **bilinçli olarak dahil edilmemiştir**
— gerekçesi `talep/page.tsx` içinde kod yorumu olarak durur ve doğrulayıcı
bildirimin yapısal konumunu ayrı bir aralıkla sabitler. Kapsam güvenliği ayrı
eksendedir: kapsam dışı talep publish/create yoluna hiç girmez (B senaryosu).

**Ölçüm ortamı etkisi — ürün hatası değildir.** Tarayıcı sekmesi arka plandayken
`talepo-rise` animasyonunun `opacity: 0`'da durması bir ölçüm ortamı etkisidir.
Ne ürün hatası ne de `e02179c` kazanımı olarak yazılmamalıdır.

**Önceki tarayıcı kanıtıyla ilişki — neyi genişletti, neyin yerine geçti.**
2026-08-26 tarihli `3a90eb4` ölçümü (yukarıdaki tablo ve negatif kontrol
paragrafı) **silinmedi**, tarihli kanıt olarak duruyor.

* **Genişletti.** O ölçüm yalnız A senaryosunu ve yalnız DOM/ağ kayıtlarını
  kapsıyordu. Yeni ölçüm aynı senaryoyu **mobil 375×812** görüntü alanında
  tekrarlar ve B (kapsam dışı arz), C (kontrollü 500) ile D (negatif kontrol)
  senaryolarını ekler.
* **Yerine geçti.** `3a90eb4` ölçümünün "rehberlik açıldı" satırı bir **mobil
  görünürlük** iddiası olarak okunamaz: o tarihte rehberlik DOM'da üretiliyor
  ama mobilde iki kapının arkasında kalabiliyordu. Bu kusur `e02179c` ile
  kapandı; görünürlük ilk kez bu yeni ölçümle ölçülmüştür.
* **Yerine geçmedi.** `afc23a3` dayanaklı `BRANCH-WIRED` / `CODE-VERIFIED`
  iddiaları ve negatif kontrolün "panel yalnız publish-attempt yolundan açılır"
  ayrıştırması aynen geçerlidir.

**Durum.** `BROWSER-MEASURED-LOCAL · PASS` · `BRANCH-WIRED` · `CODE-VERIFIED` —
**`PRODUCTION-DEPLOYED` DEĞİL.** Gerçek kimlik sağlayıcısıyla canlı uçtan uca
üyelik akışı ve production başarısı **ölçülmüş sayılmaz**. C senaryosundaki 500
tarayıcıda kesilerek üretilmiştir; gerçek bir sunucu arızası ölçülmemiştir.

**Eşlik eden lint temizliği (`341e775`) — kaydın kapsamı dışında ama aynı
dosyada.** `talep/page.tsx` içindeki üç miras `react-hooks/set-state-in-effect`
hatası kapatıldı: ölü `publishSummaryOpened` state'i ve üç yazıcısı kaldırıldı
(üç yerde yazılıyor, hiçbir yerde okunmuyordu; özet açılma telemetrisi zaten
ayrı `trackComposerEvent` ile gidiyor), kalan iki yer satır seviyesinde
gerekçeli istisna aldı — dosya ya da kural geneli kapatma yapılmadı. Bu
**yalnız bu dosyanın** bu kuralına ilişkindir: deponun genel lint durumu temiz
değildir, aynı kapsamda 26 uyarı ölçülmeye devam ediyor ve bu kayıt onları
kapatmaz.

---

# TRIAGE — kaydı tamamlanmamış kırmızılar

**Bu bölüm KB kaydı DEĞİLDİR.** Buradaki satırlar yalnız "böyle bir kırmızı
var" der; sebebi, kapsamı ve ne zamandan beri kırmızı olduğu **bilinmiyor**.
Bir triage satırına dayanarak "şu bileşen bozuk" ya da "şu commit yüzünden"
denemez.

**Kural:** Bu bölümdeki her satır ya tam bir KB kaydına yükselir (bisect
edilir, beklenen/gözlenen yazılır, sahibi belirlenir) ya da düzeltilir.
**Bu bölüm kalıcı bir park yeri değildir.** Satır sayısının turdan tura
azalması beklenir; artıyorsa bu başlı başına bir sorun işaretidir.

Taban ölçümü 2026-08-23, commit `2dd488b`.

**2026-08-24 güncellemesi (commit `bac6d20`).** Aşağıdaki dört satır yeniden
ölçüldü; kalan satırlar **2026-08-23 ölçümünde kaldı** ve yeniden
çalıştırılmadı — o değerler bugünün gerçeği olarak okunmamalıdır. Tabloda 14
satır var: **2'si çözüldü** (`verify-phase4d-iyzico-v1`,
`verify-request-trust-paid-plan-closure-v1` — kanıtı satırlarında), **12'si
açık**. Açık olanların 1'i artık kayıtlı (`verify-semantic-request-subject` →
KB-13), 11'i hâlâ kayıtsız.

`NOT-MEASURED` bir sonuç değildir: ne PASS ne FAIL sayılır, ayrı tutulur
(bkz. KB-7). `verify-my-requests-surface-v1`'in canlı bölümü, ortak
veritabanına yazmayı engelleyen kapı (KB-9) nedeniyle **hiç çalıştırılmadı**;
o kontrolün sonucu bilinmiyor.

| Script | Bugünkü sonuç | Ne zamandan beri |
| --- | --- | --- |
| `verify-corporate-workspace-isolation-v1` | 24 passed, 2 failed | ÖLÇÜLMEDİ |
| `verify-my-requests-surface-v1` | 69 pass / 1 fail / **1 NOT-MEASURED** (ölçüm 2026-08-24) | ÖLÇÜLMEDİ |
| `verify-offer-media-v1` | 62 passed, 1 failed | ÖLÇÜLMEDİ |
| `verify-outgoing-offer-inbox-v1` | 58 passed, 1 failed | ÖLÇÜLMEDİ |
| `verify-p1-closed-beta-closure-v1` | pass=38 fail=3 | ÖLÇÜLMEDİ |
| `verify-phase1-single-brain-closure-v1` | 46 passed, 1 failed | ÖLÇÜLMEDİ |
| `verify-phase3a-discovery-foundation-v1` | 45 passed, 1 failed | ÖLÇÜLMEDİ |
| `verify-phase3c-corporate-opportunity-center-v1` | 40 passed, 2 failed | ÖLÇÜLMEDİ |
| `verify-phase4d-iyzico-v1` | **47 passed, 0 failed — ÇÖZÜLDÜ** (ölçüm 2026-08-24) | çözüldü: `1eb8690`, KB-6b ikizi |
| `verify-provider-routing` | AssertionError: 1 routing fixture failed | ÖLÇÜLMEDİ |
| `verify-request-trust-paid-plan-closure-v1` | **pass=59 fail=0 — ÇÖZÜLDÜ** (ölçüm 2026-08-24) | çözüldü: `af8ec5c`, KB-2c |
| `verify-sayfam-home-v1` | 80 passed, 1 failed | ÖLÇÜLMEDİ |
| `verify-semantic-request-subject` | **PASS — ÇÖZÜLDÜ** (ölçüm 2026-08-25) | çözüldü: `1186070`, KB-13 |
| `verify-unified-preference-criteria-v1` | pass=34 fail=1 | ÖLÇÜLMEDİ |

**Bisect yaparken dikkat (2026-08-23'te bu turda yaşandı).** Sondayı bir kabuk
döngüsünde `sh probe.sh; echo "... exit=$?"` biçiminde çalıştırmayın: `echo`
argümanındaki `$(git log …)` komut ikamesi `$?` değerini **ezer** ve sonda hep
"good" görünür. Bu, iki bisect'in yanlış "good" ucuyla başlamasına ve
`verify-phase4c-billing-v1` için yanlış bir commit'e (`c0a973d`) işaret
etmesine yol açtı; doğru cevap (`d7839b0`) sınırın iki ucu doğrudan
çalıştırılarak bulundu. **Her bisect sonucu, `X^` yeşil / `X` kırmızı diye
elle doğrulanmadan kayda geçirilmemelidir.**

---

## ÖLÇÜM TABANI — 2026-08-28, `61fdcc1` (bilinçli cevap · kategori kapsamı)

Commit: `61fdcc1` — *fix(requests): preserve explicit answers within category
scope* (parent `33013b8`). Bu bölüm yukarıdaki `008a4ac` ve `7aa6990`
tabanlarını **silmez ve yerine geçmez**; onlar marka güven ve generic
projection otorite eksenlerini ölçer, bu taban değer taşımayan cevap ve cevap
evreni eksenini kapatır. Sayılar birbirinin yerine kullanılamaz.

```
npx --yes tsx scripts/verify-any-answer-authority-v1.ts
npx --yes tsx scripts/verify-answer-lifecycle-separation-v1.ts
npx --yes tsx scripts/verify-projection-authority-v1.ts
npx --yes tsx scripts/verify-projection-server-authority-v1.ts
npx --yes tsx scripts/verify-inference-question-authority-v2.ts
```

| Ölçüm | Sonuç |
| --- | --- |
| Açık `ANY` cevabı (11 kategori × dinamik alan) | **151/151** — otoritesi kaybolan 0 |
| Sunucu güven sınırı kimlikleri | **135/135** — `AUTHORITY_MISMATCH=0`, drift 0 |
| Sunucu seviye dağılımı | `USER_EXPLICIT 75` · `UNKNOWN 14` · `INFERRED 28` · `VERIFIED 18` |
| Projection otorite kimlikleri | **510/510** — mismatch 0, payload drift 0 |
| D2 çıkarım/soru tabanı | `0 / 20 / 49 / 3 / 0 / 4` — kaybolan 0 |
| Generated `title` sızıntısı | **0** (fields / attributes / constraints / fieldAuthority / fieldResponses) |
| Kategori dışı anahtar sızıntısı | **0** |
| İç kanıt (`brandCandidate` / `brandEvidence`) sızıntısı | **0** |
| S10 — renk kullanıcının GERÇEK metninde | `attributes.color` + constraint → **USER_EXPLICIT** |
| S11 — renk yalnız sahte structured metadata'da | iki yüzey de **UNKNOWN** |
| `verify-phase3a-discovery-foundation-v1` | **45/1 KIRMIZI** — yalnız tarihsel `28 printing leaf`; **PASS DEĞİLDİR**, bu değişiklikle artmadı (HEAD `33013b8` ağacında da aynı kimlik) |

**Taban değişimleri (sessiz değil).** Cevap evreni 119 → 151 kimliğe
**genişledi**: eski evren soru profillerini `whenProductTypes` / `whenNeedTypes`
süzgeciyle kuruyordu, o süzgeç ise ZAMANLAMA sorusunu cevaplar. 32 yeni
kimliğin tamamı gerçek soru profili anahtarıdır. Sunucu tabanında kimlik sayısı
önce 123'te sabit kaldı (kategori dışı `color` üç yüzeyi `USER_EXPLICIT` →
`UNKNOWN`, yani **SIKILAŞMA**), sonra S10/S11 çifti eklenince 123 → 135 oldu
(+12; `USER_EXPLICIT` 65 → 75, `UNKNOWN` 12 → 14). Artışların tamamı yeni
senaryolardan gelir; mevcut hiçbir satırın beklentisi bu turda değişmedi.

**Tarayıcı kanıtı — yüzey bazında.**

| Yüzey | Durum |
| --- | --- |
| `/talep` · masaüstü + 375×812 · generated `title` hiçbir cevap/onay yüzeyinde yok | `BROWSER-MEASURED-LOCAL · PASS` |
| `/talep` · açık `ANY` → `fields[] = fridgeType:ANY`, constraint `ANY`, authority `USER_EXPLICIT`, `attributes` yok | `BROWSER-MEASURED-LOCAL · PASS` |
| `/talep` · `confirmedFieldKeys` tekilliği | `BROWSER-MEASURED-LOCAL · PASS` |
| `/talep` · `rawInput` değişmiyor | `BROWSER-MEASURED-LOCAL · PASS` |
| A — aynı DRAFT + geçerli confirmation | **NOT-MEASURED** |
| B — miras cevap + yeniden onay kontrolü | **NOT-MEASURED** |
| C — "Evet, aynı kalsın" | **NOT-MEASURED** |
| D — "Değiştirmek istiyorum" | **NOT-MEASURED** |
| DB save → reload turu | **NOT-MEASURED** |

Yayın istekleri tarayıcı ağ katmanında yakalanıp sunucuya ulaşmadan iptal
edildi; hiçbir DB yazımı yapılmadı. Ölçüm yerel bir çalışma kopyasındadır:
**`PRODUCTION-DEPLOYED` DEĞİLDİR** ve hiçbir satır production iddiası taşımaz.
A–D'nin neden ölçülemediği için bkz. **KB-22**.

## KB-22 — Panel render'ı kalıcı yazım ve bildirim üretiyor (umbrella) — **ÇÖZÜLDÜ (kod kapsamında)**

| Alan | Değer |
| --- | --- |
| Yol | `apps/web/src/app/panel/layout.tsx:88` → `apps/web/src/server/request/urgent-no-offer-nudge.ts:63,79` |
| Sınıf | **Yapısal** — render yan etkisi |
| Bugünkü sonuç | **ÇÖZÜLDÜ · BRANCH-WIRED · CODE-VERIFIED** (kod kapsamında; `236e579`). Dört render yazımı kimliğinin dördü de kapandı. **`PRODUCTION-DEPLOYED` DEĞİL**; gerçek DB/tarayıcı **NOT-MEASURED**; Vercel cron plan desteği **doğrulanmadı** |
| Ne zamandan beri | Ölçülmedi (bisect yapılmadı); bulgu 2026-08-28 tarihli kabul testi hazırlığında kaynak kod denetimiyle çıktı |
| Sahibi | Talep/panel |

**Gözlenen (kaynak koddan doğrulandı).** `panel/layout.tsx` bütün `/panel/*`
sayfalarını sarar ve rozet sayımlarından ÖNCE
`await processUrgentNoOfferNudges(user.id)` çağırır. Kodun kendi yorumu bunu
açıkça söyler: *"Best-effort: create due 'teklif gelmedi' nudges before badge
counts."* Çağrılan fonksiyon iki kalıcı yazım yapar:

- `urgent-no-offer-nudge.ts:63` — `prisma.request.updateMany({ ... data: { urgentOfferNudgeAt: now } })`,
  kullanıcının açık, `isUrgent` ve henüz gerçek teklif almamış taleplerinden
  **20'ye kadarını** damgalar.
- `urgent-no-offer-nudge.ts:79` — `createNotification({ userId, type: "GENERAL", ... requestId })`,
  damgalanan her talep için kalıcı bildirim satırı üretir.

**Kök neden (doğrulandı).** Yan etki bir kullanıcı EYLEMİNE değil, sayfanın
GÖRÜNTÜLENMESİNE bağlanmış. Bir GET/RSC render'ı okuma olmalıdır; burada
render'ın kendisi durum değiştiriyor.

**Neden önemli.**

1. **Geri alınamaz.** Uygunluk koşulu `urgentOfferNudgeAt: null` olduğu için bir
   talep bir kez damgalandığında bir daha nudge üretmez. Sayfayı yalnızca açmak
   gerçek bir ürün davranışını sessizce TÜKETİR.
2. **Beklenmedik tetikleyiciler.** Sayfa yenileme, prefetch, sekme geri gelmesi
   ya da bir bot/önizleme isteği aynı yazımı başlatabilir.
3. **Salt-okunur kabul testini imkânsız kılıyor.** Yazım sunucu tarafında,
   render sırasında koştuğu için tarayıcı ağ katmanındaki iptal mekanizmasıyla
   durdurulamaz. Bu makinede tek `DATABASE_URL` uzak bir veritabanını gösterdiği
   ve kullanılabilir yerel Postgres/Docker/Podman/WSL bulunmadığı için (denetim
   2026-08-28) panel akışlarının kabul testi yapılamadı: **KB-22 doğrudan
   Karar K'nin A/B/C/D ve save→reload maddelerinin `NOT-MEASURED` kalma
   sebebidir.**

**Yapılacak (bu turda YAPILMADI).** Nudge üretimi render'dan çıkarılıp açık bir
kullanıcı eylemine, bir POST rotasına ya da zamanlanmış bir işe taşınmalıdır.
Alternatif olarak render yolunda yalnız OKUMA bırakılıp yazım tembel bir
kuyruğa alınabilir. Geçici olarak devre dışı bırakmak bir düzeltme değildir ve
kurucu bunu açıkça reddetti.

**Çözülmüş sayılmaz.** Bu kayıt yalnız davranışı belgeler; kod bu turda
değiştirilmedi.

### KB-22 GÜNCELLEME — 2026-08-28, `740e9a4` (nudge alt vakası kapandı)

Commit: `740e9a4` — *fix(panel): move urgent nudge writes out of render*
(parent `abdeae9`). Yukarıdaki tarihsel kayıt **silinmedi**: bulgunun ilk hâli
ve gerekçesi olduğu gibi durur; bu bölüm onu **genişletir**. KB-22 artık bir
**umbrella** kayıttır — kök neden tek ("render sırasında kalıcı yazım"), ama
birden çok yolu vardır ve yalnız biri kapandı.

**KAPANAN ALT VAKA — acil nudge (`BRANCH-WIRED` · `CODE-VERIFIED`).**

| Ne | Durum |
| --- | --- |
| `panel/layout.tsx` → `processUrgentNoOfferNudges` | Çağrı **tamamen kaldırıldı** |
| Render / prefetch / `router.refresh()` nudge üretimi | **Yok** |
| Poller `POST /api/notifications/urgent-nudge` + `GET /api/cron/urgent-nudge` | **Ortak çekirdek** (`urgent-nudge-core.ts`) |
| Claim + notification | **Aynı `$transaction`** |
| Bildirim hatası | Damga **rollback**; hata iş sınırında görünür, yutulmaz |
| Eşzamanlı poller + cron | Aynı talep için duplicate **0** |
| Bildirim sahibi | Her zaman talebin `createdById` değeri; cron gövde/sorgu okumaz |
| Yetkisiz cron | **401**, depodaki mevcut `CRON_SECRET` fail-closed deseni |
| Cron schedule | `* * * * *` — iş kuralı 60 sn, aktif poller 30 sn |
| Badge okuma yolu | Değişmedi (`getPanelSummary` → `notification.count`) |

**AÇIK KALAN DÖRT KİMLİK (`NOT-WIRED` · `KNOWN-OPEN`).** Çağrı grafiği,
nudge dışında dört GERÇEK render yazımı daha ölçüyor. Hepsi kullanıcı sayfayı
YALNIZ AÇINCA çalışır ve hiçbiri bu dilimde düzeltilmedi.

| # | Render girişi | Çağrı zinciri | Yazılan |
| --- | --- | --- | --- |
| 1 | `apps/web/src/app/panel/bildirimler/r/[id]/page.tsx` | `#default → apps/web/src/server/notifications/mark-notifications-read.ts#markNotificationAsRead` | `Notification` (`updateMany`) |
| 2 | `apps/web/src/app/panel/mesajlar/[id]/page.tsx` | `#default → apps/web/src/server/message/mark-conversation-read.ts#markConversationAsRead` | `ConversationParticipant` (`updateMany`) |
| 3 | `apps/web/src/app/panel/talepler/page.tsx` | `#default → apps/web/src/server/company/sync-company-categories.ts#ensureEngineCategories` | `Category` (`upsert`) |
| 4 | `apps/web/src/app/panel/talepler/page.tsx` | `#default → apps/web/src/server/request/distribute-request.ts#backfillMatchesForCompany` | `RequestMatch` (`createMany`) |

**Yapılacak (yapılmadı).** 1 ve 2 birer ÜRÜN EYLEMİ olarak gerekli olabilir —
bildirime tıklayınca okundu saymak, sohbeti açınca okundu saymak. Gereklilik
onları render'a ait yapmaz: ekran başarıyla açıldıktan SONRA açık bir
action/POST sınırında yürümelidirler. 3 ve 4 ise provisioning/backfill işidir
(kategori tohumlama, eşleşme geri doldurma) ve açık bir job/admin sınırına
taşınmalıdır; bir sayfa görüntülemesi bunları tetiklememelidir.

**"PANEL RENDER WRITE 0" İDDİASI YOKTUR.** Kapanan tek şey nudge alt
vakasıdır. Panelin genel render yan-etki sorunu **açıktır** ve bu kaydın
kendisiyle takip edilir. Doğrulayıcı bu dört kimliği tek bir sayı olarak
DEĞİL, ayrı ayrı dondurur: yeni bir kimlik eklenirse kırmızı olur, biri
düzeltilirse listeden çıkarılması gerekir.

**Ölçüm (bu commit'te).**

```
npx --yes tsx scripts/verify-panel-render-no-write-v1.ts
npx --yes tsx scripts/verify-urgent-nudge-boundary-v1.ts
```

| Ölçüm | Sonuç |
| --- | --- |
| `verify-panel-render-no-write-v1` | `PROBLEMS=0`, iki koşuda byte-birebir. Fix ÖNCESİ `K1-nudge-render-disinda` **KALDI** (`src/app/panel/layout.tsx`) |
| `verify-urgent-nudge-boundary-v1` | `PROBLEMS=0`, iki koşuda byte-birebir. Rollback / duplicate 0 / çapraz sızıntı 0 / 401 / batch kalanı / deterministik sıra |
| Panel render girişi | 31 · A sınıfı render yazımı **4** (yukarıdaki kimlikler) |
| `verify-notifications-v1` | **50/1** — KB-5 açık, bu değişiklikten etkilenmedi |
| `verify-phase3a-discovery-foundation-v1` | **45/1 KIRMIZI** — tarihsel `28 printing leaf`; **PASS DEĞİLDİR** |
| `verify-projection-authority-v1` | 510/510, mismatch 0 |
| `verify-projection-server-authority-v1` | 135/135, `USER_EXPLICIT 75` / `UNKNOWN 14` |
| Gerçek DB testi | **YOK** — sahte istemciyle ölçüldü |
| Migration | **YOK**, unique constraint eklenmedi |
| Vercel dakikalık cron desteği | **DOĞRULANMADI** — deployment `KNOWN-OPEN`; "production'da cron çalışıyor" iddiası yoktur |
| Production / deploy | İddia **yok**; `PRODUCTION-DEPLOYED` değildir |
| Hazırlık | Talep beyni %92 · Pro hattı %21 |

**Doğrulayıcı neden çağrı grafiği kullanır.** İlk ölçüm yalnız IMPORT
ulaşılabilirliğine bakıyordu ve 25 modülü suçluyordu; oysa bir server action'ı
ya da route yardımcısını import etmek render sırasında yazmak DEĞİLDİR. Ölçüm
artık render girişinin default export gövdesinden başlayarak yalnız gerçekten
ÇAĞRILAN fonksiyonlara iner (B sınıfı elenir) ve `url.searchParams.delete(...)`
gibi JS yerleşiklerini ayıklar (C sınıfı elenir).

### KB-22 GÜNCELLEME — 2026-08-28, `c2d127d` (okundu işaretleri kapandı)

Commit: `c2d127d` — *fix(panel): move read receipts out of render*
(parent `46ca7eb`). Yukarıdaki `740e9a4` bölümü **silinmedi**; bu bölüm onu
genişletir. Durum yine **KISMEN ÇÖZÜLDÜ · BRANCH-WIRED · CODE-VERIFIED** —
umbrella kaydın iki alt kimliği daha kapandı, ikisi hâlâ açık.

**KAPANAN İKİ ALT KİMLİK.**

| # | Render girişi | Eski çağrı zinciri | Yazılan | Durum |
| --- | --- | --- | --- | --- |
| 1 | `apps/web/src/app/panel/bildirimler/r/[id]/page.tsx` | `#default → mark-notifications-read.ts#markNotificationAsRead` | `Notification.status` (`updateMany`) | **KAPANDI** — `c2d127d` |
| 2 | `apps/web/src/app/panel/mesajlar/[id]/page.tsx` | `#default → mark-conversation-read.ts#markConversationAsRead` | `ConversationParticipant.lastReadAt` + `Notification.status` (`updateMany`) | **KAPANDI** — `c2d127d` |

Tarihsel kimlikler bu tabloda **korunur**; doğrulayıcının dondurulmuş
listesinden çıkarılmaları sayaç düşürmek için değil, üretimdeki ÇAĞRI
kalktığı içindir (`K2-kimlik-kaybolmadi` kapısı bunu zorunlu kılar).

**SÖZLEŞME (uygulandı).**

- GET/RSC render okundu işareti **yazmaz**.
- Prefetch okundu işareti **yazmaz** — okundu rotalarına giden `<Link>`
  öğelerinde `prefetch={false}`, alan adına göre değil GERÇEK `href`
  eşleşmesine göre.
- Bildirim ve sohbet okundu yazımı **açık, yetkili POST** sınırındadır
  (`POST /api/notifications/[id]/read`, `POST /api/messages/[id]/read`).
- **Sahiplik fail-closed**: kullanıcı yalnız `requireUser()` ile belirlenir,
  istemciden kimlik okunmaz; sohbet rotası katılımcılığı doğrular ve
  katılımcı değilse varlık sızdırmadan 404 döner. Sahiplik yazım anında da
  korunur — rota ön kontrolü tek güven sınırı değildir.
- Bildirim yönlendirmesi yalnız **güvenli iç hedefe** gider. Hedef sunucuda
  hesaplanır ve prop olarak geçer; `//host`, `/\host`, `http:`, `https:`,
  ters eğik çizgi ve kodlanmış dış hedefler fail-closed reddedilir.
- **Hata sessiz başarı değildir**: POST başarısızsa yönlendirme yapılmaz,
  kullanıcıya `role="alert"` ile bildirilir ve yeniden deneme sunulur.
  Yeniden deneme gerçekten ikinci POST'u gönderir (tek koşum işareti yalnız
  otomatik tetikleyiciyi kilitler).
- Sohbetin iki yazımı **tek transaction**; bildirim yazımı hata verirse
  katılımcı damgası **rollback** olur.
- **İdempotent**: ikinci çağrı yeni yazım üretmez; zaten `READ` olan bildirim
  idempotent başarıdır.

**AÇIK KALAN İKİ KİMLİK (`NOT-WIRED` · `KNOWN-OPEN`).**

| # | Render girişi | Çağrı zinciri | Yazılan |
| --- | --- | --- | --- |
| 1 | `apps/web/src/app/panel/talepler/page.tsx` | `#default → sync-company-categories.ts#ensureEngineCategories` | `Category` (`upsert`) |
| 2 | `apps/web/src/app/panel/talepler/page.tsx` | `#default → distribute-request.ts#backfillMatchesForCompany` | `RequestMatch` (`createMany`) |

İkisi de provisioning/backfill işidir ve açık bir job/admin sınırına
taşınmalıdır (KB-22 Dilim 2). **"Panel render write 0" İDDİASI YOKTUR.**

**Ölçüm (bu commit'te).**

```
npx --yes tsx scripts/verify-read-receipt-boundary-v1.ts
npx --yes tsx scripts/verify-panel-render-no-write-v1.ts
```

| Ölçüm | Sonuç |
| --- | --- |
| `verify-read-receipt-boundary-v1` | `PROBLEMS=0`, iki koşuda byte-birebir. Fix ÖNCESİ **24 kırmızı** (render yazımı iki sayfa, prefetch açık üç dosya, transaction/rollback ölçülemiyor, sessiz başarı) |
| A sınıfı render yazımı | **4 → 2** |
| Open redirect saldırıları | `//host` · `/\host` · `http:` · `https:` · `\\host` · `%2F%2F` · boş → hepsi **fail-closed** (gerçek fonksiyon üzerinde ölçüldü) |
| Yeniden deneme | Kalıcı kapı: `run` gövdesinde koşum kilidi yok, retry ikinci POST'u gönderir |
| Çapraz kullanıcı sızıntısı | **0** — başkasının kaydı 0 satır, bulunmayan ID ile aynı dış sonuç |
| Transaction rollback | Ölçüldü — bildirim hatasında katılımcı damgası geri alınır |
| `verify-panel-render-no-write-v1` | `PROBLEMS=0`, açık dondurulmuş kimlik **2** |
| `verify-urgent-nudge-boundary-v1` | `PROBLEMS=0` |
| `verify-notifications-v1` | **50/1** — KB-5 açık, bu değişiklikten etkilenmedi |
| `verify-phase3a-discovery-foundation-v1` | **45/1 KIRMIZI** — tarihsel `28 printing leaf`; **PASS DEĞİLDİR** |
| `verify-projection-authority-v1` | 510/510 |
| `verify-projection-server-authority-v1` | 135/135 · `USER_EXPLICIT 75` / `UNKNOWN 14` |
| `verify-readiness-brand-authority-v1` | trusted **7/108** |
| Gerçek DB / tarayıcı | **NOT-MEASURED** |
| Badge'in canlı düşmesi | **NOT-MEASURED** |
| Migration | **YOK** |
| Production / deploy | İddia **yok**; `PRODUCTION-DEPLOYED` değildir |
| Hazırlık | Talep beyni %92 · Pro hattı %21 |

**Kaynak-düzeyi sınır.** `ranRef` döngü koruması, yeniden deneme davranışı ve
`prefetch={false}` yerleşimi KAYNAK düzeyinde kilitlendi; tarayıcıda DOM
üzerinde ölçülmedi. POST'ların canlı davranışı ve rozetin gerçekten düşmesi
`NOT-MEASURED`'dır (bkz. `09-NEXT-PHASE-RECOMMENDATION.md` → acceptance DB).

### KB-22 KAPANIŞ — 2026-08-28, `236e579` (provisioning + backfill kapandı)

Commit: `236e579` — *fix(panel): move supplier provisioning out of render*
(parent `1c6b35c`). Yukarıdaki `740e9a4` ve `c2d127d` bölümleri **silinmedi**;
bu bölüm umbrella kaydı kapatır.

**KOD KAPSAMINDA ÇÖZÜLDÜ · `BRANCH-WIRED` · `CODE-VERIFIED`.** Bu ifade
YALNIZ ölçülen `app/panel/**` çağrı grafiği içindir. **`PRODUCTION-DEPLOYED`
DEĞİLDİR**, gerçek DB ve tarayıcı kabulü **NOT-MEASURED**'dır ve Vercel
planının cron desteği **doğrulanmamıştır**.

**ÜÇ KAPANIŞ AŞAMASI (tarihsel commit'leriyle korunur).**

| # | Aşama | Commit | Kapanan kimlikler |
| --- | --- | --- | --- |
| 1 | Acil nudge | `740e9a4` | `panel/layout.tsx → processUrgentNoOfferNudges` (`Request.urgentOfferNudgeAt` + `Notification`) |
| 2 | Okundu işaretleri | `c2d127d` | `bildirimler/r/[id] → prisma.notification.updateMany` · `mesajlar/[id] → prisma.conversationParticipant.updateMany` |
| 3 | Provisioning + backfill | `236e579` | `talepler → prisma.category.upsert` · `talepler → prisma.requestMatch.createMany` |

Kapanan dört kimlik bu tabloda **silinmeden korunur**; doğrulayıcının
dondurulmuş listesinden çıkarılmaları sayaç düşürmek için değil, üretimdeki
ÇAĞRI kalktığı içindir (`K2-kimlik-kaybolmadi` kapısı bunu zorunlu kılar).

**SON AŞAMANIN SÖZLEŞMESİ (uygulandı).**

- `/panel/talepler` render ve prefetch yazımı **0**.
- Kategori provisioning ayrı **günlük** job: `GET /api/cron/category-provisioning`, `0 3 * * *`.
- Eşleşme reconciliation ayrı cron: `GET /api/cron/match-backfill`, `*/15 * * * *`.
- **Anlık backfill** üç gerçek olayda tetiklenir: şirket oluşturma
  (`create-company.ts`), şirket kategori/yetenek güncellemesi
  (`api/company/route.ts`) ve admin durum değişikliği
  (`api/admin/companies/[id]/route.ts`).
- **`PENDING_VERIFICATION`** şirkete OLUŞTURULURKEN verilir ve reconciliation
  cron'u tarafından kapsanır. Admin rotası bugün yalnız `ACTIVE`/`SUSPENDED`
  üretebilir (`COMPANY_STATUSES`); **hayalî bir PENDING yolu üretilmedi** ve
  test edilmedi. Uygunluk tek kanonik kümeden okunur
  (`BACKFILL_ELIGIBLE_COMPANY_STATUSES`), rota ikinci bir liste tutmaz.
- Şirket güncellemesi **yalnız kategori/yetenek** değiştiğinde tetikler; ad,
  logo gibi profil değişikliği toplu backfill üretmez.
- Backfill hatası ana şirket mutasyonunu **GERİ ALMAZ**: sabit etiketli,
  PII/payload taşımayan bir log yazılır ve cron sonraki turda telafi eder.
- `isActive=false` **korunur** — job admin kararını geri almaz; silme yok.
- `slug`/`name`/`description`/`sortOrder` drift'i **düzeltilir** (registry
  kanonik kaynaktır). `syncCompanyCategories` de artık `isActive` yazmaz.
- Duplicate **0** (`skipDuplicates`), notification **0**, fanout **0**.
- Matching V3 **SHADOW** değişmez: backfill'in `matching-v3` referansı yoktur
  ve `MATCHER_MODE = "shadow"` sabiti korunur.
- 101 uygun eski talep: **100 → 1 → 0**; kalan her turda gerçekten azalır.

**PANEL RENDER ÇAĞRI GRAFİĞİ: A sınıfı 4 → 2 → 0.** Ölçüm import
ulaşılabilirliği değil ÇAĞRI grafiğidir; bir server action'ı import etmek
render yazımı sayılmaz. `verify-panel-render-no-write-v1`'in dondurulmuş
kimlik listesi artık **boştur** ve bir RATCHET olarak çalışır: panelde yeni bir
render yazımı belirirse doğrulayıcı kırmızı olur.

**Ölçüm.**

```
npx --yes tsx scripts/verify-supplier-page-no-provisioning-v1.ts
npx --yes tsx scripts/verify-panel-render-no-write-v1.ts
```

| Ölçüm | Sonuç |
| --- | --- |
| `verify-supplier-page-no-provisioning-v1` | fix öncesi **17 kırmızı** → `PROBLEMS=0`, iki koşuda byte-birebir |
| `verify-panel-render-no-write-v1` | `PROBLEMS=0`; A sınıfı render yazımı **0**, dondurulmuş kimlik **0** |
| `verify-read-receipt-boundary-v1` | `PROBLEMS=0` |
| `verify-urgent-nudge-boundary-v1` | `PROBLEMS=0` |
| Batch | 101 talep → **100 / 1 / 0**; üç şirketin tamamı işlendi, starvation **0** |
| Çapraz şirket sızıntısı | **0** |
| Notification / fanout | **0** |
| `verify-projection-authority-v1` | 510/510 |
| `verify-projection-server-authority-v1` | 135/135 |
| `verify-notifications-v1` | **50/1** — KB-5 açık, **PASS DEĞİL** |
| `verify-phase3a-discovery-foundation-v1` | **45/1 KIRMIZI** — tarihsel `28 printing leaf`, **PASS DEĞİL** |
| tsc / scoped lint | 0 / 0 hata |
| Migration | **YOK** — `@@unique([requestId, companyId])` zaten şemada |
| Gerçek DB / tarayıcı | **NOT-MEASURED** |
| Hazırlık | Talep beyni %92 · Pro hattı %21 |

**KNOWN-OPEN (kapanmadı).**

1. `backfillMatchesForAllCompanies` şirket-batch **checkpoint'i olmadan tam
   tarama** yapar. Eksik-eşleşme yüklemi turu ucuzlatır, ama şirket sayısı
   büyüdükçe çalışma süresi riski vardır; kalıcı bir checkpoint gerekirse
   migration kararı ayrıca alınmalıdır.
2. Vercel planının dakikalık / 15 dakikalık cron desteği **doğrulanmadı**;
   "production'da cron çalışıyor" denemez.
3. Gerçek job / DB / tarayıcı kabulü **yok**.
4. Acceptance DB hedefi (`.env.acceptance`) **yok**.
5. **KB-5** ve `verify-phase3a` tarihsel kırmızıları **açık**.

---

## KB-23 — Acceptance harness'ı yalnız adanmış sentetik veritabanı için güvenlidir

**Durum: AÇIK (kabul edilmiş sınır).** Kök neden KB-9'un devamıdır — orada
doğrulayıcıların ortak bir veritabanına yazabilmesi kapatılmıştı; burada ayrı bir
acceptance veritabanı kuruldu ve o veritabanına giden yol sertleştirildi. KB-9
kapalı kalır; bu kayıt, yeni aracın **hangi koşulda** güvenli sayıldığını
yazar.

**Çözülen (bu dilimde ölçüldü).** Hedef seçimi allowlist'tir ve birincil proje
fail-closed reddedilir. Bağlantı yalnız birebir `sslmode=verify-full` ile kurulur;
Supabase'in kökü Node'un güven deposunda olmadığı için, doğrulamayı kapatmak
yerine kullanıcının indirdiği resmî acceptance CA'sı SHA-256 parmak iziyle
pinlenir. `acceptance:verify-target` bu pinle uçtan uca PASS verdi
(DB-MEASURED-ACCEPTANCE). Bu bir **production/deploy başarısı değildir**;
production deployment yoktur.

**Açık sınırlar (çözülmüş sayılmayacak).**

1. **Prisma migrate yolu kapalıdır.** `status` ve `deploy`,
   `PRISMA_TLS_VERIFICATION_UNAVAILABLE` ile reddeder: şema motoru bağlantı
   dizesini kendi ayrıştırıcısıyla okur ve kanonik TLS modunu nasıl yorumladığı
   el sıkışma olmadan kanıtlanamadı. Daha zayıf bir moda düşülmez. Durum:
   **NOT-MEASURED / CLOSED**.
2. **Mevcut cleanup transaction'sızdır** ve planını iki kez hesaplar; gösterilen
   plan ile uygulanan plan aynı olmayabilir. Bir adım hata verirse kısmi silme
   kalır.
3. **Yalnız adanmış sentetik acceptance veritabanı için kabul edilmiş geçici bir
   araçtır.** Karışık ya da yabancı veri bulunan bir veritabanında güvenli olduğu
   **iddia edilmemektedir**: şemada plan köklerine gelen ilişkilerin çoğu plan
   kapsamı dışındadır ve veritabanının kendi zincirleme silme kuralları, hiçbir
   sayaca girmeden başka satırları kaldırabilir.
4. **`scripts/` genel typecheck'i PASS değildir.** Tarihsel hatalar nedeniyle
   proje `tsconfig.json`'ı `scripts`'i dışlar; bu dilim yeni hata eklemedi, ama
   "scripts typecheck geçiyor" denemez.

**Backlog (kodda uygulanmadı).** Şemadan türetilen ilişki-kenarı politika
tablosu ve schema-drift doğrulayıcısı, plan kapsamı dışındaki child modeller,
tek `Serializable` transaction + exact count mutabakatı + tam rollback, ve
`NEW_MESSAGE` bildiriminin talebe bağlanarak sahiplik kazanması. Bunlar
paylaşılan/staging bir veritabanına ya da gerçek veriye geçilmeden **önce**
gereklidir.

---

## ÖLÇÜM TABANI — 2026-09-12, `d738ae9` (soru aşaması · kategori onayı · Maira sesi)

Commit: `d738ae9` — *fix(questions): saglikta teslim dili, arsa ve fabrikada
tasinma dili*. Bugünkü zincir: `7505241 → abbbb1c → 97eed4f → e575077 →
ac09b8a → a17a4a9 → d8ab03a → 18998e7 → c1782c7 → de89bec → 2f9c3e7 →
d738ae9`. Bu bölüm daha eski tabanları **silmez**; onlar başka eksenleri
ölçer. Buradaki tek iddia şudur: **bu tarihte hangi doğrulayıcı kırmızıydı ve
neden taşınıyor.**

`main` bu tabanla **birleştirilmedi**. Kurucu kuralı: kırmızı varken `main`'e
alınmaz. Kırmızılar burada yazılı olduğu için artık "sessizce geçilen" bir
kırmızı yoktur; `main` kararı yine de ayrı bir karardır.

### Nasıl ölçüldü

```
cd apps/web
npx --yes tsx scripts/<ad>.ts      # aşağıdaki her satır için
npx --yes tsc --noEmit -p tsconfig.json
```

Çalışma dizini `Talepo-maira-view-state-v1` worktree'si, HEAD `d738ae9`,
çalışma ağacı temiz (yalnız izlenmeyen `reports/`).

### Yeşil (bu turda ölçüldü)

| Doğrulayıcı | Sonuç |
| --- | --- |
| `verify-request-authority-v1` | 14 PASS |
| `verify-taxonomy-drift-v1` | exit 0 |
| `verify-master-taxonomy-v1` | 76 passed |
| `verify-request-composer-v2-slice1` | 13 PASS |
| `verify-request-composer-v2-controls` | 2295 passed |
| `verify-request-composer-v2-entity-global-core` | 28 passed |
| `verify-request-composer-v2-re-semantics` | 6 passed |
| `verify-request-composer-v2-review-display` | 3 passed |
| `verify-request-composer-v2-phase2-scheduler` | 30 passed |
| `verify-matching-v3-shadow` | 117 passed |
| `verify-phase4a-observability-v1` | 24 passed |
| `verify-browse-semantic-closure-v1` | 39 passed |
| `verify-talep-hybrid-ui-v1` | 97 passed |
| `verify-category-real-scenarios-v1` | 11 kategori, 0 bulgu |
| `verify-category-answer-retention-v1` | 20 passed |
| `verify-category-edit-scenarios-v1` | 60 passed |
| `verify-request-target-regressions-v1` | 38 passed |
| `verify-brain-adversarial-corpus-v1` | exit 0 |
| `verify-request-routing-matrix-v1` | routing 5944/5944, question 1866/933 |
| `verify-maira-answer-contract-v1` | 2648 kapı, 0 sorun |
| `verify-maira-scene-boundary-v1` | 49 kapı, 0 sorun |
| `verify-maira-voice-v1` (yeni) | 84 passed |
| `verify-category-confirmation-v1` (yeni) | 75 passed |
| `tsc --noEmit` | temiz |

### Kırmızı — taşınıyor, sahibi ve nedeni yazılı

**1. `verify-understanding-invariants-v1` — 121 passed, 8 failed, 1 known_fail.**
Açık satırlar: `I9` (her ürün ailesi yalnız kendi sorularını alır), `I10`
(motor alanları ürün kapsamlı), `I21` (katalog dışı parça istenen şey olarak
korunur — KB-12 açık dünya), `I29` (kanonik üst üründe parça adı eksiksiz
korunur), `I31` (kanonik üst ürün span'i aynı anda marka/model olamaz), `I49b`
(kategori kaydındaki seçeneği yazan kullanıcıya o alan sorulmaz), `I50h` (iki
çelişkili vaka: kanonik karşılık varsa bağlanır, yoksa sorulur), `I51a`
(gizlenen soru sonrası ürün kimliği routing envelope'a ulaşır). `I25d` zaten
`known_fail` olarak kayıtlıdır. **Ne zamandan beri:** bu sekiz satır
2026-09-12 günü boyunca hiç değişmedi; bugünün on iki commit'i bunlara
dokunmadı, yeni kırmızı eklemedi. **Sahibi:** anlama katmanı
(`understand-request.ts` + kategori motoru sözleşmeleri). **Neden şimdi
kapatılmadı:** her biri kanonik ürün kimliği ve alan kapsamı ekseninde ayrı
birer karar ister; soru aşaması dilimlerinin kapsamı dışındadır.

**2. `verify-knowledge-engine-v1` — 53 passed, 1 failed.**
`subcategory profiles cover tree`: `services` kategorisinde beş alt ağaç
profilsiz — *Ev Tadilat ve Dekorasyon*, *Teknik Servis*, *Eğitim*, *Grafik ve
Tasarım*, *Evde Bakım ve Destek*. **Sonucu:** bu alt dallarda soru evreni
ortak çekirdek + hizmet sözleşmesiyle sınırlı kalır; yanlış soru sorulmaz,
eksik soru sorulur. **Sahibi:** bilgi şeması / hizmet profilleri.

**3. `verify-request-composer-v2-phase2` — 8 passed, 1 failed.**
`55'' Smart TV` vakası `product` beklerken başka bir sınıfa düşüyor.
**Ne zamandan beri:** bugünden önce açıktı, bugün değişmedi.

**4. `verify-fanout-telemetry-v1` — 65 passed, 4 failed.**
Açık satırlar: span'in bir kez açılıp terminalleriyle bölünmesi,
`RequestMatch`/`Notification` yazımlarının değişmemiş olması, prisma çağrı
yüzeyinin şekil ve sayısının değişmemiş olması, şirket/üye/talep satırı başına
olay yayılmaması. **Sahibi:** dağıtım telemetrisi. Talep alma akışıyla
ilgisizdir; bu dilimlerde dokunulmadı.

**5. `verify-category-coverage-v1` — TOTAL=108 PASS=100 KNOWN_FAIL=0 FAIL=8.**
Düşen senaryolar: `auto-05` ve `auto-06` (araç kiralama niyeti — KB-16
ekseni), `furn-04` (masa bağlantı aparatı `ACCESSORY` sanılıyor), `health-04`
(steril eldiven `printing` kategorisine düşüyor), `health-07` (test çubuğu
kategori bulamıyor), `home-06` (kürek sapı), `print-01` (`dimensions` sorusu
beklenirken sorulmuyor), `svc-01` (`frequency` sorusu beklenirken
sorulmuyor). **Dikkat:** 2026-08-28 tabanında bu corpus `PASS=99
KNOWN_FAIL=9 FAIL=0` olarak kayıtlıydı; bugün `known_fail` etiketleri
görünmüyor ve aynı sınıf artık düz `FAIL` sayılıyor. Etiketin nerede
düştüğü **teşhis edilmedi**. `print-01` ve `svc-01` için ölçülen durum şu:
kartvizit sözleşmesi ölçüyü `cardFormat` ile sorar (`dimensions` o
sözleşmenin izinli anahtarlarında yoktur) ve `frequency` diye bir soru
profili hiç yoktur. Bu ikisi bugünün "yalnız profili olan alan sorulur"
kapısından doğmadı — ikisi de o kapıdan bağımsız sözleşme kararlarıdır;
yine de fixture ile sözleşme arasındaki bu ayrışma açık bir borçtur.

**6. `verify-readiness-brand-authority-v1` — 1 ihlal.**
`G6 kapsam doğrulayıcısı koşturulamadı`: bu doğrulayıcı
`verify-category-coverage-v1`'i alt süreç olarak çağırır ve o süreç (5.
maddedeki sekiz düşüş yüzünden) sıfırdan farklı çıkış kodu döndürdüğü için
çağrı hata fırlatır. Marka otoritesi merdiveninin kendisi sağlamdır:
`BRAND_ROUTABLE_TRUSTED=15/108`, `missing=0`, `unexpected=0`,
`BRAND_EVIDENCE_UNKNOWN=0`, `BRAND_EVIDENCE_INFERRED=0`. Yani kırmızı,
ölçülen marka ekseninden değil, alt sürecin çıkış kodundan gelir.

**Not — bu kırmızıların hiçbiri bugünün dilimlerinden doğmadı.** Anlama
katmanının sekizi ve telemetrinin dördü günün ilk ölçümünde de aynıydı; soru
aşaması, kategori onayı ve Maira sesi dilimleri bu sayıları ne artırdı ne
azalttı.

### Bugün KAPANAN kırmızı

`verify-maira-answer-contract-v1` sabah **2646 kapı / 9 sorun** ile
kırmızıydı; akşam **2648 kapı / 0 sorun**. Kapanış iki parçaydı.

Gerçek kusur (kod düzeltildi): "No-frost buzdolabı arıyorum" yazan kullanıcıda
`No-frost` marka ADAYI olarak kaydediliyordu (`attributes.brandCandidate`).
Ürün özelliği marka ekseninde hiç görünmemeli; dar bir özellik sözlüğü
(`nofrost`, `inverter`, `ankastre`, `statik`, `oled`, `qled`, `uhd`, `hepa`,
`dokunmatik`, `kablosuz`, `sarjli`, `akulu`, `otomatik`, `manuel`, `dijital`)
`classifyBrandEvidence` içinde `NONE` sınıfına alındı. Katalog doğrulaması bu
kontrolden ÖNCE çalışır, yani gerçek bir katalog markası bu listeden asla
etkilenmez (ölçüldü: Mercedes-Benz, Apple, Arçelik, Bosch, Heidelberg hâlâ
`VERIFIED_CATALOG`).

Bayat beklentiler (doğrulayıcı bugünün kanonik modeline çekildi, kod
değişmedi): `T8` ailesi "no-frost"u `fridgeType` alanında arıyordu — bugünkü
modelde gövde tipi `fridgeType`, soğutma teknolojisi `fridgeCoolingSystem`'dir
ve metin oraya bağlanır (ölçüldü). `P11b`/`V10b` eski dört seçenekli listeyi
bekliyordu. `P0`/`P6`/`P7` drift sayaçlarının tabanı profil evreni 37 alanken
yazılmıştı; evren bugün 521 profil / 414 seçenekli alan, yeni taban
414/409/412. `K3a` yalnız oturum defterine bakıyordu; zamanlayıcının açık
kuralı ise "defter bir cevap deposu değildir" — kapı bugünün kuralını ölçecek
şekilde güncellendi ve defterin tek başına soruyu KAPATMADIĞINI doğrulayan
yeni bir kapı eklendi.

### Bu tabanda kapatılan şeyler (kayıt için)

Bütçe ve il/ilçe her kategoride ilk iki soru oldu; kategori soruları "Talebi
detaylandır, daha gerçek teklif al" aşamasına alındı ve hiçbiri yayın için
zorunlu değil. Profil karşılığı olmayan eski alanlar zamanlayıcıdan düştü
(ölçülen düşüş: beyaz eşya 15,0 → 9,9 soru/senaryo, mobilya 14,1 → 8,1, ev ve
mutfak 15,1 → 9,7, sağlık 13,8 → 8,0, teknoloji 11,8 → 9,5; ham etiket her
kategoride 0). Kategori onayı iki modlu tek adım olarak geldi ve aynı adımı
standart form ile Maira birlikte çiziyor. Maira soruları sohbet diliyle
soruyor; alan, sıra ve seçenekler formla birebir aynı.

## KB-24 — 2026-11-30 gece push'u (`f809809`) sonrası dört bilinen kırmızının artışı

**Durum: KAPANDI (2026-12-02, aşağıdaki kapanış ayrımı).** İlk durum: AÇIK. Kayıt Claude tarafından, kurucunun talimatıyla yapılan miktar ve soru sırası
güncellemesi sırasında açıldı (2026-11-30). Bu artışların hiçbiri o güncellemeyle gelmedi; sayılar
güncellemeden önce ve sonra birebir aynı ölçüldü.

**Hangi kontrol / ne bekleniyordu / ne oluyor.**
`verify-understanding-invariants-v1` 6 → 12, `verify-category-coverage-v1` 7 → 8,
`verify-projection-authority-v1` 107 → 139, `verify-publish-inference-authority-v1` 8 → 10.
`verify-readiness-brand-authority-v1` kapsam sayısını (G8) cetvelle karşılaştırdığı için onunla
birlikte kırmızıdır. Ölçülen sınıflar: "Web sitesi yaptırmak istiyorum" artık `services` değil
`technology` (coverage tech-09, invariants I13); sunucu yayın kapısı bütçe metnini istediği için
eski hizmet fixture'ları reddediliyor (I47f, I48g, I48h; bayat beklenti); "Mama sandalyesi"
ürün türü yazılanı taşımıyor (I49b); ürün ailesi soruları, parça adı ve span sınıfları (I9, I9b,
I21, I29, I31, I50h, I51a) ayrıca incelenmeli.

**Ne zamandan beri.** `f809809` öncesi ağaçta coverage 7, projection 107, publish-inference 8
(cetvelle aynı); invariants o koşuda çıktı deseni yüzünden ölçülemedi. `f809809` üzerinde dördü
de yukarıdaki artmış sayılarda (iki ağaçta da batarya koşuldu, 2026-11-30). Aradaki tek push
`f809809`'dur (içinde `df6597e`).

**Sahibi.** Kurucu kararı gerekir (web sitesi kökü); geri kalanı bayat beklenti ile gerçek hata
olarak tek tek ayrılmalı. Ayrım yapılmadan cetvel güncellenmez.

**Güncelleme (2026-11-30, akşam).** Web sitesi kökü kapandı: kurucu "hizmet" dedi. `df6597e`'nin
eklediği "web sitesi teknolojide kalır" istisnası kaldırıldı ("yazılım" istisnası duruyor, ona karar
verilmedi). Taksonomi yaprağını adlandıran "Kurumsal web sitesi" ve "E-ticaret sitesi" teknolojinin
web hizmetleri yaprağında kalır. Ölçülen yeni sayılar: invariants 12 → 11 (I13 yeşil), coverage
8 → 7 (tech-09 yeşil, cetvelle aynı), projection 139 → 133, publish-inference 10 → 9;
`verify-readiness-brand-authority-v1` coverage sayısı cetvele döndüğü için yeşil. Kanonik alan
tabanı (`canonical-field-baseline.ts`) tek satırla tazelendi: tech-09'da teknolojiye özgü
`platform: Web` düştü (1313 → 1312, attributes/constraints 300 → 299, UNKNOWN 977 aynı).
`verify-approved-answer-source-fixes-v1` içindeki web sitesi satırı kurucu kararına göre `services`
bekler. Kalan sınıflar yukarıdaki gibi açıktır.

**Kapanış ayrımı (2026-12-02).** Üç cetvelin `df6597e`'den bu yana aşılan kısmı satır satır
ayrıldı; ürün hatası çıkmadı, hepsi ya bayat beklenti ya da 2026-11-30'da kanonik alan tabanında
(`canonical-field-baseline.ts`) tek tek gerekçelendirilmiş davranış değişikliğidir.

`verify-understanding-invariants-v1` 11 → 6, cetvelle aynı ve 18d5e7b'deki altı kontrolün
kendisi (I21, I29, I31, I49b, I50h, I51a). I47f, I48g ve I48h bayat fixture'dı: sunucu yayın
kapısı bütçe ve konum ister, fixture'lara eklendi, kontrol ettikleri kapsam kuralı değişmedi.
I9 ve I9b bayat boşaltmaydı: zamanlayıcı cevabı olmayan "cevaplandı" kaydıyla soruyu kapatmıyor
ve konusu olmayan talepte önce ürünü soruyor; boşaltma artık gerçek cevaplarla yürür. Bu derin
boşaltma bir beklentiyi de açığa çıkardı: laptopun kendi ekran sorusu (13–14, 15–16, 17+ inç)
25ce816'dan beri vardır, eski boşaltma oraya hiç inmiyordu. Korunan şey televizyon inç
seçeneklerinin laptopa sızmamasıdır; bu ayrıca ölçülür ve laptop ekran seçeneğine "55 inç"
konunca I9 kırmızı veriyor.

`verify-projection-authority-v1` cetvel 192 → 218 (+26). Yayındaki ağacın (67d1020) tam listesi
18d5e7b ile yan yana döküldü. +85 kaydının sınıfları çıkarıldıktan sonra kalan 26 satırın
hepsi 2026-11-30 tabanındaki dört sınıftır: metinde yazılan il artık kanonik alan (re-01, re-02,
re-03, re-04, re-05, re-12, auto-05; 14 satır), "Özel ölçü dolap yaptırmak istiyorum" ürün
olarak okunur (furn-03 needType ve serviceType evrenden çıktı, productType girdi; net 2 satır
artı imza), miktar birimiyle saklanır ve web sitesi ile logo cümlelerinin alanları değişti (10
yeni payload imzası: re-01, re-02, re-05, re-12, tech-09, print-03, print-11, furn-02, furn-03,
home-04), "Ev arıyorum" artık daire sayılmıyor (re-06 ve re-08 propertyType satırları düştü,
−4). 6 + 14 + 10 − 4 = 26.

`verify-publish-inference-authority-v1` cetvel 8 → 9 (+1): furn-03/needType INFERRED evreninden
çıktı; aynı furn-03 sınıfıdır. Mobilyada talep türü artık yazılı değilse sorulur (kurucu,
2026-12-02), yani tahmin edilen değer yayına sızmaz.

Bu kayıtla bayat fixture'lar ve kayıtlı sınıflar kapandı; projection ve publish-inference
fixture'larının satır satır rebase'i (OL-0011) ayrı iş olarak açık kalır. CI işinin süresi de
30 → 45 dakika oldu: aynı commit bir dalda 23 dakikada bitmiş, öbüründe 30. dakikada iptal
edilmişti.

**Durum: KAPANDI (cetvel aşımı).** Kalan altı invariant 2026-09-15 kaydının altısıdır.

---

## KB-25 — Eski pazar listesinde katalogda karşılığı olmayan beş marka adı

**Durum: KAPANDI (2026-12-01).** Kayıt 2026-11-30 bilgi envanteri sırasında açıldı.

**Kapanış.** Kurucu: "Epson, Amazfit ve Roborock'u eklemek için benden neden onay istedin ki?"
Pazar verisinde ürünü satılan gerçek marka kataloğa sorulmadan eklenir. Epson, Amazfit, Roborock ve
Bood kataloğa eklendi (Bood 30 Kasım hasadında 15 ürün hattında 50 ürünle duruyor; "doğrulanamadı"
notu yanlıştı). Roborock artık Xiaomi'nin yazımı değil kendi markası. "Black" aynı hasattaki
"Black+Decker" kaydıyla doğrulandı ve ona bağlandı. Aynı gün 30 Kasım hasadında olup katalogda
olmayan 19 marka daha eklendi (Bose, Panasonic, Garmin, Brother ve diğerleri). Eski listeden çıkan
ad artık katalogda yoksa listeye girmez; `verify-knowledge-integration-v1` K1b istisnasız koşar.
Açık kalan tek not: aynı dosya `Wmf` adını fare listesinde taşıyor (kaynak hatası, dokunulmadı).

**Hangi kontrol / ne bekleniyordu / ne oluyor.**
`verify-knowledge-integration-v1` K1b: marka kolonuna çıkan her ad katalogda olmalı (kural: katalog
tek marka otoritesidir). `data/taxonomy-sources/mediamarkt-product-brands.json` içindeki 337 satırın
26'sı katalogdan farklı yazılmıştı (15 ayrı ad). On tanesi yalnız yazım farkıydı (İsy, İnfinix,
Karcher, Hyperx, Steelseries, Peaq, Sjcam, Babyliss, Xgimi, Wmf) ve okuma anında katalog yazımına
çevriliyor. Beş adın katalogda karşılığı yok ve bugün listede olduğu gibi görünüyor: `Epson`
(yazıcı, projeksiyon, tarayıcı), `Amazfit` (akıllı saat, bileklik), `Roborock` (süpürge), `Black`
(süpürge; büyük olasılıkla kesilmiş "Black+Decker"), `Bood` (fotoğraf makinesi, kamera, drone, oyun
kolu; ne olduğu doğrulanamadı). K1b bu beş adı adıyla tanır ve altıncısında kırmızı verir.

**Ne zamandan beri.** Dosyanın bu depoda görünen ilk commit'inde (`643592e`, 2026-09-01) beş ad da
var (`git show 643592e:data/taxonomy-sources/mediamarkt-product-brands.json` ile ölçüldü); dosyanın
kendi tarihi 2026-08-22. Üreteci kayıp olduğu için (KB-3) kaynakta düzeltilemiyor.

**Karar gereken.** Epson, Amazfit ve Roborock gerçek markalar; kataloğa eklenmeleri tanımayı da
etkiler ve kürasyon kararıdır. `Black` ve `Bood` için seçenek listeden çıkarmak ya da doğru ada
bağlamak. Ayrıca aynı dosya `Wmf` adını fare listesinde de taşıyor; bu bir yazım değil kaynak
hatasıdır ve dokunulmadı.

**Sahibi.** Dinçer (karar), Claude (uygulama).

---

## KB-26 — Kutucuk gezintisinin üçüncü kolonu ekranda çizilmiyor; kutucuğun adı cevap sayılıyor

**Durum: KAPANDI (2026-12-01), üç kalıntı aşağıda.** Kayıt 2026-12-01'de, `ec4de86` yayına
alındıktan sonra canlı sitede (talepo.online/talep) yapılan kontrolle açıldı.

**Kapanış.** Kurucu kararı (2026-12-01): "Alt kategori eklendiğinde hangisi olsun." Alt kategori
kutucuğu seçilince ilk soru o kutucuğun ürün ve hizmetleridir (`tile-follow-up`, `TileFollowUpStep`).
73 alt kategori kutucuğunun 65'inde adım açılıyor ve 1272 uç kutucukla seçilebiliyor;
`verify-tile-follow-up-v1` ekranın çağırdığı fonksiyonlarla bütün seçenekleri gezer. Kalıntılar:
(1) marka ile açılan Araç Satın Alma ve Yedek Parça adımı almaz; (2) adımı geçen kişide kutucuğun
adı cevap olarak kalır ("bakım arıyorum."); (3) her kökün Diğer kutucuğu geçilirse "diğer arıyorum."
yazar. Üçü de bu kayıttan önce vardı.

**Kalıntı 2 ve 3 kapandı (2026-12-01, aynı gün).** Kutucukta durup ne seçen ne yazan kişinin talebi
artık yayına açılmaz; "Ne arıyorsun?" adımı ne aradığını yazdırır (`request-subject`,
`verify-request-subject-v1`). Ekrandaki cümlenin kendisi ("bakım arıyorum.") hâlâ yazılır, bkz. KB-27.

**Hangi kontrol / ne bekleniyordu / ne oluyor.**
`verify-knowledge-integration-v1` K2 ve `verify-talep-dead-ends-v1` kutucuk gezintisi
`listBrowseCascadeColumns` çıktısının üçüncü kolonunu ölçer. Ekran ise yalnız iki adım çizer:
`CategorySheet` kökleri ve seçilen kökün çocuklarını gösterir, daha derine inmez. Bu yüzden
`ec4de86` (otomotivde bakım, lastik ve diğer uçlarını üçüncü kolona koyan değişiklik) yardımcı
katmanda doğru, ekranda görünmez: Otomotiv › Araç Bakım kutucuğuna dokunan kişi "Kaporta boya" ya da
"Periyodik bakım" seçemez. Commit mesajındaki "kutucuklardan seçilir" ifadesi ekran için yanlıştır.
2026-11-30 bilgi envanterindeki "kutucukta var / yok" sütunları da aynı yardımcıdan ölçülmüştür ve
ekranı değil o yardımcıyı anlatır.

Ekranda olan (aynı gün, kancanın çağırdığı `seedBrowseGroupState` ile ölçüldü): alt kategori
kutucuğu kendi adını cümle yapar ve o ad cevap sayılır. Otomotiv › Araç Bakım "bakım arıyorum." yazar,
`serviceType=bakım` dolar ve ilk sorular bütçe ile konumdur; on seçenekli "Servis / bakım ihtiyacı"
sorusu o anda sorulmaz. Aynı biçim diğer köklerde de var: Beyaz Eşya › Küçük Ev Aletleri
`productType=küçük ev aletleri`, her kökün Diğer kutucuğu "diğer arıyorum.", Hizmetler › Temizlik
`serviceType=temizlik`, Hizmetler › Grafik ve Tasarım `brandCandidate=Grafik`. Yani ağaçtaki 1807
ucun hiçbiri kutucukla seçilemez; uçlara yalnız yazarak ulaşılır. Kutucuk adını cevap saymamak tek
başına yetmez: denendi, sıradaki sorular yine bütçe ve konum oluyor.

**Ne zamandan beri.** İki adımlı panel bileşenin kendi notuna göre 2026-09-25 kurucu tasarımıdır;
bisect yapılmadı. Yanlış katmandaki ölçüm 2026-11-30 envanteriyle başladı.

**Karar gereken.** Uçların kutucukla seçilmesi isteniyorsa iki yol var: panele üçüncü adım eklemek
(alt kategoriden sonra uç listesi) ya da alt kategori seçilince ilk soru olarak "hangisi" diye uçları
tek dokunuşla sormak. İkisi de 2026-09-25 tasarımını değiştirir.

**Sahibi.** Dinçer (karar), Claude (uygulama ve K2 kontrolünün ekran katmanına taşınması).

## KB-27 — Konusu olmayan talep kapısının dört kalıntısı

**Durum: AÇIK.** Kayıt 2026-12-01'de, konu kapısı (`request-subject`) yazılırken yapılan ölçümle açıldı.
Kapının kendisi `verify-request-subject-v1` ile ölçülür (37 kontrol); buradakiler onun dışında kalanlardır.

**Hangi kontrol / ne bekleniyordu / ne oluyor.**
(1) KAPANDI (2026-12-01, kurucu kararı: "konusuz talep engellensin"). Sunucu ayrıştırıcısı aynı
kurala sorar ve talebi reddeder (`requestPublishDisposition`, `subjectNamed`). Kalan: sunucu kişinin
durduğu kutucuğu ve emlakta işlemin seçildiğini metinden göremez; ekranın geçirdiği talebi reddetmemek
için bu ikisinde susar. Sayfayı atlayan biri "Modem arıyorum." ya da "Konut arıyorum." gönderebilir.
(2) Kategori adının yanına yalnız yer yazılırsa kapı açılır: "Kadıköy'de emlak" konu sayılır, çünkü
kural metinde kategori adından başka sözcük görür. Yer adlarını ayırmak anlama katmanının işidir.
(3) Kutucuğun kurduğu cümle kişinin seçmediği bir ürünü yazar: Teknoloji › Ağ ve Modem "Modem
arıyorum.", Mobilya › Ofis Mobilyaları "Ofis arıyorum.", Emlak › Diğer "konut arıyorum.", Hizmetler ›
Ev Tadilat ve Dekorasyon "servis arıyorum.", Hizmetler › Eğitim "eğitim için servis arıyorum.". Kapı
bu durakta kapalıdır, yani talep böyle yayınlanmaz; yanlış olan ekrandaki cümledir.
(4) "Hangisi?" listesi kapsam kapısının reddettiği uçları sunar: Sağlık › Medikal Cihaz › Sağlık
ürünleri altında "İlaçlar" ve "Doğum Kontrol Hapı Muhafazaları" seçilince "Talepo kapsamı dışında",
Ev ve Mutfak › Ev dekorasyonu › "Peçete Halkaları" seçilince "Talebin netleştirilmeli" çıkar.
Sonuncusu yanlış alarmdır. 1272 ucun 3'ü.

**Ne zamandan beri.** Bisect yapılmadı. (1) ve (2) kapıyla birlikte doğdu (2026-12-01). (3) KB-26'da
"kutucuğun adı cevap sayılıyor" diye kayıtlıydı. (4) "Hangisi?" adımı açıldığından beri (2026-12-01)
ekranda görünür; uçlar ağaçta daha önce de vardı.

**Sahibi.** Claude (uygulama).

## KB-28 — İlan başlığı ölçümünde görülen ve dokunulmayan dört şey

**Durum: AÇIK.** Kayıt 2026-12-01'de, "karton çanta" talebinin başlığı düzeltilirken yapılan ölçümle
açıldı. Düzeltilenler `verify-request-title-subject-v1` ile ölçülür; buradakiler onun dışında kalanlardır.

**Hangi kontrol / ne bekleniyordu / ne oluyor.**
(1) Ölçü birimi ürünün adına karışır: "2 metre kablo kanalı" için parça "metre kablo", başlık "Metre
kablo" olur ve "kanalı" düşer. Adet öbeği (adet, tane, paket) artık kırpılıyor; ölçü (metre, kg)
`classifyNumbers` içinde adet sayılmadığı için kırpılmıyor.
(2) Selam sözcüğü marka adayı olur: "Merhaba, 3 tane deri çanta lazım" cümlesinde `brandCandidate=Merhaba`
ve kurulan cümle "Merhaba arıyorum." Başlık artık "Deri çanta" çıkar, cümle yanlış kalır.
(3) İl adı gündelik sözcükse çıplak hâliyle yer sayılır: kutucuklardaki "Dilsiz Uşak" ucu Uşak ili
okunur. 1401 kutucuk adında tek örnek.
(4) Araç kuşağı başlığa girer: "2018 Fiat Egea için fren balatası" başlığı "Fiat Egea I için fren
balatası" olur.

**Ne zamandan beri.** Bisect yapılmadı; dördü de bu ölçümden önce vardı.

**Sahibi.** Claude.

### KB-28 EK — 2026-12-01, toplu tarama (`verify-supplier-view-sweep-v1`)

Tarama kusuru önceden bilmeden sonuca bakar: 1252 katalog adı ve 629 gerçek cümle, ekranın yazdığı
biçimde üretim yolundan geçer. İlk koşu şunları buldu ve aynı gün kapatıldı: ekranın sayı yazımı
komşu sayıları yutuyordu ("205 55 16 4 adet" için 20.555.164 adet), "2. el kompresör" başlığı
"arıyorum", "tv sehpası" başlığı "Televizyon", "tuğla 10.000 adet" başlığı "Tuğla 10", "Dilsiz Uşak"
konumu Uşak, açıklamanın açılış cümlesi 1252 adın 580'inde ve 629 cümlenin 156'sında ürünü
adlandırmıyordu. Yukarıdaki (2) ve (3) de kapandı.

**Kalanlar (tavanla tutulur, tavan hedef değildir).**
(5) "Servis takımı" adının açılış cümlesi "Takımı tedarik etmek istiyoruz." 1252 adda 1.
(6) Kurduğumuz cümle yeniden okununca talep değişiyor: katalogda 49, korpusta 85. Ekranda yaşanan bir
yol değildir (yazılan cümle yeniden kurulmaz, kutucuk seçimi alanı sabitler); kurulan cümlenin
kalitesini ölçer. Örnek: "aracımın triger seti değişecek fiyat alabilir miyim" için kurulan cümle "araç
arıyorum."; "Alaşım jant" için "jant arıyorum."
(7) Tarama sırasında görülen ve ölçüye girmeyen yanlış okumalar: "öğrenciye uygun" krediye uygunluk
alanını dolduruyor, "kamyon lastiği 315 80 22.5 6 adet" cümlesinde teslim alanına "22.5" yazılıyor,
"ikinci el motosiklet 125 cc" için ürün türü "125" okunuyor. Başlıkları doğru çıkıyor; alanları yanlış.
(1) ve (4) yukarıdaki hâliyle açık.

**Ne zamandan beri.** Bisect yapılmadı; tarama 2026-12-01'de ilk kez koştu.

## KB-29 — EMİN ve yanlış köke giden taze cümleler (beşten bire indi)

**Durum: AÇIK, bir cümle kaldı.** Kayıt 2026-12-01'de, canlı kartta "tv sehpası" Teknoloji'ye EMİN düşünce
yapılan ölçümle açıldı. Ölçüm `verify-request-routing-safety-v1` içinde koşar (P5): 473 taze cümlenin 438'i
ölçülür. 2026-12-02 sonu: 277 doğru, 160'ında kişiye sorulur, 1'i EMİN ve yanlıştır. Ölçüm başladığında bu
sayı 8'di, bir gün önce 5'ti.

**Kapanan dört cümle (2026-12-02, kurucu kararı "bu adlarda hep sor").** "sanayi tipi düz dikiş makinesi"
(EMİN Beyaz Eşya), "banyo paspas seti", "elektrik motoru 7.5 kw" ve "kapı kilidi değişimi" (üçü EMİN
Otomotiv) artık soruyor. Kurucuya üç yol soruldu (yandaki sözcük karar versin, hep sor, olduğu gibi kalsın);
cevap "hep sor" oldu. Dört ad ve arandıkları kökler `routing-ambiguity-policy` içinde
`FOUNDER_ALWAYS_ASK_NAMES` olarak durur; kart yalnız o kökleri önerir (dikiş makinesi: Beyaz Eşya, Makine;
paspas: Mobilya, Ev ve Mutfak, Otomotiv; elektrik motoru: Makine, Otomotiv; kapı kilidi: Otomotiv, Ev ve
Mutfak). Kökler elle seçilmiştir, pazar verisi değildir. Ev tipi kapı kilidinin taksonomide kendi yaprağı
yok; "Ev ve Mutfak" en yakın köktür, kesin karşılığı değildir. Karar "yandaki sözcük karar versin" yolunu
reddettiği için "araba paspası" ve "oto kapı kilidi" de soruyor: bir dokunuş fazladan, bilerek. Motor adın
arandığı köklerin dışında bir kök bulduysa kural karışmaz ("dikiş makinesi masası" Mobilya'ya emin gider).
Genel bir kural önceki gün denenmiş ve ölçümle reddedilmişti ("cümlenin tamamını kapsamayan ad emin
saymaz" 84 doğru kararı da soruya çevirirdi).

**Kalan cümle.**
"oto döşeme deri koltuk kaplama": beklenen Otomotiv, EMİN Hizmetler. Araç hizmeti kuralı bu cümleyi
bilerek dışarıda bırakır, çünkü otomotiv her "kaplama"yı koruma filmi (PPF) okur: cümle otomotive
taşındığında başlık "PPF kaplama", ürün "Koruma filmi / kaplama" oluyordu. PPF okuması beş ayrı yerde
yazılıdır (`understand-request` iki yer, `ai/parser/entity`, `compose-text`, `resolve-browse-path`) ve
kişi Otomotiv'i elle seçip "koltuk kaplama" yazdığında bugün de aynı sonucu verir; düzeltilmedi.

**Ev köklerinde parça (2026-12-02).** Mobilya, bebek ve "ev ve mutfak"ta "Ne istiyorsunuz?" sorusu açılınca
parça sözlüğünün bu köklerdeki okuması görünür oldu: "göğüs pompası elektrikli" ve "mutfak bataryası
spiralli" EMİN parça diye kapanıyor, "tencere kapağı" başlığı "Kapak"a düşüyordu (yayındaki kodla yan yana
karşılaştırmada görüldü, yayına çıkmadı). Bu üç kökte metinden gelen parça etiketi artık yalnız kök emin,
ürün adlandırılmış ve parçanın adı üründen farklıysa kalır. Sözlük "pompa", "batarya", "başlık", "kapak"
sözcüklerini hâlâ parça okur; düzeltilen okumanın kendisi değil, bu köklerdeki sonucudur.

**Aynı ölçümde görülen kalıntılar.** "dalgıç pompa 2 hp" artık Teknoloji'ye gitmiyor ve marka kanıtı
yazılmıyor, ama marka alanında hâlâ "HP" duruyor (dördüncü bir okuma yolu) ve başlık "HP için dalgıç
pompa". "cilt bezi kapak ajanda" parça etiketi taşıyor (üst ürün "ajanda" sayılıyor). "rulman 6205 100
adet" kökü sayfada seçili değilken parça etiketi taşıyor: ad ürün alanında da durduğu için dokunulmadı,
çünkü parça alanı düşünce başlık "Rulman için yedek parça" oluyordu. "1000 parça puzzle" başlığı
"Parça". Motorun kendi kurduğu cümle "tv sehpası" için hâlâ "televizyon arıyorum", "oto ekspertiz
yaptıracağım" için "servis arıyorum" (yazılan cümle ekranda yeniden kurulmaz; kutucuk yolunda kullanılır).
"buzdolabı termostatı" kartında ürün satırı kalmadı (beyaz eşya türü "Buzdolabı" duruyor).

**Ne zamandan beri.** Bisect yapılmadı; taze cümle seti 2026-11-27'de yazıldı ve kapanan dördü o günden
beri ölçülen yanlışların içindeydi. Kalan cümle 2026-12-02'de bilerek geri bırakıldı.

**Sahibi.** Dinçer (PPF okumasının kapsamı, ev tipi kapı kilidinin kökü), Claude (uygulama).

