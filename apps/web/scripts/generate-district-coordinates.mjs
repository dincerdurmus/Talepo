// data/geo/district-coordinates.tsv dosyasindan src/lib/geo/district-coordinates.ts uretir.
//
// Kaynak (2026-12-05 hasadi):
//   Ana kaynak Wikidata (CC0). Ilce ogesinin P625 koordinati, yoksa ilce merkezi
//   olan yerlesimin (P36) koordinati. Il merkezi: ilin P36 merkez yerlesimi.
//   Her ilce OpenStreetMap ilce sinirinin admin_centre noktasiyla karsilastirildi;
//   6 km'den fazla ayrisan kayitlarda Wikidata'nin kendi diger koordinatlarindan
//   OSM'ye 3 km icinde olani secildi, yoksa OSM noktasi alindi (source=osm,
//   19 kayit, ODbL: "© OpenStreetMap katkicilari" atfi gerekir).
//   Karsilastirilan 766 ilcede iki kaynak arasindaki ortanca fark 0,56 km.
//
// Calistirma: node scripts/generate-district-coordinates.mjs
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tsv = fs.readFileSync(path.join(__dirname, "../data/geo/district-coordinates.tsv"), "utf8");

const provinces = [];
let current = null;
for (const line of tsv.split("\n")) {
  if (!line.trim() || line.startsWith("#")) continue;
  const [il, ilce, lat, lon, qid, source] = line.split("\t");
  const point = [Number(lat), Number(lon)];
  if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) {
    throw new Error(`Gecersiz koordinat: ${line}`);
  }
  if (!ilce) {
    current = { il, center: point, qid, ilceler: [] };
    provinces.push(current);
    continue;
  }
  if (!current || current.il !== il) throw new Error(`Il basligi olmadan ilce: ${line}`);
  current.ilceler.push({ ilce, point, qid, source });
}

const osmCount = provinces.reduce((n, p) => n + p.ilceler.filter((i) => i.source === "osm").length, 0);
const districtCount = provinces.reduce((n, p) => n + p.ilceler.length, 0);

const body = provinces
  .map((p) => {
    const rows = p.ilceler
      .map((i) => `      ${JSON.stringify(i.ilce)}: [${i.point[0]}, ${i.point[1]}],`)
      .join("\n");
    return `  ${JSON.stringify(p.il)}: {\n    center: [${p.center[0]}, ${p.center[1]}],\n    ilceler: {\n${rows}\n    },\n  },`;
  })
  .join("\n");

const out = `// Uretilmis dosya: scripts/generate-district-coordinates.mjs (elle duzenlemeyin).
// ${provinces.length} il merkezi, ${districtCount} ilce merkezi; [enlem, boylam], WGS84.
// Kaynak: Wikidata (CC0); ${osmCount} kayit OpenStreetMap (ODbL, atif gerekir).
// Ayrinti ve olcumler uretecin basindadir.

export type LatLon = readonly [number, number];
export type ProvinceCoordinates = {
  center: LatLon;
  ilceler: Readonly<Record<string, LatLon>>;
};

export const DISTRICT_COORDINATES_OSM_COUNT = ${osmCount};

export const TURKEY_COORDINATES: Readonly<Record<string, ProvinceCoordinates>> = {
${body}
};
`;

fs.writeFileSync(path.join(__dirname, "../src/lib/geo/district-coordinates.ts"), out);
console.log(`yazildi: ${provinces.length} il, ${districtCount} ilce, osm ${osmCount}`);
