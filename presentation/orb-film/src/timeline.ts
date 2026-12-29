/** One place for every cue, in seconds. The voice (cues.json) is the clock; pictures answer it. */
export const FPS = 30;
export const DURATION = 20;
export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
/** Smootherstep window: every camera and particle move shares this ease. */
export const span = (t: number, a: number, b: number) => {
  const x = clamp01((t - a) / (b - a));
  return x * x * x * (x * (x * 6 - 15) + 10);
};
export const lin = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));

export const CUE = {
  wake: [0.15, 3.7],
  open: [4.95, 7.7],
  district: [7.5, 8.9],
  avenue: [8.3, 12.75],
  dusk: [10.3, 11.1],
  home: [12.3, 13.55],
  line: [14.74, 16.4],
  doors: [16.74, 18.1],
  out: [19.45, 19.98],
} as const;
