import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Önizleme",
  robots: { index: false, follow: false },
};

export default function PreviewLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 bg-teal-950 px-5 py-2 text-sm text-white">
        <p>Örnek verilerle önizleme</p>
        <Link href="/" className="inline-flex min-h-11 items-center font-semibold text-teal-100 hover:underline">
          ← Talepo ana sayfası
        </Link>
      </div>
      {children}
    </>
  );
}
