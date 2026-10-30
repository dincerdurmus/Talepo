# Özel analiz servisi bağlantısı

Talepo yalnız kimliği doğrulanmış özel analiz servisini çağırır. Sağlayıcı,
model, sistem talimatları ve sağlayıcı anahtarları bu uygulamaya dahil değildir.
Konuşma kayıtları, soru sayacı, kategori yönlendirmesi ve yayın kuralları
Talepo'da kalır. Servis bunları değiştirmez.

Sunucu ortamı (Git dışında; tarayıcıya verilmez):
- TALEPO_ANALYSIS_ENABLED=true
- TALEPO_ANALYSIS_URL=http://127.0.0.1:43171
- TALEPO_ANALYSIS_TOKEN=özel servis erişim anahtarı
- TALEPO_IMAGE_CHECK_ENABLED=false

HTTP yalnız aynı bilgisayardaki loopback adreslerinde kabul edilir; başka
makinedeki servis HTTPS kullanmalıdır. Servis adresi kullanıcı girdisinden
alınmaz. Yönlendirmeler takip edilmez; erişim anahtarı tarayıcıya verilmez.
Ham hata, yanıt ve başlıklar aktarılmaz. Otomatik model çağrısı tekrarı yoktur.

Yerel özel servis %LOCALAPPDATA%/Talepo/request-engine altında ayrı tutulur.
Oradaki start.ps1 servisi yalnız 127.0.0.1 üzerinde başlatır. Servis, aynı
makinedeki başka uygulamalardan gelen isteklerde de erişim anahtarı ister.
Uzak dağıtımda servis ayrı yönetilir; bu klasör uygulama paketiyle yayımlanmaz.
Servis kurulmadan yalnız Talepo'nun dağıtılması analiz bağlantısını sağlamaz.

node --import tsx scripts/check-analysis-connection.ts yalnız yerel ayarı
kontrol eder. --health özel servise ulaşmayı kontrol eder; --live servis
üzerinden model erişimini doğrular. Bunlar soru üretmez veya token testi yapmaz.
verify-analysis-gateway-v1.ts sahte yanıtlarla erişim ve sözleşme testidir.
verify-request-assistant-http-v1.ts çalışan yerel uygulamanın genel yanıtlarını
ve yetki kapılarını kontrol eder; geçerli bir çıkarım isteği göndermez.

Canlı bağlantı sırları ve eski yapılandırma yedeği özel servis klasöründe
kısıtlı erişimle saklanır. Servis ve geçmiş Git sürümlerine tam erişimi
olan birine karşı sağlayıcı gizliliği garantisi verilmez.
