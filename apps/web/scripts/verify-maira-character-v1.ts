/**
 * MAIRA KARAKTERİ (kurucu, 2026-12-06).
 *
 * Kurucu T4 tasarımını seçti: turkuaz yüz, tepede topuz, dalgalı perçem,
 * topuzun dibinde çift kiraz toka. Bu kapı, karakterin /talep'te gerçekten
 * görünen yüz olarak kaldığını ve dekoratif sınırını korur.
 *
 * Ölçülen canlı gerçek (2026-12-06, talepo.online/talep): lisanslı kontur
 * sahnesi kurulmuyor, kullanıcı yer tutucuyu görüyor. Yer tutucu artık
 * karakterin kendisi; eski iç içe halkalar geri gelirse kapı kırmızı verir.
 *
 * Her kapı kaynak şeklini ölçer, sonra kusurun kendisi üretilir ve kapının
 * kırmızıya döndüğü gösterilir; hiçbiri her zaman yeşil kalmaz.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..");
const strip = (src: string) =>
  src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/^\s*\/\/.*$/gm, "");
const read = (p: string) => strip(readFileSync(join(ROOT, p), "utf8"));

let kapi = 0;
let sorun = 0;
function ok(ad: string, kosul: boolean) {
  kapi++;
  if (kosul) console.log(`  ✓ ${ad}`);
  else {
    sorun++;
    console.log(`  ✗ ${ad}`);
  }
}

const character = read("src/components/request/talep/MairaCharacter.tsx");
const face = read("src/components/request/talep/MairaFace.tsx");
const voice = read("src/components/request/talep/MairaVoice.tsx");

const MOODS = ["idle", "merhaba", "dinliyor", "okuyor", "soruyor", "buldu"];
const STATUSES = ["OKUYOR", "SORUYOR", "DÜŞÜNÜYOR", "HAZIR", "İNCELEMEDE", "YAYINDA"];

const gate = {
  faceUsesCharacter: (src: string) =>
    /<MairaCharacter\b/.test(src) && !/<ellipse\b/.test(src) && !/\[0, 1, 2, 3, 4\]\.map/.test(src),
  signature: (src: string) =>
    /data-testid="maira-cherry"/.test(src) &&
    /<circle cx="100" cy="19" r="22"/.test(src) &&
    /clipPath=\{ref\("head"\)\}/.test(src),
  moods: (src: string) => MOODS.every((m) => new RegExp(`"${m}"`).test(src)),
  reducedMotion: (src: string) =>
    /prefers-reduced-motion:\s*reduce/.test(src) && /animation:none/.test(src),
  decorative: (src: string) =>
    !/from\s+["']@\/(lib|server)\//.test(src) && !/fetch\(|onAnswer|trackComposerEvent/.test(src),
  statusMap: (src: string) =>
    /STATUS_MOOD:\s*Record<MairaStatus,\s*MairaMood>/.test(src) &&
    STATUSES.every((s) => new RegExp(`${s}:\\s*"`).test(src)) &&
    /mood=\{STATUS_MOOD\[status\]\}/.test(src),
};

console.log("A) Görünen yüz karakterdir");
ok("MairaFace yer tutucu olarak karakteri çiziyor, halkalar yok", gate.faceUsesCharacter(face));
ok("karakter sahne kurulunca söner (çapraz geçiş korunuyor)", /opacity:\s*sceneReady \? 0 : 1/.test(face));

console.log("B) Kurucunun seçtiği imza");
ok("topuz, perçem kırpması ve kiraz toka var", gate.signature(character));
ok("altı ifadenin hepsi tanımlı", gate.moods(character));
ok("azaltılmış harekette animasyon duruyor", gate.reducedMotion(character));

console.log("C) Dekoratif sınır");
ok("karakter veri okumuyor, karar tetiklemiyor", gate.decorative(character));
ok("her durumun bir ifadesi var", gate.statusMap(voice));

console.log("M) Mutasyonlar kapıyı kırmızıya çeviriyor");
ok(
  "halkalar geri gelirse A kırmızı",
  !gate.faceUsesCharacter(face.replace(/<MairaCharacter\b/, "<ellipse ")),
);
ok("kiraz toka silinirse B kırmızı", !gate.signature(character.replace('data-testid="maira-cherry"', "")));
ok("bir ifade düşerse B kırmızı", !gate.moods(character.replace(/"soruyor"/g, '"x"')));
ok(
  "hareket kısıtı kalkarsa B kırmızı",
  !gate.reducedMotion(character.replace(/prefers-reduced-motion:\s*reduce/, "min-width:1px")),
);
ok(
  "karakter talep kütüphanesine bağlanırsa C kırmızı",
  !gate.decorative(`import x from "@/lib/request/x";\n${character}`),
);
ok("bir durum eşlemeden düşerse C kırmızı", !gate.statusMap(voice.replace(/YAYINDA:\s*"/, 'X: "')));

console.log(`\nkapi=${kapi} sorun=${sorun}`);
console.log(sorun === 0 ? "SONUC=GECTI" : "SONUC=KALDI");
process.exit(sorun === 0 ? 0 : 1);
