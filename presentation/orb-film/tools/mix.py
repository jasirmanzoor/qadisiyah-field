"""Voice over the score (tools/score.mjs), ducked under the narrator. Writes public/audio/mix.wav, and ad.wav for the 30 s cut."""
import os, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt
H = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
v, vsr = sf.read(f"{H}/public/audio/voice.wav", dtype="float32"); m, sr = sf.read(f"{H}/public/audio/score.wav", dtype="float32")


def mix(v, m, name, out):
    n = len(m); x = np.arange(n) / sr; v = np.interp(x, np.arange(len(v)) / vsr, v).astype(np.float32)
    env = np.convolve(np.abs(v), np.ones(int(.05 * sr)) / int(.05 * sr), "same"); talk = env > .012
    g = np.empty(n); cur = 0.0; up, dn = np.exp(-1 / (sr * .25)), np.exp(-1 / (sr * .05))
    for i in range(n): k = dn if talk[i] > cur else up; cur = talk[i] + (cur - talk[i]) * k; g[i] = cur
    # Under speech the low end (kick, bass) dips 3 dB so the beat never drops out; everything in the voice's range dips 6 dB.
    low = sosfilt(butter(2, 180, "low", fs=sr, output="sos"), m, axis=0); high = m - low
    db = lambda d: (10 ** (-d * g / 20))[:, None]
    bed = low * db(3) + high * db(6); fade = (np.clip(x / .05, 0, 1) * np.clip((x[-1] - x) / out, 0, 1))[:, None]
    bed *= .13 / np.sqrt((bed[talk] ** 2).mean()) * .5
    y = v[:, None] * .95 + bed * fade; peak = np.abs(y).max(); y = np.tanh(y / peak * 1.6) / np.tanh(1.6) * .89
    rms = lambda a: 20 * np.log10(np.sqrt((a ** 2).mean()))
    print(f"{name}: voice over music while speaking {rms(v[talk] * .95) - rms(bed[talk]):.1f} dB, music between lines {rms(bed[g < .05]):.1f} dB")
    sf.write(f"{H}/public/audio/{name}.wav", y, sr, subtype="PCM_16")


def ad():
    """30 s, 16 bars. The score's 60 s and 120 s downbeats land on the ad's two cuts (11.25 s, 20.625 s)."""
    s = lambda t: int(round(t * sr)); c = s(.012); r = np.linspace(0, 1, c)[:, None]
    a, b = m[s(48.75):s(69.375)].copy(), m[s(120) - c:s(129.375)].copy()
    a[-c:] = a[-c:] * (1 - r) + b[:c] * r
    lines = [(1.0, 8.2, .3), (8.35, 11.6, 7.65), (42.2, 44.1, 11.4), (47.7, 51.7, 13.85), (51.95, 54.6, 18.04), (121.8, 124.9, 21.0), (127.55, 129.7, 26.55)]
    w = np.zeros(int(30 * vsr), np.float32)
    for f, t, to in lines:
        p = v[int(f * vsr):int(t * vsr)].copy(); e = int(.02 * vsr); p[:e] *= np.linspace(0, 1, e); p[-e:] *= np.linspace(1, 0, e)
        w[int(to * vsr):int(to * vsr) + len(p)] += p[:len(w) - int(to * vsr)]
    mix(w, np.concatenate([a, b[c:]]), "ad", 1.0)


if __name__ == "__main__":
    import sys
    ad() if "ad" in sys.argv else (mix(v, m, "mix", 1.6), ad())
