"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Bookmark,
  Flame,
  LoaderCircle,
  Radar,
  Search,
  Users,
} from "lucide-react";

import { useCompanyCanWrite } from "@/components/panel/CompanyWriteScope";
import { matchBandLabel } from "@/lib/discovery";
import { BOARD_COLUMNS, boardColumnOf } from "@/lib/panel/opportunity-board";
import type {
  CorporateOpportunityFilter,
  CorporateOpportunityItem,
  CorporateOpportunitySummary,
  CorporateTeamMemberOption,
} from "@/server/monetization/corporate-opportunity-center";

type CorporateOpportunityCenterProps = {
  filter: CorporateOpportunityFilter;
  summary: CorporateOpportunitySummary;
  items: CorporateOpportunityItem[];
  teamMembers: CorporateTeamMemberOption[];
  currentMemberId: string | null;
  canAssign: boolean;
  canLeadDistribution: boolean;
  companyName: string;
};

const FILTERS: Array<{ id: CorporateOpportunityFilter; label: string }> = [
  { id: "all", label: "Tümü" },
  { id: "new", label: "Yeni" },
  { id: "unassigned", label: "Atanmamış" },
  { id: "assigned_to_me", label: "Bana atanan" },
  { id: "assigned", label: "Ekibe atanan" },
  { id: "following", label: "Kaydettiklerim" },
  { id: "offered", label: "Teklif verilen" },
];

function filterHref(filter: CorporateOpportunityFilter): string {
  const q = new URLSearchParams();
  q.set("view", "ops");
  if (filter !== "all") q.set("opsFilter", filter);
  return `/panel/firsatlar?${q.toString()}`;
}

function CorporateOpportunityCard({
  item,
  teamMembers,
  canAssign,
  busyId,
  onAssign,
  onUnassign,
}: {
  item: CorporateOpportunityItem;
  teamMembers: CorporateTeamMemberOption[];
  canAssign: boolean;
  busyId: string | null;
  onAssign: (opportunityId: string, memberId: string) => void;
  onUnassign: (opportunityId: string) => void;
}) {
  const canWrite = useCompanyCanWrite();
  const band = matchBandLabel(item.priorityBand);
  const [memberId, setMemberId] = useState(item.assignedToMemberId ?? "");

  return (
    <article className="rounded-2xl border border-teal-900/8 bg-white p-4 shadow-[0_8px_30px_rgba(15,60,50,0.03)]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {item.matchStatus === "NEW" ? (
              <span className="rounded-full bg-teal-900 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                Yeni
              </span>
            ) : null}
            {item.isUrgent ? (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                Acil
              </span>
            ) : null}
            {band ? (
              <span className="rounded-full bg-teal-900/8 px-2 py-0.5 text-[10px] font-semibold text-teal-900">
                {band === "Yüksek eşleşme"
                  ? "Yüksek öncelik"
                  : band === "Orta eşleşme"
                    ? "Normal"
                    : "İzlenebilir"}
              </span>
            ) : null}
            {item.offerStatusLabel ? (
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-900">
                {item.offerStatusLabel}
              </span>
            ) : null}
            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-teal-900/50 ring-1 ring-teal-900/10">
              {item.source === "INVENTORY"
                ? "Envanter"
                : item.source === "ALERT_RULE"
                  ? "Takip"
                  : "Profil"}
            </span>
          </div>
          <Link
            href={item.detailHref}
            className="mt-2 block text-base font-semibold text-teal-950 hover:underline"
          >
            {item.title}
          </Link>
          <p className="mt-1 text-xs text-teal-800/65">
            {item.taxonomyPathLabels.length
              ? item.taxonomyPathLabels.join(" › ")
              : item.categoryName}
          </p>
          <p className="mt-1 text-xs text-teal-950/45">
            {[item.city, item.budgetLabel, item.assignedToLabel ? `Atanan: ${item.assignedToLabel}` : "Atanmamış"]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      </div>

      {item.reasonLabels.length > 0 ? (
        <div className="mt-3 rounded-xl bg-teal-50/50 px-3 py-2">
          <p className="text-[11px] font-semibold text-teal-900/70">Neden uygun?</p>
          <ul className="mt-1 space-y-0.5 text-xs text-teal-950/55">
            {item.reasonLabels.map((label) => (
              <li key={label}>• {label}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Link
          href={item.detailHref}
          className="inline-flex h-9 items-center rounded-xl border border-teal-900/12 px-3 text-xs font-semibold text-teal-900"
        >
          İncele
        </Link>
        {canWrite && !item.offerStatus ? (
          <Link
            href={item.offerHref}
            className="inline-flex h-9 items-center rounded-xl bg-teal-900 px-3 text-xs font-semibold text-white"
          >
            Teklif ver
          </Link>
        ) : null}

        {canWrite && canAssign ? (
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-[11px] font-semibold text-teal-950/50">
              Ata
              <select
                value={memberId}
                onChange={(e) => setMemberId(e.target.value)}
                className="mt-1 block h-9 min-w-[140px] rounded-xl border border-teal-900/12 bg-white px-2 text-xs"
              >
                <option value="">Üye seç</option>
                {teamMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.load})
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={!memberId || busyId === item.opportunityId}
              onClick={() => onAssign(item.opportunityId, memberId)}
              className="inline-flex h-9 items-center gap-1 rounded-xl border border-teal-900/12 px-3 text-xs font-semibold text-teal-900 disabled:opacity-40"
            >
              {busyId === item.opportunityId ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              ) : null}
              Ata
            </button>
            {item.assignedToMemberId ? (
              <button
                type="button"
                disabled={busyId === item.opportunityId}
                onClick={() => onUnassign(item.opportunityId)}
                className="inline-flex h-9 items-center rounded-xl border border-teal-900/12 px-3 text-xs font-semibold text-teal-900/60"
              >
                Atamayı kaldır
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}

function initialsOf(label: string | null): string {
  const parts = (label ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toLocaleUpperCase("tr");
  return (parts[0] ?? "").slice(0, 2).toLocaleUpperCase("tr");
}

function BoardCard({
  item,
  teamMembers,
  canAssign,
  busy,
  onAssign,
}: {
  item: CorporateOpportunityItem;
  teamMembers: CorporateTeamMemberOption[];
  canAssign: boolean;
  busy: boolean;
  onAssign: (opportunityId: string, memberId: string) => void;
}) {
  const canWrite = useCompanyCanWrite();
  const hasOffer = Boolean(item.offerStatus);
  return (
    <article className="flex flex-col gap-2 rounded-2xl bg-white p-3.5 shadow-[0_1px_2px_rgba(11,37,34,0.06)]">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded-full bg-[#e6f2ef] px-2 py-0.5 text-[11px] font-bold text-[#115e59]">
          {item.categoryName}
        </span>
        {item.isUrgent ? (
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">Acil</span>
        ) : null}
        {item.matchStatus === "NEW" ? (
          <span className="rounded-full bg-[#0b2522] px-2 py-0.5 text-[11px] font-bold text-white">Yeni</span>
        ) : null}
      </div>
      <Link href={item.detailHref} className="text-sm font-semibold leading-snug text-[#0b2522] hover:underline">
        {item.title}
      </Link>
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate text-xs text-[#4b635f]">
          {[item.city, item.budgetLabel, item.offerStatusLabel].filter(Boolean).join(" · ") || "Konum yok"}
        </span>
        <span
          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
            item.assignedToLabel ? "bg-[#1e293b] text-white" : "bg-[#dfe9e6] text-[#4b635f]"
          }`}
          title={item.assignedToLabel ? `Atanan: ${item.assignedToLabel}` : "Atanmamış"}
        >
          {item.assignedToLabel ? initialsOf(item.assignedToLabel) : "–"}
          <span className="sr-only">{item.assignedToLabel ? `Atanan: ${item.assignedToLabel}` : "Atanmamış"}</span>
        </span>
      </div>
      {canWrite && !hasOffer ? (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Link
            href={item.offerHref}
            className="inline-flex min-h-9 items-center rounded-xl bg-[#0f766e] px-3 text-xs font-semibold text-white"
          >
            Teklif ver
          </Link>
          {canAssign ? (
            <label className="min-w-0 flex-1">
              <span className="sr-only">Ekipten birine ata</span>
              <select
                value={item.assignedToMemberId ?? ""}
                disabled={busy}
                onChange={(e) => {
                  if (e.target.value) onAssign(item.opportunityId, e.target.value);
                }}
                className="block h-9 w-full min-w-0 rounded-xl border border-teal-900/12 bg-white px-2 text-xs text-[#0b2522] disabled:opacity-50"
              >
                <option value="">{item.assignedToMemberId ? "Atananı değiştir" : "Ata"}</option>
                {teamMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

export function CorporateOpportunityCenter({
  filter,
  summary,
  items,
  teamMembers,
  canAssign,
  canLeadDistribution,
  companyName,
}: CorporateOpportunityCenterProps) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [localItems, setLocalItems] = useState(items);
  const [layout, setLayout] = useState<"board" | "list">("board");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- URL/props → sekme durumu senkronu (PanelShell emsali)
    setLocalItems(items);
  }, [items]);

  async function assign(opportunityId: string, memberId: string) {
    setBusyId(opportunityId);
    setMessage(null);
    try {
      const response = await fetch("/api/monetization/opportunities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "assign",
          opportunityId,
          memberId,
        }),
      });
      const data = (await response.json()) as { ok?: boolean; message?: string };
      if (!response.ok || !data.ok) {
        setMessage(data.message ?? "Atama başarısız.");
        return;
      }
      const member = teamMembers.find((m) => m.id === memberId);
      setLocalItems((rows) =>
        rows.map((r) =>
          r.opportunityId === opportunityId
            ? {
                ...r,
                assignedToMemberId: memberId,
                assignedToLabel: member?.label ?? "Üye",
              }
            : r,
        ),
      );
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function unassign(opportunityId: string) {
    setBusyId(opportunityId);
    setMessage(null);
    try {
      const response = await fetch("/api/monetization/opportunities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "unassign",
          opportunityId,
        }),
      });
      const data = (await response.json()) as { ok?: boolean; message?: string };
      if (!response.ok || !data.ok) {
        setMessage(data.message ?? "Kaldırılamadı.");
        return;
      }
      setLocalItems((rows) =>
        rows.map((r) =>
          r.opportunityId === opportunityId
            ? {
                ...r,
                assignedToMemberId: null,
                assignedToLabel: null,
              }
            : r,
        ),
      );
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <section className="rounded-[22px] border border-teal-950/[0.08] bg-white p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="tp-display text-lg font-semibold text-teal-950">
              {companyName} fırsatları
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-teal-950/55">
              Keşfet, değerlendir, ekibe ata, teklif ver. Gerçek talep ve eşleşme
              kayıtlarıyla çalışır.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <Link
              href="/panel/firsatlar?view=browse"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-teal-900/10 bg-white px-3 font-semibold text-teal-900/70"
            >
              <Search className="h-3.5 w-3.5" />
              Kategorilere göre keşfet
            </Link>
            <Link
              href="/panel/takiplerim"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-teal-900/10 bg-white px-3 font-semibold text-teal-900/70"
            >
              <Radar className="h-3.5 w-3.5" />
              Takiplerim ({summary.trackedCategoryCount})
            </Link>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {[
            { label: "Yeni", value: summary.newCount },
            { label: "Atanmamış", value: summary.unassignedCount },
            { label: "Bana atanan", value: summary.assignedToMeCount },
            { label: "Ekipte", value: summary.assignedCount },
            { label: "Kaydedilen", value: summary.followingCount },
            { label: "Teklif", value: summary.offeredCount },
          ].map((m) => (
            <div
              key={m.label}
              className="rounded-2xl border border-teal-900/8 bg-white px-3 py-3"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wide text-teal-900/45">
                {m.label}
              </p>
              <p className="mt-1 text-2xl font-semibold text-teal-950">{m.value}</p>
            </div>
          ))}
        </div>

        {teamMembers.length > 0 ? (
          <div className="mt-4 rounded-2xl border border-teal-900/8 bg-white px-4 py-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-teal-900/60">
              <Users className="h-3.5 w-3.5" />
              Ekip yükü
            </p>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {teamMembers.slice(0, 8).map((m) => {
                const maxLoad = Math.max(1, ...teamMembers.map((t) => t.load));
                return (
                  <div key={m.id} className="flex items-center gap-2.5">
                    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#1e293b] text-[11px] font-bold text-white">
                      {initialsOf(m.label)}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-semibold text-[#0b2522]">{m.label}</p>
                      <div className="mt-1 h-1.5 rounded-full bg-[#e3ece9]">
                        <div className="h-1.5 rounded-full bg-[#0f766e]" style={{ width: `${(m.load / maxLoad) * 100}%` }} />
                      </div>
                    </div>
                    <span className="text-[13px] font-bold text-[#0b2522]">
                      {m.load}
                      <span className="sr-only"> fırsat</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}

        <div className="mt-4 rounded-2xl border border-dashed border-teal-900/12 bg-teal-50/30 px-4 py-3 text-sm text-teal-950/60">
          {/* Fırsat taraması kayıtlı arama ve alarmların kategori süzgecini kullanır. İkinci filter şeması yoktur. */}
          <p className="font-semibold text-teal-950">Fırsatlar nereden gelir?</p>
          <p className="mt-1 text-xs leading-5">
            Takiplerim’deki kayıtlı aramalarına ve uyarılarına uyan talepler buraya
            düşer. Ayrı bir ayar yoktur.
          </p>
          <div className="mt-2 flex flex-wrap gap-2 text-xs">
            <Link
              href="/panel/takiplerim"
              className="font-semibold text-teal-900 underline-offset-2 hover:underline"
            >
              Takiplerim
            </Link>
            <Link
              href="/panel/envanter"
              className="font-semibold text-teal-900 underline-offset-2 hover:underline"
            >
              Envanter
            </Link>
            <Link
              href="/panel/ekip"
              className="font-semibold text-teal-900 underline-offset-2 hover:underline"
            >
              Ekip
            </Link>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-teal-900/8 bg-white p-1">
        {FILTERS.map((f) => {
          const active = filter === f.id;
          return (
            <Link
              key={f.id}
              href={filterHref(f.id)}
              className={`inline-flex h-9 items-center rounded-xl px-3 text-xs font-semibold transition ${
                active
                  ? "bg-teal-900 text-white"
                  : "text-teal-900/65 hover:bg-teal-50"
              }`}
            >
              {f.label}
            </Link>
          );
        })}
        <div className="ml-auto flex items-center gap-1">
          <div className="flex rounded-xl bg-[#eef4f2] p-0.5" role="group" aria-label="Görünüm">
            {(["board", "list"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={layout === mode}
                onClick={() => setLayout(mode)}
                className={`inline-flex h-8 items-center rounded-[10px] px-3 text-xs font-semibold transition ${
                  layout === mode ? "bg-white text-[#0b2522] shadow-sm" : "text-teal-900/60"
                }`}
              >
                {mode === "board" ? "Pano" : "Liste"}
              </button>
            ))}
          </div>
          <Link
            href="/panel/firsatlar"
            className="inline-flex h-9 items-center gap-1 rounded-xl px-3 text-xs font-semibold text-teal-900/55"
          >
            <Flame className="h-3.5 w-3.5" />
            Pro keşif
          </Link>
        </div>
      </div>

      {message ? (
        <p className="text-xs font-medium text-teal-800">{message}</p>
      ) : null}

      {!canLeadDistribution ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
          Fırsatları ekibe atamak bu planda kapalı. Listeyi görebilirsin; atama
          için planını yükseltmen gerekir.
        </p>
      ) : null}

      {localItems.length > 0 && layout === "board" ? (
        <div className="grid items-start gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {BOARD_COLUMNS.map((column) => {
            const rows = localItems.filter((item) => boardColumnOf(item) === column.id);
            return (
              <section key={column.id} className="flex flex-col gap-2.5 rounded-[20px] bg-[#e3ece9] p-3" aria-label={column.title}>
                <div className="flex items-center justify-between px-1 pt-0.5">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-[#0b2522]">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: column.dot }} aria-hidden />
                    {column.title}
                  </h3>
                  <span className="text-[13px] font-bold text-[#4b635f]">{rows.length}</span>
                </div>
                {rows.length > 0 ? (
                  rows.map((item) => (
                    <BoardCard
                      key={item.opportunityId}
                      item={item}
                      teamMembers={teamMembers}
                      canAssign={canAssign && canLeadDistribution}
                      busy={busyId === item.opportunityId}
                      onAssign={assign}
                    />
                  ))
                ) : (
                  <p className="rounded-2xl border border-dashed border-teal-900/15 px-3 py-4 text-center text-xs text-[#4b635f]">
                    Bu sütunda fırsat yok.
                  </p>
                )}
              </section>
            );
          })}
        </div>
      ) : localItems.length > 0 ? (
        <div className="space-y-3">
          {localItems.map((item) => (
            <CorporateOpportunityCard
              key={item.opportunityId}
              item={item}
              teamMembers={teamMembers}
              canAssign={canAssign && canLeadDistribution}
              busyId={busyId}
              onAssign={assign}
              onUnassign={unassign}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-[28px] border border-dashed border-teal-900/12 bg-teal-50/30 p-8 text-center">
          <p className="text-base font-semibold text-teal-950">
            Henüz bu filtrede fırsat yok.
          </p>
          <p className="mx-auto mt-2 max-w-md text-sm text-teal-950/55">
            Kategori takibi kur, uyarı oluştur ya da envanter ekle; uyan talepler
            buraya düşer.
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link
              href="/panel/firsatlar?view=browse"
              className="inline-flex h-10 items-center rounded-xl bg-teal-900 px-4 text-xs font-semibold text-white"
            >
              <Bookmark className="mr-1.5 h-3.5 w-3.5" />
              Kategori takip et
            </Link>
            <Link
              href="/panel/takiplerim"
              className="inline-flex h-10 items-center rounded-xl border border-teal-900/12 bg-white px-4 text-xs font-semibold text-teal-900"
            >
              Takiplerim
            </Link>
            <Link
              href="/panel/envanter"
              className="inline-flex h-10 items-center rounded-xl border border-teal-900/12 bg-white px-4 text-xs font-semibold text-teal-900"
            >
              Envanter ekle
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
