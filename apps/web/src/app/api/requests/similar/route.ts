import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { findSimilarOpenRequest } from "@/lib/request/duplicate-request";
import { REVIEW_HOLD_STATUS } from "@/lib/request/review-hold";
import { AuthenticationError, requireUser } from "@/server/auth/require-user";
import {
  PUBLIC_REQUEST_OPEN_STATUSES,
  requestPublicationState,
} from "@/server/request/public-visibility";

/**
 * Kişinin kendi açık talepleri arasında aynı başlıklı olan var mı (kurucu,
 * 2026-12-02: tekrar talepte uyar, kararı ona bırak). Yalnız oturum sahibinin
 * talepleri okunur; başlık gövdede gelir, adres satırına yazılmaz. Hiçbir şey
 * yazmaz. Cevap gelmezse sayfa yayına devam eder.
 */
export async function POST(request: Request) {
  try {
    const user = await requireUser();
    const body = (await request.json().catch(() => null)) as { title?: unknown } | null;
    const title = typeof body?.title === "string" ? body.title.slice(0, 200) : "";
    if (!title.trim()) return NextResponse.json({ ok: true, similar: null });
    const rows = await prisma.request.findMany({
      where: {
        createdById: user.id,
        deletedAt: null,
        status: { in: [...PUBLIC_REQUEST_OPEN_STATUSES, REVIEW_HOLD_STATUS] },
      },
      select: { id: true, title: true, status: true, publishedAt: true, expiresAt: true },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    const open = rows.filter((row) => requestPublicationState(row).status !== "EXPIRED");
    const similar = findSimilarOpenRequest(title, open);
    return NextResponse.json({
      ok: true,
      similar: similar ? { id: similar.id, title: similar.title } : null,
    });
  } catch (error) {
    if (error instanceof AuthenticationError) {
      return NextResponse.json({ ok: false, similar: null }, { status: 401 });
    }
    console.error("Benzer açık talep kontrolü yapılamadı:", error);
    return NextResponse.json({ ok: false, similar: null }, { status: 500 });
  }
}
