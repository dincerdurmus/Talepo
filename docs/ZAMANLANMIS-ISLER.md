# Zamanlanmış işler

## Talep süresi hatırlatmaları · 15 Aralık 2026

Talepo, üretim sunucusu başladıktan üç saniye sonra ilk taramayı yapar.
Sonraki taramalar birer saat arayla çalışır. Uygulama durduğunda tarama
durur. Yeniden açılışta hâlâ geçerli olan talepler kontrol edilir.

Son yedi gününe giren açık talepler için talep sahibinin **Bildirimler → Süre
hatırlatmaları** listesine bir kayıt eklenir. Aynı talep ve aynı bitiş tarihi
için tekrar kayıt oluşturulmaz. Süre uzatılırsa yeni tarih kendi son yedi
gününe girdiğinde bir kez daha hatırlatılır. E-posta gönderilmez ve talebin
durumu değiştirilmez. Her turda en fazla 500 kayıt işlenir. Dolu bir grubun
ardından beş saniye, işlem hatasında beş dakika beklenir.

**Yönetim → Platform sağlığı → Süre hatırlatmaları** alanından kontrol
edilebilir. `/api/ready` yanıtında `checks.expiry_reminders.detail` ilk başarılı
taramadan sonra `active` olur. Bu bilgi yalnızca ilgili uygulama sürecine
aittir. Teslim edilen bildirimlerin sayısını göstermez.

Zamanlayıcı üretim modundaki Node.js sunucusunda, `NEXTAUTH_URL` veya bu değer
boşsa `APP_BASE_URL` adresi HTTPS üzerinden talepo.online ya da www.talepo.online
olduğunda devreye girer. Test, derleme ve önizleme ortamlarında kapalıdır.
Harici bir zamanlayıcıya geçerken `TALEPO_EXPIRY_REMINDERS=off` ayarlayıp
uygulamayı yeniden başlatın. Bu ayar yalnızca uygulama içindeki zamanlayıcıyı
durdurur. Harici `request-expiry` görevi ayrıca eski kayıtların tarihlerini
tamamlar ve süresi dolmuş talepleri kapatır.

## Stok teklifleri ve alım takibi · 15 Aralık 2026

Aşağıdaki işler de yalnızca aynı üretim sunucusu çalışırken yürür.
Sunucu durursa ilk tarama yeniden açılışta yapılır. Ek bir Hostinger görevi
gerekmez. Görevler e-posta göndermez. Uygulama içinden ayarlanan her görev
ayrı çalışır. Kapatmak için ilgili ayarı sunucuda tanımlayıp yeniden başlatın.

| Yönetim paneli | İlk tarama ve sıklık | Sağlık bilgisi | Kapatma ayarı |
| --- | --- | --- | --- |
| Gizli Envanter | 5 saniye sonra, dakikada bir | `stock_release` | `TALEPO_STOCK_RELEASE=off` |
| Teklifsiz talepler | 10 saniye sonra, saatte bir | `no_offer_followup` | `TALEPO_NO_OFFER_FOLLOWUP=off` |
| Tekrar alım | 15 saniye sonra, saatte bir | `reorder_reminders` | `TALEPO_REORDER_REMINDERS=off` |

Stok taraması yalnızca 24 saati dolduran talepleri ve otomatik teklif
yetkilerini dikkate alır. Otuz taleplik gruplar arasında üç saniye bekler.
Son kontroller teklif oluşturma işlemi içinde tekrarlanır. Bu tarama
ücret tahsil etmez. Alıcının sayfayı açması gerekmez.

Teklif gelmeyen uygun taleplerde 12–24 saat arasında ayrıntı kontrolü,
şehir belirtilmişse 48–72 saat arasında bölge önerisi gösterilir. Her aşama
için en fazla bir uygulama içi bildirim üretilir. Bölge kendiliğinden değişmez.
Tekrar alım bildirimleri yalnızca alıcı seçtiğinde 30, 60 veya 90 günde
bir gelir. Geçmiş dönemlerin bildirimleri topluca gönderilmez.

`/api/ready` altındaki `checks` alanı her iş için ilk başarılı taramadan
sonra `active` döndürür. `retrying` yeni denemeyi, `delayed` taramanın
geciktiğini belirtir. Bunlar uygulama sürecinin durumunu bildirir.
Tekil bir teklifin ulaştığını doğrulamak için ilgili talebi inceleyin.

## 16 Eylül 2026 tarihli önceki kurulum notları

Depoda beş zamanlanmış iş rotası var. **Bugüne kadar hiçbiri koşmadı.**
2026-09-16'da host'tan bağımsız bir zamanlayıcı bağlandı
(`.github/workflows/scheduled-jobs.yml`); iki secret tanımlanana kadar hâlâ
hiçbiri koşmuyor.

Tek kayıt yeri `vercel.json`. Dinçer'in 2026-09-16'daki ifadesi: proje
Vercel'e hiç kurulmadı, hiç olmadı. Depodaki kanıt bunu destekliyor: `.vercel`
dizini yok, Dockerfile yok, başka bir host yapılandırması yok ve
`.github/workflows` içindeki iki iş (`build.yml`, `verify.yml`) yalnız derleme
ve doğrulama yapıyor — hiçbiri deploy etmiyor.

Yani `vercel.json` bir **plan**dır, çalışan bir yapılandırma değil.
Zamanlayıcı bağlanana kadar aşağıdaki rotalar yalnız elle çağrıldıklarında
koşar.

## Rotalar ve koşmadıklarında ne olmuyor

| Rota | Plandaki sıklık | Koşmazsa |
|---|---|---|
| `/api/cron/urgent-nudge` | dakikada bir | Acil talebe teklif gelmediğinde alıcıya gönderilen uyarı hiç yazılmaz |
| `/api/cron/match-backfill` | 15 dakikada bir | Paneli açmayan firmalar eski uygun talepler için hiç eşleşme almaz |
| `/api/cron/overdue-complaints` | saatte bir | Süresi geçen şikâyetler öne çıkmaz |
| `/api/cron/category-provisioning` | günde bir | Kategori sağlama turu hiç işlemez |
| `/api/cron/feature-expiry` | 15 dakikada bir | Satın alınan öne çıkarma süresi hiç bitmez (2026-09-15'te eklendi) |

Beşi de `CRON_SECRET` ile fail-closed: sır tanımsızsa ya da başlık
uyuşmazsa 401 döner ve iş koşmaz.

## GitHub Actions yapılandırması (Eylül 2026)

Site `https://talepo.ardakayacan.com` adresinde bir arkadaşın host'unda
duruyor; Supabase bağlanmadığı için henüz veri tarafı çalışmıyor. Host bizim
kontrolümüzde olmadığı için zamanlayıcı host'tan bağımsız seçildi:
`.github/workflows/scheduled-jobs.yml` beş rotayı HTTPS ile çağırıyor.

**Çalışması için depo ayarlarında iki secret gerekir** — ikisi de tanımlanana
kadar iş hiçbir istek atmaz ve neden atmadığını yazar:

- `TALEPO_BASE_URL` — sitenin kök adresi, sonda `/` olmadan
- `CRON_SECRET` — uygulamadaki `CRON_SECRET` ile birebir aynı değer

Sır yalnız Authorization başlığına giriyor, hiçbir adımda yazdırılmıyor ve
yanıt gövdesi loga basılmıyor. Bir rota 200 dışında bir şey dönerse iş
kırmızı veriyor; 401'de "sır uyuşmuyor" diye ayrıca uyarıyor.

**Kabul edilen taviz:** GitHub Actions cron'u en sık beş dakikada bir
tetiklenir ve yoğunlukta gecikebilir. `urgent-nudge` planda dakikada bir
koşuyordu, bu yolla en iyi ihtimalle beş dakikada bir koşacak. Acil talep
uyarısı için beş dakikalık gecikme kabul edilebilir ama bu bir tavizdir;
host'un kendi zamanlayıcısı bağlandığında geri alınmalıdır.

## Host'un kendi zamanlayıcısına geçilirse

Hangi host seçilirse seçilsin iki şey şart: rotaların dışarıdan HTTPS ile
çağrılabilmesi ve `CRON_SECRET` değerinin hem zamanlayıcıda hem uygulamada
tanımlı olması.

Arda'nın host'unda bir zamanlayıcı varsa (Vercel Cron, Railway/Render cron,
systemd timer, klasik crontab) o daha iyidir: bağımlılık azalır ve
`urgent-nudge` planlandığı gibi dakikada bir koşabilir. O gün
`scheduled-jobs.yml` kapatılmalı, yoksa iki zamanlayıcı aynı işi çift
koşturur. Rotalar tekrar koşmaya karşı güvenlidir ama gereksiz yüktür.

## Kural

Bu dosya `vercel.json` ile birlikte güncellenir. Kayıtlı ama koşmayan bir iş,
yazılmış ama okunmayan bir alanla aynı şeydir: yeşil sanılan ölçülmemiş
şeydir.
