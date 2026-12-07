#!/usr/bin/env bash
# Talepo iOS: Info.plist ayarları.
#
# ios/ klasörü depoda tutulmaz, bulutta "npx cap add ios" ile her seferinde
# yeniden üretilir. Bu yüzden uygulamaya özel Info.plist değerleri burada
# yazılır ve iOS iş akışı her derlemede bunu koşar.
#
# Kamera ve galeri metinleri zorunludur: site talep ve teklif için fotoğraf
# yükletir (input accept="image/*"). iOS bu metinler olmadan kamera seçeneği
# açıldığında uygulamayı kapatır.
set -euo pipefail

PLIST="${1:-ios/App/App/Info.plist}"
PB=/usr/libexec/PlistBuddy

[ -f "$PLIST" ] || { echo "Info.plist yok: $PLIST" >&2; exit 1; }

put() {
  local key="$1" type="$2" value="$3"
  "$PB" -c "Delete :$key" "$PLIST" >/dev/null 2>&1 || true
  "$PB" -c "Add :$key $type $value" "$PLIST"
}

put CFBundleDisplayName string "Talepo"
put CFBundleDevelopmentRegion string "tr"
put NSCameraUsageDescription string "Talebine ya da teklifine fotoğraf çekip eklemek için kamerayı kullanır."
put NSPhotoLibraryUsageDescription string "Talebine ya da teklifine galeriden fotoğraf eklemek için kullanılır."
put ITSAppUsesNonExemptEncryption bool false

# Yalnız dikey. Uygulama yalnız iPhone için derlenir (TARGETED_DEVICE_FAMILY=1),
# böylece mağazada iPad ekran görüntüsü istenmez.
"$PB" -c "Delete :UISupportedInterfaceOrientations" "$PLIST" >/dev/null 2>&1 || true
"$PB" -c "Add :UISupportedInterfaceOrientations array" "$PLIST"
"$PB" -c "Add :UISupportedInterfaceOrientations:0 string UIInterfaceOrientationPortrait" "$PLIST"

echo "Info.plist güncellendi: $PLIST"
