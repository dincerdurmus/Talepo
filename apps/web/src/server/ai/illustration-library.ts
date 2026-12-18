import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import {
  APPLIANCE_BRANDS, BABY_BRANDS, FURNITURE_BRANDS, HOME_KITCHEN_BRANDS,
  MACHINERY_BRANDS, TECHNOLOGY_BRANDS, TECHNOLOGY_PRODUCT_MODELS,
} from "@/lib/ai/parser/brand-catalog";
import { validateImageBuffer } from "@/lib/media/image-validation";
import { illustrationPrompt, visualFacts } from "@/lib/request/illustration";
import { loadAllTaxonomyNodes } from "@/lib/taxonomy/loader";

function normalize(value: string) {
  return value.trim().normalize("NFC").replace(/\s+/g, " ").replace(/İ/g, "i").toLowerCase();
}

function dictionary(values: string[]) {
  return new Map(values.map(value => [normalize(value), value]));
}

const types = dictionary(loadAllTaxonomyNodes()
  .filter(n => n.status === "active" && n.nodeType === "PRODUCT_TYPE" &&
    !["health", "real-estate", "services"].includes(n.categoryId))
  .map(n => n.canonicalName));
const brands = dictionary([
  ...TECHNOLOGY_BRANDS, ...APPLIANCE_BRANDS, ...BABY_BRANDS,
  ...FURNITURE_BRANDS, ...HOME_KITCHEN_BRANDS, ...MACHINERY_BRANDS,
].map(b => b.canonical));
const colors = dictionary([
  "Beyaz", "Siyah", "Kırmızı", "Mavi", "Yeşil", "Gri", "Pembe", "Mor", "Sarı", "Turuncu",
  "Gümüş", "Altın", "Kahverengi", "Bej", "Antrasit", "Lacivert", "Bordo", "Krem", "Şeffaf",
]);
const models = new Map(TECHNOLOGY_PRODUCT_MODELS.map(m => [normalize(m.canonical), m]));

/**
 * Shared illustrations are drawn exclusively from server catalog literals.
 * A single unknown attribute makes the entire generation private. Never cache
 * a prompt made from arbitrary text, uploads, a draft id or a user identifier.
 */
export function catalogIllustration(input: unknown) {
  const facts = visualFacts(input);
  if (!Array.isArray(input) || input.length !== facts.length) return null;
  const canonical = new Map<string, string>();
  const model = facts.find(f => f.key === "model");
  if (model) {
    const entry = models.get(normalize(model.displayValue));
    if (!entry) return null;
    canonical.set("brand", entry.brand);
    canonical.set("model", entry.canonical);
  }
  for (const { key, displayValue } of facts) {
    if (key === "model") continue;
    const values = key === "brand" ? brands : key === "color" ? colors : key.endsWith("Type") ? types : null;
    const value = values?.get(normalize(displayValue));
    if (!value || (canonical.has(key) && value !== canonical.get(key))) return null;
    canonical.set(key, value);
  }
  const ordered = [...canonical].sort(([a], [b]) => a.localeCompare(b, "en"));
  const prompt = illustrationPrompt(ordered.map(([key, displayValue]) => ({ key, displayValue })));
  if (!prompt) return null;
  const key = createHash("sha256").update("catalog-illustration:v1:" + prompt).digest("hex");
  return { key, prompt };
}

export class IllustrationInProgress extends Error {}

export function checkJpeg(bytes: Buffer) {
  validateImageBuffer(bytes, { claimedMime: "image/jpeg", maxBytes: 7_500_000 });
  if (bytes.readUInt16BE(bytes.length - 2) !== 0xffd9) throw Error("Incomplete JPEG");
  return bytes;
}

/**
 * Private single-volume storage, like offer media. Set MAIRA_ILLUSTRATION_DIR
 * to a persistent, shared directory outside the served tree on multi-worker hosts.
 * Only a JPEG named by its digest is published, using an atomic rename.
 */
export async function resolveIllustration(
  input: unknown,
  generate?: (prompt: string) => Promise<Buffer>,
  variant = false,
) {
  const catalog = variant ? null : catalogIllustration(input);
  const prompt = catalog?.prompt ?? illustrationPrompt(input);
  if (!prompt) throw Error("Invalid product");
  async function create() {
    if (!generate) return null;
    return { bytes: checkJpeg(await generate(prompt!)), reused: false };
  }
  if (!catalog) return create();
  const root = path.resolve(process.env.MAIRA_ILLUSTRATION_DIR?.trim() || ".data/maira-illustrations");
  const file = path.join(root, catalog.key + ".jpg");
  async function lookup() {
    try {
      return { bytes: checkJpeg(await readFile(file)), reused: true };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }
  const hit = await lookup();
  if (hit || !generate) return hit;

  // Close the check/generate race across workers without holding a DB transaction
  // open for the entire provider call. Abandoned leases outlive maxDuration=110s.
  const lock = file + ".lock";
  try {
    await mkdir(root, { recursive: true, mode: 0o700 });
    await mkdir(lock, { mode: 0o700 });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "EROFS" || code === "EACCES") return create();
    if (code !== "EEXIST") throw error;
    const lease = await stat(lock).catch(() => null);
    if (lease && Date.now() - lease.mtimeMs > 180_000) await rm(lock, { recursive: true, force: true });
    throw new IllustrationInProgress();
  }
  const tmp = file + "." + randomUUID() + ".tmp";
  try {
    const previous = await lookup();
    if (previous) return previous;
    const result = await create();
    if (result) {
      try {
        await writeFile(tmp, result.bytes, { mode: 0o600, flag: "wx" });
        await rename(tmp, file);
      } catch {
        // A successful paid generation must still reach its owner on a full disk.
        await rm(tmp, { force: true }).catch(() => {});
      }
    }
    return result;
  } finally {
    await rm(lock, { recursive: true, force: true }).catch(() => {});
  }
}
