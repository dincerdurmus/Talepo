# Talepo telefon uygulaması

Capacitor 8 kabuğu. Uygulama `https://talepo.online` adresini açar; sayfalar
sitenin kendisidir. Uygulamaya özel parçalar (cam alt menü) sitede
`apps/web/src/lib/app-shell/app-mode.ts` içinde, tarayıcı kimliğindeki
`TalepoApp/` işaretiyle açılır.

## Android APK

`apps/mobile` değişip GitHub'a gönderilince iş akışı kendiliğinden çalışır
(`.github/workflows/android-apk.yml`). GitHub'da **Actions → Android APK**
çalışmasını aç, sayfanın altındaki `talepo-android-debug` dosyasını indir,
içindeki `.apk`'yı telefona kur (telefon "bilinmeyen kaynaklardan yükleme"
izni ister). İş akışı ana dala geçince Actions'ta elle çalıştırma düğmesi de
görünür.

Bu deneme sürümüdür (debug imzalı). Google Play'e çıkarken ayrı imza anahtarı
gerekir.

## iOS

`.github/workflows/ios.yml` bulutta, GitHub'ın Mac makinesinde derler. Apple
hesabı ve sırları eklenene kadar yalnız imzasız kontrol derlemesi yapar.
Hesap açılınca izlenecek adımlar ve mağaza öncesi kapanması gerekenler:
`IOS.md`.

## Klasörler

- `capacitor.config.ts`: adres, uygulama kimliği, açılış ekranı.
- `assets/`: ikon ve açılış görselinin kaynakları (Maira). İş akışı bunlardan
  bütün boyutları üretir.
- `www/`: site açılamazsa gösterilen sayfa.
- `android/`, `ios/`: şimdilik depoda yok; iş akışı her derlemede üretir.
