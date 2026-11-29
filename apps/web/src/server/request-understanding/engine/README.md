# Doğrudan OpenAI API (Luna) Bağlantısı

Talepo sunucu tarafı (`server-only`) talep anlama, konu analizi, ürün sorusu üretimi ve cevap yorumlama aşamaları için doğrudan OpenAI API'ye bağlanır. API anahtarı hiçbir zaman tarayıcı paketine veya istemci yanıtlarına aktarılmaz.

Konuşma kayıtları, 2 ürün konusu sınırı, kategori yönlendirmesi ve yayın kuralları Talepo'da kalır.

## Sunucu Ortam Değişkenleri (Hostinger / `.env.local`)
- `TALEPO_LUNA_ENABLED=true` (gerekirse `TALEPO_ANALYSIS_ENABLED=true` de desteklenir)
- `TALEPO_LUNA_API_KEY=sk-...` (tanımlı değilse `OPENAI_API_KEY` kullanılır)
- `TALEPO_LUNA_MODEL=gpt-6-luna` (opsiyonel, varsayılan: `gpt-6-luna`)
- `TALEPO_LUNA_REASONING_EFFORT=medium` (opsiyonel: `none` | `low` | `medium` | `high`, varsayılan: `medium`)
- `TALEPO_LUNA_BASE_URL=https://api.openai.com/v1` (opsiyonel)

## Doğrulama Komutları
- Yapılandırma kontrolü (ağ çağrısı yok): `node --import tsx scripts/check-analysis-connection.ts`
- Canlı model erişim kontrolü (`GET /v1/models/<model>`, token harcamaz): `node --import tsx scripts/check-analysis-connection.ts --live`
- Çevrimdışı sözleşme ve güvenlik testi: `node --import tsx scripts/verify-analysis-gateway-v1.ts`
