import Link from "next/link";
import { ArrowUpRight, ChevronRight } from "lucide-react";

import { formatQuotaRemaining } from "@/lib/membership/serialize";
import type { QuotaInfo } from "@/lib/membership/types";

import { ProfilePhoneField } from "./ProfilePhoneField";
import { SignalPrivateLabel } from "./ProfileSignal";

export function ProfileAccountPanel({
  email,
  phone,
  planLabel,
  isExpired,
  quotaLabel,
  quota,
  accountTypeLabel,
}: {
  email: string;
  phone: string | null;
  planLabel: string;
  isExpired: boolean;
  quotaLabel: string;
  quota: QuotaInfo;
  accountTypeLabel: string;
}) {
  const finiteLimit = quota.limit !== null && quota.limit > 0 && !quota.isUnlimited;
  return (
    <div className="tp-profile-account" aria-label="Hesap merkezi">
      <section className="tp-profile-plan">
        <h2>{planLabel}</h2>
        <Link href="/panel/plan">Plan yönetimi <ArrowUpRight size={17} aria-hidden /></Link>
        <p>{accountTypeLabel}{isExpired && " · Plan süresi doldu"}</p>
        {finiteLimit && (
          <progress
            value={Math.max(0, (quota.limit ?? 0) - quota.used)}
            max={quota.limit ?? 1}
            aria-label="Kalan aylık teklif hakkı"
          />
        )}
        <p>{quota.isUnlimited ? "Sınırsız teklif hakkı" : `Kalan teklif hakkı · ${quotaLabel}`}</p>
      </section>
      <section className="tp-profile-private">
        <header>
          <h2>İletişim bilgileri</h2>
          <SignalPrivateLabel text="Özel · Yalnızca siz" />
        </header>
        <div>
          <span>E-posta</span>
          <p>{email}</p>
        </div>
        <ProfilePhoneField phone={phone?.trim() ?? ""} />
        <Link href="/panel/profil?sekme=giris">Giriş ve güvenlik <ChevronRight size={18} aria-hidden /></Link>
        <Link href="/panel/bildirimler">Bildirimler <ChevronRight size={18} aria-hidden /></Link>
      </section>
    </div>
  );
}

export function formatProfileQuotaLabel(
  quota: Parameters<typeof formatQuotaRemaining>[0],
) {
  return formatQuotaRemaining(quota);
}
