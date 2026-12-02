/**
 * TALEP OKUYUCU (yapay zekâ ile kök okuma) — çevrimdışı sözleşme testi
 * (kurucu, 2026-12-02: "gerçekten bilecek bir kod yaz").
 *
 * Model çağrılmaz: sahte bir `fetch` modelin cevabını taklit eder. Ölçülen:
 * yalnız Talepo kökleri kabul edilir, aynı cümle ikinci kez okunmaz, kapalı
 * bağlantı ve günlük tavan okumayı durdurur, imza başka cümleye ya da köke
 * taşınamaz, uç aynı kaynak ve sınırlarla korunur.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

process.env.TALEPO_AI_ROUTE_DAILY_CAP = "5";
process.env.NEXTAUTH_SECRET = process.env.NEXTAUTH_SECRET || "ci-only-not-a-real-secret-0123456789";

let passed = 0;
const failures: string[] = [];
function check(name: string, ok: boolean, detail = "") {
  if (ok) passed += 1;
  else failures.push(`${name}${detail ? `: ${detail}` : ""}`);
}

async function main() {
  const core = await import("../src/server/request-understanding/ai-route-core");
  const config = { enabled: true, apiKey: "sk-test-0123456789", model: "test-model" };
  let calls = 0;
  const answer = (content: Record<string, unknown>): typeof fetch =>
    (async () => {
      calls += 1;
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) }, finish_reason: "stop" }] }), { status: 200 });
    }) as typeof fetch;

  /* R1: geçerli kök kabul edilir, listede olmayan kök "yok" sayılır, aynı cümle ikinci kez okunmaz. */
  const good = await core.readRequestRouteWith(config, "kiralık ev arıyorum", answer({ category_id: "real-estate", request_kind: "property", product: "kiralık ev", confidence: "high", reason: "konut" }));
  const again = await core.readRequestRouteWith(config, "  Kiralık ev   arıyorum ", answer({ category_id: "technology", request_kind: "product", product: "x", confidence: "high", reason: "" }));
  const outside = await core.readRequestRouteWith(config, "uzay gemisi", answer({ category_id: "spaceships", request_kind: "product", product: "uzay gemisi", confidence: "high", reason: "" }));
  check("R1 only Talepo roots are accepted and the same sentence is read once",
    good.categoryId === "real-estate" && again.categoryId === "real-estate" && calls === 2 && outside.categoryId === null,
    `${good.categoryId} / ${again.categoryId} / çağrı ${calls} / ${outside.categoryId}`);

  /* R2: kapalı bağlantı okumaz; günlük tavan dolunca okuma durur. */
  let disabled = "";
  try { await core.readRequestRouteWith({ ...config, enabled: false }, "buzdolabı", answer({})); } catch (error) { disabled = (error as Error).message; }
  let budget = "";
  for (let i = 0; i < 6 && !budget; i += 1) {
    try { await core.readRequestRouteWith(config, `cümle ${i}`, answer({ category_id: "none", request_kind: "none", product: null, confidence: "low", reason: "" })); }
    catch (error) { budget = (error as Error).message; }
  }
  check("R2 a closed connection or a spent daily cap stops reading", disabled === "disabled" && budget === "budget", `${disabled} / ${budget}`);

  /* R3: imza cümleye ve köke bağlıdır. */
  const signature = core.signRouteVerdict("kiralık ev", "real-estate");
  check("R3 a signature cannot move to another sentence or root",
    core.verifyRouteVerdict(" Kiralık  ev ", "real-estate", signature) && !core.verifyRouteVerdict("kiralık ev", "technology", signature)
      && !core.verifyRouteVerdict("satılık ev", "real-estate", signature) && !core.verifyRouteVerdict("kiralık ev", "real-estate", "x"),
    signature);

  /* R5: bağlantı düşerse okuma "yok" döner; üst üste üç hatadan sonra bağlantı hiç yoklanmaz. */
  core.resetAiRouteStateForTests();
  let attempts = 0;
  const down = (async () => { attempts += 1; throw new Error("ECONNRESET"); }) as typeof fetch;
  const codes: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    try { await core.readRequestRouteWith({ ...config }, `düşük bağlantı ${i}`, down); } catch (error) { codes.push((error as Error).message); }
  }
  check("R5 a dead connection answers nothing and is not retried after three failures",
    codes.length === 5 && codes.every((code) => code === "unavailable") && attempts === 3,
    `${codes.join(",")} / deneme ${attempts}`);

  /* R4: uç aynı kaynaktan gelen isteği kabul eder ve kişi başına sınır uygular; giriş istemez. */
  const route = readFileSync(join(process.cwd(), "src/app/api/request-route/route.ts"), "utf8");
  const missing = [
    [/origin\.host !== request\.headers\.get\("host"\)/u.test(route), "kaynak denetimi yok"],
    [/request\.route\.min/u.test(route) && /request\.route\.day/u.test(route), "kişi başına sınır yok"],
    [!/requireUser/u.test(route), "giriş istiyor"],
    [/signRouteVerdict\(text, verdict\.categoryId\)/u.test(route), "imza dönmüyor"],
  ].filter(([ok]) => !ok).map(([, label]) => label as string);
  check("R4 the endpoint is same origin, limited per person and needs no sign in", missing.length === 0, missing.join(" | "));
}

main().then(() => {
  if (failures.length) {
    console.error(`verify-ai-route-v1: ${passed} passed / ${failures.length} failed`);
    for (const failure of failures) console.error(`  FAIL ${failure}`);
    process.exit(1);
  }
  console.log(`verify-ai-route-v1: ${passed} passed / 0 failed`);
});
