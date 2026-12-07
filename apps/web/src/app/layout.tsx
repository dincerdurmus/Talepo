import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { GlobalAppTabBar } from "@/components/app-shell/AppTabBar";
import { APP_MODE_BOOT_SCRIPT } from "@/lib/app-shell/app-mode";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

/* Firma paneli başlıkları (kurucu, 2026-12-06: "teknoloji firmasına yakışır"). */
const spaceGrotesk = Space_Grotesk({
  variable: "--font-display",
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700"],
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
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${spaceGrotesk.variable} h-full antialiased`}
    >
      <head>
        {/* Telefon uygulamasında html'e data-app koyar; ilk karede çalışır. */}
        <script dangerouslySetInnerHTML={{ __html: APP_MODE_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <Providers>
          {children}
          <GlobalAppTabBar />
        </Providers>
      </body>
    </html>
  );
}
