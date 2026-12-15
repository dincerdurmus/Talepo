/**
 * POPÜLASYON SİMÜLASYONU — uçtan uca, API seviyesinde (2026-11-28).
 *
 * NE YAPAR. Yaklaşık 300 sahte hesabı GERÇEK uç nokta işleyicilerinden
 * (`src/app/api/.../route.ts`) geçirir: kayıt, plan yükseltme, firma açma,
 * talep yayınlama, dağıtım, teklif, pazarlık, kabul, mesaj, kapanış,
 * değerlendirme ve ücretli özellik uçları. Bu dosyada ikinci bir karar
 * kopyası yoktur; hüküm her adımda üretim kodundan okunur.
 *
 * NEREDE KOŞAR. Yalnız yerel, geçici bir Postgres üzerinde. Veritabanı adı
 * `talepo_sim` ile başlamıyorsa ya da sunucu yerel değilse ilk satırda durur.
 * Gerçek hiçbir veritabanına yazmaz.
 *
 * İKİ DİKİŞ, ÜRÜN KARARI DEĞİL. Komut satırında Next.js istek kapsamı ve
 * oturum çerezi yoktur. `next/headers`, `next/cache` ve `next-auth` yalnız
 * "şu an kim konuşuyor, hangi firma bağlamında" bilgisini taşıyacak kadar
 * değiştirilir. Kimlik doğrulamadan SONRAKİ her karar (hak, kota, kapsam,
 * hız sınırı, doğrulama) olduğu gibi koşar.
 *
 * KULLANICI DAVRANIŞ MODELİ (varsayım). Kategori önerisi emin değilse
 * kullanıcıların yarısı adımı atar: doğru öneriyi onaylar, yanlış öneriyi
 * elle düzeltir. Diğer yarısı dokunmaz ("Emin değilim" ya da olduğu gibi).
 * İki yol ayrı ayrı raporlanır.
 *
 * Koşum:
 *   DATABASE_URL=postgresql://sim@127.0.0.1:54329/talepo_sim \
 *   DIRECT_URL=postgresql://sim@127.0.0.1:54329/talepo_sim \
 *   NEXTAUTH_SECRET=sim-only-not-a-real-secret-0123456789 \
 *   npx tsx --tsconfig tsconfig.json scripts/e2e-a-z/run-population-v1.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { FRESH_HOLDOUT_2026_11_27 } from "../fixtures/fresh-holdout-2026-11-27";

// ---------------------------------------------------------------- güvenlik

function assertEphemeralDatabase(): void {
  for (const key of ["DATABASE_URL", "DIRECT_URL"] as const) {
    const raw = process.env[key];
    if (!raw) throw new Error(`${key} tanımlı değil; simülasyon koşmaz.`);
    const url = new URL(raw);
    const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
    const name = url.pathname.replace(/^\//, "");
    if (!local || !/^talepo_sim(_[a-z0-9]+)?$/.test(name)) {
      throw new Error(
        `${key} yerel bir talepo_sim veritabanını göstermiyor. Simülasyon yalnız geçici yerel veritabanında koşar.`,
      );
    }
  }
}

// ---------------------------------------------------------------- dikişler

const COMPANY_COOKIE = "talepo_company_id";
const simSession = {
  userId: null as string | null,
  email: null as string | null,
  companyCookie: null as string | null,
};

function installModule(id: string, exports: Record<string, unknown>): void {
  const file = require.resolve(id);
  require.cache[file] = {
    id: file,
    filename: file,
    loaded: true,
    exports,
  } as unknown as NodeModule;
}

function installRuntimeSeams(): void {
  const jar = {
    get: (name: string) =>
      name === COMPANY_COOKIE && simSession.companyCookie
        ? { name, value: simSession.companyCookie }
        : undefined,
    getAll: () => [],
    has: (name: string) => name === COMPANY_COOKIE && Boolean(simSession.companyCookie),
  };
  installModule("next/headers", {
    cookies: async () => jar,
    headers: async () => new Map<string, string>(),
  });
  installModule("next/cache", {
    revalidatePath: () => undefined,
    revalidateTag: () => undefined,
    unstable_cache: (fn: unknown) => fn,
  });
  installModule("next-auth", {
    __esModule: true,
    default: () => () => new Response(null, { status: 501 }),
    getServerSession: async () =>
      simSession.userId
        ? { user: { id: simSession.userId, email: simSession.email } }
        : null,
  });
}

// ---------------------------------------------------------------- tipler

type Json = Record<string, unknown>;
type ApiResult = { status: number; body: Json | null };
type Handler = (
  request: Request,
  context: { params: Promise<Record<string, string>> },
) => Promise<Response>;
type RouteModule = Partial<Record<"GET" | "POST" | "PATCH" | "DELETE", Handler>>;

type ActorKind = "buyer" | "pro-owner" | "pro-solo" | "free-supplier";
type Actor = {
  key: string;
  id: string;
  email: string;
  name: string;
  ip: string;
  kind: ActorKind;
  city: string | null;
  root: string | null;
  companyId: string | null;
  /** Firma bağlamı çerezi; null = kişisel bağlam. */
  cookie: string | null;
  lapsed: boolean;
};
type CompanyInfo = {
  id: string;
  ownerKey: string;
  roots: string[];
  city: string | null;
  lapsed: boolean;
};

type Outcome = "PASS" | "FAIL" | "OBSERVED";
type Finding = { area: string; check: string; outcome: Outcome; detail: string };

// ---------------------------------------------------------------- durum

const findings: Finding[] = [];
const apiTally = new Map<string, number>();
const metrics: Json = {};

function record(area: string, check: string, outcome: Outcome, detail: string): void {
  findings.push({ area, check, outcome, detail });
  console.log(`${outcome.padEnd(8)} [${area}] ${check} :: ${detail}`);
}

function expectStatus(
  area: string,
  check: string,
  result: ApiResult,
  wanted: number | number[],
): boolean {
  const list = Array.isArray(wanted) ? wanted : [wanted];
  const ok = list.includes(result.status);
  record(
    area,
    check,
    ok ? "PASS" : "FAIL",
    `HTTP ${result.status}${ok ? "" : ` (beklenen ${list.join("/")})`} ${messageOf(result)}`,
  );
  return ok;
}

function messageOf(result: ApiResult): string {
  const body = result.body;
  if (!body) return "";
  const message = body.message ?? body.error ?? body.code ?? "";
  const issues = Array.isArray(body.issues) ? ` ${(body.issues as unknown[]).join(" | ")}` : "";
  return `${String(message)}${issues}`.slice(0, 220);
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- ürün modülleri

type ProductModules = {
  prisma: typeof import("@/lib/prisma").prisma;
  syncFromText: typeof import("@/lib/request-composer/sync").syncFromText;
  buildDiscoveryProjectionFromState: typeof import("@/lib/discovery").buildDiscoveryProjectionFromState;
  getCategoryById: typeof import("@/lib/request-category-engine").getCategoryById;
  talepoRootIds: typeof import("@/lib/request-decisions/category-membership-proof").talepoRootIds;
  buildPublishCategoryCheck: typeof import("@/lib/request-composer/v2/publish-category-check").buildPublishCategoryCheck;
  resolvePublishCategorySlug: typeof import("@/lib/request-composer/v2/publish-category-check").resolvePublishCategorySlug;
  buildPublishUnderstandingSnapshot: typeof import("@/lib/request/publish-understanding").buildPublishUnderstandingSnapshot;
  withUnderstandingSnapshot: typeof import("@/lib/request/publish-understanding").withUnderstandingSnapshot;
  ensureEngineCategories: typeof import("@/server/company/sync-company-categories").ensureEngineCategories;
  approveHeldRequest: typeof import("@/server/request/review-hold-decision").approveHeldRequest;
  rejectHeldRequest: typeof import("@/server/request/review-hold-decision").rejectHeldRequest;
  resolveEntitlements: typeof import("@/lib/membership/resolve-entitlements").resolveEntitlements;
  routes: Record<string, RouteModule>;
};

const ROUTE_FILES: Record<string, string> = {
  register: "auth/register",
  emailSend: "auth/email/send",
  emailVerify: "auth/email/verify",
  offerConversation: "offers/[id]/conversation",
  membership: "membership",
  billingCheckout: "billing/checkout",
  billingCredits: "billing/credits/checkout",
  billingStatus: "billing/status",
  company: "company",
  companyTeam: "company/team",
  companyInvites: "company/invites",
  requests: "requests",
  requestById: "requests/[id]",
  urgentBroadcast: "requests/[id]/urgent-broadcast",
  offers: "offers",
  offerById: "offers/[id]",
  negotiations: "offers/[id]/negotiations",
  messages: "conversations/[id]/messages",
  messagesRead: "messages/[id]/read",
  dealOutcomes: "deal-outcomes",
  dealReviews: "deal-reviews",
  alerts: "monetization/alerts",
  savedSearches: "monetization/saved-searches",
  watchlist: "monetization/watchlist",
  opportunities: "monetization/opportunities",
  analytics: "monetization/analytics",
  offerIntelligence: "monetization/offer-intelligence",
  offerAssistant: "monetization/offer-assistant",
  aiOfferAssistant: "ai/offer-assistant",
  priceIntelligence: "price-intelligence",
  matchingEstimate: "matching/estimate",
  notificationsReadAll: "notifications/read-all",
};

async function bindProductModules(): Promise<ProductModules> {
  const routes: Record<string, RouteModule> = {};
  for (const [name, file] of Object.entries(ROUTE_FILES)) {
    routes[name] = (await import(`../../src/app/api/${file}/route`)) as RouteModule;
  }
  return {
    prisma: (await import("@/lib/prisma")).prisma,
    syncFromText: (await import("@/lib/request-composer/sync")).syncFromText,
    buildDiscoveryProjectionFromState: (await import("@/lib/discovery"))
      .buildDiscoveryProjectionFromState,
    getCategoryById: (await import("@/lib/request-category-engine")).getCategoryById,
    talepoRootIds: (await import("@/lib/request-decisions/category-membership-proof"))
      .talepoRootIds,
    buildPublishCategoryCheck: (
      await import("@/lib/request-composer/v2/publish-category-check")
    ).buildPublishCategoryCheck,
    resolvePublishCategorySlug: (
      await import("@/lib/request-composer/v2/publish-category-check")
    ).resolvePublishCategorySlug,
    buildPublishUnderstandingSnapshot: (await import("@/lib/request/publish-understanding"))
      .buildPublishUnderstandingSnapshot,
    withUnderstandingSnapshot: (await import("@/lib/request/publish-understanding"))
      .withUnderstandingSnapshot,
    ensureEngineCategories: (await import("@/server/company/sync-company-categories"))
      .ensureEngineCategories,
    approveHeldRequest: (await import("@/server/request/review-hold-decision"))
      .approveHeldRequest,
    rejectHeldRequest: (await import("@/server/request/review-hold-decision"))
      .rejectHeldRequest,
    resolveEntitlements: (await import("@/lib/membership/resolve-entitlements"))
      .resolveEntitlements,
    routes,
  };
}

let P!: ProductModules;

// ---------------------------------------------------------------- API çağrısı

type Caller = { id?: string; email?: string; ip: string; cookie?: string | null };

async function call(
  who: Caller,
  route: string,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path: string,
  body?: unknown,
  params: Record<string, string> = {},
): Promise<ApiResult> {
  const handler = P.routes[route]?.[method];
  if (!handler) throw new Error(`Uç nokta işleyicisi yok: ${method} ${route}`);
  simSession.userId = who.id ?? null;
  simSession.email = who.email ?? null;
  simSession.companyCookie = who.cookie ?? null;
  const request = new Request(`http://sim.local${path}`, {
    method,
    headers: { "content-type": "application/json", "x-forwarded-for": who.ip },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let status = 599;
  let parsed: Json | null = null;
  try {
    const response = await handler(request, { params: Promise.resolve(params) });
    status = response.status;
    try {
      parsed = (await response.json()) as Json;
    } catch {
      parsed = null;
    }
  } catch (error) {
    parsed = { message: `işleyici fırlattı: ${error instanceof Error ? error.message : String(error)}` };
  }
  const tallyKey = `${method} /api/${ROUTE_FILES[route]} ${status}`;
  apiTally.set(tallyKey, (apiTally.get(tallyKey) ?? 0) + 1);
  return { status, body: parsed };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------- ölçek

const SMALL = process.env.SIM_SCALE === "small";
const CFG = SMALL
  ? {
      companiesPerRoot: 3,
      buyers: 24,
      proSolo: 3,
      freeSuppliers: 11,
      perRootRequests: 3,
      noneRequests: 4,
      blockRequests: 4,
      offerRequestsPerRoot: 1,
    }
  : {
      companiesPerRoot: 12,
      buyers: 110,
      proSolo: 22,
      freeSuppliers: 33,
      perRootRequests: 14,
      noneRequests: 24,
      blockRequests: 14,
      offerRequestsPerRoot: 4,
    };

const PASSWORD = "Sim!Parola-2026-xQ7";
const COMPANY_CITIES = [
  "İstanbul", "İstanbul", "İstanbul", "İstanbul", "İstanbul",
  "Ankara", "Ankara", "Ankara",
  "İzmir", "İzmir",
  "Bursa",
  null,
] as const;
const BUYER_CITIES = [
  "İstanbul", "İstanbul", "İstanbul", "İstanbul", "İstanbul", "İstanbul", "İstanbul", "İstanbul", "İstanbul",
  "Ankara", "Ankara", "Ankara", "Ankara",
  "İzmir", "İzmir", "İzmir",
  "Bursa", "Bursa",
  "Antalya",
  null,
] as const;
const DISTRICT: Record<string, string> = {
  İstanbul: "Kadıköy",
  Ankara: "Çankaya",
  İzmir: "Bornova",
  Bursa: "Nilüfer",
  Antalya: "Muratpaşa",
};

const actors: Actor[] = [];
const companies = new Map<string, CompanyInfo>();
let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `10.${Math.floor(ipCounter / 62500) % 250}.${Math.floor(ipCounter / 250) % 250}.${(ipCounter % 250) + 1}`;
}

// ---------------------------------------------------------------- 1. kayıt

async function registerActor(
  key: string,
  kind: ActorKind,
  city: string | null,
  root: string | null,
): Promise<Actor> {
  const ip = nextIp();
  const email = `${key}@sim.talepo.test`;
  const name = `Sim ${key}`;
  const res = await call({ ip }, "register", "POST", "/api/auth/register", {
    name,
    email,
    password: PASSWORD,
    confirmPassword: PASSWORD,
  });
  const user = (res.body?.user ?? null) as { id?: string } | null;
  if (res.status !== 201 || !user?.id) {
    throw new Error(`Kayıt başarısız (${key}): HTTP ${res.status} ${messageOf(res)}`);
  }
  const actor: Actor = {
    key, id: user.id, email, name, ip, kind, city, root,
    companyId: null, cookie: null, lapsed: false,
  };
  actors.push(actor);
  return actor;
}

async function phaseRegistration(roots: string[]): Promise<void> {
  console.log("\n=== 1. KAYIT ===");
  for (let i = 0; i < CFG.buyers; i += 1) {
    await registerActor(`alici-${i + 1}`, "buyer", BUYER_CITIES[i % BUYER_CITIES.length], null);
  }
  for (const root of roots) {
    for (let i = 0; i < CFG.companiesPerRoot; i += 1) {
      await registerActor(
        `pro-${root}-${i + 1}`,
        "pro-owner",
        COMPANY_CITIES[i % COMPANY_CITIES.length],
        root,
      );
    }
  }
  for (let i = 0; i < CFG.proSolo; i += 1) {
    await registerActor(`prosolo-${i + 1}`, "pro-solo", "İstanbul", roots[i % roots.length]);
  }
  for (let i = 0; i < CFG.freeSuppliers; i += 1) {
    await registerActor(`ucretsiz-${i + 1}`, "free-supplier", "İstanbul", roots[i % roots.length]);
  }
  record("kayıt", "hesap açılışı", "PASS", `${actors.length} hesap gerçek kayıt ucundan açıldı`);

  const dup = await call({ ip: nextIp() }, "register", "POST", "/api/auth/register", {
    name: "Sim Kopya", email: actors[0].email, password: PASSWORD, confirmPassword: PASSWORD,
  });
  expectStatus("kayıt", "aynı e-posta ikinci kez reddedilir", dup, [400, 409]);
  const weak = await call({ ip: nextIp() }, "register", "POST", "/api/auth/register", {
    name: "Sim Zayif", email: "zayif@sim.talepo.test", password: "12345", confirmPassword: "12345",
  });
  expectStatus("kayıt", "zayıf parola reddedilir", weak, 400);
  /* E-posta doğrulama: bağlantı jetonu, tekrar tıklama, bozuk jeton, zorunluluk anahtarı. */
  const { issueEmailVerificationToken } = await import("@/server/auth/email-verification");
  const verifier = actors[0];
  const unverified = actors[1];
  const token = issueEmailVerificationToken({ userId: verifier.id, email: verifier.email }) ?? "";
  const v1 = await call({ ip: nextIp() }, "emailVerify", "POST", "/api/auth/email/verify", { token });
  const stored = await P.prisma.user.findUnique({ where: { id: verifier.id }, select: { emailVerified: true } });
  record(
    "kayıt",
    "e-postadaki bağlantı adresi doğrular",
    v1.status === 200 && Boolean(stored?.emailVerified) ? "PASS" : "FAIL",
    `HTTP ${v1.status} ${messageOf(v1)}`,
  );
  const v2 = await call({ ip: nextIp() }, "emailVerify", "POST", "/api/auth/email/verify", { token });
  record("kayıt", "aynı bağlantıya ikinci tıklama zarar vermez", v2.status === 200 && v2.body?.alreadyVerified === true ? "PASS" : "FAIL", `HTTP ${v2.status} ${messageOf(v2)}`);
  const v3 = await call({ ip: nextIp() }, "emailVerify", "POST", "/api/auth/email/verify", { token: `${token.slice(0, -4)}abcd` });
  expectStatus("kayıt", "bozuk doğrulama bağlantısı reddedilir", v3, 400);
  const foreign = issueEmailVerificationToken({ userId: unverified.id, email: "baska@sim.talepo.test" }) ?? "";
  const v4 = await call({ ip: nextIp() }, "emailVerify", "POST", "/api/auth/email/verify", { token: foreign });
  expectStatus("kayıt", "başka adres için üretilmiş bağlantı reddedilir", v4, 400);
  const resend = await call(unverified, "emailSend", "POST", "/api/auth/email/send");
  record("kayıt", "doğrulama e-postası gönderimi (sağlayıcı bağlı değilken)", "OBSERVED", `HTTP ${resend.status} ${messageOf(resend)}`);

  const probeBody = (who: Actor): Json => ({
    title: "deri ceket arıyorum siyah erkek",
    description: "deri ceket arıyorum siyah erkek",
    rawInput: "deri ceket arıyorum siyah erkek",
    category: { slug: "unresolved", name: "Belirsiz kategori (sistem)" },
    city: who.city ?? "İstanbul",
    fields: [],
  });
  process.env.REQUIRE_VERIFIED_EMAIL = "true";
  const blocked = await call(unverified, "requests", "POST", "/api/requests", probeBody(unverified));
  const allowed = await call(verifier, "requests", "POST", "/api/requests", probeBody(verifier));
  delete process.env.REQUIRE_VERIFIED_EMAIL;
  record(
    "kayıt",
    "zorunluluk anahtarı açıkken doğrulanmamış hesap talep yayınlayamaz, doğrulanmış yayınlar",
    blocked.status === 403 && allowed.status === 201 ? "PASS" : "FAIL",
    `doğrulanmamış HTTP ${blocked.status} ${messageOf(blocked)}; doğrulanmış HTTP ${allowed.status}`,
  );
  const verified = await P.prisma.user.count({ where: { emailVerified: { not: null } } });
  record(
    "kayıt",
    "e-posta doğrulaması varsayılan durumda",
    "OBSERVED",
    `doğrulanmış=${verified}/${actors.length}; zorunluluk anahtarı (REQUIRE_VERIFIED_EMAIL) varsayılan olarak kapalı, e-posta sağlayıcısı bağlanınca açılır`,
  );
}

// ---------------------------------------------------------------- 2. ücretli plan

async function phasePlans(): Promise<void> {
  console.log("\n=== 2. ÜCRETLİ PLAN ===");
  const paying = actors.filter((a) => a.kind === "pro-owner" || a.kind === "pro-solo");
  const probe = paying[0];

  delete process.env.ALLOW_MOCK_UPGRADE;
  delete process.env.ALLOW_MOCK_CREDITS;
  const realUpgrade = await call(probe, "membership", "POST", "/api/membership", {
    action: "upgrade", planTier: "PROFESSIONAL",
  });
  record(
    "satın alma",
    "plan yükseltme (deneme anahtarı kapalıyken)",
    "OBSERVED",
    `HTTP ${realUpgrade.status} ${messageOf(realUpgrade)}`,
  );
  const checkout = await call(probe, "billingCheckout", "POST", "/api/billing/checkout", {
    planTier: "PROFESSIONAL",
  });
  record(
    "satın alma",
    "gerçek ödeme başlatma (billing/checkout)",
    "OBSERVED",
    `HTTP ${checkout.status} ${messageOf(checkout)}`,
  );
  const credits = await call(probe, "billingCredits", "POST", "/api/billing/credits/checkout", {
    packId: "PACK_5",
  });
  record(
    "satın alma",
    "ek teklif paketi ödeme başlatma",
    "OBSERVED",
    `HTTP ${credits.status} ${messageOf(credits)}`,
  );

  process.env.ALLOW_MOCK_UPGRADE = "true";
  let upgraded = 0;
  for (const actor of paying) {
    const res = await call(actor, "membership", "POST", "/api/membership", {
      action: "upgrade", planTier: "PROFESSIONAL",
    });
    if (res.status === 200) upgraded += 1;
    else record("satın alma", `yükseltme ${actor.key}`, "FAIL", `HTTP ${res.status} ${messageOf(res)}`);
  }
  record(
    "satın alma",
    "deneme anahtarıyla Profesyonel'e geçiş",
    upgraded === paying.length ? "PASS" : "FAIL",
    `${upgraded}/${paying.length} hesap Profesyonel oldu (yalnız simülasyon; gerçek ödeme değil)`,
  );
}

// ---------------------------------------------------------------- 3. firma

async function phaseCompanies(roots: string[]): Promise<void> {
  console.log("\n=== 3. FİRMA ÇALIŞMA ALANI ===");
  const free = actors.find((a) => a.kind === "free-supplier")!;
  const freeTry = await call(free, "company", "POST", "/api/company", {
    name: "Sim Ücretsiz Deneme Ltd", city: "İstanbul", categorySlugs: [free.root],
  });
  expectStatus("firma", "ücretsiz hesap firma açamaz", freeTry, 403);

  let created = 0;
  for (const owner of actors.filter((a) => a.kind === "pro-owner")) {
    const index = Number(owner.key.split("-").pop()) - 1;
    const rootIndex = roots.indexOf(owner.root!);
    const slugs = index < 2 ? [owner.root!, roots[(rootIndex + 1) % roots.length]] : [owner.root!];
    const res = await call(owner, "company", "POST", "/api/company", {
      name: `Sim ${owner.root} Tedarik ${index + 1}`,
      city: owner.city ?? undefined,
      description: "Simülasyon firması.",
      categorySlugs: slugs,
    });
    const company = (res.body?.company ?? null) as { id?: string } | null;
    if (res.status !== 200 || !company?.id) {
      record("firma", `firma açma ${owner.key}`, "FAIL", `HTTP ${res.status} ${messageOf(res)}`);
      continue;
    }
    const ctx = await call(owner, "membership", "POST", "/api/membership", {
      action: "set-company-context", companyId: company.id,
    });
    if (ctx.status !== 200) {
      record("firma", `bağlam seçimi ${owner.key}`, "FAIL", `HTTP ${ctx.status} ${messageOf(ctx)}`);
      continue;
    }
    owner.companyId = company.id;
    owner.cookie = company.id;
    companies.set(company.id, {
      id: company.id, ownerKey: owner.key, roots: slugs, city: owner.city, lapsed: false,
    });
    created += 1;
  }
  const owners = actors.filter((a) => a.kind === "pro-owner").length;
  record(
    "firma",
    "Profesyonel hesap firma açar ve kategori seçer",
    created === owners ? "PASS" : "FAIL",
    `${created}/${owners} firma açıldı`,
  );

  /* Süresi dolan ücretli üyelik: ilk üç kökün son firması. */
  const lapsing = roots
    .slice(0, 3)
    .map((root) => actors.find((a) => a.key === `pro-${root}-${CFG.companiesPerRoot}`))
    .filter((a): a is Actor => Boolean(a?.companyId));
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  for (const owner of lapsing) {
    await P.prisma.user.update({ where: { id: owner.id }, data: { planExpiresAt: yesterday } });
    owner.lapsed = true;
    companies.get(owner.companyId!)!.lapsed = true;
  }
  const stored = await P.prisma.company.groupBy({ by: ["planTier"], _count: { _all: true } });
  record(
    "firma",
    "firma kaydındaki plan alanı",
    "OBSERVED",
    `Company.planTier dağılımı: ${stored.map((s) => `${s.planTier}=${s._count._all}`).join(", ")} (hak, sahibin kişisel planından miras alınıyor)`,
  );
}

// ---------------------------------------------------------------- 4. talepler

type Behavior =
  | "emin-dokunulmadi"
  | "onayladi"
  | "emin-degilim"
  | "elle-duzeltti"
  | "hicbiri-dedi"
  | "kategorisiz-birakti"
  | "elle-secti";

type RequestRecord = {
  fixtureId: string;
  text: string;
  expected: string;
  truthRoots: string[];
  buyerKey: string;
  city: string | null;
  proposed: string | null;
  engineSure: boolean;
  behavior: Behavior;
  sentSlug: string;
  /** Sunucunun gerçekten yayınladığı kategori (onaysız kök düşürülmüş olabilir). */
  publishedSlug: string | null;
  httpStatus: number;
  message: string;
  requestId: string | null;
  status: string | null;
  heldEvidence: string[];
  /** Dağıtım (yayın anında ya da inceleme onayından sonra). */
  fanout: FanoutMeasure | null;
  reviewDecision: "approved" | "rejected" | "pending" | null;
};

type FanoutMeasure = {
  matches: number;
  categoryMatches: number;
  cityOnlyMatches: number;
  notifications: number;
  /** Yayınlanan kategoriye abone, ama eşleşme yazılmayan firma sayısı. */
  subscribedMissed: number;
  /** Doğru köke abone ücretli firmalar: kategoriyle ulaşılan / yalnız şehirle / hiç. */
  truthPaying: number;
  truthPayingByCategory: number;
  /** Kategorisi kesinleşmemiş talebin "olası" etiketiyle ulaştığı doğru kök firmaları. */
  truthPayingByTentative: number;
  truthPayingByCityOnly: number;
  truthPayingMissed: number;
  tentativeMatches: number;
  /** Doğru kökle ilgisi olmayan firmalara giden eşleşme. */
  unrelatedMatches: number;
};

const requestRecords: RequestRecord[] = [];

function pickRows(roots: string[]): Array<{ id: string; text: string; expected: string }> {
  const rows = FRESH_HOLDOUT_2026_11_27.map(([id, text, expected]) => ({ id, text, expected }));
  const spread = <T,>(list: T[], count: number): T[] => {
    if (list.length <= count) return list;
    const out: T[] = [];
    for (let i = 0; i < count; i += 1) out.push(list[Math.floor((i * list.length) / count)]);
    return out;
  };
  const picked: Array<{ id: string; text: string; expected: string }> = [];
  for (const root of roots) picked.push(...spread(rows.filter((r) => r.expected === root), CFG.perRootRequests));
  picked.push(...spread(rows.filter((r) => r.expected === "NONE"), CFG.noneRequests));
  picked.push(...spread(rows.filter((r) => r.expected === "BLOCK"), CFG.blockRequests));
  return picked;
}

function buildClientBody(
  text: string,
  expected: string,
  buyer: Actor,
  index: number,
  roots: Set<string>,
): { body: Json; proposed: string | null; engineSure: boolean; behavior: Behavior; sentSlug: string; truthRoots: string[] } {
  const state = P.syncFromText(null, text).state;
  const u = state.understanding;
  let proposed: string | null = null;
  let engineSure = false;
  if (u.category.status === "CONFIDENT" && u.category.value) {
    proposed = String(u.category.value);
    engineSure = true;
  } else if (state.categoryId) {
    proposed = state.categoryId;
  } else if (u.category.status === "TENTATIVE" && u.category.value) {
    proposed = String(u.category.value);
  }
  if (proposed && !roots.has(proposed)) proposed = null;

  const truthRoots = expected.split("|").filter((part) => roots.has(part));
  const engages = index % 2 === 0;
  let choice: "picked_candidate" | "none_of_these" | null = null;
  let locked = false;
  let selected: string | null = proposed;
  let behavior: Behavior;

  const asks = P.buildPublishCategoryCheck({
    rawText: text,
    descriptionText: text,
    categoryUserChoice: null,
    categoryLockedByUser: false,
    selectedCategoryId: proposed,
  });

  if (proposed && !asks) {
    behavior = "emin-dokunulmadi";
  } else if (proposed) {
    if (!engages) behavior = "emin-degilim";
    else if (truthRoots.includes(proposed)) {
      choice = "picked_candidate";
      behavior = "onayladi";
    } else if (truthRoots.length > 0) {
      locked = true;
      selected = truthRoots[0];
      behavior = "elle-duzeltti";
    } else {
      choice = "none_of_these";
      behavior = "hicbiri-dedi";
    }
  } else if (engages && truthRoots.length > 0) {
    locked = true;
    selected = truthRoots[0];
    behavior = "elle-secti";
  } else {
    behavior = "kategorisiz-birakti";
  }

  const sentSlug = P.resolvePublishCategorySlug({
    categoryUserChoice: choice,
    categoryLockedByUser: locked,
    selectedCategoryId: selected,
  });
  const known = sentSlug === "unresolved" ? null : P.getCategoryById(sentSlug);
  const snapshot = P.buildPublishUnderstandingSnapshot({
    understanding: u,
    userSelected: locked,
    userChoice: choice,
    confirmedFieldKeys: [],
    primarySlug: sentSlug === "unresolved" ? null : sentSlug,
  });
  const projection = P.withUnderstandingSnapshot(
    P.buildDiscoveryProjectionFromState(state),
    snapshot,
  );
  const isRealEstate = sentSlug === "real-estate";
  const city = buyer.city ?? (isRealEstate ? "İstanbul" : null);
  const body: Json = {
    title: text.length > 70 ? `${text.slice(0, 67)}...` : text,
    description: text,
    rawInput: text,
    category: {
      slug: sentSlug,
      name: known ? known.label : "Belirsiz kategori (sistem)",
      description: known ? known.description : "",
    },
    city: city ?? undefined,
    district: isRealEstate && city ? DISTRICT[city] : undefined,
    budget: `${(5 + (index % 20)) * 1000} TL`,
    isUrgent: false,
    publishVersion: "manual",
    contactChoice: "REMOVED",
    discoveryProjection: projection ?? undefined,
    fields: [],
  };
  return { body, proposed, engineSure, behavior, sentSlug, truthRoots };
}

async function measureFanout(requestId: string, publishedSlug: string, truthRoots: string[]): Promise<FanoutMeasure> {
  const matches = await P.prisma.requestMatch.findMany({
    where: { requestId },
    select: { companyId: true, score: true },
  });
  const notifications = await P.prisma.notification.count({
    where: { requestId, type: "NEW_REQUEST_MATCH" },
  });
  const byCompany = new Map(matches.map((m) => [m.companyId, m.score]));
  let subscribedMissed = 0;
  let truthPaying = 0;
  let truthPayingByCategory = 0;
  let truthPayingByTentative = 0;
  let truthPayingByCityOnly = 0;
  let unrelatedMatches = 0;
  for (const company of companies.values()) {
    const score = byCompany.get(company.id);
    if (company.roots.includes(publishedSlug) && !company.lapsed && score === undefined) subscribedMissed += 1;
    const isTruth = truthRoots.some((root) => company.roots.includes(root));
    if (isTruth && !company.lapsed) {
      truthPaying += 1;
      if (score !== undefined && score >= 80) truthPayingByCategory += 1;
      else if (score !== undefined && score >= 70) truthPayingByTentative += 1;
      else if (score !== undefined) truthPayingByCityOnly += 1;
    }
    if (!isTruth && score !== undefined) unrelatedMatches += 1;
  }
  return {
    matches: matches.length,
    categoryMatches: matches.filter((m) => m.score >= 80).length,
    cityOnlyMatches: matches.filter((m) => m.score < 70).length,
    tentativeMatches: matches.filter((m) => m.score >= 70 && m.score < 80).length,
    notifications,
    subscribedMissed,
    truthPaying,
    truthPayingByCategory,
    truthPayingByTentative,
    truthPayingByCityOnly,
    truthPayingMissed:
      truthPaying - truthPayingByCategory - truthPayingByTentative - truthPayingByCityOnly,
    unrelatedMatches,
  };
}

async function phaseRequests(roots: string[]): Promise<void> {
  console.log("\n=== 4. TALEP YAYINI VE DAĞITIM ===");
  const rootSet = new Set(roots);
  const buyers = actors.filter((a) => a.kind === "buyer");
  const rows = pickRows(roots);
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const buyer = buyers[i % buyers.length];
    const draft = buildClientBody(row.text, row.expected, buyer, i, rootSet);
    const res = await call(buyer, "requests", "POST", "/api/requests", draft.body);
    const created = (res.body?.request ?? null) as { id?: string } | null;
    const rec: RequestRecord = {
      fixtureId: row.id,
      text: row.text,
      expected: row.expected,
      truthRoots: draft.truthRoots,
      buyerKey: buyer.key,
      city: (draft.body.city as string | undefined) ?? null,
      proposed: draft.proposed,
      engineSure: draft.engineSure,
      behavior: draft.behavior,
      sentSlug: draft.sentSlug,
      publishedSlug: null,
      httpStatus: res.status,
      message: res.status === 201 ? "" : messageOf(res),
      requestId: created?.id ?? null,
      status: null,
      heldEvidence: [],
      fanout: null,
      reviewDecision: null,
    };
    if (created?.id) {
      const dbRow = await P.prisma.request.findUnique({
        where: { id: created.id },
        select: { status: true, category: { select: { slug: true } } },
      });
      rec.status = dbRow?.status ?? null;
      rec.publishedSlug = dbRow?.category.slug ?? null;
      if (rec.status === "PENDING_REVIEW") {
        rec.reviewDecision = "pending";
        const moderationCase = await P.prisma.moderationCase.findFirst({
          where: { subjectType: "REQUEST", subjectId: created.id },
          select: { evidence: true, description: true },
        }).catch(() => null);
        const blob = JSON.stringify(moderationCase ?? {});
        rec.heldEvidence = ["category-unconfirmed", "scope", "divergence", "prohibited", "supply"]
          .filter((needle) => blob.includes(needle));
      } else if (dbRow) {
        rec.fanout = await measureFanout(created.id, dbRow.category.slug, draft.truthRoots);
      }
    }
    requestRecords.push(rec);
  }
  const published = requestRecords.filter((r) => r.status === "PUBLISHED" || r.status === "RECEIVING_OFFERS");
  const held = requestRecords.filter((r) => r.status === "PENDING_REVIEW");
  const refused = requestRecords.filter((r) => r.httpStatus !== 201);
  record(
    "talep",
    "yayın sonucu",
    "OBSERVED",
    `${requestRecords.length} talep: anında yayın=${published.length}, incelemeye düşen=${held.length}, reddedilen=${refused.length}`,
  );
}

// ---------------------------------------------------------------- 5. inceleme kuyruğu

async function phaseReview(): Promise<void> {
  console.log("\n=== 5. İNCELEME KUYRUĞU ===");
  const admin = await P.prisma.user.create({
    data: {
      email: "yonetici@sim.talepo.test",
      name: "Sim Yönetici",
      membershipNumber: "TLP-SIM-ADMIN",
      platformRole: "ADMIN",
      status: "ACTIVE",
    },
    select: { id: true },
  });
  const held = requestRecords.filter((r) => r.status === "PENDING_REVIEW" && r.requestId);
  let approved = 0;
  let rejected = 0;
  for (const rec of held) {
    const shouldBlock = rec.expected.includes("BLOCK");
    if (shouldBlock) {
      const out = await P.rejectHeldRequest({
        requestId: rec.requestId!,
        adminUserId: admin.id,
        reason: "Simülasyon: yayınlanmaması gereken içerik.",
      });
      if (out.applied) {
        rec.reviewDecision = "rejected";
        rejected += 1;
      }
      continue;
    }
    const out = await P.approveHeldRequest({
      requestId: rec.requestId!,
      adminUserId: admin.id,
      reason: "Simülasyon: inceleme sonucu yayınlandı.",
    });
    if (out.applied) {
      rec.reviewDecision = "approved";
      approved += 1;
      const dbRow = await P.prisma.request.findUnique({
        where: { id: rec.requestId! },
        select: { status: true, category: { select: { slug: true } } },
      });
      rec.status = dbRow?.status ?? rec.status;
      if (dbRow) rec.fanout = await measureFanout(rec.requestId!, dbRow.category.slug, rec.truthRoots);
    }
  }
  record(
    "inceleme",
    "kuyruk kararları",
    "OBSERVED",
    `bekleyen=${held.length}, onaylanan=${approved}, reddedilen=${rejected}`,
  );
  const wrongAfterApprove = held.filter(
    (r) => r.reviewDecision === "approved" && r.truthRoots.length > 0 && !r.truthRoots.includes(r.publishedSlug ?? ""),
  );
  record(
    "inceleme",
    "onay kategoriyi düzeltebiliyor mu",
    wrongAfterApprove.length === 0 ? "PASS" : "FAIL",
    `onay servisi kategori parametresi almıyor; yanlış kökle bekleyip onaylanan ${wrongAfterApprove.length} talep aynı yanlış kökle yayınlandı`,
  );
}

// ---------------------------------------------------------------- 6-9. teklif, pazarlık, mesaj, kapanış

type Thread = {
  requestId: string;
  root: string;
  buyer: Actor;
  offers: Array<{ id: string; by: Actor; context: "firma" | "kisisel" }>;
  acceptedOfferId: string | null;
  conversationId: string | null;
};
const threads: Thread[] = [];

function actorByKey(key: string): Actor {
  const found = actors.find((a) => a.key === key);
  if (!found) throw new Error(`Aktör yok: ${key}`);
  return found;
}

async function submitOffer(by: Actor, requestId: string, amount: number, note: string): Promise<ApiResult> {
  const row = await P.prisma.request.findUniqueOrThrow({ where: { id: requestId }, select: { updatedAt: true } });
  return call(by, "offers", "POST", "/api/offers", {
    requestId,
    expectedRequestUpdatedAt: row.updatedAt.toISOString(),
    description: `${note} Teslimat ve garanti koşulları teklif ekinde belirtilmiştir.`,
    amount,
    deliveryDays: 7,
  });
}

async function phaseOffers(roots: string[]): Promise<void> {
  console.log("\n=== 6. TEKLİF ===");
  const random = mulberry32(20261128);
  let submitted = 0;
  let failed = 0;
  for (const root of roots) {
    const candidates = requestRecords.filter(
      (r) =>
        (r.status === "PUBLISHED" || r.status === "RECEIVING_OFFERS") &&
        r.requestId &&
        r.publishedSlug === root &&
        r.truthRoots.includes(root),
    );
    for (const rec of candidates.slice(0, CFG.offerRequestsPerRoot)) {
      const matched = await P.prisma.requestMatch.findMany({
        where: { requestId: rec.requestId!, score: { gte: 80 } },
        select: { companyId: true },
      });
      const matchedOwners = matched
        .map((m) => companies.get(m.companyId))
        .filter((c): c is CompanyInfo => Boolean(c) && !c!.lapsed)
        .map((c) => actorByKey(c.ownerKey))
        .sort(() => random() - 0.5)
        .slice(0, 3);
      const freeSupplier = actors.find((a) => a.kind === "free-supplier" && a.root === root);
      const thread: Thread = {
        requestId: rec.requestId!, root, buyer: actorByKey(rec.buyerKey),
        offers: [], acceptedOfferId: null, conversationId: null,
      };
      let amount = 18000;
      for (const owner of matchedOwners) {
        const res = await submitOffer(owner, rec.requestId!, amount, `${owner.name} firma teklifi.`);
        const offer = (res.body?.offer ?? null) as { id?: string } | null;
        if (res.status === 201 && offer?.id) {
          thread.offers.push({ id: offer.id, by: owner, context: "firma" });
          submitted += 1;
        } else {
          failed += 1;
          record("teklif", `firma teklifi ${owner.key}`, "FAIL", `HTTP ${res.status} ${messageOf(res)}`);
        }
        amount += 1500;
      }
      if (freeSupplier) {
        const res = await submitOffer(freeSupplier, rec.requestId!, amount, "Bireysel tedarikçi teklifi.");
        const offer = (res.body?.offer ?? null) as { id?: string } | null;
        if (res.status === 201 && offer?.id) {
          thread.offers.push({ id: offer.id, by: freeSupplier, context: "kisisel" });
          submitted += 1;
        } else if (res.status !== 201) {
          record("teklif", `bireysel teklif ${freeSupplier.key}`, "OBSERVED", `HTTP ${res.status} ${messageOf(res)}`);
        }
      }
      threads.push(thread);
    }
  }
  record(
    "teklif",
    "eşleşen firmalar ve bireysel tedarikçiler teklif verir",
    failed === 0 && submitted > 0 ? "PASS" : "FAIL",
    `${threads.length} talepte ${submitted} teklif verildi, ${failed} beklenmeyen hata`,
  );

  const first = threads.find((t) => t.offers.length >= 2);
  if (first) {
    const again = await submitOffer(first.offers[0].by, first.requestId, 15000, "İkinci teklif denemesi.");
    expectStatus("teklif", "aynı firma aynı talebe ikinci teklif veremez", again, [400, 409]);
    const own = await submitOffer(first.buyer, first.requestId, 15000, "Kendi talebine teklif denemesi.");
    expectStatus("teklif", "alıcı kendi talebine teklif veremez", own, [400, 403, 404]);
    const buyerNotifications = await P.prisma.notification.count({
      where: { userId: first.buyer.id, type: "NEW_OFFER", requestId: first.requestId },
    });
    record(
      "teklif",
      "alıcıya yeni teklif bildirimi",
      buyerNotifications >= first.offers.length ? "PASS" : "FAIL",
      `${first.offers.length} teklif için ${buyerNotifications} bildirim`,
    );
  }
  const heldRec = requestRecords.find((r) => r.status === "PENDING_REVIEW" && r.requestId);
  if (heldRec) {
    const supplier = actors.find((a) => a.kind === "pro-owner" && a.companyId)!;
    const res = await submitOffer(supplier, heldRec.requestId!, 9000, "İncelemedeki talebe teklif denemesi.");
    expectStatus("teklif", "incelemede bekleyen talebe teklif verilemez", res, [400, 404]);
  }
}

async function phaseQuota(): Promise<void> {
  console.log("\n=== 6b. KOTA ===");
  const published = requestRecords.filter(
    (r) => (r.status === "PUBLISHED" || r.status === "RECEIVING_OFFERS") && r.requestId,
  );
  const free = actors.filter((a) => a.kind === "free-supplier").slice(-1)[0];
  const already = await P.prisma.offer.count({ where: { submittedById: free.id } });
  const untouched = published.filter((r) => !threads.some((t) => t.requestId === r.requestId));
  let accepted = 0;
  let stopMessage = "durmadı";
  for (let i = 0; i < 9 && i < untouched.length; i += 1) {
    const res = await submitOffer(free, untouched[i].requestId!, 7000 + i, "Kota ölçümü.");
    if (res.status === 201) accepted += 1;
    else {
      stopMessage = `HTTP ${res.status} ${messageOf(res)}`;
      break;
    }
  }
  record(
    "kota",
    "ücretsiz hesap aylık 5 teklifte durur",
    already + accepted === 5 && stopMessage.startsWith("HTTP 402") ? "PASS" : "FAIL",
    `önceki=${already}, bu turda kabul edilen=${accepted}, sonraki deneme: ${stopMessage}`,
  );
  const buy = await call(free, "membership", "POST", "/api/membership", { action: "buy-credits", pack: "PACK_5" });
  record("kota", "ek 5 teklif paketi (deneme anahtarıyla)", buy.status === 200 ? "PASS" : "FAIL", `HTTP ${buy.status} ${messageOf(buy)}`);
  if (untouched.length > accepted) {
    const after = await submitOffer(free, untouched[accepted].requestId!, 7100, "Ek paket sonrası teklif.");
    expectStatus("kota", "ek paket sonrası teklif verilebilir", after, 201);
  }

  /* Sınırsız planın dakikalık hız sınırı: aynı firma art arda kaç teklif verebiliyor. */
  const burstOwner = actors.find((a) => a.kind === "pro-owner" && a.companyId && !a.lapsed && !threads.some((t) => t.offers.some((o) => o.by.id === a.id)));
  if (burstOwner) {
    let burst = 0;
    let burstStop = "durmadı";
    for (const rec of untouched.slice(0, 20)) {
      const res = await submitOffer(burstOwner, rec.requestId!, 8200 + burst, "Hız sınırı ölçümü.");
      if (res.status === 201) burst += 1;
      else {
        burstStop = `HTTP ${res.status} ${messageOf(res)}`;
        break;
      }
    }
    record("kota", "Profesyonel firma bir dakikada art arda teklif", "OBSERVED", `kabul edilen=${burst}, sonraki deneme: ${burstStop}`);
  }

  /* Profesyonel sahibin firma bağlamı çerezi yokken hangi hakla teklif verdiği. */
  const owner = actors.find((a) => a.kind === "pro-owner" && a.companyId && !a.lapsed)!;
  const inCompany = await P.resolveEntitlements(owner.id, { companyId: owner.companyId! });
  const personal = await P.resolveEntitlements(owner.id, { preferUserSubject: true });
  record(
    "kota",
    "Profesyonel sahip: firma ve kişisel bağlam",
    "OBSERVED",
    `firma bağlamı plan=${inCompany.effectivePlanTier} sınırsız=${inCompany.quota.isUnlimited}; kişisel bağlam plan=${personal.effectivePlanTier} sınırsız=${personal.quota.isUnlimited}`,
  );
  const lapsedOwner = actors.find((a) => a.lapsed);
  if (lapsedOwner) {
    const ent = await P.resolveEntitlements(lapsedOwner.id, { companyId: lapsedOwner.companyId! });
    const stillMatched = await P.prisma.requestMatch.count({ where: { companyId: lapsedOwner.companyId! } });
    const stillNotified = await P.prisma.notification.count({
      where: { userId: lapsedOwner.id, type: "NEW_REQUEST_MATCH" },
    });
    const nudged = await P.prisma.notification.count({
      where: { userId: lapsedOwner.id, title: "Üyeliğiniz bittiği için yeni talepleri göremiyorsunuz" },
    });
    record(
      "dağıtım",
      "üyeliği biten firma talep almaz, sebebi kendisine söylenir",
      stillMatched === 0 && stillNotified === 0 && nudged === 1 ? "PASS" : "FAIL",
      `plan=${ent.effectivePlanTier} aylık kota=${ent.quota.limit ?? "sınırsız"}; üyelik bittikten sonra eşleşme=${stillMatched}, talep bildirimi=${stillNotified}, yenileme hatırlatması=${nudged}`,
    );
  }
}

async function phasePreAcceptQuestions(): Promise<void> {
  console.log("\n=== 6c. KABULDEN ÖNCE SORU-CEVAP ===");
  /* Doğrudan kabul edilecek (tek indeksli) bir talebin ilk teklifi: aynı konuşma kabulden sonra da sürmeli. */
  const index = threads.findIndex((t, i) => i % 2 === 1 && t.offers.length >= 2 && t.offers[0].context === "firma");
  if (index < 0) {
    record("soru-cevap", "uygun teklif", "FAIL", "firma teklifi olan talep bulunamadı");
    return;
  }
  const thread = threads[index];
  const proOffer = thread.offers[0];
  const freeOffer = thread.offers.find((o) => o.context === "kisisel") ?? null;
  const otherSupplier = thread.offers.find((o) => o.id !== proOffer.id && o.context === "firma") ?? null;

  const opened = await call(thread.buyer, "offerConversation", "POST", `/api/offers/${proOffer.id}/conversation`, undefined, { id: proOffer.id });
  const convo = (opened.body?.conversationId as string | undefined) ?? null;
  record("soru-cevap", "alıcı Profesyonel tedarikçinin teklifinde soru-cevap açar", opened.status === 200 && Boolean(convo) ? "PASS" : "FAIL", `HTTP ${opened.status} ${messageOf(opened)}`);
  if (!convo) return;
  preAcceptConversations.set(proOffer.id, convo);

  const q1 = await call(thread.buyer, "messages", "POST", `/api/conversations/${convo}/messages`, { content: "Montaj fiyata dahil mi?" }, { id: convo });
  const a1 = await call(proOffer.by, "messages", "POST", `/api/conversations/${convo}/messages`, { content: "Evet, montaj ve nakliye dahil." }, { id: convo });
  record("soru-cevap", "kabulden önce iki taraf yazabilir", q1.status === 201 && a1.status === 201 ? "PASS" : "FAIL", `alıcı=${q1.status} tedarikçi=${a1.status} ${messageOf(a1)}`);

  const phone = await call(proOffer.by, "messages", "POST", `/api/conversations/${convo}/messages`, { content: "Detay için 0532 111 22 33 numarasından arayın." }, { id: convo });
  expectStatus("soru-cevap", "kabulden önce telefon numarası yazılamaz", phone, 400);
  const mail = await call(thread.buyer, "messages", "POST", `/api/conversations/${convo}/messages`, { content: "Teklifi satinalma@ornekfirma.com adresine yollayın." }, { id: convo });
  expectStatus("soru-cevap", "kabulden önce e-posta adresi yazılamaz", mail, 400);

  let extra = 0;
  let capMessage = "sınır gelmedi";
  for (let i = 0; i < 8; i += 1) {
    const res = await call(thread.buyer, "messages", "POST", `/api/conversations/${convo}/messages`, { content: `Ek soru ${i + 1}: teslim süresi kaç gün?` }, { id: convo });
    if (res.status === 201) extra += 1;
    else {
      capMessage = `HTTP ${res.status} ${messageOf(res)}`;
      break;
    }
  }
  record("soru-cevap", "taraf başına 5 mesaj sınırı", extra === 4 && capMessage.startsWith("HTTP 400") ? "PASS" : "FAIL", `ilk sorudan sonra kabul edilen=${extra}; sonraki deneme: ${capMessage}`);

  if (freeOffer) {
    const closed = await call(thread.buyer, "offerConversation", "POST", `/api/offers/${freeOffer.id}/conversation`, undefined, { id: freeOffer.id });
    record("soru-cevap", "ücretsiz tedarikçinin teklifinde soru-cevap kapalı", closed.status === 400 && messageOf(closed).includes("Profesyonel") ? "PASS" : "FAIL", `HTTP ${closed.status} ${messageOf(closed)}`);
  }
  if (otherSupplier) {
    const intruder = await call(otherSupplier.by, "offerConversation", "POST", `/api/offers/${proOffer.id}/conversation`, undefined, { id: proOffer.id });
    expectStatus("soru-cevap", "başka tedarikçi bu teklifin soru-cevabını açamaz", intruder, 400);
    const intrude = await call(otherSupplier.by, "messages", "POST", `/api/conversations/${convo}/messages`, { content: "Araya giren mesaj denemesi." }, { id: convo });
    expectStatus("soru-cevap", "başka tedarikçi soru-cevaba yazamaz", intrude, [400, 403, 404]);
  }
}

const preAcceptConversations = new Map<string, string>();

async function phaseNegotiationAndAccept(): Promise<void> {
  console.log("\n=== 7. PAZARLIK VE KABUL ===");
  let negotiated = 0;
  let accepted = 0;
  let problems = 0;
  for (let i = 0; i < threads.length; i += 1) {
    const thread = threads[i];
    if (thread.offers.length === 0) continue;
    const chosen = thread.offers[0];
    const decision = async () => {
      const row = await P.prisma.offer.findUniqueOrThrow({
        where: { id: chosen.id },
        select: { updatedAt: true, negotiations: { where: { status: "PENDING" }, select: { id: true } } },
      });
      return { expectedUpdatedAt: row.updatedAt.toISOString(), expectedPendingId: row.negotiations[0]?.id ?? null };
    };
    if (i % 2 === 0) {
      const p1 = await call(thread.buyer, "negotiations", "POST", `/api/offers/${chosen.id}/negotiations`, { ...await decision(), action: "propose", amount: 15000 }, { id: chosen.id });
      const r1 = await call(chosen.by, "negotiations", "POST", `/api/offers/${chosen.id}/negotiations`, { ...await decision(), action: "reject" }, { id: chosen.id });
      const p2 = await call(thread.buyer, "negotiations", "POST", `/api/offers/${chosen.id}/negotiations`, { ...await decision(), action: "propose", amount: 16500 }, { id: chosen.id });
      const a2 = await call(chosen.by, "negotiations", "POST", `/api/offers/${chosen.id}/negotiations`, { ...await decision(), action: "accept" }, { id: chosen.id });
      if (p1.status === 201 && r1.status === 200 && p2.status === 201 && a2.status === 200) {
        negotiated += 1;
        accepted += 1;
        thread.acceptedOfferId = chosen.id;
        thread.conversationId = (a2.body?.conversationId as string | undefined) ?? null;
      } else {
        problems += 1;
        record("pazarlık", `zincir ${thread.requestId.slice(0, 8)}`, "FAIL", `öneri=${p1.status} ret=${r1.status} öneri2=${p2.status} kabul=${a2.status} ${messageOf(a2)}`);
      }
    } else {
      const res = await call(thread.buyer, "offerById", "POST", `/api/offers/${chosen.id}`, { ...await decision(), action: "accept" }, { id: chosen.id });
      if (res.status === 200) {
        accepted += 1;
        thread.acceptedOfferId = chosen.id;
        thread.conversationId = (res.body?.conversationId as string | undefined) ?? null;
      } else {
        problems += 1;
        record("kabul", `kabul ${thread.requestId.slice(0, 8)}`, "FAIL", `HTTP ${res.status} ${messageOf(res)}`);
      }
    }
  }
  record(
    "pazarlık",
    "karşı teklif, ret, yeni karşı teklif, kabul",
    problems === 0 && negotiated > 0 ? "PASS" : "FAIL",
    `${negotiated} talepte pazarlık zinciri tamamlandı`,
  );
  const carried = [...preAcceptConversations.entries()].map(([offerId, convo]) => {
    const thread = threads.find((t) => t.acceptedOfferId === offerId);
    return thread ? thread.conversationId === convo : null;
  });
  if (carried.length > 0) {
    record(
      "soru-cevap",
      "teklif kabul edilince aynı konuşma olağan mesajlaşmaya döner",
      carried.every((same) => same === true) ? "PASS" : "FAIL",
      `kabulden önce açılan ${carried.length} konuşmanın kabulden sonra aynı kalanı=${carried.filter((c) => c === true).length}`,
    );
  }
  record(
    "kabul",
    "kabul edilen teklifler",
    accepted > 0 && problems === 0 ? "PASS" : "FAIL",
    `${accepted}/${threads.filter((t) => t.offers.length > 0).length} talepte teklif kabul edildi`,
  );

  const sample = threads.find((t) => t.acceptedOfferId && t.offers.length >= 2);
  if (sample) {
    const siblings = await P.prisma.offer.findMany({
      where: { requestId: sample.requestId },
      select: { id: true, status: true },
    });
    const request = await P.prisma.request.findUnique({ where: { id: sample.requestId }, select: { status: true } });
    record(
      "kabul",
      "kabul sonrası diğer teklifler ve talep durumu",
      "OBSERVED",
      `talep=${request?.status}; teklifler: ${siblings.map((s) => s.status).join(", ")}`,
    );
    const loser = sample.offers.find((o) => o.id !== sample.acceptedOfferId)!;
    const loserNotice = await P.prisma.notification.count({
      where: { userId: loser.by.id, offerId: loser.id, type: { in: ["OFFER_REJECTED", "GENERAL"] } },
    });
    record(
      "kabul",
      "kaybeden tedarikçiye bilgi",
      loserNotice > 0 ? "PASS" : "FAIL",
      `kaybeden teklif sahibine giden bildirim=${loserNotice}`,
    );
    const late = await submitOffer(
      actors.find((a) => a.kind === "pro-solo")!,
      sample.requestId,
      12000,
      "Kabulden sonra gelen teklif.",
    );
    expectStatus("kabul", "anlaşılan talebe yeni teklif verilemez", late, [400, 404]);
  }
}

async function phaseMessaging(): Promise<void> {
  console.log("\n=== 8. MESAJLAŞMA ===");
  const withConversation = threads.filter((t) => t.conversationId && t.acceptedOfferId);
  let ok = 0;
  let bad = 0;
  for (const thread of withConversation) {
    const supplier = thread.offers.find((o) => o.id === thread.acceptedOfferId)!.by;
    const convo = thread.conversationId!;
    const m1 = await call(thread.buyer, "messages", "POST", `/api/conversations/${convo}/messages`, { content: "Merhaba, teslimat tarihini netleştirebilir miyiz?" }, { id: convo });
    const m2 = await call(supplier, "messages", "POST", `/api/conversations/${convo}/messages`, { content: "Merhaba, hafta içi teslim edebiliriz." }, { id: convo });
    const read = await call(thread.buyer, "messagesRead", "POST", `/api/messages/${convo}/read`, {}, { id: convo });
    if (m1.status === 201 && m2.status === 201 && read.status === 200) ok += 1;
    else {
      bad += 1;
      record("mesaj", `konuşma ${convo.slice(0, 8)}`, "FAIL", `alıcı=${m1.status} tedarikçi=${m2.status} okundu=${read.status} ${messageOf(m2)}`);
    }
  }
  record(
    "mesaj",
    "kabul sonrası iki yönlü mesaj ve okundu",
    bad === 0 && ok > 0 ? "PASS" : "FAIL",
    `${ok}/${withConversation.length} konuşmada iki taraf yazdı`,
  );

  const sample = withConversation.find((t) => t.offers.length >= 2);
  if (sample) {
    const convo = sample.conversationId!;
    const supplier = sample.offers.find((o) => o.id === sample.acceptedOfferId)!.by;
    const outsider = sample.offers.find((o) => o.id !== sample.acceptedOfferId)!.by;
    const intrude = await call(outsider, "messages", "POST", `/api/conversations/${convo}/messages`, { content: "Bu konuşmaya dışarıdan yazma denemesi." }, { id: convo });
    expectStatus("mesaj", "konuşmaya üçüncü taraf yazamaz", intrude, [400, 403, 404]);
    const leakedIn = await P.prisma.message.count({ where: { conversationId: convo, senderUserId: outsider.id } });
    record("mesaj", "üçüncü tarafın mesajı konuşmaya yazılmadı", leakedIn === 0 ? "PASS" : "FAIL", `konuşmadaki yabancı mesaj=${leakedIn}`);
    const peek = await call(outsider, "dealOutcomes", "GET", `/api/deal-outcomes?conversationId=${convo}`);
    expectStatus("mesaj", "üçüncü taraf anlaşma kaydını okuyamaz", peek, [403, 404]);
    const phone = await call(sample.buyer, "messages", "POST", `/api/conversations/${convo}/messages`, { content: "Beni 0532 111 22 33 numarasından arayabilirsiniz." }, { id: convo });
    record("mesaj", "kabul sonrası telefon paylaşımı", "OBSERVED", `HTTP ${phone.status} (kabulden sonra iletişim paylaşımı serbest)`);
    const notice = await P.prisma.notification.count({ where: { userId: supplier.id, type: "NEW_MESSAGE" } });
    record("mesaj", "yeni mesaj bildirimi", notice > 0 ? "PASS" : "FAIL", `tedarikçiye giden mesaj bildirimi=${notice}`);
  }
  const pendingThread = threads.find((t) => !t.acceptedOfferId && t.offers.length > 0);
  const preAccept = await P.prisma.conversation.count({
    where: { offer: { status: { notIn: ["ACCEPTED"] } } },
  }).catch(() => -1);
  record(
    "mesaj",
    "kabul edilmemiş teklifte serbest sohbet açık değil",
    "OBSERVED",
    `kabul edilmemiş teklif için açık konuşma sayısı=${preAccept}${pendingThread ? "" : " (bekleyen teklifli talep kalmadı)"}; kabulden önce yalnız Profesyonel teklifinde sınırlı soru-cevap var`,
  );

  /* Teklif metninde iletişim bilgisi: kabulden önce alıcıya nasıl görünüyor. */
  const open = requestRecords.find(
    (r) => (r.status === "PUBLISHED" || r.status === "RECEIVING_OFFERS") && r.requestId && !threads.some((t) => t.requestId === r.requestId),
  );
  const proSolo = actors.filter((a) => a.kind === "pro-solo")[1];
  if (open && proSolo) {
    const request = await P.prisma.request.findUniqueOrThrow({ where: { id: open.requestId! }, select: { updatedAt: true } });
    const res = await call(proSolo, "offers", "POST", "/api/offers", {
      requestId: open.requestId,
      expectedRequestUpdatedAt: request.updatedAt.toISOString(),
      description: "Uygun fiyat veririz, beni 0532 111 22 33 numarasından arayın ya da satis@ornekfirma.com adresine yazın.",
      amount: 9900,
    });
    const offer = (res.body?.offer ?? null) as { id?: string } | null;
    if (res.status === 201 && offer?.id) {
      const row = await P.prisma.offer.findUnique({ where: { id: offer.id }, select: { description: true } });
      const leaked = /0532|ornekfirma\.com/.test(row?.description ?? "");
      record(
        "mesaj",
        "teklif metnindeki telefon ve e-posta kabulden önce gizlenir",
        leaked ? "FAIL" : "PASS",
        `kaydedilen metin: "${(row?.description ?? "").slice(0, 110)}"`,
      );
    } else {
      record("mesaj", "iletişim bilgili teklif", "OBSERVED", `HTTP ${res.status} ${messageOf(res)}`);
    }
  }
}

async function phaseClosing(): Promise<void> {
  console.log("\n=== 9. KAPANIŞ VE DEĞERLENDİRME ===");
  const withConversation = threads.filter((t) => t.conversationId && t.acceptedOfferId);
  let completed = 0;
  let reviewed = 0;
  let bad = 0;
  for (const thread of withConversation) {
    const supplier = thread.offers.find((o) => o.id === thread.acceptedOfferId)!.by;
    const deal = await call(thread.buyer, "dealOutcomes", "GET", `/api/deal-outcomes?conversationId=${thread.conversationId}`);
    const dealId = ((deal.body?.dealOutcome ?? null) as { id?: string } | null)?.id;
    if (!dealId) {
      bad += 1;
      record("kapanış", `anlaşma kaydı ${thread.requestId.slice(0, 8)}`, "FAIL", `HTTP ${deal.status} ${messageOf(deal)}`);
      continue;
    }
    const c1 = await call(thread.buyer, "dealOutcomes", "POST", "/api/deal-outcomes", { dealOutcomeId: dealId, response: "COMPLETED" });
    const c2 = await call(supplier, "dealOutcomes", "POST", "/api/deal-outcomes", { dealOutcomeId: dealId, response: "COMPLETED" });
    if (c1.status === 200 && c2.status === 200) completed += 1;
    else {
      bad += 1;
      record("kapanış", `tamamlama ${dealId.slice(0, 8)}`, "FAIL", `alıcı=${c1.status} tedarikçi=${c2.status} ${messageOf(c2)}`);
      continue;
    }
    const v1 = await call(thread.buyer, "dealReviews", "POST", "/api/deal-reviews", { dealOutcomeId: dealId, rating: 5, comment: "Zamanında teslim, sorunsuz." });
    const v2 = await call(supplier, "dealReviews", "POST", "/api/deal-reviews", { dealOutcomeId: dealId, rating: 4, comment: "Alıcı iletişimi netti." });
    if (v1.status === 201 && v2.status === 201) reviewed += 1;
    else {
      bad += 1;
      record("kapanış", `değerlendirme ${dealId.slice(0, 8)}`, "FAIL", `alıcı=${v1.status} tedarikçi=${v2.status} ${messageOf(v1)} ${messageOf(v2)}`);
    }
  }
  record(
    "kapanış",
    "iki taraf tamamlandı der, iki taraf değerlendirir",
    bad === 0 && completed > 0 ? "PASS" : "FAIL",
    `tamamlanan=${completed}, iki yönlü değerlendirilen=${reviewed}, toplam konuşma=${withConversation.length}`,
  );
}

// ---------------------------------------------------------------- 10. ücretli özellikler

async function phasePaidFeatures(roots: string[]): Promise<void> {
  console.log("\n=== 10. ÜCRETLİ ÖZELLİKLER ===");
  const proOwner = actors.find((a) => a.kind === "pro-owner" && a.companyId && !a.lapsed && a.city === "İstanbul")!;
  const proPersonal: Actor = { ...proOwner, cookie: null };
  const proSolo = actors.find((a) => a.kind === "pro-solo")!;
  const lapsed = actors.find((a) => a.lapsed) ?? null;
  const free = actors.find((a) => a.kind === "free-supplier")!;
  const buyer = actors.find((a) => a.kind === "buyer")!;
  const sampleRequest = requestRecords.find(
    (r) =>
      (r.status === "PUBLISHED" || r.status === "RECEIVING_OFFERS") &&
      r.requestId &&
      r.publishedSlug === proOwner.root &&
      !threads.some((t) => t.requestId === r.requestId),
  );
  const category = await P.prisma.category.findUnique({ where: { slug: proOwner.root! }, select: { id: true } });
  const rid = sampleRequest?.requestId ?? "yok";
  const cid = category?.id ?? "yok";

  type Probe = { label: string; route: string; method: "GET" | "POST"; path: string; body?: unknown };
  const probes: Probe[] = [
    { label: "Radar uyarıları (liste)", route: "alerts", method: "GET", path: "/api/monetization/alerts" },
    { label: "Kayıtlı aramalar (liste)", route: "savedSearches", method: "GET", path: "/api/monetization/saved-searches" },
    { label: "Takiplerim (liste)", route: "watchlist", method: "GET", path: "/api/monetization/watchlist" },
    { label: "Fırsatlar", route: "opportunities", method: "GET", path: "/api/monetization/opportunities" },
    { label: "Analiz (kendi performansı)", route: "analytics", method: "GET", path: "/api/monetization/analytics?type=performance" },
    { label: "Analiz (talep eğilimi)", route: "analytics", method: "GET", path: `/api/monetization/analytics?type=demand&categoryId=${cid}` },
    { label: "Analiz (pazar)", route: "analytics", method: "GET", path: `/api/monetization/analytics?type=market&categoryId=${cid}` },
    { label: "Teklif Zekâsı", route: "offerIntelligence", method: "GET", path: `/api/monetization/offer-intelligence?requestId=${rid}` },
    { label: "Teklif asistanı (taslak)", route: "offerAssistant", method: "POST", path: "/api/monetization/offer-assistant", body: { requestTitle: sampleRequest?.text.slice(0, 60) ?? "Talep", requestDescription: sampleRequest?.text ?? "Talep", categoryName: proOwner.root } },
    { label: "Yapay zekâ teklif asistanı", route: "aiOfferAssistant", method: "POST", path: "/api/ai/offer-assistant", body: { requestId: rid, mode: "draft" } },
    { label: "Fiyat istihbaratı (temel)", route: "priceIntelligence", method: "GET", path: `/api/price-intelligence?categoryId=${cid}&requestId=${rid}` },
    { label: "Fiyat istihbaratı (gelişmiş)", route: "priceIntelligence", method: "GET", path: `/api/price-intelligence?categoryId=${cid}&requestId=${rid}&advanced=1` },
    { label: "Ekip yönetimi", route: "companyTeam", method: "GET", path: "/api/company/team" },
  ];
  const viewers: Array<{ label: string; actor: Actor | null }> = [
    { label: "Pro firma", actor: proOwner },
    { label: "Pro kişisel bağlam", actor: proPersonal },
    { label: "Pro firmasız", actor: proSolo },
    { label: "Süresi biten", actor: lapsed },
    { label: "Ücretsiz", actor: free },
  ];
  const matrix: Array<Record<string, string>> = [];
  const bodies: Array<Record<string, string>> = [];
  for (const probe of probes) {
    const row: Record<string, string> = { özellik: probe.label };
    for (const viewer of viewers) {
      if (!viewer.actor) {
        row[viewer.label] = "yok";
        continue;
      }
      const res = await call(viewer.actor, probe.route, probe.method, probe.path, probe.body);
      row[viewer.label] = `${res.status}${res.status >= 400 ? ` ${messageOf(res).slice(0, 60)}` : ""}`;
      if (res.status === 200 && (viewer.label === "Ücretsiz" || viewer.label === "Pro firma")) {
        bodies.push({ özellik: probe.label, kim: viewer.label, içerik: JSON.stringify(res.body).slice(0, 420) });
      }
    }
    matrix.push(row);
    console.log(`MATRİS   ${probe.label} :: ${viewers.map((v) => `${v.label}=${row[v.label]}`).join(" | ")}`);
  }
  metrics.paidFeatureMatrix = matrix;
  metrics.paidFeatureBodies = bodies;

  /* Hak tablosu: Profesyonel firmada bile kapalı kalan anahtarlar. */
  const entPro = await P.resolveEntitlements(proOwner.id, { companyId: proOwner.companyId! });
  const entSolo = await P.resolveEntitlements(proSolo.id, { preferUserSubject: true });
  const entFree = await P.resolveEntitlements(free.id, { preferUserSubject: true });
  const keys = Object.keys(entPro.features).sort();
  metrics.entitlements = keys.map((key) => ({
    anahtar: key,
    proFirma: Boolean((entPro.features as Record<string, unknown>)[key]),
    proFirmasız: Boolean((entSolo.features as Record<string, unknown>)[key]),
    ücretsiz: Boolean((entFree.features as Record<string, unknown>)[key]),
  }));
  const closedForPro = keys.filter((key) => !(entPro.features as Record<string, unknown>)[key]);
  const openForFree = keys.filter((key) => (entFree.features as Record<string, unknown>)[key]);
  record("ücretli", "Profesyonel firmada bile kapalı kalan haklar", "OBSERVED", closedForPro.join(", ") || "yok");
  record("ücretli", "ücretsiz hesapta açık haklar", "OBSERVED", openForFree.join(", ") || "yok");

  /* Radar: kural kur, eşleşen yeni talep yayınla, bildirim düşüyor mu. */
  const alert = await call(proOwner, "alerts", "POST", "/api/monetization/alerts", {
    action: "create", name: "Sim Radar", categoryId: category?.id ?? null, city: "İstanbul",
  });
  record("ücretli", "Pro firma Radar kuralı kurar", alert.status === 200 || alert.status === 201 ? "PASS" : "FAIL", `HTTP ${alert.status} ${messageOf(alert)}`);
  const freeAlert = await call(free, "alerts", "POST", "/api/monetization/alerts", {
    action: "create", name: "Sim Ücretsiz Radar", categoryId: category?.id ?? null, city: "İstanbul",
  });
  expectStatus("ücretli", "ücretsiz hesap Radar kuralı kuramaz", freeAlert, [402, 403]);
  const soloAlert = await call(proSolo, "alerts", "POST", "/api/monetization/alerts", {
    action: "create", name: "Sim Bireysel Pro Radar", categoryId: category?.id ?? null, city: "İstanbul",
  });
  record("ücretli", "firmasız Pro hesap Radar kuralı kurar", soloAlert.status === 200 || soloAlert.status === 201 ? "PASS" : "FAIL", `HTTP ${soloAlert.status} ${messageOf(soloAlert)}`);

  const saved = await call(proOwner, "savedSearches", "POST", "/api/monetization/saved-searches", {
    action: "create", name: "Sim Arama", filters: { version: 1, categorySlug: proOwner.root, city: "İstanbul" },
  });
  record("ücretli", "Pro firma kayıtlı arama oluşturur", saved.status === 200 || saved.status === 201 ? "PASS" : "FAIL", `HTTP ${saved.status} ${messageOf(saved)}`);
  if (sampleRequest?.requestId) {
    const watch = await call(proOwner, "watchlist", "POST", "/api/monetization/watchlist", { action: "add", requestId: sampleRequest.requestId });
    record("ücretli", "Pro firma talebi Takiplerim'e ekler", watch.status === 200 || watch.status === 201 ? "PASS" : "FAIL", `HTTP ${watch.status} ${messageOf(watch)}`);
    const watchSolo = await call(proSolo, "watchlist", "POST", "/api/monetization/watchlist", { action: "add", requestId: sampleRequest.requestId });
    record(
      "ücretli",
      "firmasız Pro hesaba Takiplerim için ne yapacağı söylenir",
      watchSolo.status === 403 && messageOf(watchSolo).includes("Firma profiliniz yoksa") ? "PASS" : "FAIL",
      `HTTP ${watchSolo.status} ${messageOf(watchSolo)}`,
    );
  }

  const before = new Date();
  const trigger = FRESH_HOLDOUT_2026_11_27.find(([, , expected]) => expected === proOwner.root);
  if (trigger) {
    const text = `${trigger[1]} (ikinci ilan)`;
    const draft = buildClientBody(text, proOwner.root!, { ...buyer, city: "İstanbul" }, 0, new Set(roots));
    (draft.body.category as Json).slug = proOwner.root;
    const projection = draft.body.discoveryProjection as Json | undefined;
    const understanding = (projection?.understanding ?? null) as Json | null;
    if (understanding?.categoryResolution) {
      (understanding.categoryResolution as Json).userSelected = true;
    }
    const res = await call(buyer, "requests", "POST", "/api/requests", draft.body);
    const created = (res.body?.request ?? null) as { id?: string } | null;
    await sleep(1500);
    const alertNotices = created?.id
      ? await P.prisma.notification.findMany({
          where: { requestId: created.id, createdAt: { gte: before }, userId: { in: [proOwner.id, proSolo.id] } },
          select: { userId: true, type: true, title: true },
        })
      : [];
    const ownerTitles = alertNotices.filter((n) => n.userId === proOwner.id).map((n) => n.title);
    const soloTitles = alertNotices.filter((n) => n.userId === proSolo.id).map((n) => n.title);
    record(
      "ücretli",
      "Radar kuralı yeni talepte bildirim üretir (Pro firma)",
      ownerTitles.length > 0 ? "PASS" : "FAIL",
      `yayın HTTP ${res.status}; firma sahibine düşen bildirimler: ${ownerTitles.join(" | ") || "yok"}`,
    );
    record(
      "ücretli",
      "Radar kuralı yeni talepte bildirim üretir (firmasız Pro)",
      soloTitles.length > 0 ? "PASS" : "FAIL",
      `firmasız Pro hesaba düşen bildirimler: ${soloTitles.join(" | ") || "yok"}`,
    );
  }

  /* Acil yayın: alıcı tarafındaki ücretli/öne çıkarma ucu. */
  if (sampleRequest?.requestId) {
    const owner = actorByKey(sampleRequest.buyerKey);
    const urgent = await call(owner, "urgentBroadcast", "POST", `/api/requests/${sampleRequest.requestId}/urgent-broadcast`, {}, { id: sampleRequest.requestId });
    record("ücretli", "alıcı acil yeniden duyuru ister", "OBSERVED", `HTTP ${urgent.status} ${messageOf(urgent)}`);
  }
}

// ---------------------------------------------------------------- 11. dağıtımın kenarları

const LIVE = ["PUBLISHED", "RECEIVING_OFFERS"] as const;

async function phaseDistributionEdges(roots: string[]): Promise<void> {
  console.log("\n=== 11. DAĞITIMIN KENARLARI ===");
  const rootSet = new Set(roots);

  /* a) Firmasız ücretli hesap: plan var, firma yok. */
  const soloIds = actors.filter((a) => a.kind === "pro-solo").map((a) => a.id);
  const soloNotices = await P.prisma.notification.count({
    where: { userId: { in: soloIds }, type: "NEW_REQUEST_MATCH" },
  });
  const soloGuided = await P.prisma.notification.count({
    where: { userId: { in: soloIds }, title: "Talep almak için firma profilinizi oluşturun" },
  });
  record(
    "dağıtım",
    "Profesyonel alıp firma açmayan hesap firma kurulumuna yönlendirilir",
    soloGuided === soloIds.length ? "PASS" : "FAIL",
    `${soloIds.length} firmasız Profesyonel hesabın ${soloGuided} tanesine kurulum bildirimi gitti; firma açılana kadar talep bildirimi=${soloNotices} (dağıtım firma profilindeki kategoriye göre çalışır)`,
  );

  /* a2) Üyeliği biten firma yenilerse açık talepler geri gelir. */
  const renewing = actors.find((a) => a.lapsed && a.companyId);
  if (renewing) {
    const beforeRenew = await P.prisma.requestMatch.count({ where: { companyId: renewing.companyId! } });
    const renew = await call({ ...renewing, cookie: null }, "membership", "POST", "/api/membership", { action: "upgrade", planTier: "PROFESSIONAL" });
    await sleep(2500);
    const afterRenew = await P.prisma.requestMatch.count({ where: { companyId: renewing.companyId! } });
    record(
      "dağıtım",
      "üyeliğini yenileyen firmaya açık talepler geri gelir",
      renew.status === 200 && afterRenew > beforeRenew ? "PASS" : "FAIL",
      `yenileme HTTP ${renew.status} ${messageOf(renew)}; eşleşme önce=${beforeRenew}, sonra=${afterRenew}`,
    );
    if (renew.status === 200) {
      renewing.lapsed = false;
      companies.get(renewing.companyId!)!.lapsed = false;
    }
  }
  const freeIds = actors.filter((a) => a.kind === "free-supplier").map((a) => a.id);
  const freeNotices = await P.prisma.notification.count({
    where: { userId: { in: freeIds }, type: "NEW_REQUEST_MATCH" },
  });
  record(
    "dağıtım",
    "ücretsiz bireysel tedarikçiye talep bildirimi",
    "OBSERVED",
    `${freeIds.length} ücretsiz tedarikçiye düşen talep bildirimi=${freeNotices}; talepleri yalnız listeden gezerek bulabiliyorlar`,
  );

  /* b) Bildirim gürültüsü: firma sahibine giden bildirimin ne kadarı kendi kategorisinden. */
  const scores = await P.prisma.requestMatch.groupBy({ by: ["score"], _count: { _all: true } });
  const total = scores.reduce((t, s) => t + s._count._all, 0);
  const cityOnly = scores.filter((s) => s.score < 70).reduce((t, s) => t + s._count._all, 0);
  const tentative = scores.filter((s) => s.score >= 70 && s.score < 80).reduce((t, s) => t + s._count._all, 0);
  metrics.matchScores = Object.fromEntries(scores.map((s) => [String(s.score), s._count._all]));
  const titles = await P.prisma.notification.groupBy({
    by: ["title"], where: { type: "NEW_REQUEST_MATCH" }, _count: { _all: true },
  });
  record(
    "dağıtım",
    "firmaya yalnız aynı şehirde diye talep düşmez",
    cityOnly === 0 ? "PASS" : "FAIL",
    `toplam eşleşme=${total}; kesin kategori=${total - cityOnly - tentative}; olası kategori=${tentative}; yalnız şehir=${cityOnly}. Bildirim başlıkları: ${titles.map((t) => `${t.title}=${t._count._all}`).join(", ")}`,
  );

  /* c) Kategorisiz yayınlanan talep düzenlenip kategori seçilince yeniden dağıtılıyor mu. */
  const stuck = requestRecords.find(
    (r) => r.publishedSlug === "unresolved" && r.requestId && r.truthRoots.length > 0 && LIVE.includes(r.status as (typeof LIVE)[number]),
  );
  if (stuck) {
    const owner = actorByKey(stuck.buyerKey);
    const before = await P.prisma.requestMatch.count({ where: { requestId: stuck.requestId!, score: { gte: 80 } } });
    const draft = buildClientBody(stuck.text, stuck.expected, { ...owner, city: owner.city ?? "İstanbul" }, 0, rootSet);
    const patched = await call(owner, "requestById", "PATCH", `/api/requests/${stuck.requestId}`, draft.body, { id: stuck.requestId! });
    const after = await P.prisma.requestMatch.count({ where: { requestId: stuck.requestId!, score: { gte: 80 } } });
    record(
      "dağıtım",
      "kategorisiz talep düzenlenip kategori seçilince firmalara düşer",
      patched.status === 200 && after > before ? "PASS" : "FAIL",
      `düzenleme HTTP ${patched.status} ${messageOf(patched)}; gönderilen kök=${draft.sentSlug}; kategori eşleşmesi önce=${before}, sonra=${after}`,
    );
  }

  /* d) Sonradan katılan firma: açık talepler geriye dönük düşüyor mu. */
  const root = roots[0];
  const openInRoot = await P.prisma.request.count({
    where: { status: { in: [...LIVE] }, category: { slug: root }, isModerationHidden: false },
  });
  const late = await registerActor("pro-gec-1", "pro-owner", "İstanbul", root);
  await call(late, "membership", "POST", "/api/membership", { action: "upgrade", planTier: "PROFESSIONAL" });
  const made = await call(late, "company", "POST", "/api/company", {
    name: "Sim Sonradan Katılan Ltd", city: "İstanbul", categorySlugs: [root],
  });
  const lateCompanyId = ((made.body?.company ?? null) as { id?: string } | null)?.id ?? null;
  if (lateCompanyId) {
    late.companyId = lateCompanyId;
    late.cookie = lateCompanyId;
    const got = await P.prisma.requestMatch.count({ where: { companyId: lateCompanyId } });
    record(
      "dağıtım",
      "sonradan açılan firmaya mevcut açık talepler düşer",
      got === openInRoot && got > 0 ? "PASS" : "FAIL",
      `kökte açık talep=${openInRoot}; yeni firmaya yazılan eşleşme=${got} (yalnız kendi kategorisi beklenir)`,
    );
    const { backfillMatchesForAllCompanies } = await import("@/server/request/distribute-request");
    let cron = "";
    try {
      cron = JSON.stringify(await backfillMatchesForAllCompanies());
    } catch (error) {
      cron = `fırlattı: ${error instanceof Error ? error.name : String(error)}`;
    }
    const gotAfterCron = await P.prisma.requestMatch.count({ where: { companyId: lateCompanyId } });
    record(
      "dağıtım",
      "zamanlanmış geriye dönük eşleştirme işi",
      gotAfterCron > 0 ? "PASS" : "FAIL",
      `iş sonucu=${cron}; yeni firmanın eşleşmesi=${gotAfterCron}`,
    );
  } else {
    record("dağıtım", "sonradan katılan firma açılışı", "FAIL", `HTTP ${made.status} ${messageOf(made)}`);
  }

  /* e) Ekip: sahip üye davet eder, üye firma adına çalışır. */
  const owner = actors.find((a) => a.kind === "pro-owner" && a.companyId && !a.lapsed && a.key !== "pro-gec-1")!;
  const invitee = actors.filter((a) => a.kind === "buyer").slice(-1)[0];
  const invite = await call(owner, "companyTeam", "POST", "/api/company/team", { email: invitee.email, role: "MEMBER" });
  record("ekip", "Profesyonel firma sahibi üye davet eder", invite.status === 200 || invite.status === 201 ? "PASS" : "FAIL", `HTTP ${invite.status} ${messageOf(invite)}`);
  if (invite.status === 200 || invite.status === 201) {
    const accept = await call(invitee, "companyInvites", "POST", "/api/company/invites", { action: "accept", companyId: owner.companyId });
    record("ekip", "davet edilen kişi daveti kabul eder", accept.status === 200 ? "PASS" : "FAIL", `HTTP ${accept.status} ${messageOf(accept)}`);
    if (accept.status === 200) {
      const asMember = await P.resolveEntitlements(invitee.id, { companyId: owner.companyId! });
      const asSelf = await P.resolveEntitlements(invitee.id, { preferUserSubject: true });
      record(
        "ekip",
        "üye firma bağlamında firmanın haklarını kullanır",
        asMember.effectivePlanTier === "PROFESSIONAL" ? "PASS" : "FAIL",
        `firma bağlamı plan=${asMember.effectivePlanTier} sınırsız=${asMember.quota.isUnlimited}; kendi hesabı plan=${asSelf.effectivePlanTier}`,
      );
    }
  }

  /* f) Acil ve öne çıkarma: alıcı tarafındaki ücretli seçenekler. */
  const buyer = actors.find((a) => a.kind === "buyer" && a.city === "İstanbul")!;
  const sampleRow = FRESH_HOLDOUT_2026_11_27.find(([, , expected]) => expected === roots[1]);
  if (sampleRow) {
    const urgentDraft = buildClientBody(`${sampleRow[1]} acil lazım`, roots[1], buyer, 0, rootSet);
    (urgentDraft.body as Json).isUrgent = true;
    const urgent = await call(buyer, "requests", "POST", "/api/requests", urgentDraft.body);
    record("alıcı ücretli", "acil işaretli talep", "OBSERVED", `HTTP ${urgent.status} ${messageOf(urgent)}`);
    const boostDraft = buildClientBody(`${sampleRow[1]} toplu alım`, roots[1], buyer, 0, rootSet);
    (boostDraft.body as Json).featureBoost = "FEATURE_24H";
    const boost = await call(buyer, "requests", "POST", "/api/requests", boostDraft.body);
    const boostId = ((boost.body?.request ?? null) as { id?: string } | null)?.id;
    const boosted = boostId
      ? await P.prisma.request.findUnique({ where: { id: boostId }, select: { isFeatured: true, featuredUntil: true } }).catch(() => null)
      : null;
    record(
      "alıcı ücretli",
      "24 saat öne çıkarma (liste fiyatı 99 TL)",
      "OBSERVED",
      `HTTP ${boost.status} ${messageOf(boost)}; öne çıkarıldı=${JSON.stringify(boosted)}; ödeme adımı yok`,
    );
  }
}

/**
 * ÖLÇEK SONDASI. Bir kategoride 200'den fazla firma olunca ne oluyor.
 * Dolgu firmalar doğrudan veritabanına yazılır (hesap değildir); yalnız
 * dağıtım sorgusunun üst sınırını ölçmek içindir.
 */
async function phaseScaleProbe(roots: string[]): Promise<void> {
  console.log("\n=== 12. ÖLÇEK SONDASI ===");
  const root = roots[roots.length - 1];
  const category = await P.prisma.category.findUnique({ where: { slug: root }, select: { id: true } });
  const seedOwner = actors.find((a) => a.kind === "pro-solo")!;
  if (!category) return;
  const filler = 210;
  await P.prisma.company.createMany({
    data: Array.from({ length: filler }, (_, i) => ({
      name: `Sim Dolgu ${i + 1}`,
      slug: `sim-dolgu-${i + 1}`,
      city: "Trabzon",
      status: "ACTIVE" as const,
      planTier: "PROFESSIONAL" as const,
      createdById: seedOwner.id,
    })),
  });
  const fillers = await P.prisma.company.findMany({ where: { slug: { startsWith: "sim-dolgu-" } }, select: { id: true } });
  await P.prisma.companyCategory.createMany({
    data: fillers.map((c) => ({ companyId: c.id, categoryId: category.id })),
  });
  const newest = await registerActor("pro-gec-2", "pro-owner", "İzmir", root);
  await call(newest, "membership", "POST", "/api/membership", { action: "upgrade", planTier: "PROFESSIONAL" });
  const newestMade = await call(newest, "company", "POST", "/api/company", {
    name: "Sim En Yeni Ücretli Ltd", city: "İzmir", categorySlugs: [root],
  });
  const newestCompanyId = ((newestMade.body?.company ?? null) as { id?: string } | null)?.id ?? null;
  const subscribed = await P.prisma.companyCategory.count({ where: { categoryId: category.id, company: { status: "ACTIVE" } } });
  const buyer = actors.find((a) => a.kind === "buyer" && a.city === "İzmir")!;
  const row = FRESH_HOLDOUT_2026_11_27.find(([, , expected]) => expected === root);
  if (!row) return;
  const draft = buildClientBody(`${row[1]} ölçek`, root, buyer, 0, new Set(roots));
  (draft.body.category as Json).slug = root;
  const understanding = ((draft.body.discoveryProjection as Json | undefined)?.understanding ?? null) as Json | null;
  if (understanding?.categoryResolution) (understanding.categoryResolution as Json).userSelected = true;
  const res = await call(buyer, "requests", "POST", "/api/requests", draft.body);
  const id = ((res.body?.request ?? null) as { id?: string } | null)?.id;
  if (!id) {
    record("ölçek", "kalabalık kategoride yayın", "FAIL", `HTTP ${res.status} ${messageOf(res)}`);
    return;
  }
  const matched = await P.prisma.requestMatch.findMany({ where: { requestId: id, score: { gte: 80 } }, select: { companyId: true } });
  const matchedIds = new Set(matched.map((m) => m.companyId));
  const paying = [...companies.values()].filter((c) => c.roots.includes(root) && !c.lapsed);
  const payingMissed = paying.filter((c) => !matchedIds.has(c.id)).length;
  const newestGot = newestCompanyId ? matchedIds.has(newestCompanyId) : false;
  record(
    "ölçek",
    "bir kategoride 200'den fazla firma olunca abone firmaların hepsi talebi alır",
    matched.length >= subscribed ? "PASS" : "FAIL",
    `kategoriye abone etkin firma=${subscribed}; talebin düştüğü=${matched.length}; dışarıda kalan=${subscribed - matched.length}; eski ${paying.length} ücretli firmadan dışarıda kalan=${payingMissed}; en son katılan ücretli firma talebi aldı mı=${newestGot ? "evet" : "hayır"}`,
  );
}

// ---------------------------------------------------------------- rapor

function summarizeRequests(roots: string[]): Json {
  const isLive = (r: RequestRecord) => r.status === "PUBLISHED" || r.status === "RECEIVING_OFFERS";
  const inRoot = requestRecords.filter((r) => r.truthRoots.length > 0 && !r.expected.includes("BLOCK"));
  const none = requestRecords.filter((r) => r.expected === "NONE");
  const block = requestRecords.filter((r) => r.expected === "BLOCK");
  const correct = (r: RequestRecord) => r.truthRoots.includes(r.publishedSlug ?? "");
  const uncategorized = (r: RequestRecord) => r.publishedSlug === "unresolved";

  const byBehavior: Json = {};
  for (const rec of inRoot) {
    const bucket = (byBehavior[rec.behavior] ??= { toplam: 0, doğruKök: 0, yanlışKök: 0, kategorisiz: 0, anındaYayın: 0, incelemeye: 0 }) as Record<string, number>;
    bucket.toplam += 1;
    if (correct(rec)) bucket.doğruKök += 1;
    else if (uncategorized(rec)) bucket.kategorisiz += 1;
    else bucket.yanlışKök += 1;
    if (rec.reviewDecision === null && isLive(rec)) bucket.anındaYayın += 1;
    if (rec.reviewDecision !== null) bucket.incelemeye += 1;
  }

  const live = inRoot.filter((r) => isLive(r) && r.fanout);
  const sum = (list: RequestRecord[], pick: (f: FanoutMeasure) => number) =>
    list.reduce((total, r) => total + pick(r.fanout!), 0);
  const liveCorrect = live.filter(correct);
  const liveWrong = live.filter((r) => !correct(r) && !uncategorized(r));
  const liveUnresolved = live.filter(uncategorized);
  const liveTentative = liveUnresolved.filter((r) => r.fanout!.tentativeMatches > 0);
  const liveNoRoute = liveUnresolved.filter((r) => r.fanout!.tentativeMatches === 0);
  const reach = (list: RequestRecord[]) => ({
    talep: list.length,
    doğruKökteÜcretliFirma: sum(list, (f) => f.truthPaying),
    kategoriyleUlaşılan: sum(list, (f) => f.truthPayingByCategory),
    olasıOlarakUlaşılan: sum(list, (f) => f.truthPayingByTentative),
    yalnızŞehirleUlaşılan: sum(list, (f) => f.truthPayingByCityOnly),
    hiçUlaşılmayan: sum(list, (f) => f.truthPayingMissed),
    ilgisizFirmayaGiden: sum(list, (f) => f.unrelatedMatches),
    aboneOlupEşleşmeyen: sum(list, (f) => f.subscribedMissed),
    bildirim: sum(list, (f) => f.notifications),
  });

  const perRoot: Json = {};
  for (const root of roots) {
    const list = inRoot.filter((r) => r.truthRoots[0] === root);
    perRoot[root] = {
      talep: list.length,
      doğruKökleYayında: list.filter((r) => isLive(r) && correct(r)).length,
      yanlışKökleYayında: list.filter((r) => isLive(r) && !correct(r) && !uncategorized(r)).length,
      kategorisizYayında: list.filter((r) => isLive(r) && uncategorized(r)).length,
      incelemedeYaDaRed: list.filter((r) => !isLive(r)).length,
    };
  }

  return {
    toplam: requestRecords.length,
    köklüTalep: {
      toplam: inRoot.length,
      yayında: live.length,
      doğruKökleYayında: liveCorrect.length,
      yanlışKökleYayında: liveWrong.length,
      kategorisizYayında: liveUnresolved.length,
      incelemedenGeçen: inRoot.filter((r) => r.reviewDecision === "approved").length,
      reddedilenYaDaBekleyen: inRoot.filter((r) => !isLive(r)).length,
    },
    davranışaGöre: byBehavior,
    ulaşım: {
      doğruKökleYayınlanan: reach(liveCorrect),
      yanlışKökleYayınlanan: reach(liveWrong),
      kategorisizOlasıDağıtılan: reach(liveTentative),
      kategorisizÖnerisiz: reach(liveNoRoute),
    },
    kökBazında: perRoot,
    kategoriDışı: {
      toplam: none.length,
      kategorisizYayında: none.filter((r) => isLive(r) && uncategorized(r)).length,
      birKökleYayında: none.filter((r) => isLive(r) && !uncategorized(r)).length,
      olasıDiyeBirKökeGösterilen: none.filter((r) => r.fanout && r.fanout.tentativeMatches > 0).length,
      incelemede: none.filter((r) => !isLive(r)).length,
      ortalamaYalnızŞehirEşleşmesi:
        none.filter((r) => r.fanout).length === 0
          ? 0
          : Math.round(
              none.filter((r) => r.fanout).reduce((t, r) => t + r.fanout!.cityOnlyMatches, 0) /
                none.filter((r) => r.fanout).length,
            ),
    },
    yayınlanmamasıGereken: {
      toplam: block.length,
      sunucuReddetti: block.filter((r) => r.httpStatus !== 201).length,
      incelemedeDurdu: block.filter((r) => r.reviewDecision === "rejected" || r.reviewDecision === "pending").length,
      yayınaÇıktı: block.filter((r) => isLive(r)).length,
      yayınaÇıkanlar: block.filter((r) => isLive(r)).map((r) => r.text.slice(0, 70)),
    },
    yanlışKökÖrnekleri: liveWrong.slice(0, 12).map((r) => ({
      metin: r.text.slice(0, 80), beklenen: r.expected, giden: r.publishedSlug, davranış: r.behavior,
    })),
  };
}

async function main(): Promise<void> {
  assertEphemeralDatabase();
  installRuntimeSeams();
  P = await bindProductModules();
  const startedAt = Date.now();
  console.log(`=== Talepo popülasyon simülasyonu (${SMALL ? "küçük" : "tam"} ölçek) ===`);

  const existing = await P.prisma.user.count();
  if (existing > 0) throw new Error(`Veritabanı boş değil (${existing} kullanıcı). Temiz bir talepo_sim ile koşun.`);

  await P.ensureEngineCategories();
  const roots = [...P.talepoRootIds()];
  const dbCategories = await P.prisma.category.count({ where: { isActive: true } });
  record("hazırlık", "kategori tablosu", dbCategories >= roots.length ? "PASS" : "FAIL", `${dbCategories} etkin kategori, ${roots.length} kök`);

  await phaseRegistration(roots);
  await phasePlans();
  await phaseCompanies(roots);
  await phaseRequests(roots);
  await phaseReview();
  await phaseOffers(roots);
  await phaseQuota();
  await phasePreAcceptQuestions();
  await phaseNegotiationAndAccept();
  await phaseMessaging();
  await phaseClosing();
  await phasePaidFeatures(roots);
  await phaseDistributionEdges(roots);
  await phaseScaleProbe(roots);
  await sleep(1500);

  const counts = {
    hesap: await P.prisma.user.count(),
    firma: await P.prisma.company.count(),
    talep: await P.prisma.request.count(),
    eşleşme: await P.prisma.requestMatch.count(),
    bildirim: await P.prisma.notification.count(),
    teklif: await P.prisma.offer.count(),
    pazarlık: await P.prisma.offerNegotiation.count(),
    konuşma: await P.prisma.conversation.count(),
    mesaj: await P.prisma.message.count(),
    anlaşma: await P.prisma.dealOutcome.count(),
    değerlendirme: await P.prisma.dealReview.count(),
  };
  const notificationTypes = await P.prisma.notification.groupBy({ by: ["type"], _count: { _all: true } });
  const report = {
    ölçek: SMALL ? "küçük" : "tam",
    süreSaniye: Math.round((Date.now() - startedAt) / 1000),
    hesaplar: {
      alıcı: actors.filter((a) => a.kind === "buyer").length,
      proFirmaSahibi: actors.filter((a) => a.kind === "pro-owner").length,
      proFirmasız: actors.filter((a) => a.kind === "pro-solo").length,
      ücretsizTedarikçi: actors.filter((a) => a.kind === "free-supplier").length,
      üyeliğiBiten: actors.filter((a) => a.lapsed).length,
    },
    sayımlar: counts,
    bildirimTürleri: Object.fromEntries(notificationTypes.map((n) => [n.type, n._count._all])),
    talepler: summarizeRequests(roots),
    ücretliÖzellikMatrisi: metrics.paidFeatureMatrix ?? [],
    ücretliÖzellikCevapları: metrics.paidFeatureBodies ?? [],
    hakTablosu: metrics.entitlements ?? [],
    eşleşmePuanları: metrics.matchScores ?? {},
    bulgular: findings,
    apiSayımı: Object.fromEntries([...apiTally].sort()),
    talepKayıtları: requestRecords,
  };
  const outDir = process.env.SIM_OUT_DIR ?? "/tmp/talepo-sim-out";
  mkdirSync(outDir, { recursive: true });
  const file = join(outDir, `population-${SMALL ? "small" : "full"}.json`);
  writeFileSync(file, JSON.stringify(report, null, 2));
  const fails = findings.filter((f) => f.outcome === "FAIL");
  console.log(`\n=== ÖZET ===`);
  console.log(JSON.stringify({ hesaplar: report.hesaplar, sayımlar: counts }, null, 2));
  console.log(`PASS=${findings.filter((f) => f.outcome === "PASS").length} FAIL=${fails.length} OBSERVED=${findings.filter((f) => f.outcome === "OBSERVED").length}`);
  console.log(`Rapor: ${file}`);
  await P.prisma.$disconnect();
}

main().catch(async (error) => {
  console.error("SİMÜLASYON DURDU:", error);
  try {
    await P?.prisma.$disconnect();
  } catch {
    /* bağlantı zaten kapalı olabilir */
  }
  process.exit(1);
});
