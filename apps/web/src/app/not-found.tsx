import Link from "next/link";
import { Compass } from "lucide-react";
import { StatusAction, StatusSurface } from "@/components/auth/StatusSurface";
import styles from "@/components/auth/StatusSurface.module.css";

export default function NotFound() {
  return (
    <StatusSurface
      title="Aradığınız sayfa burada değil"
      badge={<><Compass aria-hidden="true" size={21} />404 · Sayfa bulunamadı</>}
    >
      <p>
        Bağlantı eski olabilir veya sayfa taşınmış olabilir.
        Taleplerinizi panelden görebilir ya da yeni bir talep oluşturabilirsiniz.
      </p>
      <StatusAction href="/talep">Yeni talep oluştur</StatusAction>
      <Link href="/panel" className={styles.secondary}>Panele dön</Link>
    </StatusSurface>
  );
}
