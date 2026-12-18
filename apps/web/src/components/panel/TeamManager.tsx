"use client";

import { FormEvent, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  UserMinus,
  UserPlus,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { toolAction, toolCard, toolColumns, toolField, toolText, toolTitle } from "./WorkspaceTools";
import { ExtraSeatOfferCard } from "@/components/panel/CompanyAddonOfferCard";
import { canInviteCompanyRole, canManageCompany, type CompanyInviteRole } from "@/lib/membership/company-permissions";
import { WORKSPACE_SEAT_DESCRIPTION } from "@/lib/membership/seat-policy";
import {
  formatMemberRole,
  formatMemberStatus,
  formatMoney,
  formatOfferStatus,
} from "@/lib/panel/company-format";

export type TeamMemberDTO = {
  id: string;
  role: string;
  status: string;
  invitedAt: string | Date;
  joinedAt: string | Date | null;
  user: {
    id: string;
    name: string | null;
    email: string | null;
    image: string | null;
    membershipNumber?: string | null;
  };
};

export type MemberOfferDTO = {
  id: string;
  title: string | null;
  amount: string;
  currency: string;
  status: string;
  submittedAt: string | Date | null;
  request: { id: string; title: string; city: string | null };
};

export function TeamManager({
  companyName,
  initialMembers,
  canInvite,
  canRemove,
  canViewOffers,
  currentUserId,
  currentUserRole,
  initialOffersByUserId = {},
  seatUsage = null,
}: {
  companyName: string;
  initialMembers: TeamMemberDTO[];
  canInvite: boolean;
  canRemove: boolean;
  canViewOffers: boolean;
  currentUserId: string;
  currentUserRole: string | null;
  initialOffersByUserId?: Record<string, MemberOfferDTO[]>;
  /** Professional workspace seat usage; null when no seat cap (legacy Standard). */
  seatUsage?: {
    activeSeats: number;
    includedSeats: number;
    memberLimit: number;
    analysisLimit: number;
    extraSeatPurchaseReady?: boolean;
  } | null;
}) {
  const router = useRouter();
  const [members, setMembers] = useState(initialMembers);
  const [offersByUserId, setOffersByUserId] = useState(initialOffersByUserId);
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [inviteInput, setInviteInput] = useState("");
  const [role, setRole] = useState<CompanyInviteRole>(
    "MEMBER",
  );
  const [busy, setBusy] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeSeatCount = members.filter((m) => m.status === "ACTIVE").length;
  const includedSeats = seatUsage?.includedSeats ?? null;
  const analysisCount = members.filter((m) => m.status === "ACTIVE" && m.role === "VIEWER").length;
  const ownerCount = members.filter((m) => m.status === "ACTIVE" && m.role === "OWNER").length;
  const memberCount = activeSeatCount - analysisCount - ownerCount;
  const totalAtLimit = includedSeats != null && activeSeatCount >= includedSeats;
  const memberAtLimit = totalAtLimit || (seatUsage != null && (memberCount >= seatUsage.memberLimit || memberCount + ownerCount >= seatUsage.memberLimit + 1));
  const analysisAtLimit = totalAtLimit || (seatUsage != null && analysisCount >= seatUsage.analysisLimit);
  const seatAtLimit = memberAtLimit && analysisAtLimit;
  const selectedRoleAtLimit = role === "VIEWER" ? analysisAtLimit : memberAtLimit;
  const extraSeatPurchaseReady = Boolean(seatUsage?.extraSeatPurchaseReady);

  function canRemoveMember(member: TeamMemberDTO) {
    if (!canRemove || !canManageCompany(currentUserRole)) return false;
    if (member.user.id === currentUserId) return false;
    if (member.role === "OWNER") return false;
    return true;
  }

  async function onInvite(event: FormEvent) {
    event.preventDefault();
    if (!canInviteCompanyRole(currentUserRole ?? "", role) || !canInvite || selectedRoleAtLimit) return;
    setBusy(true);
    setError(null);
    setMessage(null);

    try {
      const response = await fetch("/api/company/team", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invite: inviteInput, role }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        message?: string;
        member?: TeamMemberDTO;
      };

      if (!response.ok || !data.ok || !data.member) {
        setError(data.message ?? "Davet gönderilemedi.");
        return;
      }

      setMembers((current) => {
        const without = current.filter((m) => m.id !== data.member!.id);
        return [data.member!, ...without];
      });
      setInviteInput("");
      setMessage(data.message ?? "Davet gönderildi.");
      router.refresh();
    } catch {
      setError("Bağlantı hatası.");
    } finally {
      setBusy(false);
    }
  }

  async function onRemove(member: TeamMemberDTO) {
    if (!canRemoveMember(member)) return;
    const label = member.user.name ?? member.user.email ?? "bu üyeyi";
    if (!window.confirm(`${label} ekipten çıkarılsın mı?`)) return;

    setRemovingId(member.id);
    setError(null);
    setMessage(null);

    try {
      const response = await fetch("/api/company/team", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ memberId: member.id }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        message?: string;
      };

      if (!response.ok || !data.ok) {
        setError(data.message ?? "Üye çıkarılamadı.");
        return;
      }

      setMembers((current) => current.filter((m) => m.id !== member.id));
      setOffersByUserId((current) => {
        const next = { ...current };
        delete next[member.user.id];
        return next;
      });
      if (expandedUserId === member.user.id) setExpandedUserId(null);
      setMessage(data.message ?? "Üye çıkarıldı.");
      router.refresh();
    } catch {
      setError("Bağlantı hatası.");
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <div className="space-y-5 [overflow-wrap:anywhere] sm:space-y-7">
      <div className={toolColumns}>
        {includedSeats != null && seatUsage && (
          <section className={toolCard}>
            <div className="flex items-center gap-2 text-[#006b5d]">
              <Users size={21} aria-hidden />
              <h2 className={toolTitle}>
                {activeSeatCount} / {includedSeats} koltuk kullanılıyor
              </h2>
            </div>
            <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-[#e2eeeb]" aria-hidden>
              <div
                className={`h-full rounded-full ${seatAtLimit ? "bg-[#b57a2b]" : "bg-[#008372]"}`}
                style={{ width: `${Math.min(100, activeSeatCount * 100 / Math.max(1, includedSeats))}%` }}
              />
            </div>
            <dl className="my-5 grid grid-cols-3 divide-x divide-[#d9e6e2]">
              {[
                ["Sahip", ownerCount, 1],
                ["Üye", memberCount, seatUsage.memberLimit],
                ["Analist", analysisCount, seatUsage.analysisLimit],
              ].map(([label, count, limit]) => (
                <div key={label} className="pl-3 first:pl-0 sm:pl-4">
                  <dt className="text-sm text-[#4b6863]">{label}</dt>
                  <dd className="mt-0.5 text-xl tracking-[-0.04em] sm:text-2xl">{count} / {limit}</dd>
                </div>
              ))}
            </dl>
            {seatAtLimit && (
              <p role="status" className="mb-3 text-sm text-amber-900">
                {extraSeatPurchaseReady ? "Limit doldu. Ek koltuk satın alın." : "Limit doldu."}
              </p>
            )}
            <details className="border-t border-[#d9e6e2]">
              <summary className="cursor-pointer pt-3 text-sm font-medium text-[#006b5d]">
                Koltuklar ve yetkiler
              </summary>
              <p className={`mt-2 ${toolText}`}>
                {WORKSPACE_SEAT_DESCRIPTION} Bekleyen davetler koltuk kullanmaz.
                Sahip ve üyeler teklif gönderebilir. Firma profilini, ekibi ve ödemeleri
                yalnızca firma sahibi yönetebilir. Analist yalnızca görüntüleyebilir.
              </p>
            </details>
          </section>
        )}

        {canInvite && canManageCompany(currentUserRole) && (
          <form onSubmit={onInvite} className={toolCard}>
            <div className="flex items-center gap-2 text-[#006b5d]">
              <UserPlus size={21} aria-hidden />
              <h2 className={toolTitle}>Ekibe davet et</h2>
            </div>
            <p className={`mt-2 ${toolText}`}>
              Davet, Talepo’ya kayıtlı kişinin bildirimlerine gider.
            </p>
            <div className="mt-4 grid items-end gap-3 text-sm text-[#355d55] sm:grid-cols-[minmax(0,1fr)_minmax(0,13rem)]">
              <label className="min-w-0">
                E-posta veya üyelik numarası
                <input
                  required
                  type="text"
                  value={inviteInput}
                  onChange={(e) => setInviteInput(e.target.value)}
                  placeholder="Örn. TLP-100001"
                  className={`mt-1.5 ${toolField}`}
                  autoComplete="off"
                />
              </label>
              <label className="min-w-0">
                Yetki
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as typeof role)}
                  className={`mt-1.5 ${toolField}`}
                >
                  {([
                    ["MEMBER", "Üye · işlem koltuğu"],
                    ["VIEWER", "Analist · salt okunur"],
                  ] as const).filter(([value]) => canInviteCompanyRole(currentUserRole ?? "", value))
                    .map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
            </div>
            <p className={`mt-3 text-sm leading-5 ${selectedRoleAtLimit ? "text-amber-900" : "text-[#4b6863]"}`}>
              {selectedRoleAtLimit
                ? role === "VIEWER"
                  ? "Analist koltuğu dolu. Yeni analist için mevcut analisti ekipten çıkarın."
                  : "Üye için koltuk sınırı dolu. Sahip ve analist koltukları ek üye için kullanılamaz."
                : role === "VIEWER"
                  ? "Analist, firma analizlerini ve teklifleri görebilir. Talep, teklif veya mesaj gönderemez."
                  : "Üye, firma adına talep ve teklif gönderebilir."}
            </p>
            <button
              type="submit"
              disabled={busy || selectedRoleAtLimit}
              className={`mt-4 w-full sm:w-auto ${toolAction}`}
            >
              {busy ? "Davet gönderiliyor…" : "Davet et"}
            </button>
            {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
            {message && <p role="status" className="mt-3 text-sm text-teal-800">{message}</p>}
          </form>
        )}
      </div>

      {!canInvite && (error || message) && (
        <div className={toolCard}>
          {error && <p className="text-red-600">{error}</p>}
          {message && <p className="text-teal-800">{message}</p>}
        </div>
      )}

      {members.length === 0 ? (
        <div className={`text-center ${toolCard}`}>
          <Users className="mx-auto h-8 w-8 text-teal-800" />
          <h2 className={`mt-4 ${toolTitle}`}>Ekip boş</h2>
          <p className="mt-2 text-sm text-[#4b6863]">
            {companyName} için üye davet edin.
          </p>
        </div>
      ) : (
        <div className="min-w-0">
          <h2 className={`mb-3 ${toolTitle}`}>Ekip üyeleri</h2>
          {members.map((member) => {
            const status = formatMemberStatus(member.status);
            const offers = offersByUserId[member.user.id] ?? [];
            const expanded = expandedUserId === member.user.id;
            const showOffersToggle = canViewOffers;
            const removable = canRemoveMember(member);

            return (
              <article
                key={member.id}
                className="border-t border-[#d9e6e2] last:border-b"
              >
                <div className="flex flex-wrap items-center gap-3 py-4">
                  {member.user.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={member.user.image}
                      alt={member.user.name ?? "Üye"}
                      className="h-11 w-11 rounded-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#0f1f1d] text-xs font-semibold text-white">
                      {(member.user.name ?? member.user.email ?? "?")
                        .slice(0, 2)
                        .toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-[#102c2a]">
                      {member.user.name ?? "Kullanıcı"}
                      {member.user.id === currentUserId ? (
                        <span className="ml-1.5 text-xs font-medium text-[#4b6863]">
                          (siz)
                        </span>
                      ) : null}
                    </p>
                    <p className="text-sm text-[#4b6863]">
                      {member.user.email} · {formatMemberRole(member.role)}
                      {canViewOffers
                        ? ` · ${offers.length} teklif`
                        : ""}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${status.tone}`}
                  >
                    {status.label}
                  </span>
                  <div className="flex w-full flex-wrap items-center gap-2 empty:hidden sm:w-auto">
                    {showOffersToggle && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedUserId((current) =>
                            current === member.user.id ? null : member.user.id,
                          )
                        }
                        aria-expanded={expanded}
                        className="inline-flex min-h-11 items-center gap-1 rounded-full border border-[#d9e6e2] bg-white px-3 text-sm text-[#006b5d]"
                      >
                        {expanded ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                        Teklifler
                      </button>
                    )}
                    {removable && (
                      <button
                        type="button"
                        disabled={removingId === member.id}
                        onClick={() => void onRemove(member)}
                        className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm text-red-700 disabled:opacity-60"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                        Üyeyi çıkart
                      </button>
                    )}
                  </div>
                </div>

                {showOffersToggle && expanded && (
                  <div className="border-t border-black/[0.05] bg-[#f7f9f7] px-4 py-3">
                    <p className="text-sm font-medium text-[#006b5d]">
                      Verdiği teklifler
                    </p>
                    {offers.length === 0 ? (
                      <p className="mt-2 text-sm text-[#4b6863]">
                        Bu üyenin firma adına gönderilmiş teklifi yok.
                      </p>
                    ) : (
                      <ul className="mt-3 space-y-2">
                        {offers.map((offer) => {
                          const offerStatus = formatOfferStatus(offer.status);
                          return (
                            <li
                              key={offer.id}
                              className="rounded-xl border border-black/[0.05] bg-white px-3 py-2.5"
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <Link
                                    href={`/panel/talepler/${offer.request.id}`}
                                    className="font-medium text-teal-900 hover:underline"
                                  >
                                    {offer.request.title}
                                  </Link>
                                  <p className="mt-0.5 text-xs text-[#4b6863]">
                                    {[
                                      offer.request.city,
                                      offer.title || "Teklif",
                                      formatMoney(
                                        { toString: () => offer.amount },
                                        offer.currency,
                                      ),
                                    ]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </p>
                                </div>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${offerStatus.tone}`}
                                >
                                  {offerStatus.label}
                                </span>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {includedSeats != null && canManageCompany(currentUserRole) && <ExtraSeatOfferCard />}
    </div>
  );
}
