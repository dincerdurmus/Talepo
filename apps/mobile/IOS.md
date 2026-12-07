# Talepo iOS: TestFlight ve App Store hazırlığı

Durum (2026-12-07): bulut derlemesi hazır, Apple hesabı henüz açılmadı.
Kurucu kararı: hesap kişisel açılacak, 99 dolar ancak diğer sürümler ve
sitedeki sorunlar bitince ödenecek. Şirket kurulursa uygulama yeni şirket
hesabına "uygulama aktarımı" ile taşınır; hesap çevrilmez.

## Hesap açılınca (kurucu, bir kerelik)

1. iPhone'da Apple Developer uygulamasından **Bireysel** kayıt ve 99 dolar ödeme.
2. App Store Connect'te yeni uygulama: ad **Talepo**, paket kimliği
   **online.talepo.app**, dil Türkçe.
3. App Store Connect, Kullanıcılar ve Erişim, Entegrasyonlar, App Store Connect
   API: yeni anahtar, rol **App Manager**. `.p8` dosyası yalnız bir kez iner.
4. GitHub depo ayarları, Secrets and variables, Actions bölümüne dört sır:
   `APPLE_TEAM_ID`, `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_P8_BASE64`
   (son değer `.p8` dosyasının base64 hâli). Sırlar sohbete yazılmaz.
5. GitHub Actions, **iOS** iş akışı, Run workflow, "TestFlight'a gönder" işaretli.
6. iPhone'a TestFlight uygulaması; derleme 10 ila 30 dakikada görünür.

Sırlar yokken iş akışı yalnız imzasız derler: iOS projesinin kırılmadığını gösterir.

## Mağazaya göndermeden önce sitede kapanması gerekenler

TestFlight'ta kendi telefonunda denemek için bunlar gerekmez. App Store
incelemesinden geçmek için gerekir.

1. **Google ile giriş uygulamanın içinde çalışmaz.** Google, uygulama içi web
   görünümünden gelen girişi `disallowed_useragent` hatasıyla reddeder. Android
   uygulamasında da aynı. Çözüm: uygulamadayken Google girişini sistem
   tarayıcısında (iOS'ta Safari görünümü, Android'de Custom Tab) açıp
   `online.talepo.app://` bağlantısıyla uygulamaya geri dönmek.
2. **Apple ile giriş.** Google ve Facebook girişi sunan uygulama, Apple'ın
   4.8 kuralı gereği eşdeğer gizlilik sunan bir giriş (Apple ile giriş) de
   sunmalı. Apple hesabı açılmadan anahtarı alınamaz.
3. **Hesap silme.** Hesap açılabilen uygulamada kullanıcının hesabını uygulama
   içinden silmeyi başlatabilmesi zorunlu (5.1.1(v)). Sitede şu an yok;
   dondurmak yetmez.
4. **Sitenin kopyası olmamak.** Yalnız siteyi saran uygulamalar 4.2 (asgari
   işlev) gerekçesiyle reddedilebilir. Uygulamaya özel parçalar bunu karşılar:
   cam alt menü, çevrimdışı ekranı, anlık bildirim (sıradaki iş).
5. **İnceleme hesabı.** Apple'a çalışan bir deneme hesabı verilir.

## Dosyalar

- `.github/workflows/ios.yml`: bulut derlemesi ve TestFlight yüklemesi
- `scripts/ios-plist.sh`: kamera ve galeri izin metinleri, dikey ekran, şifreleme beyanı
- `capacitor.config.ts`: paket kimliği, tarayıcı kimliği işareti, açılış ekranı
