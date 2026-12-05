"""Talepo talep kapaklari: gercek koordinatta yorungeden gece gorunumu.

Calistirma (apps/web): python3 scripts/covers/render-planet-covers.py
Gereken: numpy, scipy, pillow (yerel araç; uygulama bagimliligi degildir).
Girdi: data/geo/district-coordinates.tsv. Cikti: public/covers/** ve
src/lib/visuals/planet-cover-manifest.ts (sinyal noktalarinin ekran konumlari).

Doku: NASA Black Marble 2016 (VIIRS), NASA GIBS WMS uzerinden alindi; kamu malidir.
Cekirdek doku 34..44 K, 24..46 D (4400x2000); genis doku 24..60 K, 6..70 D (3200x1800).
Kamera hedef noktanin guneyinden (bakis yonune gore arkasindan) yorunge yuksekliginden
ufka dogru bakar; hedefin ekrandaki yeri hesaplanir ve sinyal oraya konur.
"""
import json
import math
import os
import sys
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))

import numpy as np
from PIL import Image, ImageFilter
from scipy.ndimage import map_coordinates

CORE = dict(img=os.path.join(HERE, "textures", "black-marble-2016-core.jpg"), lat0=34.0, lat1=44.0, lon0=24.0, lon1=46.0)
WIDE = dict(img=os.path.join(HERE, "textures", "black-marble-2016-wide.jpg"), lat0=24.0, lat1=60.0, lon0=6.0, lon1=70.0)


def load(t):
    a = np.asarray(Image.open(t["img"]).convert("RGB"), dtype=np.float32) / 255.0
    t["a"] = a
    return t


def vec(lat, lon):
    la, lo = math.radians(lat), math.radians(lon)
    return np.array([math.cos(la) * math.cos(lo), math.cos(la) * math.sin(lo), math.sin(la)])


def norm(v):
    return v / np.linalg.norm(v, axis=-1, keepdims=True)


def sample(t, lat, lon):
    h, w, _ = t["a"].shape
    y = (t["lat1"] - lat) / (t["lat1"] - t["lat0"]) * (h - 1)
    x = (lon - t["lon0"]) / (t["lon1"] - t["lon0"]) * (w - 1)
    inside = (y >= 0) & (y <= h - 1) & (x >= 0) & (x <= w - 1)
    out = np.stack([map_coordinates(t["a"][..., c], [y, x], order=1, mode="nearest") for c in range(3)], -1)
    return out, inside, x / (w - 1), y / (h - 1)


def render(lat, lon, W=912, H=684, heading=0.0, alt_km=420.0, pitch=24.0, yaw=0.0,
           vfov=46.0, sun_side=1.0, seed=1, star_density=0.00025, points=None, focus=0.16):
    R = 6371.0
    P = vec(lat, lon)
    north = norm(np.array([0, 0, 1.0]) - P * P[2])
    east = np.cross(north, P)
    hd = math.radians(heading)
    Hd = math.cos(hd) * north + math.sin(hd) * east  # bakis yonu (yatay)
    side = np.cross(Hd, P)  # sag taraf (ekrana gore)
    alt = alt_km / R
    # Hedefe dusus acisi: ekranda alt-orta (0.66) bolgede kalmasi icin
    dep = math.radians(pitch + focus * vfov)
    back = alt / math.tan(dep)
    C = P * (1 + alt) - Hd * back
    pr = math.radians(pitch)
    D = math.cos(pr) * Hd - math.sin(pr) * P
    yw = math.radians(yaw)
    D = math.cos(yw) * D + math.sin(yw) * side
    rt = norm(np.cross(D, P))
    up = np.cross(rt, D)

    aspect = W / H
    ty = math.tan(math.radians(vfov) / 2)
    tx = ty * aspect
    xs = (np.arange(W) + 0.5) / W * 2 - 1
    ys = 1 - (np.arange(H) + 0.5) / H * 2
    X, Y = np.meshgrid(xs, ys)
    d = norm(D[None, None, :] + X[..., None] * tx * rt[None, None, :] + Y[..., None] * ty * up[None, None, :])

    # kure kesisimi
    b = np.einsum("ijk,k->ij", d, C)
    c = C @ C - 1.0
    disc = b * b - c
    hit = disc > 0
    t = -b - np.sqrt(np.where(hit, disc, 0))
    hit &= t > 0
    Ppt = C[None, None, :] + d * t[..., None]
    lat_h = np.degrees(np.arcsin(np.clip(Ppt[..., 2], -1, 1)))
    lon_h = np.degrees(np.arctan2(Ppt[..., 1], Ppt[..., 0]))

    img = np.zeros((H, W, 3), np.float32)
    cw, inw, _, _ = sample(WIDE, lat_h, lon_h)
    cc, inc, u, v = sample(CORE, lat_h, lon_h)
    # cekirdek kenarinda yumusak gecis
    edge = np.minimum.reduce([u, 1 - u, v, 1 - v]) * 20
    wc = np.clip(edge, 0, 1) * inc
    surf = cc * wc[..., None] + cw * (1 - wc[..., None])
    surf *= (inw | inc)[..., None]
    mu = np.clip(-np.einsum("ijk,ijk->ij", d, Ppt), 0, 1)
    shade = 0.45 + 0.55 * mu ** 0.6
    # sehir isiklarini biraz parlat, zemini biraz karart
    lum = surf.mean(-1, keepdims=True)
    lights = np.clip((lum - 0.35) / 0.65, 0, 1)
    surf = surf * (0.62 + 0.9 * lights)
    img = np.where(hit[..., None], surf * shade[..., None], 0)

    # atmosfer: isinin merkeze en yakin mesafesi
    closest = np.sqrt(np.clip(C @ C - b * b, 0, None))
    hgt = (closest - 1.0) * R  # km
    atm = np.zeros((H, W), np.float32)
    sky = ~hit
    atm = np.where(sky, np.exp(-np.clip(hgt, 0, None) / 28.0), 0)
    atm += np.where(sky, 0.35 * np.exp(-np.clip(hgt, 0, None) / 110.0), 0)
    # yuzeyde ufka yakin pus
    atm += np.where(hit, 0.55 * (1 - mu) ** 6, 0)
    blue = np.array([0.30, 0.62, 1.0])
    pale = np.array([0.75, 0.90, 1.0])
    img += atm[..., None] * (blue * 0.55)
    thin = np.where(sky, np.exp(-np.abs(hgt - 14.0) / 6.0), 0)
    img += thin[..., None] * pale * 0.9

    # gun dogumu: ufkun bir ucunda
    S = norm(Hd * 0.85 + side * 0.55 * sun_side - P * 0.10)
    ang = np.arccos(np.clip(np.einsum("ijk,k->ij", d, S), -1, 1))
    flare = np.exp(-ang / 0.09) * 1.1 + np.exp(-ang / 0.35) * 0.25
    flare *= np.clip(atm * 1.5 + thin, 0, 1.5)
    warm = np.array([1.0, 0.72, 0.38])
    img += flare[..., None] * warm

    # yildizlar
    rng = np.random.default_rng(seed)
    n = int(W * H * star_density)
    sx = rng.integers(0, W, n)
    sy = rng.integers(0, H, n)
    br = rng.uniform(0.15, 0.7, n)
    for x_, y_, b_ in zip(sx, sy, br):
        if sky[y_, x_] and atm[y_, x_] < 0.05:
            img[y_, x_] += b_

    # isik patlamasi (bloom)
    out = np.clip(img, 0, None)
    bright = np.clip(out - 0.55, 0, None)
    bl = np.asarray(Image.fromarray(np.uint8(np.clip(bright, 0, 1) * 255)).filter(ImageFilter.GaussianBlur(W / 380)), np.float32) / 255
    out = out + bl * 0.9
    out = 1 - np.exp(-out * 1.25)  # ton eslemesi
    out = np.clip(out ** (1 / 1.05), 0, 1)

    # hedefin ekran konumu
    v_ = P - C
    v_ /= np.linalg.norm(v_)
    sx_ = (v_ @ rt) / (v_ @ D) / tx
    sy_ = (v_ @ up) / (v_ @ D) / ty
    mx = (sx_ + 1) / 2
    my = (1 - sy_) / 2
    proj = []
    for (pla, plo) in (points or []):
        q = vec(pla, plo) - C
        q /= np.linalg.norm(q)
        proj.append([round(float(((q @ rt) / (q @ D) / tx + 1) / 2), 4), round(float((1 - (q @ up) / (q @ D) / ty) / 2), 4)])
    return Image.fromarray(np.uint8(out * 255)), dict(mx=round(float(mx), 4), my=round(float(my), 4), pts=proj)



TR_FOLD = str.maketrans({"ç": "c", "ğ": "g", "ı": "i", "İ": "i", "ö": "o", "ş": "s", "ü": "u", "Ç": "c", "Ğ": "g", "Ö": "o", "Ş": "s", "Ü": "u", "â": "a", "î": "i", "û": "u"})


def slug(s):
    s = s.translate(TR_FOLD).lower()
    return "".join(ch if ch.isalnum() else "-" for ch in s).strip("-")


def read_coords():
    il = None
    out = {}
    with open(os.path.join(ROOT, "data", "geo", "district-coordinates.tsv"), encoding="utf-8") as f:
        for line in f:
            if not line.strip() or line.startswith("#"):
                continue
            p = line.rstrip("\n").split("\t")
            if not p[1]:
                il = p[0]
                out[il] = {"center": (float(p[2]), float(p[3])), "ilceler": {}}
            else:
                out[il]["ilceler"][p[1]] = (float(p[2]), float(p[3]))
    return out


def km(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def cam_for(key):
    h = zlib.crc32(key.encode("utf-8"))
    return dict(heading=(h % 71) - 35, yaw=((h >> 8) % 15) - 7, sun_side=1.0 if (h >> 16) & 1 else -1.0, seed=h % 997)


def inside(p):
    return 0.03 <= p[0] <= 0.97 and 0.30 <= p[1] <= 0.97


def main():
    only = sys.argv[1] if len(sys.argv) > 1 else "all"
    W, H, Q = 800, 600, 74
    load(CORE)
    load(WIDE)
    geo = read_coords()
    pub = os.path.join(ROOT, "public", "covers")
    for d in ("ilce", "il"):
        os.makedirs(os.path.join(pub, d), exist_ok=True)
    man = {"ilce": {}, "il": {}, "turkiye": {}}
    man_path = os.path.join(HERE, "manifest.json")
    if os.path.exists(man_path):
        man = json.load(open(man_path, encoding="utf-8"))

    if only == "manifest":
        write_manifest(man, geo, W, H)
        return

    if only in ("all", "turkiye"):
        names = list(geo)
        im, m = render(40.3, 35.2, W=W, H=H, heading=0, yaw=0, alt_km=1300, vfov=42, pitch=42, focus=0.0,
                       sun_side=-1, seed=21, points=[geo[n]["center"] for n in names])
        im.save(os.path.join(pub, "turkiye.webp"), quality=Q, method=6)
        man["turkiye"] = {"f": "turkiye", "il": {n: p for n, p in zip(names, m["pts"]) if inside(p)}}
        print("turkiye", len(man["turkiye"]["il"]))

    if only in ("all", "il"):
        for il, g in geo.items():
            ilceler = list(g["ilceler"])
            pts = [g["ilceler"][i] for i in ilceler]
            spread = max([km(g["center"], p) for p in pts] + [10])
            alt = max(220.0, min(760.0, spread * 2.4))
            c = cam_for(il)
            im, m = render(g["center"][0], g["center"][1], W=W, H=H, heading=c["heading"] * 0.5, yaw=0, alt_km=alt,
                           vfov=42, pitch=24, focus=0.10, sun_side=c["sun_side"], seed=c["seed"], points=pts)
            f = slug(il)
            im.save(os.path.join(pub, "il", f + ".webp"), quality=Q, method=6)
            man["il"][il] = {"f": f, "c": [m["mx"], m["my"]], "d": {i: p for i, p in zip(ilceler, m["pts"]) if inside(p)}}
            print("il", il, round(alt), len(man["il"][il]["d"]), "/", len(ilceler))

    if only in ("all", "ilce"):
        for il, g in geo.items():
            for ilce, p in g["ilceler"].items():
                key = il + "|" + ilce
                c = cam_for(key)
                im, m = render(p[0], p[1], W=W, H=H, alt_km=320, vfov=42, **c)
                f = slug(il) + "-" + slug(ilce)
                im.save(os.path.join(pub, "ilce", f + ".webp"), quality=Q, method=6)
                man["ilce"][key] = {"f": f, "m": [m["mx"], m["my"]]}
            print("ilce", il, len(g["ilceler"]))
            json.dump(man, open(man_path, "w", encoding="utf-8"), ensure_ascii=False)

    json.dump(man, open(man_path, "w", encoding="utf-8"), ensure_ascii=False)
    write_manifest(man, geo, W, H)


def write_manifest(man, geo, W, H):
    r4 = lambda v: round(v, 4)
    ilce = {k: [r4(v["m"][0]), r4(v["m"][1]), round(geo[k.split("|")[0]]["ilceler"][k.split("|")[1]][0], 2),
                round(geo[k.split("|")[0]]["ilceler"][k.split("|")[1]][1], 2)] for k, v in man["ilce"].items()}
    il = {k: [r4(v["c"][0]), r4(v["c"][1])] + [r4(c) for i in geo[k]["ilceler"] if i in v["d"] for c in v["d"][i]]
          for k, v in man["il"].items()}
    tr = {k: [r4(v[0]), r4(v[1])] for k, v in man["turkiye"]["il"].items()}
    dump = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":"))
    ts = ["// Uretilmis dosya: scripts/covers/render-planet-covers.py (elle duzenlemeyin).",
          "// Gorseller: NASA Black Marble 2016 (VIIRS, kamu mali); gercek koordinatta yorungeden gece gorunumu.",
          "// Noktalar gorselin genisligine ve yuksekligine oranla (0..1). Dosya adi slug kuralindan cikar.",
          "",
          "export const PLANET_COVER_SIZE = { width: %d, height: %d } as const;" % (W, H),
          "/** \"il|ilçe\" -> [x, y, enlem, boylam] */",
          "export const PLANET_ILCE: Readonly<Record<string, readonly [number, number, number, number]>> = " + dump(ilce) + ";",
          "/** il -> [merkezX, merkezY, ilçe1X, ilçe1Y, ...] */",
          "export const PLANET_IL: Readonly<Record<string, readonly number[]>> = " + dump(il) + ";",
          "/** Türkiye kapağında il merkezleri: il -> [x, y] */",
          "export const PLANET_TR: Readonly<Record<string, readonly [number, number]>> = " + dump(tr) + ";",
          ""]
    open(os.path.join(ROOT, "src", "lib", "visuals", "planet-cover-manifest.ts"), "w", encoding="utf-8").write("\n".join(ts))


if __name__ == "__main__":
    main()
