/** Private, atomic single-volume persistence. Never under public/ or .next/. */
import { mkdir, readFile, rename, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";

export class ConversationError extends Error {
  constructor(public code: "invalid" | "conflict" | "not_found" | "busy") { super(code); }
}
export function assertId(id: string) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new ConversationError("invalid");
}
export interface ConversationRepository<T extends { id: string; owner: string }> {
  read(id: string, owner: string): Promise<T | null>;
  latest(owner: string): Promise<T | null>;
  save(value: T): Promise<void>;
  exclusive<R>(owner: string, action: () => Promise<R>): Promise<R>;
}
export class ConversationStore<T extends { id: string; owner: string }> implements ConversationRepository<T> {
  constructor(private root: string) {}
  private file(id: string) { assertId(id); return path.join(this.root, `${id}.json`); }
  async read(id: string, owner: string): Promise<T | null> {
    try {
      const value = JSON.parse(await readFile(this.file(id), "utf8")) as T;
      if (value.owner !== owner) throw new ConversationError("not_found");
      return value;
    } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; throw e; }
  }
  async latest(owner: string): Promise<T | null> {
    try { return this.read((await readFile(this.pointer(owner), "utf8")).trim(), owner); }
    catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; throw e; }
  }
  private pointer(owner: string) { return path.join(this.root, `${createHash("sha256").update(owner).digest("hex")}.latest`); }
  async save(value: T) {
    await mkdir(this.root, { recursive: true });
    const tmp = `${this.file(value.id)}.${randomUUID()}.tmp`;
    await writeFile(tmp, JSON.stringify(value), { mode: 0o600 });
    await rename(tmp, this.file(value.id));
    const pointerTmp = `${this.pointer(value.owner)}.${randomUUID()}.tmp`;
    await writeFile(pointerTmp, value.id, { mode: 0o600 });
    await rename(pointerTmp, this.pointer(value.owner));
  }
  async exclusive<R>(owner: string, action: () => Promise<R>): Promise<R> {
    await mkdir(this.root, { recursive: true });
    const lock = `${this.pointer(owner)}.lock`;
    try { await mkdir(lock); }
    catch (e) { if ((e as NodeJS.ErrnoException).code === "EEXIST") throw new ConversationError("busy"); throw e; }
    // No automatic stale-lock takeover: an interrupted worker must not duplicate paid calls.
    try { return await action(); } finally { await rm(lock, { recursive: true }); }
  }
}
