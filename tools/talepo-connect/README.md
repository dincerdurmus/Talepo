# Talepo Connect yerel pilotu

Bu araç yalnızca önizleme üretir. Talepo hesabına erişmez, sunucuya taslak kaydetmez ve yayın yapmaz. Asistanın öneriyi ne zaman göstereceği istemciye bağlıdır. Otomatik olarak tüm kullanıcılara kurulmaz.

## Deneme

Node.js 24 ile bu dizinde `npm ci --ignore-scripts`, `npm test` ve `npm run demo` çalıştırılır. Demo yalnızca terminalde çalışır.

Yerel MCP stdio ve form onayı destekleyen istemcide komut olarak `node`, tek argüman olarak bu dizindeki `server.js` dosyasının mutlak yolu kullanılır. İnternete açmayın. Araç listesinde yalnızca `preview_request` bulunur.

## Kullanım

Kullanıcıdan teklif toplama isteği gelirse asistan bir kez Talepo taslağı önerebilir. Bilgi araştırmasında veya ret sonrasında önermez. Yalnızca seçilen ihtiyacı ve kullanıcının verdiği ticari ayrıntıları araca iletir. Onay penceresi yerel araç çağrısından sonra açılır. İstemciye veya modele hassas veri vermeyin. Filtre her türlü kişisel bilgiyi tanıyamaz.

Onaylanan taslağın metnini Talepo geliştirme sürümünde Talep oluştur → Taslak aktar alanına yapıştırın. İstemci JSON kaynağını indirebiliyorsa Taslak dosyası seç seçeneği de kullanılabilir. Dosyayı indirmek cihazda bir kopya bırakır. Metni kontrol edip Önizle ve Maira ile devam et adımlarını izleyin. Talebin yayınlanması ayrıca onay gerektirir.

Form onayı yoksa araç içerik döndürmez. Kullanıcı kendi seçtiği metni doğrudan talep kutusuna yapıştırabilir.
