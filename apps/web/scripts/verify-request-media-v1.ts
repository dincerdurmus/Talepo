/**
 * TALEP GÖRSELİ — DOĞRULAYICI (kurucu, 2026-12-13).
 *
 * "İnsanlar taleplerinde örnek görsel yüklemek isterlerse yüklesinler.
 * İsterlerse onu talep fotosu da yapabilsinler."
 *
 * Kurallar request-media-core içindedir ve burada sahte depo, sahte veritabanı
 * ve sahte denetimle sınanır. Gerçek veritabanı ve ücretli model çağrısı yoktur.
 *
 * NEYİ ÖLÇER:
 *  G1  sahibi geçerli görseli ekler; satır ve dosya oluşur.
 *  G2  başkası ekleyemez; olmayan talep aynı cevabı alır.
 *  G3  kısıtlı hesap ekleyemez.
 *  G4  talep kapandıktan sonra görsel değişmez.
 *  G5  ikinci görsel reddedilir.
 *  G6  büyük, bozuk, SVG ve türü tutmayan dosya reddedilir.
 *  G7  denetim reddi ve denetim arızası görseli saklamaz (fail-closed).
 *  G8  sunucunun kabul ettiği en büyük görsel denetimin sınırına sığar.
 *  G9  talep fotosu: en fazla bir kapak, talebin kapak adresi onu gösterir.
 *  G10 silme satırı ve dosyayı kaldırır; kapak silinince talep kapaksız kalır.
 *  G11 okuma: sahibi, yönetici, açık talep, kilitli detay ayrımı.
 *  G12 kayıt yazılamazsa dosya geride kalmaz.
 *  G13 gerçek bağlama detay sayfasıyla aynı süzgeci ve gerçek denetimi kullanır.
 *  G14 şema ve migration aynı tabloyu anlatır.
 *  G15 kopyalanan talep kaynak talebin yüklenmiş kapağını taşımaz.
 *  G16 iletişim bilgisi taşıyan görsel saklanmaz.
 *  G17 gerçek denetim fonksiyonu iletişim bilgisini sorar ve cevapsızsa kapalı kalır.
 *  G18 gerçek bağlama iletişim denetimini açar ve maliyeti ayrı adla kaydeder.
 *  G19 tarayıcının sıkıştırma sınırı sunucunun sınırına sığar.
 *  G20 arayüz görseli yayından sonra yükler; sayfalar tablo yokken de açılır.
 *  G21 görsel veritabanında saklanır; liste sorgusu baytı okumaz.
 *
 * NEYİ ÖLÇMEZ: gerçek veritabanı sorgusunu, gerçek denetim modelinin kararını
 * ve arayüzü. Onlar canlı ortamda ayrıca görülür.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import {
  MESSAGE_IMAGE_DATA_URL_MAX_CHARS,
  parseImageDataUrl,
} from "../src/lib/media/image-validation";
import { DomainError } from "../src/lib/observability/errors";
import {
  REQUEST_MEDIA_MAX_BYTES,
  REQUEST_MEDIA_MAX_COUNT,
  isRequestMediaCoverUrl,
  requestMediaSrc,
} from "../src/lib/request/request-media";
import { REQUEST_MEDIA_COMPRESSED_DATA_URL_MAX_CHARS } from "../src/lib/request/request-media-client";
import { buildOfferMediaStorageKey } from "../src/server/offer/offer-media-store";
import {
  createRequestMediaService,
  type RequestMediaDeps,
  type RequestMediaModeration,
  type RequestMediaRequestRow,
  type RequestMediaStoredRow,
} from "../src/server/request/request-media-core";

let total = 0;
const failures: string[] = [];
function check(name: string, ok: boolean, detail = ""): void {
  total += 1;
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
  console.log(`${ok ? "ok  " : "FAIL"} — ${name}${!ok && detail ? `: ${detail}` : ""}`);
}

const OWNER = "user_owner_0001";
const STRANGER = "user_stranger_01";
const LOCKED_SUPPLIER = "user_locked_0001";
const ADMIN = "user_admin_00001";
const RESTRICTED = "user_restricted1";
const REQ = "req_aaaaaaaaaaaa";
const OTHER_REQ = "req_bbbbbbbbbbbb";

/** Geçerli sihirli baytları taşıyan, istenen uzunlukta PNG gövdesi. */
function png(bytes = 256): Buffer {
  const buffer = Buffer.alloc(bytes, 0x20);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer);
  return buffer;
}

/** Boyut başlığı da geçerli olan 64x64 PNG gövdesi (denetim boyutu okur). */
function realPng(): Buffer {
  const buffer = png(256);
  Buffer.from([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x40, 0x00, 0x00, 0x00, 0x40, 0x08, 0x02, 0x00, 0x00, 0x00]).copy(buffer, 8);
  return buffer;
}

type World = {
  requests: Map<string, RequestMediaRequestRow>;
  media: RequestMediaStoredRow[];
  files: Map<string, Buffer>;
  moderation: RequestMediaModeration;
  moderationCalls: number;
  failCreate: boolean;
  log: string[];
  seq: number;
};

function world(status = "PUBLISHED", listed = true): World {
  const base = (id: string, createdById: string): RequestMediaRequestRow => ({
    id, createdById, status, title: "Gri koltuk takımı", categoryName: "Mobilya", city: "İstanbul",
    coverImageUrl: null, visibleToSuppliersAt: null, listed,
  });
  return {
    requests: new Map([[REQ, base(REQ, OWNER)], [OTHER_REQ, base(OTHER_REQ, STRANGER)]]),
    media: [], files: new Map(), moderation: { ok: true }, moderationCalls: 0, failCreate: false, log: [], seq: 0,
  };
}

// Previously published requests can still have several attachments.
function legacyPhoto(w: World) {
  const first = w.media[0]!;
  const row = { ...first, id: "legacy", storageKey: first.storageKey + "-legacy" };
  w.media.push(row);
  w.files.set(row.storageKey, w.files.get(first.storageKey)!);
  return row;
}

function service(w: World) {
  const deps: RequestMediaDeps = {
    loadRequest: async (id) => w.requests.get(id) ?? null,
    assertUserCanAct: async (userId) => { if (userId === RESTRICTED) throw new Error("kısıtlı hesap"); },
    isAdmin: async (userId) => userId === ADMIN,
    canAccessDetails: async (userId) => userId !== LOCKED_SUPPLIER,
    listMedia: async (requestId) => w.media.filter((row) => row.requestId === requestId).sort((a, b) => a.sortOrder - b.sortOrder),
    findMedia: async (requestId, mediaId) => w.media.find((row) => row.requestId === requestId && row.id === mediaId) ?? null,
    createMedia: async (row) => {
      if (w.failCreate) throw new Error("veritabanı yazamadı");
      w.media.push({ id: row.id, requestId: row.requestId, storageKey: row.storageKey, mimeType: row.mimeType, byteLength: row.byteLength, sortOrder: row.sortOrder, isCover: row.isCover });
    },
    deleteMedia: async (mediaId) => { w.media = w.media.filter((row) => row.id !== mediaId); },
    writeCover: async (requestId, mediaId, coverImageUrl) => {
      for (const row of w.media) if (row.requestId === requestId) row.isCover = row.id === mediaId;
      const request = w.requests.get(requestId);
      if (request) request.coverImageUrl = coverImageUrl;
    },
    buildStorageKey: buildOfferMediaStorageKey,
    writeFile: async (key, bytes) => { w.log.push("write"); w.files.set(key, bytes); return key; },
    readFile: async (key) => { const bytes = w.files.get(key); if (!bytes) throw new Error("dosya yok"); return bytes; },
    deleteFile: async (key) => { w.files.delete(key); },
    moderate: async () => { w.log.push("moderate"); w.moderationCalls += 1; return w.moderation; },
    newMediaId: () => `rm_${String(++w.seq).padStart(24, "0")}`,
  };
  return createRequestMediaService(deps);
}

async function rejected(run: () => Promise<unknown>): Promise<{ code: string; status: number; message: string } | null> {
  try {
    await run();
    return null;
  } catch (error) {
    if (error instanceof DomainError) return { code: error.code, status: error.status, message: error.userMessage };
    return { code: "OTHER", status: 0, message: error instanceof Error ? error.message : String(error) };
  }
}

async function main(): Promise<void> {
  {
    const w = world();
    const view = await service(w).attach(OWNER, REQ, { bytes: png(), claimedMime: "image/png", originalName: "../../ornek koltuk.png" });
    check("G1 sahibi geçerli görseli ekler; satır, dosya ve adres oluşur",
      w.media.length === 1 && w.files.size === 1 && view.src === requestMediaSrc(REQ, view.id) && view.isCover === false && view.mimeType === "image/png",
      JSON.stringify({ rows: w.media.length, files: w.files.size, view }));
  }

  {
    const w = world();
    const other = await rejected(() => service(w).attach(STRANGER, REQ, { bytes: png() }));
    const missing = await rejected(() => service(w).attach(STRANGER, "req_yok_00000000", { bytes: png() }));
    check("G2 başkası ekleyemez; olmayan talep aynı cevabı alır, hiçbir şey saklanmaz",
      other?.code === "FORBIDDEN" && missing?.code === "FORBIDDEN" && other.message === missing.message && w.media.length === 0 && w.files.size === 0 && w.moderationCalls === 0,
      JSON.stringify({ other, missing }));
  }

  {
    const w = world();
    w.requests.get(REQ)!.createdById = RESTRICTED;
    const result = await rejected(() => service(w).attach(RESTRICTED, REQ, { bytes: png() }));
    check("G3 kısıtlı hesap ekleyemez", result !== null && w.media.length === 0 && w.moderationCalls === 0, JSON.stringify(result));
  }

  {
    const closed: string[] = [];
    for (const status of ["OFFER_SELECTED", "IN_PROGRESS", "COMPLETED", "CANCELLED", "EXPIRED"]) {
      const w = world(status);
      if ((await rejected(() => service(w).attach(OWNER, REQ, { bytes: png() })))?.code !== "VALIDATION_FAILED" || w.media.length) closed.push(status);
    }
    const open: string[] = [];
    for (const status of ["DRAFT", "PENDING_REVIEW", "PUBLISHED", "RECEIVING_OFFERS"]) {
      const w = world(status);
      if (await rejected(() => service(w).attach(OWNER, REQ, { bytes: png() }))) open.push(status);
    }
    check("G4 kapanan talepte görsel değişmez, açık talepte eklenir", closed.length === 0 && open.length === 0, `kapalı:${closed.join(",")} açık:${open.join(",")}`);
  }

  {
    const w = world();
    const s = service(w);
    for (let i = 0; i < REQUEST_MEDIA_MAX_COUNT; i++) await s.attach(OWNER, REQ, { bytes: png() });
    const secondAttempt = await rejected(() => s.attach(OWNER, REQ, { bytes: png() }));
    check("G5 ikinci görsel reddedilir", REQUEST_MEDIA_MAX_COUNT === 1 && w.media.length === 1 && secondAttempt?.code === "VALIDATION_FAILED" && w.files.size === 1, JSON.stringify(secondAttempt));
  }

  {
    const w = world();
    const s = service(w);
    const big = await rejected(() => s.attach(OWNER, REQ, { bytes: png(REQUEST_MEDIA_MAX_BYTES + 1) }));
    const tiny = await rejected(() => s.attach(OWNER, REQ, { bytes: png(16) }));
    const svg = await rejected(() => s.attach(OWNER, REQ, { bytes: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`.padEnd(200, " ")) }));
    const gif = await rejected(() => s.attach(OWNER, REQ, { bytes: Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(200, 1)]) }));
    const mismatch = await rejected(() => s.attach(OWNER, REQ, { bytes: png(), claimedMime: "image/jpeg" }));
    const named = await rejected(() => s.attach(OWNER, REQ, { bytes: png(), originalName: "fatura.pdf" }));
    const all = [big, tiny, svg, gif, mismatch, named];
    check("G6 büyük, bozuk, SVG, GIF, türü tutmayan ve belge adlı dosya reddedilir",
      all.every((item) => item?.code === "VALIDATION_FAILED") && w.media.length === 0 && w.files.size === 0 && w.moderationCalls === 0 && !/2\.5 MB/.test(big?.message ?? ""),
      JSON.stringify(all.map((item) => item?.message ?? "KABUL EDİLDİ")));
  }

  {
    const w = world();
    w.moderation = { ok: false, reason: "obscene", message: "Görsel uygun bulunmadı." };
    const obscene = await rejected(() => service(w).attach(OWNER, REQ, { bytes: png() }));
    w.moderation = { ok: false, reason: "unavailable", message: "Görsel şu anda kontrol edilemedi." };
    const down = await rejected(() => service(w).attach(OWNER, REQ, { bytes: png() }));
    const w2 = world();
    await service(w2).attach(OWNER, REQ, { bytes: png() });
    check("G7 denetim reddi ve denetim arızası görseli saklamaz; denetim yazmadan önce koşar",
      obscene?.code === "VALIDATION_FAILED" && down?.code === "PROVIDER_UNAVAILABLE" && down.status >= 500 &&
        w.media.length === 0 && w.files.size === 0 && w.moderationCalls === 2 && w2.log.join(">") === "moderate>write",
      JSON.stringify({ obscene, down, order: w2.log }));
  }

  {
    const largest = png(REQUEST_MEDIA_MAX_BYTES);
    const dataUrl = `data:image/png;base64,${largest.toString("base64")}`;
    let parsedOk = false;
    try { parsedOk = parseImageDataUrl(dataUrl).byteLength === REQUEST_MEDIA_MAX_BYTES; } catch { parsedOk = false; }
    check("G8 kabul edilen en büyük görsel denetimin adres sınırına sığar",
      dataUrl.length <= MESSAGE_IMAGE_DATA_URL_MAX_CHARS && parsedOk, `adres ${dataUrl.length} / sınır ${MESSAGE_IMAGE_DATA_URL_MAX_CHARS}`);
  }

  {
    const w = world();
    const s = service(w);
    const a = await s.attach(OWNER, REQ, { bytes: png() });
    const b = legacyPhoto(w);
    const first = await s.setCover(OWNER, REQ, a.id);
    const afterFirst = w.media.filter((row) => row.isCover).map((row) => row.id).join(",");
    const second = await s.setCover(OWNER, REQ, b.id);
    const afterSecond = w.media.filter((row) => row.isCover).map((row) => row.id).join(",");
    const foreign = await rejected(() => s.setCover(STRANGER, REQ, a.id));
    const wrongRequest = await rejected(() => s.setCover(STRANGER, OTHER_REQ, a.id));
    const cleared = await s.setCover(OWNER, REQ, null);
    check("G9 talep fotosu: en fazla bir kapak, talebin kapak adresi onu gösterir, başkası değiştiremez",
      afterFirst === a.id && first.coverImageUrl === a.src && afterSecond === b.id && second.coverImageUrl === requestMediaSrc(REQ, b.id) &&
        isRequestMediaCoverUrl(REQ, second.coverImageUrl) && foreign?.code === "FORBIDDEN" && wrongRequest?.code === "REQUEST_NOT_FOUND" &&
        cleared.coverImageUrl === null && w.requests.get(REQ)!.coverImageUrl === null && w.media.every((row) => !row.isCover),
      JSON.stringify({ afterFirst, afterSecond, foreign, wrongRequest, cover: w.requests.get(REQ)!.coverImageUrl }));
  }

  {
    const w = world();
    const s = service(w);
    const a = await s.attach(OWNER, REQ, { bytes: png() });
    const b = legacyPhoto(w);
    await s.setCover(OWNER, REQ, a.id);
    const byStranger = await rejected(() => s.remove(STRANGER, REQ, a.id));
    await s.remove(OWNER, REQ, a.id);
    const listed = await s.list(OWNER, REQ);
    check("G10 silme satırı ve dosyayı kaldırır; kapak silinince talep kapaksız kalır",
      byStranger?.code === "FORBIDDEN" && w.media.length === 1 && w.files.size === 1 && w.requests.get(REQ)!.coverImageUrl === null &&
        listed.length === 1 && listed[0]!.id === b.id,
      JSON.stringify({ byStranger, rows: w.media.length, files: w.files.size, cover: w.requests.get(REQ)!.coverImageUrl }));
  }

  {
    const w = world();
    const s = service(w);
    const cover = await s.attach(OWNER, REQ, { bytes: png() });
    const example = legacyPhoto(w);
    await s.setCover(OWNER, REQ, cover.id);
    const ok = async (run: () => Promise<unknown>) => (await rejected(run)) === null;
    const denied = async (run: () => Promise<unknown>) => (await rejected(run))?.code === "FORBIDDEN";

    const openCover = await ok(() => s.read(STRANGER, REQ, cover.id));
    const openExample = await ok(() => s.read(STRANGER, REQ, example.id));
    const lockedCover = await ok(() => s.read(LOCKED_SUPPLIER, REQ, cover.id));
    const lockedExample = await denied(() => s.read(LOCKED_SUPPLIER, REQ, example.id));
    const missingForStranger = await denied(() => s.read(STRANGER, REQ, "rm_yok"));
    const strangerList = await denied(() => s.list(STRANGER, REQ));

    w.requests.get(REQ)!.listed = false;
    const hiddenCover = await denied(() => s.read(STRANGER, REQ, cover.id));
    const hiddenExample = await denied(() => s.read(STRANGER, REQ, example.id));
    const ownerHidden = await ok(() => s.read(OWNER, REQ, example.id));
    const adminHidden = await ok(() => s.read(ADMIN, REQ, example.id));
    const ownerMissing = (await rejected(() => s.read(OWNER, REQ, "rm_yok")))?.code === "REQUEST_NOT_FOUND";
    const noRequest = await denied(() => s.read(STRANGER, "req_yok_00000000", cover.id));

    const flags = { openCover, openExample, lockedCover, lockedExample, missingForStranger, strangerList, hiddenCover, hiddenExample, ownerHidden, adminHidden, ownerMissing, noRequest };
    check("G11 okuma: açık talepte kapak herkese, örnek görsel yalnız detayı görebilene; kapalı talepte yalnız sahibi ve yönetici",
      Object.values(flags).every(Boolean), JSON.stringify(flags));
  }

  {
    const w = world();
    w.failCreate = true;
    const result = await rejected(() => service(w).attach(OWNER, REQ, { bytes: png() }));
    check("G12 kayıt yazılamazsa dosya geride kalmaz", result !== null && w.files.size === 0 && w.media.length === 0, JSON.stringify(result));
  }

  const read = (file: string) => readFileSync(path.join(process.cwd(), file), "utf8");
  const wiring = read("src/server/request/request-media-service.ts");
  const upload = read("src/app/api/requests/[id]/media/route.ts");
  const single = read("src/app/api/requests/[id]/media/[mediaId]/route.ts");
  const detail = read("src/app/panel/talepler/[id]/page.tsx");
  const sharedFilter = ["isModerationHidden: false", "categoryPausedAt: null", "category: { isActive: true }", "publicRequestExpiryFilter()", '"PUBLISHED", "RECEIVING_OFFERS", "OFFER_SELECTED", "IN_PROGRESS"'];
  check("G13 gerçek bağlama detay sayfasıyla aynı süzgeci, gerçek denetimi ve üyelik kilidini kullanır; rotalar oturum ister",
    sharedFilter.every((piece) => wiring.includes(piece) && detail.replace(/\s+/g, " ").includes(piece.replace(/\s+/g, " "))) &&
      wiring.includes("moderateMessageImage(") && wiring.includes("canAccessRequest(") && wiring.includes("assertUserCanAct") && wiring.includes("deletedAt: null") &&
      [upload, single].every((source) => (source.match(/await requireUser\(\)/g) ?? []).length === (source.match(/export async function (GET|POST|PATCH|DELETE)/g) ?? []).length) &&
      (upload.match(/assertRateLimit\(/g) ?? []).length >= 4 && single.includes('"Cache-Control": "private, no-store"') && single.includes('"X-Content-Type-Options": "nosniff"'));

  const schema = read("prisma/schema.prisma");
  const migration = read("prisma/migrations/20261213090000_request_media/migration.sql");
  const model = schema.slice(schema.indexOf("model RequestMedia {"), schema.indexOf("}", schema.indexOf("model RequestMedia {")));
  const columns = ["id", "requestId", "storageKey", "mimeType", "byteLength", "sortOrder", "originalName", "isCover", "createdAt"];
  check("G14 şema ve migration aynı tabloyu anlatır; talep silinince görseller de silinir",
    model.length > 0 && columns.every((column) => new RegExp(`\\n\\s+${column}\\s`).test(model) && migration.includes(`"${column}"`)) &&
      model.includes("onDelete: Cascade") && migration.includes("ON DELETE CASCADE") && /media\s+RequestMedia\[\]/.test(schema) &&
      !/DROP TABLE|ALTER TABLE "Request"\s/i.test(migration));

  {
    const w = world();
    w.moderation = { ok: false, reason: "contact", message: "Görselde iletişim bilgisi görünüyor." };
    const contact = await rejected(() => service(w).attach(OWNER, REQ, { bytes: png() }));
    check("G16 iletişim bilgisi taşıyan görsel saklanmaz",
      contact?.code === "VALIDATION_FAILED" && w.media.length === 0 && w.files.size === 0, JSON.stringify(contact));
  }

  {
    /* Gerçek denetim fonksiyonu, sahte sağlayıcı cevabıyla. Model çağrısı yoktur. */
    const realFetch = globalThis.fetch;
    const realKey = process.env.OPENAI_API_KEY;
    process.env.OPENAI_API_KEY = "test-key-not-real";
    let verdict: Record<string, unknown> = {};
    let lastSystemPrompt = "";
    let lastDetail = "";
    globalThis.fetch = (async (input: unknown, init?: { body?: unknown }) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body ?? "{}")) as { messages?: Array<{ role: string; content: unknown }> };
      if (url.endsWith("/moderations")) {
        return new Response(JSON.stringify({ results: [{ flagged: false, categories: {} }] }), { status: 200 });
      }
      lastSystemPrompt = String(body.messages?.find((message) => message.role === "system")?.content ?? "");
      lastDetail = JSON.stringify(body.messages?.find((message) => message.role === "user")?.content ?? "");
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(verdict) } }] }), { status: 200 });
    }) as typeof fetch;
    try {
      const { moderateMessageImage } = await import("../src/server/message/moderate-message-image");
      const image = `data:image/png;base64,${realPng().toString("base64")}`;
      const ctx = { requestTitle: "Gri koltuk takımı", screenContactInfo: true, usageFeature: "request_image_check" };

      verdict = { safe: true, relevant: true, reason: "ok", detail: "", contact: true };
      const withContact = await moderateMessageImage(image, ctx);
      const promptAsks = lastSystemPrompt.includes("contact") && lastSystemPrompt.includes("telefon") && lastDetail.includes('"detail":"auto"');

      verdict = { safe: true, relevant: true, reason: "ok", detail: "", contact: false };
      const clean = await moderateMessageImage(image, ctx);

      verdict = { safe: true, relevant: true, reason: "ok", detail: "" };
      const unanswered = await moderateMessageImage(image, ctx);

      /* Mesaj görseli bayrağı vermez: soru sorulmaz, cevabı da beklenmez. */
      const message = await moderateMessageImage(image, { requestTitle: "Gri koltuk takımı" });
      const messagePromptClean = !lastSystemPrompt.includes("contact") && lastDetail.includes('"detail":"low"');

      const flags = {
        contactRejected: !withContact.ok && withContact.reason === "contact",
        promptAsks,
        cleanAccepted: clean.ok,
        unansweredFailsClosed: !unanswered.ok && unanswered.reason === "unavailable",
        messageUnchanged: message.ok && messagePromptClean,
      };
      check("G17 denetim talep görselinde iletişim bilgisini sorar; varsa reddeder, cevapsızsa kapalı kalır; mesaj görseli değişmez",
        Object.values(flags).every(Boolean), JSON.stringify(flags));
    } finally {
      globalThis.fetch = realFetch;
      if (realKey === undefined) delete process.env.OPENAI_API_KEY;
      else process.env.OPENAI_API_KEY = realKey;
    }
  }

  const sendImage = read("src/server/message/send-image-message.ts");
  check("G18 gerçek bağlama iletişim denetimini açar, maliyeti ayrı adla kaydeder; mesaj yolu bayrağı vermez",
    wiring.includes("screenContactInfo: true") && wiring.includes('usageFeature: "request_image_check"') &&
      upload.includes('import "@/server/ai/usage-log"') && !sendImage.includes("screenContactInfo"));

  check("G19 tarayıcının sıkıştırma sınırı sunucunun ve denetimin sınırına sığar",
    (REQUEST_MEDIA_COMPRESSED_DATA_URL_MAX_CHARS * 3) / 4 <= REQUEST_MEDIA_MAX_BYTES &&
      REQUEST_MEDIA_COMPRESSED_DATA_URL_MAX_CHARS <= MESSAGE_IMAGE_DATA_URL_MAX_CHARS &&
      REQUEST_MEDIA_COMPRESSED_DATA_URL_MAX_CHARS > 500_000,
    String(REQUEST_MEDIA_COMPRESSED_DATA_URL_MAX_CHARS));

  const talepPage = read("src/app/talep/page.tsx");
  const ownerPage = read("src/app/panel/taleplerim/[id]/page.tsx");
  const publishOk = talepPage.indexOf("setPublishSuccess({");
  const uploadCall = talepPage.indexOf("void requestPhotos.uploadTo(requestId)");
  const listHelper = wiring.slice(wiring.indexOf("export async function listRequestMediaForDisplay"));
  check("G20 arayüz: görsel yayından SONRA yüklenir, seçici kartta durur, sayfalar tablo yokken de açılır, kilitli önizleme görsel okumaz",
    publishOk > 0 && uploadCall > publishOk && uploadCall - publishOk < 400 &&
      talepPage.includes("<RequestMediaPicker") && talepPage.includes("requestPhotos.reset()") &&
      listHelper.includes("try {") && listHelper.includes("return [];") &&
      detail.indexOf("if (isLocked)") > 0 && detail.indexOf("listRequestMediaForDisplay(request.id)") > detail.indexOf("if (isLocked)") &&
      detail.includes("<RequestMediaGallery") && ownerPage.includes("<RequestMediaManager") && ownerPage.includes("REQUEST_MEDIA_WRITABLE_STATUSES.includes(request.status)"));

  const inlineKeyOk = (() => {
    try { return parseImageDataUrl(`data:image/png;base64,${realPng().toString("base64")}`).byteLength === 256; } catch { return false; }
  })();
  const listSelect = wiring.slice(wiring.indexOf("const MEDIA_SELECT = {"), wiring.indexOf("} as const;"));
  check("G21 talep görseli veritabanında saklanır, diske yazılmaz; liste sorgusu baytı okumaz",
    inlineKeyOk && wiring.includes("return `data:${mimeForKey(storageKey)};base64,${bytes.toString(\"base64\")}`;") &&
      !wiring.includes("writeOfferMediaFile") && wiring.includes("readFile: readOfferMediaFile") &&
      listSelect.length > 0 && !listSelect.includes("storageKey") && wiring.includes("select: { ...MEDIA_SELECT, storageKey: true }"));

  const clone = read("src/server/request/clone-request-as-draft.ts");
  const cloneGuard = clone.slice(clone.indexOf("export function cloneSafeCoverImageUrl"), clone.indexOf("function composeCloneIdempotencyKey"));
  check("G15 talep kopyalanınca yüklenmiş talep fotosunun adresi kopyaya taşınmaz",
    cloneGuard.includes('safe.includes("/api/requests/")') && cloneGuard.includes('safe.includes("/api/offers/")'));

  console.log(failures.length ? `FAILED ${failures.length} / ${total}` : `PASSED ${total} / ${total}`);
  if (failures.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
