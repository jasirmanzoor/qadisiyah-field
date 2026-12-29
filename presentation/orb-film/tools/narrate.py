"""Voice for the proof of concept: the film's own script (motion-film/src/script.json, B1, B2a, B2b), same Kokoro voice, speed 1.0.
Usage: narrate.py <dir holding kokoro-v1.0.onnx and voices-v1.0.bin>"""
import json, os, sys
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); M = sys.argv[1]
SCRIPT = {s["id"]: s["lines"] for s in json.load(open(f"{HERE}/../motion-film/src/script.json"))["films"]["B"]}
CUES = [(1.0, SCRIPT["B1"][0]), (5.45, SCRIPT["B1"][1]), (8.35, SCRIPT["B2a"][0]), (12.9, SCRIPT["B2b"][0])]
TOTAL, SR = 20.0, 24000
k = Kokoro(f"{M}/kokoro-v1.0.onnx", f"{M}/voices-v1.0.bin"); track = np.zeros(int(TOTAL * SR), np.float32); plan = []
for t, text in CUES:
    a, sr = k.create(text, voice="af_heart", speed=1.0, lang="en-us"); a = np.asarray(a, np.float32); assert sr == SR
    nz = np.flatnonzero(np.abs(a) > 1e-3); a = a[max(0, nz[0] - 240): nz[-1] + 2400]
    s = int(t * SR); track[s:s + len(a)] += a[: len(track) - s]
    plan.append({"t": t, "dur": round(len(a) / SR, 3), "text": text})
for a, b in zip(plan, plan[1:]): assert a["t"] + a["dur"] < b["t"], ("overlap", a, b)
assert plan[-1]["t"] + plan[-1]["dur"] < TOTAL - .8, plan[-1]
sf.write(f"{HERE}/public/audio/voice.wav", track, SR); json.dump(plan, open(f"{HERE}/src/cues.json", "w"), indent=1); print(json.dumps(plan, indent=1))
