/** One-use loopback credential entry. Never logs credentials or activates storage. */
import http from "node:http";
import { randomBytes } from "node:crypto";
import { readFile, writeFile, rename, mkdir } from "node:fs/promises";
import path from "node:path";
import { Pool } from "pg";
import { requestDatabaseConfig } from "../src/server/request-understanding/engine/request-database-config";

const ref = "yyirpdhcydavrttiongo";
// Copied from the authenticated acceptance project's Connect / Session pooler UI.
const host = "aws-0-eu-central-1.pooler.supabase.com";
const token = randomBytes(24).toString("hex");
const nonce = randomBytes(24).toString("hex");
const endpoint = `/setup/${token}`;
const caFile = path.resolve(".acceptance/supabase-ca.crt").replaceAll("\\", "/");
const caPin = "807025ad50d4ed219d2c9c7d299c004f824eb00cf7f65afef607d07b72e6cafa";
let busy = false;
let completed = false;
let attempts = 0;
let origin = "";
const html = `<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Talepo · Veritabanı bağlantısı</title><style>body{background:#f3f6fa;font:17px system-ui;color:#172238;display:grid;place-items:center;min-height:90vh;margin:0}main{background:white;padding:36px;border-radius:22px;width:min(470px,85vw);box-shadow:0 12px 50px #243b5315}h1{font-size:27px}label{display:block;font-weight:600;margin-top:28px}input{box-sizing:border-box;width:100%;padding:14px;margin:10px 0 18px;border:1px solid #bdc9d7;border-radius:10px;font-size:18px}button{background:#14634d;color:white;border:0;padding:14px 20px;border-radius:10px;font:inherit;width:100%;cursor:pointer}p{line-height:1.6}small{color:#596779}#status{min-height:50px}</style><main><small>TALEPO · YEREL KURULUM</small><h1>Veritabanını bağlayalım</h1><p>Proje: <b>talepo-acceptance</b></p><p>Supabase veritabanı parolanızı girin. Bağlantı doğrulandıktan sonra parola yalnız bu bilgisayardaki özel sunucu ayarına kaydedilir.</p><form><label for="password">Veritabanı parolası</label><input id="password" name="password" type="password" autocomplete="off" required maxlength="1024"><button>Bağlantıyı doğrula ve kaydet</button></form><p id="status" role="status"></p><small>Canlıya yayın veya ücretli model testi başlatılmaz.</small></main><script nonce="${nonce}">document.querySelector('form').onsubmit=async e=>{e.preventDefault();const b=document.querySelector('button'),p=document.querySelector('input'),s=document.querySelector('#status');b.disabled=true;s.textContent='Bağlantı doğrulanıyor…';try{const r=await fetch(location.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:p.value})});p.value='';const j=await r.json();s.textContent=j.message;if(j.ok){document.querySelector('form').hidden=true}else{b.disabled=false}}catch{p.value='';s.textContent='Bağlantı tamamlanamadı. Lütfen tekrar deneyin.';b.disabled=false}};</script></html>`;
const server = http.createServer(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors 'none'`);
  const reply = (status: number, ok: boolean, message: string) => { res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" }); res.end(JSON.stringify({ ok, message })); };
  if (req.headers.host !== new URL(origin).host || req.url !== endpoint) { res.writeHead(404); res.end(); return; }
  if (req.method === "GET") { res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); res.end(html); return; }
  if (req.method !== "POST" || req.headers.origin !== origin || req.headers["content-type"] !== "application/json") { reply(403, false, "İstek kabul edilmedi."); return; }
  if (completed || busy || attempts >= 5) { reply(409, false, "Kurulum ekranı şu anda kullanılamıyor."); return; }
  busy = true; attempts++;
  let pool: Pool | undefined;
  try {
    let body = "";
    for await (const chunk of req) { body += chunk.toString(); if (Buffer.byteLength(body) > 8192) throw new Error("body"); }
    const data = JSON.parse(body); body = "";
    if (typeof data.password !== "string" || !data.password || data.password.length > 1024) throw new Error("password");
    const uri = new URL(`postgresql://postgres.${ref}@${host}:5432/postgres?sslmode=verify-full`);
    uri.password = encodeURIComponent(data.password); data.password = "";
    const settings = { TALEPO_REQUEST_DATABASE_URL: uri.toString(), TALEPO_SUPABASE_PROJECT_REF: ref, TALEPO_SUPABASE_CA_FILE: caFile, TALEPO_SUPABASE_CA_SHA256: caPin };
    pool = new Pool(requestDatabaseConfig(settings)); pool.on("error", () => {});
    const result = await pool.query<{ rls: boolean; anon: boolean; authenticated: boolean }>(`SELECT c.relrowsecurity AS rls, has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE') AS anon, has_table_privilege('authenticated', c.oid, 'SELECT,INSERT,UPDATE,DELETE') AS authenticated FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relname='RequestAssistantConversation'`);
    const table = result.rows[0];
    if (!table?.rls || table.anon || table.authenticated) throw new Error("schema");
    const envFile = path.resolve(".env.local");
    const previous = await readFile(envFile, "utf8");
    let next = previous;
    for (const [key, value] of Object.entries(settings)) {
      const line = `${key}=${JSON.stringify(value)}`;
      const pattern = new RegExp(`^${key}=.*$`, "m");
      next = pattern.test(next) ? next.replace(pattern, () => line) : `${next.trimEnd()}\n${line}\n`;
    }
    const temp = `${envFile}.${token}.tmp`;
    await writeFile(temp, next, { mode: 0o600 }); await rename(temp, envFile);
    completed = true;
    await writeFile(".data/supabase-setup-result.json", JSON.stringify({ ok: true, verifiedTls: true, expectedProject: ref, rls: true, browserRolesDenied: true, credentialSaved: true, storageActivated: false, timestamp: new Date().toISOString() }));
    reply(200, true, "Bağlantı doğrulandı ve kaydedildi. Talepo bağlantısının son kontrolünü tamamlıyorum.");
    setTimeout(() => server.close(), 1500).unref();
  } catch {
    reply(400, false, "Bağlantı doğrulanamadı. Doğru projenin veritabanı parolasını kontrol edin; parola kaydedilmedi.");
  } finally { await pool?.end(); busy = false; }
});
server.listen(0, "127.0.0.1", async () => {
  const address = server.address(); if (!address || typeof address === "string") return;
  origin = `http://127.0.0.1:${address.port}`;
  await mkdir(".data", { recursive: true });
  await writeFile(".data/supabase-setup-session.json", JSON.stringify({ pid: process.pid, url: `${origin}${endpoint}`, startedAt: new Date().toISOString() }));
  console.log("Private loopback setup ready; no credentials logged.");
});
setTimeout(() => server.close(), 30 * 60_000).unref();
