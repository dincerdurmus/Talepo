import { Bell, ChevronDown, UserRound } from "lucide-react";
import Link from "next/link";

export function ComposeHeader() {
  return (
    <header className="compose-header">
      <div>
        <Link href="/" aria-label="Talepo ana sayfa" className="compose-brand">
          tale<span>po</span>
        </Link>
        <nav aria-label="Talep işlemleri">
          <span aria-current="page">Talep oluştur</span>
          <Link href="/panel/taleplerim">Taleplerim</Link>
          <Link href="/panel/gelen-teklifler">Gelen teklifler</Link>
          <Link href="/panel/mesajlar">Mesajlar</Link>
        </nav>
        <Link href="/panel/bildirimler" aria-label="Bildirimler" className="compose-bell">
          <Bell size={19} strokeWidth={1.5} aria-hidden />
        </Link>
        <Link href="/panel" aria-label="Hesabım, panele dön" className="compose-account">
          <span><UserRound size={17} strokeWidth={1.6} aria-hidden /></span>
          <span>Hesabım</span>
          <ChevronDown size={14} aria-hidden />
        </Link>
      </div>
    </header>
  );
}
