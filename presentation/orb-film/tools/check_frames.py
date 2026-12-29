"""Fail if any rendered frame is missing or scrambled: unlike both neighbours while they resemble each other, or made of one repeated tile."""
import sys, os
import numpy as np
from PIL import Image
d, n = sys.argv[1], int(sys.argv[2])
have = [i for i in range(n) if os.path.exists(f"{d}/{i:04d}.jpg")]
im = {i: np.asarray(Image.open(f"{d}/{i:04d}.jpg").convert("L").resize((320, 180), Image.BOX), dtype=np.float32) for i in have}
diff = lambda a, b: float(np.abs(im[a] - im[b]).mean())
bad = []
for i in have:
    if i - 1 in im and i + 1 in im:
        side = min(diff(i, i - 1), diff(i, i + 1))
        if side > 1.2 and side > 1.6 * diff(i - 1, i + 1): bad.append((i, "jump"))
    a = im[i]
    if a.std() > 1:
        for p in range(100, 161):
            if np.abs(a[:, :320 - p] - a[:, p:]).mean() < .04 * a.std() : bad.append((i, f"tile {p}")); break
missing = [i for i in range(n) if i not in im] if len(sys.argv) < 4 else []
print(f"{len(have)} frames, {len(missing)} missing, {len(bad)} suspect", bad[:40])
sys.exit(1 if bad or missing else 0)
