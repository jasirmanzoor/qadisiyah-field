"""Motion data shared by the website story and the film.

The orb's particles are Riyadh's own building footprints: city/data-2k.jpg and city/tile-{q,s}.jpg are rasterised from OSM
buildings (presentation/tools/bake.py, detail.py). Each .bin is Int16 pairs (x east, z south) in metres from ORIGIN, in shuffled
order, so any prefix is a fair sample. Photographs are only resized. Run from presentation/orb-film."""
import json, math, os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PRES = os.path.dirname(HERE); ROOT = os.path.dirname(PRES)
CITY = f"{PRES}/site/city"; FILM = f"{HERE}/public"; WEB = f"{ROOT}/public/story"
os.makedirs(f"{WEB}/photos", exist_ok=True); os.makedirs(f"{WEB}/thumbs", exist_ok=True)
LNG0, LAT0 = 46.75, 24.735; KY = 111.32; KX = KY * math.cos(math.radians(24.73))
rng = np.random.default_rng(1021)
rows = json.load(open(f"{PRES}/site/data.json"))["d"]

def sample(img, w, e, s, n, count, floor, power):
    a = np.asarray(Image.open(img).convert("L"), np.float64) / 255
    p = np.clip(a - floor, 0, None) ** power; flat = (p / p.sum()).ravel()
    idx = rng.choice(flat.size, count, p=flat); y, x = np.divmod(idx, a.shape[1])
    lng = w + (x + rng.random(count)) / a.shape[1] * (e - w); lat = n - (y + rng.random(count)) / a.shape[0] * (n - s)
    return np.stack([(lng - LNG0) * KX, -(lat - LAT0) * KY], 1)

def write(name, km, web):
    m = np.round(km * 1000).astype("<i2")
    m.tofile(f"{FILM}/{name}.bin"); 
    if web: m[:web].tofile(f"{WEB}/{name}.bin")
    print(name, m.shape, m.min(0), m.max(0))

write("city", sample(f"{CITY}/data-2k.jpg", 46.48, 47.02, 24.45, 25.02, 60000, .10, 1.15), 31869)  # web: one point per car on the floor
HALF = 3.4
for key, mk in (("q", 0), ("s", 1)):
    pts = [(r[9], r[10]) for r in rows if r[3] == mk and r[9] is not None]
    la, lo = (float(np.median([p[i] for p in pts])) for i in (0, 1))
    write(f"district-{key}", sample(f"{CITY}/tile-{key}.jpg", lo - HALF / KX, lo + HALF / KX, la - HALF / KY, la + HALF / KY, 60000, .13, 1.0), 0)
doors = {k: [[r[0], round((r[10] - LNG0) * KX, 4), round(-(r[9] - LAT0) * KY, 4)] for r in rows if r[3] == mk and r[9] is not None] for k, mk in (("q", 0), ("s", 1))}
json.dump(doors, open(f"{FILM}/doors.json", "w"), separators=(",", ":")); print({k: len(v) for k, v in doors.items()})

def save(im, path, side, q):
    im = im.convert("RGB"); im.thumbnail((side, side), Image.LANCZOS); im.save(path, quality=q, optimize=True, progressive=True)
AVENUE = "q-street-ibtikar q-street-fullspeed n-rayat q-street-binomaira d0258-1 n-saber-facade d0141-1 n-rc-facade n-nojoom-facade n-porsche-row q-barimi-rolls n-rolls n-rc-mercedes n-gclass-front q-barimi-mclaren n-rc-night d0261-1 q-safh-hall d0261-2 n-rc-hall".split()
for k in AVENUE: save(Image.open(f"{PRES}/site/photos/{k}.jpg"), f"{FILM}/photos/{k}.jpg", 1600, 92)
SCROLL = "d0261-1 n-rayat d0258-1 s-uruba s-odaini s-qahtani s-wafi".split()
for k in SCROLL: save(Image.open(f"{PRES}/site/photos/{k}.jpg"), f"{WEB}/photos/{k}.jpg", 1600, 78)
TUNNEL = SCROLL + [k for k in AVENUE if k not in SCROLL] + "s-ajyal s-autopark s-imtiyaz s-kathiri s-najoom s-nufai s-otaibi s-qannas s-raad s-ramz s-shumukh s-suwaidan s-ustul s14sbr-2 s15aqd-1 s16asm-1".split()
for k in TUNNEL: save(Image.open(f"{PRES}/site/photos/{k}.jpg"), f"{WEB}/thumbs/{k}.jpg", 480, 74)
print(len(TUNNEL), "thumbs")
