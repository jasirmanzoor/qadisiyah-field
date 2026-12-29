"""Extra data for the full film: one record per showroom, Al Shifa imagery, photo sets and lender logos. Run after make_assets.py, from presentation/orb-film.
Photographs are only resized. Names, counts and prices are the census records in site/data.json."""
import json, math, os, shutil
import numpy as np
from PIL import Image
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PRES = os.path.dirname(HERE); OUT = f"{HERE}/public"
KY = 111.32; KX = KY * math.cos(math.radians(24.73)); j = json.load(open(f"{PRES}/site/data.json")); rows = j["d"]
al = j["al"]   # older ids map to current ones
shows = [{"id": r[0], "name": r[1], "s": r[3], "x": None if r[9] is None else round((r[10] - 46.75) * KX, 4), "z": None if r[9] is None else round(-(r[9] - 24.735) * KY, 4),
          "cars": int(r[5] or 0), "price": r[6]} for r in rows]
assert len(shows) == 520 and sum(s["cars"] for s in shows) == 31869
json.dump(shows, open(f"{OUT}/showrooms.json", "w"), separators=(",", ":"), ensure_ascii=False)
PID = json.load(open(f"{PRES}/census/photos.json")); RING = "s14sbr-2 s-najoom s15aqd-1 s-qannas s-ramz s-odaini s-qahtani s-uruba".split()
ring = [[k, al.get(PID[k], PID[k])] for k in RING]; assert all(any(s["id"] == i and s["cars"] and s["price"] for s in shows) for _, i in ring), ring
def ctr(k): return [float(np.median([s[a] for s in shows if s["s"] == k and s["x"] is not None])) for a in "xz"]
print("centres", ctr(0), ctr(1), [[round(min(v), 2), round(max(v), 2)] for k in (0, 1) for a in "xz" for v in [[s[a] for s in shows if s["s"] == k and s["x"] is not None]]])
shutil.copy(f"{PRES}/site/city/sat-s.jpg", f"{OUT}/sat-s.jpg")
pr = np.array([s["price"] for s in shows for _ in range(s["cars"]) if s["price"]], float); print("price pct", np.percentile(pr, [0, 10, 50, 80, 90, 95, 99, 100]), len(pr), pr.sum())
def save(src, dst, side, q):
    im = Image.open(src).convert("RGB"); im.thumbnail((side, side), Image.LANCZOS); im.save(dst, quality=q, optimize=True)
P = f"{PRES}/site/photos"
for k in RING: save(f"{P}/{k}.jpg", f"{OUT}/photos/{k}.jpg", 1600, 92)
WALL = """n-rayat s-ajyal n-rc-facade s-autopark q-barimi-g s-kathiri n-hexhall s-raad d0261-1
s-najoom q-porsche s-ramz n-nojoom-facade s-imtiyaz n-rc-merc2 s15aqd-1 q-barimi-urus s-otaibi
q-street-fullspeed s-odaini n-rolls s-glass n-saber-facade s-lc300 q-safh-hall s-shumukh n-soum
s-qannas q-redcarpet s-nufai d0141-1 s-hall q-barimi-rolls s15nsm-1 n-rc-night s-mawj
n-mezzanine s-uruba q-gclass s13nb2-3 q-pickups s-qahtani n-tank s-sunset-row d0258-1
s14sbr-2 q-luxhall s-wafi n-rc-ar s-suwaidan q-barimi-mclaren s0053-1 q-street-ibtikar s13ads-2""".split()
assert len(WALL) == len(set(WALL)) == 54
os.makedirs(f"{OUT}/wall", exist_ok=True); os.makedirs(f"{OUT}/logos", exist_ok=True)
for k in WALL: save(f"{P}/{k}.jpg", f"{OUT}/wall/{k}.jpg", 720, 86)
BANKS = "albilad alinma anb alrajhi snb riyad enbd".split(); FIN = "raya nama tarabut aljabr taajeer nfh tamam tamweel alj yanal alyusr".split(); assert len(BANKS + FIN) == 18
for k in BANKS + FIN:   # the supplied artwork, centred on one white card size
    im = Image.open(f"{PRES}/motion-film/src/img/partners/{k}.png").convert("RGBA"); c = Image.new("RGBA", (800, 440), "white"); s = min(620 / im.width, 270 / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS); c.alpha_composite(im, ((800 - im.width) // 2, (440 - im.height) // 2)); c.convert("RGB").save(f"{OUT}/logos/{k}.png")
json.dump({"ring": ring, "wall": WALL, "logos": BANKS + FIN}, open(f"{HERE}/src/sets.json", "w"))
