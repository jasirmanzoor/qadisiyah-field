"""Voice over the launch film's own score (../launch-film/src/score.wav), ducked under the narrator. Writes public/audio/mix.wav."""
import os, numpy as np, soundfile as sf
H = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
v, vsr = sf.read(f"{H}/public/audio/voice.wav", dtype="float32"); m, sr = sf.read(f"{H}/../launch-film/src/score.wav", dtype="float32")
n = 20 * sr; m = m[:n]; x = np.arange(n) / sr; v = np.interp(x, np.arange(len(v)) / vsr, v).astype(np.float32)
env = np.convolve(np.abs(v), np.ones(int(.05 * sr)) / int(.05 * sr), "same"); target = np.where(env > .012, 10 ** (-9 / 20), 1.0)
g = np.empty(n); cur = 1.0; up, dn = np.exp(-1 / (sr * .4)), np.exp(-1 / (sr * .05))
for i in range(n): k = dn if target[i] < cur else up; cur = target[i] + (cur - target[i]) * k; g[i] = cur
fade = np.clip(x / .8, 0, 1) * np.clip((20 - x) / 1.6, 0, 1)
mix = v[:, None] * .95 + m * (.5 * g * fade)[:, None]; mix *= .89 / np.abs(mix).max()
sf.write(f"{H}/public/audio/mix.wav", mix, sr, subtype="PCM_16"); print("ok", mix.shape, sr)
