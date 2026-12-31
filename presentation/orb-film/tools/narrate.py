"""Voice for the film: its own script (motion-film/src/script.json, film B), same Kokoro voice, speed 1.0.
Usage: narrate.py <dir holding kokoro-v1.0.onnx and voices-v1.0.bin>. Writes voice.wav, src/cues.json and the score's timeline."""
import json, os, sys
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); M = sys.argv[1]
SCRIPT = {s["id"]: s["lines"] for s in json.load(open(f"{HERE}/../motion-film/src/script.json"))["films"]["B"]}
AT = {"B1": [1.0, 5.45], "B2a": [8.35], "B2b": [12.9], "B2c": [20.4], "B2d": [26.4, 31.7], "B2e": [36.6], "B3": [42.2, 47.7], "B4": [56.2, 59.0], "B5": [69.6, 71.8, 81.2],
      "B6": [89.4], "B7": [96.4, 98.4, 101.95, 107.6], "B7b": [112.9, 115.2], "B8": [121.8, 127.6]}
STARTS = {"B1": 0, "B2a": 7.8, "B2b": 12.4, "B2c": 19.4, "B2d": 25.6, "B2e": 35.8, "B3": 41.6, "B4": 55.4, "B5": 68.8, "B6": 88.4, "B7": 95.6, "B7b": 112.0, "B8": 120.8}
# One line is read as two takes, so "sixteen" and "sixty four" stay on their pictures.
one, rest = SCRIPT["B7"][1].split(". ", 1); SCRIPT["B7"][1:2] = [one + ".", rest]
TOTAL, SR = 136.0, 24000
k = Kokoro(f"{M}/kokoro-v1.0.onnx", f"{M}/voices-v1.0.bin"); track = np.zeros(int(TOTAL * SR), np.float32); plan = []
for sid, times in AT.items():
    assert len(times) == len(SCRIPT[sid])
    for t, text in zip(times, SCRIPT[sid]):
        a, sr = k.create(text, voice="af_heart", speed=1.0, lang="en-us"); a = np.asarray(a, np.float32); assert sr == SR
        nz = np.flatnonzero(np.abs(a) > 1e-3); a = a[max(0, nz[0] - 240): nz[-1] + 2400]
        s = int(t * SR); track[s:s + len(a)] += a[: len(track) - s]
        # Pauses inside the line, so pictures can land on phrases.
        e = np.convolve(np.abs(a), np.ones(720) / 720, "same") > .006; q = np.flatnonzero(np.diff(e.astype(int)))
        gaps = [[round(t + x / SR, 2), round(t + y / SR, 2)] for x, y in zip(q, q[1:]) if not e[x + 5] and (y - x) / SR > .09]
        plan.append({"id": sid, "t": t, "dur": round(len(a) / SR, 2), "text": text, "pauses": gaps})
for a, b in zip(plan, plan[1:]): assert a["t"] + a["dur"] + .3 < b["t"], ("too close", a, b)
sf.write(f"{HERE}/public/audio/voice.wav", track, SR); json.dump(plan, open(f"{HERE}/src/cues.json", "w"), indent=1)
ids = list(STARTS); sc = [{"id": i, "start": STARTS[i], "end": (STARTS[ids[n + 1]] if n + 1 < len(ids) else TOTAL), "lines": [{"t": p["t"] - STARTS[i], "dur": p["dur"], "text": p["text"]} for p in plan if p["id"] == i]} for n, i in enumerate(ids)]
json.dump({"total": TOTAL, "scenes": sc}, open(f"{HERE}/tools/score-timeline.json", "w"), indent=1)
for p in plan: print(p["id"], p["t"], "->", round(p["t"] + p["dur"], 2), p["pauses"], p["text"][:60])
