"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, RotateCcw, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { getCategoryById } from "@/lib/request-category-engine";

type Row = {
  id: string;
  phrase: string;
  categoryId: string;
  status: "PENDING" | "ACTIVE" | "REJECTED";
  confirmations: number;
  examples: string[];
  source: string;
};

const STATUS_TEXT = { PENDING: "Onay bekliyor", ACTIVE: "Öğrenildi", REJECTED: "Reddedildi" } as const;

/**
 * ÖĞRENME LİSTESİ EKRANI (kurucu, 2026-12-03). Bekleyenler üstte: ürün adı,
 * yapay zekânın kategorisi, kaç talepte seçildiği ve örnek cümleler. "Onayla"
 * kalıbı kural motoruna yükler; "Reddet" hiçbir şeyi değiştirmez; karar her
 * zaman geri alınabilir.
 */
export function AdminLearnedRoutes() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/learned-routes", { cache: "no-store" });
    const value = (await response.json().catch(() => ({}))) as { ok?: boolean; routes?: Row[]; message?: string };
    if (!response.ok || !value.ok) throw new Error(value.message ?? "Liste alınamadı.");
    return value.routes ?? [];
  }, []);

  useEffect(() => {
    let alive = true;
    load()
      .then((list) => {
        if (alive) setRows(list);
      })
      .catch((reason: unknown) => {
        if (alive) setError(reason instanceof Error ? reason.message : "Liste alınamadı.");
      });
    return () => {
      alive = false;
    };
  }, [load]);

  async function decide(id: string, action: "approve" | "reject" | "undo") {
    setBusyId(id);
    setError(null);
    try {
      const response = await fetch("/api/admin/learned-routes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const value = (await response.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (!response.ok || !value.ok) throw new Error(value.message ?? "İşlem yapılamadı.");
      setRows(await load());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "İşlem yapılamadı.");
    } finally {
      setBusyId(null);
    }
  }

  const pending = rows?.filter((row) => row.status === "PENDING") ?? [];
  const decided = rows?.filter((row) => row.status !== "PENDING") ?? [];

  return (
    <div data-testid="admin-learned-routes">
      <Link href="/admin" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" />
        Admin panele dön
      </Link>
      <h1 className="mt-5 text-3xl font-semibold">Yapay zekâdan öğrenilenler</h1>
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
        Kişiler talep sayfasında yapay zekânın önerdiği kategoriyi seçtikçe ürün adları burada birikir. Onayladığınız ad kural
        motorunun hafızasına girer: o ad geçen yeni talepler yapay zekâya sorulmadan bu kategoriye gider. Reddedilen ad hiçbir şeyi
        değiştirmez. Her karar geri alınabilir.
      </p>
      {error ? <p className="mt-4 text-sm font-medium text-red-600">{error}</p> : null}
      {rows === null && !error ? <p className="mt-6 text-sm text-muted-foreground">Yükleniyor…</p> : null}

      {rows !== null ? (
        <>
          <h2 className="mt-8 text-lg font-semibold">Onay bekleyenler ({pending.length})</h2>
          {pending.length === 0 ? <p className="mt-2 text-sm text-muted-foreground">Bekleyen kalıp yok.</p> : null}
          <ul className="mt-3 space-y-3">
            {pending.map((row) => (
              <LearnedRow key={row.id} row={row} busy={busyId === row.id} onDecide={decide} />
            ))}
          </ul>
          <h2 className="mt-8 text-lg font-semibold">Karar verilenler ({decided.length})</h2>
          <ul className="mt-3 space-y-3">
            {decided.map((row) => (
              <LearnedRow key={row.id} row={row} busy={busyId === row.id} onDecide={decide} />
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

function LearnedRow({
  row,
  busy,
  onDecide,
}: {
  row: Row;
  busy: boolean;
  onDecide: (id: string, action: "approve" | "reject" | "undo") => void;
}) {
  const category = getCategoryById(row.categoryId);
  return (
    <li data-testid="learned-route-row" className="rounded-2xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-semibold">{row.phrase}</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {category?.label ?? row.categoryId} · {row.confirmations} talepte seçildi · {STATUS_TEXT[row.status]}
            {row.source === "measurement" ? " · ölçümden" : ""}
          </p>
        </div>
        <div className="flex gap-2">
          {row.status === "PENDING" ? (
            <>
              <Button size="sm" disabled={busy} onClick={() => onDecide(row.id, "approve")}>
                <Check className="h-3.5 w-3.5" />
                Onayla
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => onDecide(row.id, "reject")}>
                <X className="h-3.5 w-3.5" />
                Reddet
              </Button>
            </>
          ) : (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => onDecide(row.id, "undo")}>
              <RotateCcw className="h-3.5 w-3.5" />
              Geri al
            </Button>
          )}
        </div>
      </div>
      {row.examples.length ? (
        <ul className="mt-2 space-y-1 text-sm text-muted-foreground">
          {row.examples.map((example) => (
            <li key={example}>“{example}”</li>
          ))}
        </ul>
      ) : null}
    </li>
  );
}
