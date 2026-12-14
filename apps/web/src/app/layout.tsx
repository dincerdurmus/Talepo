import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Providers } from "@/components/Providers";

/*
 * FONTLAR DEPODAN YÜKLENİR (2026-12-14). Üç font next/font/google ile
 * derleme sırasında Google'dan indiriliyordu. 13 Aralık'ta Hostinger'de iki
 * derleme ("TypeError: Cannot read properties of null (reading '1')",
 * @next/font/dist/google/loader.js) ve CI'da bir derleme aynı indirme
 * yüzünden düştü; site testten geçmiş sürüme geçemedi. Dosyalar artık
 * depoda, derleme ağa çıkmaz. Kaynak: vercel/geist-font ve
 * floriankarsten/space-grotesk resmi depoları, lisans OFL (yanlarında).
 * Değişken fontlar alt kümelenmeden konuldu: Türkçe harflerin hepsi (ş ğ ı İ
 * ç ö ü) üç dosyada da var.
 */
const geistSans = localFont({
  src: "./fonts/Geist-Variable.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
  display: "swap",
});

const geistMono = localFont({
  src: "./fonts/GeistMono-Variable.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "swap",
});

/* Firma paneli başlıkları (kurucu, 2026-12-06: "teknoloji firmasına yakışır"). */
const spaceGrotesk = localFont({
  src: "./fonts/SpaceGrotesk-Variable.woff2",
  variable: "--font-display",
  weight: "300 700",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: {
    default: "Talepo — Talebinizi yazın, firmalar teklif versin",
    template: "%s · Talepo",
  },
  description:
    "Talepo ile ihtiyacınızı günlük dille yazın; uygun firmalardan teklif alın. Alıcılar için ücretsiz talep, firmalar için hızlı teklif akışı.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="tr"
      className={`${geistSans.variable} ${geistMono.variable} ${spaceGrotesk.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
