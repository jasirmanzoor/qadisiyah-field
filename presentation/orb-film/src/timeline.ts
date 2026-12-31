/** One place for every cue, in seconds. The voice (cues.json) is the clock; pictures answer it. */
export const FPS = 30;
export const DURATION = 136;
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
  lineS: [21.5, 23.0],
  doorsS: [23.37, 24.7],
  /** The map leaves the stage, and comes back for the close. */
  stage: [35.0, 36.3],
  back: [119.9, 121.3],
  /** The city lifts off the ground and becomes the orb again. */
  gather: [123.6, 126.2],
  out: [134.5, 135.8],
} as const;

/** The photo ring turns one print at a time. */
export const RING_STEPS = [27.75, 28.85, 29.95, 31.05, 32.15, 33.2, 34.15];

/** The 30 s ad: 16 bars at 128 BPM. Bars 0-6 and 11-16 play the film's world; bars 6-11 are staged for the ad. */
export const AD_DURATION = 30;
export const AD_CUTS = [11.25, 20.625] as const;
export const AD_STAGE = 37;
export const adWorld = (a: number) => (a < AD_CUTS[0] ? a + 0.7 : a < AD_CUTS[1] ? AD_STAGE : a + 100.8);
