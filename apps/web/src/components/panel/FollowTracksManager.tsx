"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowUpRight,
  Bell,
  BellOff,
  LoaderCircle,
  Lock,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";

import { useCompanyCanWrite } from "@/components/panel/CompanyWriteScope";
import { CategoryVisualThumb } from "@/components/visuals/CategoryVisualThumb";
import {
  followCriteriaChips,
  type FollowTrack,
} from "@/lib/monetization/follow-tracks";

export function FollowTracksManager({
  initialTracks,
  alertsEnabled = false,
  canCreateTrack = true,
}: {
  initialTracks: FollowTrack[];
  alertsEnabled?: boolean;
  canCreateTrack?: boolean;
}) {
  const canWrite = useCompanyCanWrite();
  const router = useRouter();
  const [tracks, setTracks] = useState(initialTracks);
  const [error, setError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const busy = saving || togglingId !== null;
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  async function renameTrack(track: FollowTrack) {
    const name = renameValue.trim();
    if (!canWrite || !name || busy) return;
    setSaving(true);
    setError(null);

    try {
      if (track.savedSearchId) {
        const response = await fetch("/api/monetization/saved-searches", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update",
            id: track.savedSearchId,
            name,
          }),
        });
        if (!response.ok) {
          const data = (await response.json()) as { message?: string };
          throw new Error(data.message ?? "Yeniden adlandırılamadı.");
        }
      }
      if (track.alertRuleId && alertsEnabled) {
        const response = await fetch("/api/monetization/alerts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update",
            id: track.alertRuleId,
            name,
          }),
        });
        if (!response.ok && track.savedSearchId) {
          setError("Arama adı kaydedildi ancak bildirim adı güncellenemedi. Tekrar deneyebilirsiniz.");
        } else if (!response.ok) {
          const data = (await response.json()) as { message?: string };
          throw new Error(data.message ?? "Yeniden adlandırılamadı.");
        }
      }
      setRenamingId(null);
      setTracks((current) =>
        current.map((row) => (row.id === track.id ? { ...row, name } : row)),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Yeniden adlandırılamadı.");
    } finally {
      setSaving(false);
      router.refresh();
    }
  }

  async function deleteTrack(track: FollowTrack) {
    const id = track.savedSearchId ?? track.alertRuleId;
    if (!canWrite || !id || busy) return;
    const question = track.savedSearchId
      ? `“${track.name}” araması ve aynı kriterlere bağlı bildirim kuralları silinsin mi?`
      : `“${track.name}” bildirim kuralı silinsin mi?`;
    if (!window.confirm(question)) return;
    setSaving(true);
    setError(null);
    try {
      const endpoint = track.savedSearchId
        ? "/api/monetization/saved-searches"
        : "/api/monetization/alerts";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id }),
      });
      if (!response.ok) throw new Error("Takip silinemedi. Lütfen tekrar deneyin.");
      setTracks((current) => current
        .filter((row) => row.id !== track.id)
        .map((row) => track.savedSearchId && row.criteriaFingerprint === track.criteriaFingerprint
          ? { ...row, alertRuleId: null, notificationsOn: false }
          : row),
      );
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Silinemedi.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleNotifications(track: FollowTrack, nextOn: boolean) {
    if (!canWrite || !alertsEnabled || busy) return;
    setTogglingId(track.id);
    setError(null);
    setTracks((current) =>
      current.map((row) =>
        row.criteriaFingerprint === track.criteriaFingerprint ? { ...row, notificationsOn: nextOn } : row,
      ),
    );

    try {
      if (track.savedSearchId) {
        const response = await fetch("/api/monetization/alerts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "setFromSavedSearch",
            savedSearchId: track.savedSearchId,
            isActive: nextOn,
          }),
        });
        const data = (await response.json()) as {
          ok?: boolean;
          rule?: { id: string };
          message?: string;
        };
        if (!response.ok) throw new Error(data.message ?? "Bildirim güncellenemedi.");
        setTracks((current) =>
          current.map((row) =>
            row.criteriaFingerprint === track.criteriaFingerprint
              ? {
                  ...row,
                  notificationsOn: nextOn,
                  alertRuleId: data.rule?.id ?? row.alertRuleId,
                }
              : row,
          ),
        );
        return;
      }

      if (track.alertRuleId) {
        const response = await fetch("/api/monetization/alerts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "update",
            id: track.alertRuleId,
            isActive: nextOn,
          }),
        });
        if (!response.ok) throw new Error("Bildirim güncellenemedi.");
      }
    } catch (e) {
      setTracks((current) =>
        current.map((row) =>
          row.criteriaFingerprint === track.criteriaFingerprint ? { ...row, notificationsOn: !nextOn } : row,
        ),
      );
      setError(e instanceof Error ? e.message : "Bildirim güncellenemedi.");
    } finally {
      setTogglingId(null);
      router.refresh();
    }
  }

  return (
    <section>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[1.05rem] font-semibold tracking-tight text-[#0f1f1d]">
            Kayıtlı kriterler
          </h2>
          <p className="mt-1 max-w-xl text-sm leading-6 text-teal-950/50">
            Aramayı açarak güncel sonuçlara bakın. Bildirimleri kapattığınızda
            kayıtlı aramanız korunur.
          </p>
        </div>
        {canCreateTrack && canWrite ? (
          <Link
            href="/panel/talepler?from=takiplerim"
            className="talepo-follow-cta"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={2.25} />
            Yeni takip
          </Link>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="mt-4 rounded-xl border border-rose-200/80 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </p>
      ) : null}

      {tracks.length === 0 ? (
        <div className="talepo-follow-empty mt-5 text-sm text-teal-950/55">
          <p className="font-semibold text-[#0f1f1d]">
            Henüz bir takibiniz yok.
          </p>
          <p className="mt-1.5 leading-6">
            {canWrite && canCreateTrack
              ? "Talepler’de filtrelerinizi seçin ve aramayı takibe ekleyin."
              : "Kayıtlı aramalar ve bildirim kuralları burada görünür."}
          </p>
          <Link
            href="/panel/talepler?from=takiplerim"
            className="mt-3 inline-flex font-semibold text-teal-800 underline"
          >
            Talepler
          </Link>
        </div>
      ) : (
        <ul className="talepo-follow-list mt-5">
          {tracks.map((track) => {
            const { chips } = followCriteriaChips(track.filters);
            return (
              <li key={track.id} className="talepo-follow-card">
                <div className="talepo-follow-card-main">
                  <CategoryVisualThumb
                    categorySlug={track.categorySlug}
                    categoryName={track.categoryLabel}
                    size="badge"
                    className="talepo-follow-category-tile"
                  />
                  <div className="min-w-0 flex-1">
                    {renamingId === track.id ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void renameTrack(track);
                        }}
                        className="flex flex-wrap gap-2"
                      >
                        <input
                          aria-label="Takip adı"
                          required
                          disabled={busy}
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          className="h-9 min-w-0 flex-1 rounded-lg border border-teal-900/10 bg-white px-3 text-sm"
                          autoFocus
                        />
                        <button type="submit" disabled={busy || !renameValue.trim()} className="talepo-follow-cta">
                          Kaydet
                        </button>
                        <button type="button" disabled={busy} onClick={() => setRenamingId(null)} className="px-2 text-sm font-semibold text-teal-800">
                          Vazgeç
                        </button>
                      </form>
                    ) : (
                      <>
                        <p className="talepo-follow-card-title">{track.name}</p>
                        <p className="mt-1 text-xs text-teal-950/65">
                          {track.savedSearchId ? "Kayıtlı arama" : "Bildirim kuralı"}
                        </p>
                        {track.categoryLabel ? (
                          <p className="talepo-follow-card-category">
                            {track.categoryLabel}
                          </p>
                        ) : null}
                        {chips.length > 0 ? (
                          <div className="talepo-follow-criteria">
                            {chips.map((chip) => (
                              <span key={chip} className="talepo-follow-criterion">
                                {chip}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="talepo-follow-card-summary">
                            {track.summary}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <div className="talepo-follow-card-actions">
                  {!canWrite ? (
                    <span className="text-xs text-teal-950/70">
                      {track.notificationsOn ? "Bildirimler açık" : "Bildirimler kapalı"}
                    </span>
                  ) : alertsEnabled ? (
                    <button
                      type="button"
                      onClick={() =>
                        void toggleNotifications(track, !track.notificationsOn)
                      }
                      disabled={busy}
                      aria-pressed={track.notificationsOn}
                      className={`talepo-follow-notify${
                        track.notificationsOn ? " talepo-follow-notify--on" : ""
                      }`}
                    >
                      {togglingId === track.id ? (
                        <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                      ) : track.notificationsOn ? (
                        <Bell className="h-3.5 w-3.5" />
                      ) : (
                        <BellOff className="h-3.5 w-3.5" />
                      )}
                      {track.notificationsOn
                        ? "Bildirimler açık"
                        : "Bildirimler kapalı"}
                    </button>
                  ) : (
                    <Link href="/panel/plan" className="talepo-follow-notify">
                      <Lock className="h-3.5 w-3.5" />
                      Bildirimler
                    </Link>
                  )}

                  <Link href={`${track.runUrl}${track.runUrl.includes("?") ? "&" : "?"}from=takiplerim`} className="talepo-follow-open">
                    Aramayı aç
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>

                  {canWrite && !renamingId ? (
                    <div className="talepo-follow-tools">
                      <button
                        type="button"
                        onClick={() => {
                          setRenamingId(track.id);
                          setRenameValue(track.name);
                        }}
                        className="talepo-follow-icon-btn"
                        disabled={busy}
                        aria-label={`Yeniden adlandır · ${track.name}`}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteTrack(track)}
                        className="talepo-follow-icon-btn talepo-follow-icon-btn--danger"
                        disabled={busy}
                        aria-label={`Sil · ${track.name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
