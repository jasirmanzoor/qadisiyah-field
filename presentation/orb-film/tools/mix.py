"""Voice over the score (tools/score.mjs), ducked under the narrator. Writes public/audio/mix.wav."""
import os, numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt
H = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
v, vsr = sf.read(f"{H}/public/audio/voice.wav", dtype="float32"); m, sr = sf.read(f"{H}/public/audio/score.wav", dtype="float32")
n = len(m); x = np.arange(n) / sr; v = np.interp(x, np.arange(len(v)) / vsr, v).astype(np.float32)
env = np.convolve(np.abs(v), np.ones(int(.05 * sr)) / int(.05 * sr), "same"); talk = env > .012
g = np.empty(n); cur = 0.0; up, dn = np.exp(-1 / (sr * .25)), np.exp(-1 / (sr * .05))
for i in range(n): k = dn if talk[i] > cur else up; cur = talk[i] + (cur - talk[i]) * k; g[i] = cur
# Under speech the low end (kick, bass) dips 3 dB so the beat never drops out; everything in the voice's range dips 10 dB.
low = sosfilt(butter(2, 180, "low", fs=sr, output="sos"), m, axis=0); high = m - low
db = lambda d: (10 ** (-d * g / 20))[:, None]
bed = low * db(3) + high * db(10); fade = (np.clip(x / .05, 0, 1) * np.clip((x[-1] - x) / 1.6, 0, 1))[:, None]
bed *= .13 / np.sqrt((bed[talk] ** 2).mean()) * .5
mix = v[:, None] * .95 + bed * fade; peak = np.abs(mix).max(); mix = np.tanh(mix / peak * 1.6) / np.tanh(1.6) * .89
rms = lambda a: 20 * np.log10(np.sqrt((a ** 2).mean()))
print(f"voice over music while speaking: {rms(v[talk] * .95) - rms(bed[talk]):.1f} dB, music between lines: {rms(bed[g < .05]):.1f} dB")
sf.write(f"{H}/public/audio/mix.wav", mix, sr, subtype="PCM_16"); print("ok", mix.shape, sr)
