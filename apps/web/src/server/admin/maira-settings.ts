import "server-only";

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { writeAdminAudit } from "@/server/admin/audit";
import { createEngineClient, DEFAULT_LUNA_MODEL, DEFAULT_OPENAI_BASE_URL } from "@/server/request-understanding/engine/client";

// Never serialize this object to a client component. Read only in server code.
export type MairaSettings = {
  budgetUsd: number | null;
  apiKey: string | null;
  storageReady: boolean;
  vaultReady: boolean;
  locked: boolean;
};

type Update =
  | { action: "budget"; budgetUsd: number | null }
  | { action: "connect"; apiKey: string }
  | { action: "disconnect" };

const aad = Buffer.from("talepo:maira:openai:1");
const validApiKey = (value: string) => /^sk-(?!admin-)[a-zA-Z0-9_-]{16,512}$/.test(value);

// Generate independently with openssl rand -base64 32. Never reuse the session secret.
function vaultKey() {
  const raw = process.env.TALEPO_MAIRA_VAULT_KEY?.trim();
  if (!raw || raw === process.env.NEXTAUTH_SECRET?.trim()) return null;
  if (/^[a-fA-F0-9]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  if (/^[a-zA-Z0-9+/]{43}=$/.test(raw)) {
    const key = Buffer.from(raw, "base64");
    if (key.toString("base64") === raw) return key;
  }
  return null;
}

function seal(value: string, key: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aad);
  const bytes = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return "v1." + Buffer.concat([iv, cipher.getAuthTag(), bytes]).toString("base64url");
}

function unseal(value: string, key: Buffer) {
  const bytes = Buffer.from(value.slice(3), "base64url");
  if (bytes.length < 29 || "v1." + bytes.toString("base64url") !== value) throw Error("invalid_vault_record");
  const cipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12));
  cipher.setAAD(aad);
  cipher.setAuthTag(bytes.subarray(12, 28));
  const secret = Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString("utf8");
  if (!validApiKey(secret)) throw Error("invalid_vault_record");
  return secret;
}

export async function readMairaSettings(): Promise<MairaSettings> {
  const key = vaultKey();
  const config: MairaSettings = { budgetUsd: null, apiKey: null, storageReady: false, vaultReady: !!key, locked: true };
  try {
    const [row] = await prisma.$queryRaw<{ budgetCents: number | null; encryptedKey: string | null }[]>
      `SELECT "budgetCents", "encryptedKey" FROM "MairaSettings" WHERE "id" = 1`;
    config.storageReady = true;
    if (row) {
      config.budgetUsd = row.budgetCents === null ? null : row.budgetCents / 100;
      if (row.encryptedKey !== null) {
        if (!key) return config;
        config.apiKey = unseal(row.encryptedKey, key);
      }
    }
    config.locked = false;
  } catch {
    // Only a confirmed, pre-migration installation can fall back to the old
    // environment settings. A bad tag, missing vault key or outage stays locked.
    if (!config.storageReady) {
      const [check] = await prisma.$queryRaw<{ absent: boolean }[]>
        `SELECT to_regclass('"MairaSettings"') IS NULL AS absent`.catch(() => []);
      if (check?.absent === true) config.locked = false;
    }
  }
  return config;
}

export function parseMairaUpdate(input: unknown): Update | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const fields = Object.keys(input).length;
  const { action, budgetUsd, apiKey } = input as Record<string, unknown>;
  if (action === "disconnect" && fields === 1) return { action };
  if (fields !== 2) return null;
  if (action === "budget" && (budgetUsd === null ||
    (typeof budgetUsd === "number" && budgetUsd >= 0.01 && budgetUsd <= 10_000_000 &&
      Math.round(budgetUsd * 100) / 100 === budgetUsd))) return { action, budgetUsd };
  if (action === "connect" && typeof apiKey === "string" && validApiKey(apiKey.trim())) {
    return { action, apiKey: apiKey.trim() };
  }
  return null;
}

export async function saveMairaSettings(actorId: string, update: Update) {
  const action = update.action;
  let encrypted: string | null = null;
  if (action === "connect") {
    const key = vaultKey();
    if (!key) return { status: 503, message: "Sunucuda güvenli anahtar saklama henüz ayarlanmadı." };
    const model = process.env.TALEPO_LUNA_MODEL?.trim() || DEFAULT_LUNA_MODEL;
    try {
      // Only a model availability GET, pinned to OpenAI even if an environment
      // override points the older integration to another host. No generation.
      await createEngineClient({
        enabled: true, apiKey: update.apiKey, model, baseUrl: DEFAULT_OPENAI_BASE_URL, timeoutMs: 8000,
      }).checkConnection();
    } catch {
      return { status: 502, message: "OpenAI bağlantısı doğrulanamadı. Anahtarı ve model erişimini kontrol edin. Mevcut ayar korundu." };
    }
    encrypted = seal(update.apiKey, key);
  }

  const message = action === "budget"
    ? update.budgetUsd === null ? "Aylık bütçe hedefi kaldırıldı." : "Aylık bütçe hedefi kaydedildi."
    : action === "connect" ? "OpenAI bağlantısı doğrulandı ve anahtar şifrelenerek kaydedildi."
      : "Paneldeki anahtar kaldırıldı. Sunucu ayarları geçerli.";
  await prisma.$transaction(async tx => {
    // Updating just the relevant column also preserves simultaneous budget edits.
    if (action === "budget") {
      const cents = update.budgetUsd === null ? null : Math.round(update.budgetUsd * 100);
      await tx.$executeRaw`INSERT INTO "MairaSettings" ("id", "budgetCents") VALUES (1, ${cents}::int)
        ON CONFLICT ("id") DO UPDATE SET "budgetCents" = EXCLUDED."budgetCents", "updatedAt" = CURRENT_TIMESTAMP`;
    } else {
      await tx.$executeRaw`INSERT INTO "MairaSettings" ("id", "encryptedKey") VALUES (1, ${encrypted}::text)
        ON CONFLICT ("id") DO UPDATE SET "encryptedKey" = EXCLUDED."encryptedKey", "updatedAt" = CURRENT_TIMESTAMP`;
    }
    await writeAdminAudit(tx, {
      actorId, action: "USER_UPDATED", reason: message,
      metadata: { resourceType: "MAIRA_SETTINGS", operation: action },
    });
  });
  return { status: 200, message };
}
