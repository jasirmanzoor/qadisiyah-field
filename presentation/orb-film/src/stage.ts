import * as THREE from "three";
import sets from "./sets.json";
import { clamp01, lin, RING_STEPS, span } from "./timeline";

/** Al Shifa: the middle of its walked doors. Everything after the map happens on a stage standing here. */
export const S = new THREE.Vector3(-6.8, 0, 20.81);
export const CARS = 31869;
export type Show = { id: string; name: string; s: 0 | 1; x: number | null; z: number | null; cars: number; price: number | null };

const hash = (i: number, salt: number) => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const GOLD = Math.PI * (3 - Math.sqrt(5));
const TAU = Math.PI * 2;

/** The sheet: 520 rows in four columns, each row as long as the showroom's stock. */
export const SHEET = { rows: 130, pitch: 0.0185, col: 1.03, text: 0.285, bead: 0.00355, left: -2.06, top: 2.5 };
export const rowAt = (i: number) => new THREE.Vector3(S.x + SHEET.left + Math.floor(i / SHEET.rows) * SHEET.col, SHEET.top - (i % SHEET.rows) * SHEET.pitch, S.z);
export const DISC = { x: 0.75, y: 0.95, r: 1.75, inner: 1.75 * Math.sqrt(15.7 / 28.5) };
export const GROUPS = [
  { n: 20, cols: 4, x: -1.95 }, { n: 16, cols: 4, x: -0.62 }, { n: 64, cols: 8, x: 0.7 },
].map((g) => ({ ...g, rows: g.n / g.cols }));
const GP = 0.205;
export const groupTop = (g: number) => new THREE.Vector3(S.x + GROUPS[g]!.x - 0.09, 0.3 + (GROUPS[g]!.rows - 1) * GP + 0.13, S.z);

type Move = { at: [number, number]; to: string; w?: number; lift?: number; fall?: boolean };
/** Every rearrangement of the 31,869 beads. */
const MOVES: Move[] = [
  { at: [35.1, 37.2], to: "map", w: 0.8 },
  { at: [38.5, 41.0], to: "sheet", w: 0.7, lift: 0.5 },
  { at: [46.9, 49.4], to: "lot", w: 0.9, lift: 0.3 },
  { at: [51.6, 54.0], to: "price", w: 0.9 },
  { at: [55.0, 57.3], to: "books", w: 0.8, lift: 0.2 },
  { at: [58.4, 61.0], to: "year", w: 0.9, lift: 0.3 },
  { at: [68.3, 70.9], to: "drain", w: 0.9 },
  { at: [71.3, 73.4], to: "thirteen", w: 0.8 },
  { at: [75.5, 77.5], to: "cash", w: 0.8 },
  { at: [80.1, 82.3], to: "orb", w: 0.8, lift: 0.1 },
  { at: [82.6, 88.0], to: "leak", w: 3.2, fall: true },
  { at: [88.0, 89.4], to: "none", w: 0.8, fall: true },
  { at: [93.9, 96.2], to: "hundred", w: 0.8 },
  { at: [98.7, 100.5], to: "signed", w: 0.6, lift: 0.1 },
  { at: [101.9, 102.7], to: "sent", w: 0.5 },
  { at: [104.4, 105.3], to: "pipeline", w: 0.5 },
  { at: [106.7, 109.0], to: "table", w: 0.8, lift: 0.3 },
  { at: [111.9, 114.0], to: "floor", w: 0.8 },
  { at: [120.3, 121.6], to: "gone", w: 0.6 },
];

/** The ad's own rearrangements, on the ad's clock. */
const AD_MOVES: Move[] = [
  { at: [10.8, 12.8], to: "map", w: 0.8 },
  { at: [13.4, 15.4], to: "lot", w: 0.9, lift: 0.3 },
  { at: [17.6, 19.9], to: "price", w: 0.9 },
];

type Form = { p: THREE.BufferAttribute; c: THREE.BufferAttribute };

/** Where Al Qadisiyah stands beside Al Shifa: to the right on a wide screen, behind it on a tall one. */
export const beside = (narrow: boolean) => (narrow ? [0.2, -1.9] as const : [3.1, 0] as const);

function buildForms(shows: Show[], narrow: boolean): Record<string, Form> {
  const own = new Uint16Array(CARS), nth = new Uint16Array(CARS);
  let k = 0;
  shows.forEach((s, i) => {
    for (let j = 0; j < s.cars; j++, k++) {
      own[k] = i;
      nth[k] = j;
    }
  });
  if (k !== CARS) throw new Error(`expected ${CARS} cars, got ${k}`);
  const forms: Record<string, Form> = {};
  /** put(i) returns x, y, z, bead size, tone, light. */
  const form = (name: string, put: (i: number) => [number, number, number, number, number, number]) => {
    const p = new Float32Array(CARS * 4), c = new Float32Array(CARS * 2);
    for (let i = 0; i < CARS; i++) {
      const v = put(i);
      p.set([v[0], v[1], v[2], v[3]], i * 4);
      c.set([v[4], v[5]], i * 2);
    }
    forms[name] = { p: new THREE.BufferAttribute(p, 4), c: new THREE.BufferAttribute(c, 2) };
  };
  /** Fibonacci shell bead j of n, lit from the upper left like the orb. */
  const ball = (j: number, n: number, r: number): [number, number, number, number] => {
    const y = 1 - (2 * (j + 0.5)) / n, q = Math.sqrt(1 - y * y), a = j * GOLD;
    const d = [Math.cos(a) * q, y, Math.sin(a) * q] as const;
    const key = Math.max(0, d[0] * -0.5 + d[1] * 0.68 + d[2] * 0.54);
    return [d[0] * r, d[1] * r, d[2] * r, 0.12 + 1.1 * key * key + 0.35 * key];
  };
  const med = (v: number[]) => v.sort((a, b) => a - b)[Math.floor(v.length / 2)]!;
  const qx = med(shows.flatMap((s) => (s.s === 0 && s.x !== null ? [s.x] : []))), qz = med(shows.flatMap((s) => (s.s === 0 && s.z !== null ? [s.z] : [])));

  // Both districts side by side, true to scale; each showroom a stack of its own cars. The three without coordinates stay off the map.
  const place = (i: number) => {
    const s = shows[own[i]!]!;
    if (s.x === null || s.z === null) return null;
    return s.s === 1 ? ([s.x - S.x, s.z - S.z] as const) : ([s.x - qx + beside(narrow)[0], s.z - qz + beside(narrow)[1]] as const);
  };
  form("seed", (i) => { const m = place(i); return [m?.[0] ?? 0, 0, m?.[1] ?? 0, 0, 0.5, 0]; });
  form("map", (i) => { const m = place(i); return [m?.[0] ?? 0, 0.012 + nth[i]! * 0.0062, m?.[1] ?? 0, m ? 0.0165 : 0, 0.42 + 0.45 * clamp01(nth[i]! / 150), 0.55 + 0.5 * clamp01(nth[i]! / 120)]; });
  form("sheet", (i) => { const r = own[i]!, row = r % SHEET.rows, col = Math.floor(r / SHEET.rows); return [SHEET.left + col * SHEET.col + SHEET.text + nth[i]! * SHEET.bead, SHEET.top - row * SHEET.pitch, 0, 0.0074, 0.5 + 0.3 * hash(r, 3), 1.15]; });
  // One lot, every car on it: 231 across, 138 deep.
  const across = narrow ? 138 : 231;
  const lot = (i: number) => { const x = i % across, z = Math.floor(i / across); return [(x - across / 2 + 0.5) * 0.031, -(z - 40) * 0.031] as const; };
  form("lot", (i) => { const [x, z] = lot(i); return [x, 0, z, 0.0215, 0.34 + 0.4 * hash(own[i]!, 3), 0.85]; });
  // The same cars lined up by asking price; height is the price.
  const by = [...Array(CARS).keys()].sort((a, b) => (shows[own[a]!]!.price ?? 0) - (shows[own[b]!]!.price ?? 0));
  const rank = new Uint32Array(CARS);
  by.forEach((b, r) => (rank[b] = r));
  form("price", (i) => {
    // Cheapest to dearest runs left to right on a wide screen, front to back on a tall one.
    const r = rank[i]!, x = narrow ? r % 138 : Math.floor(r / 138), z = narrow ? Math.floor(r / 138) : r % 138, v = Math.min(1, (shows[own[i]!]!.price ?? 0) / 400000);
    return [(x - across / 2 + 0.5) * 0.031, v * 2.1 * (0.35 + 0.65 * hash(i, 8)), -(z - 40) * 0.031, 0.0215, 0.32 + 0.62 * Math.pow(v, 0.55), 0.62 + 0.5 * v];
  });
  // One orb per owner, all the same size: the books are private, so nothing here ranks them.
  form("books", (i) => {
    const b = i % 25, v = ball(Math.floor(i / 25), 1274, 0.17), on = i < 25 * 1274;
    return [0.32 + (b % 5) * 0.43 + v[0], 2.0 - Math.floor(b / 5) * 0.43 + v[1], v[2], on ? 0.0175 : 0, 0.62, v[3] + 0.1];
  });
  // Area is money: the inner disc is SAR 15.7 billion, the whole disc 28.5.
  const disc = (i: number, deep: number): [number, number, number, number, number, number] => {
    const r = DISC.r * Math.sqrt((i + 0.5) / CARS), a = i * GOLD, inner = r < DISC.inner;
    return [Math.cos(a) * r, DISC.y + (hash(i, 4) - 0.5) * 0.03 - (deep * 0.16) / (r + 0.12), Math.sin(a) * r, inner ? 0.024 : 0.014, inner ? 0.5 + 0.32 * hash(i, 5) : 0.25, (inner ? 0.95 : 0.4) * (deep ? 0.25 + 0.75 * clamp01(r / 0.9) : 1)];
  };
  form("year", (i) => disc(i, 0));
  form("drain", (i) => disc(i, 1));
  // Lit floors are the exception in both pictures.
  form("thirteen", (i) => { const c = i % 13, row = c < 7 ? 0 : 1, v = ball(Math.floor(i / 13), 2451, 0.235), has = c >= 11; return [(row ? c - 7 - 2.5 : c - 3) * 0.56 + v[0], 1.12 - row * 0.56 + v[1], v[2], has ? 0.0165 : 0.0125, has ? 0.88 : 0.2, v[3] * (has ? 1.2 : 0.6)]; });
  form("cash", (i) => { const c = i % 210, v = ball(Math.floor(i / 210), 151, 0.062), has = c >= 194; return [((c % 21) - 10) * 0.196 + v[0], 1.55 - Math.floor(c / 21) * 0.158 + v[1], v[2], 0.0165, has ? 0.92 : 0.2, v[3] * (has ? 1.35 : 0.65)]; });
  const OX = 1.05, OY = 1.2, OR = 0.92;
  const orb = (i: number): [number, number, number, number, number, number] => {
    const v = ball(i, CARS, OR), u = v[0] / OR, w = v[1] / OR, d = v[2] / OR;
    // The same relief the opening orb carries (world.ts), at rest.
    const x = u * 1.2, y = w * 1.2, z = d * 1.2;
    const relief = 0.62 * Math.sin(x * 2.9 + 1) * Math.sin(y * 2.5 - 0.8) + 0.3 * Math.sin(z * 6.1 + x * 3.7 + 1.3) * Math.sin(y * 5.3 + 0.6) + 0.14 * Math.sin(x * 12.7 - 1.7) * Math.sin(z * 11.3 + y * 9.1 + 1);
    const s = 1 + relief * 0.04;
    return [OX + v[0] * s, OY + v[1] * s, v[2] * s, 0.0185, 0.48 + relief * 0.34, v[3] * 1.05];
  };
  form("orb", orb);
  // The surveyed floors lost 899 ready buyers a month against 2,144 sales: three in ten. That share of the orb runs out of the bottom.
  const lost = new Set([...Array(CARS).keys()].map((i) => [i, ball(i, CARS, 1)[1] + (hash(i, 6) - 0.5) * 0.75] as const).sort((a, b) => a[1] - b[1]).slice(0, Math.round((CARS * 899) / (899 + 2144))).map((v) => v[0]));
  form("leak", (i) => { const o = orb(i); return lost.has(i) ? [OX + (o[0] - OX) * 0.28, -2.6, o[2] * 0.28, o[3], 0.75, 0.9] : o; });
  form("none", (i) => { const o = orb(i); return [OX + (o[0] - OX) * 0.3, -2.6, o[2] * 0.3, lost.has(i) ? 0 : o[3], 0.4, 0.2]; });
  const small = (i: number) => ball(Math.floor(i / 100), 318, 0.082);
  form("hundred", (i) => { const c = i % 100, v = small(i); return [((c % 10) - 4.5) * 0.215 + 1.0 + v[0], 2.05 - Math.floor(c / 10) * 0.215 + v[1], v[2], 0.0165, 0.5, v[3]]; });
  const grouped = (i: number, on: number): [number, number, number, number, number, number] => {
    let c = i % 100, g = 0;
    while (c >= GROUPS[g]!.n) c -= GROUPS[g++]!.n;
    const G = GROUPS[g]!, v = small(i), lit = g < on;
    return [G.x + (c % G.cols) * GP + v[0], 0.3 + (G.rows - 1 - Math.floor(c / G.cols)) * GP + v[1], v[2], 0.0165, lit ? [0.92, 0.66, 0.5][g]! : 0.16, v[3] * (lit ? [1.3, 1.1, 0.95][g]! : 0.45)];
  };
  form("signed", (i) => grouped(i, 1));
  form("sent", (i) => grouped(i, 2));
  form("pipeline", (i) => grouped(i, 3));
  const seat = (c: number) => { const a = (c / 18) * TAU + 0.17; return [Math.cos(a) * 1.75, 0.85, Math.sin(a) * 1.15] as const; };
  form("table", (i) => {
    if (i >= 27000) { const j = i - 27000, r = Math.sqrt((j + 0.5) / 4869), a = j * GOLD; return [Math.cos(a) * r * 1.35, 0.8, Math.sin(a) * r * 0.82, 0.017, 0.3, 0.5]; }
    const c = i % 18, v = ball(Math.floor(i / 18), 1500, 0.15), q = seat(c);
    return [q[0] + v[0], q[1] + v[1], q[2] + v[2], 0.0135, 0.66, v[3] * 1.15];
  });
  form("floor", (i) => { const [x, z] = lot(i); return [x * 1.25, -0.02, z * 1.25 + 0.2, 0.02, 0.24, 0.42]; });
  form("gone", (i) => { const [x, z] = lot(i); return [x * 1.25, -0.8, z * 1.25 + 0.2, 0, 0.2, 0]; });
  return forms;
}

const FLOCK = /* glsl */ `
uniform float uK, uW, uLift, uFall, uPx, uT, uWave, uSpin, uSpinB; uniform vec3 uC; uniform vec4 uDisc; uniform vec2 uFar;
attribute vec4 aP0, aP1; attribute vec2 aC0, aC1; attribute float aSeed, aDelay; varying float vTone, vShade, vA;
vec3 spun(vec3 p, float on) { vec2 d = p.xz; float a = on * uT * .11; return vec3(uDisc.x * on + cos(a) * d.x - sin(a) * d.y, p.y, sin(a) * d.x + cos(a) * d.y); }
void main() {
  float d = mix(aSeed, aDelay, .7), k = clamp(uK * (1. + uW) - d * uW, 0., 1.);
  float e = mix(k * k * k * (k * (k * 6. - 15.) + 10.), k * k, uFall), m = e * (1. - e) * 4.;
  vec3 p = mix(spun(aP0.xyz, uSpin), spun(aP1.xyz, uSpinB), e);
  p.y += m * uLift * (.4 + aSeed) * (1. - uFall); p.z += m * uLift * (aSeed - .3);
  p.y += uWave * .05 * sin(p.x * 3.2 - uT * 3.4) ; p.z += uWave * .12 * sin(p.x * 3.2 - uT * 3.4);
  float size = mix(aP0.w, aP1.w, e); vec2 c = mix(aC0, aC1, e);
  vec4 mv = viewMatrix * vec4(p + uC, 1.); gl_Position = projectionMatrix * mv;
  float px = size * uPx / -mv.z; gl_PointSize = clamp(px, 1.4, 60.);
  if (size < .003 || -mv.z < .05) gl_Position = vec4(2., 2., 2., 1.);
  vTone = c.x + m * .10; vShade = c.y * min(1., .35 + .65 * px / 1.4); vA = smoothstep(uFar.x, uFar.y, -mv.z);
}`;

type View = { at: [number, number]; eye: [number, number, number]; look: [number, number, number]; drift?: [number, number, number] };
const VIEWS: View[] = [
  { at: [25.0, 26.9], eye: [0, 0.56, 0.42], look: [0, 0.55, -1.6] },
  { at: [35.0, 37.0], eye: [1.6, 1.9, 5.1], look: [1.72, 0.52, 0], drift: [0.1, -0.02, -0.05] },
  { at: [38.4, 40.6], eye: [-1.776, 2.33, 0.56], look: [-1.776, 2.33, 0], drift: [0, -0.02, 0] },
  { at: [41.3, 43.6], eye: [-1.35, 1.32, 5.35], look: [-0.78, 1.3, 0], drift: [0.05, 0, -0.03] },
  { at: [46.7, 49.3], eye: [0.3, 0.62, 3.0], look: [0, 0.42, -0.6], drift: [-0.05, 0.01, -0.03] },
  { at: [51.4, 54.0], eye: [-1.0, 1.45, 5.3], look: [-0.1, 0.85, -0.6], drift: [0.06, 0, -0.02] },
  { at: [54.9, 57.2], eye: [-0.1, 1.15, 4.35], look: [0.02, 1.12, 0], drift: [0.03, 0, -0.03] },
  { at: [58.4, 61.0], eye: [-0.5, 2.75, 4.3], look: [-0.1, 0.92, 0], drift: [0.05, -0.05, -0.03] },
  { at: [68.2, 70.9], eye: [0.0, 2.2, 3.7], look: [0.0, 0.75, 0], drift: [0, 0.02, -0.05] },
  { at: [71.3, 73.4], eye: [0, 1.2, 4.35], look: [0, 1.14, 0], drift: [0.02, 0, -0.03] },
  { at: [79.9, 82.3], eye: [0, 1.15, 4.3], look: [0, 1.12, 0], drift: [0.02, 0.015, -0.05] },
  { at: [87.6, 89.8], eye: [-0.35, 1.2, 3.6], look: [0, 1.17, 0], drift: [0.09, 0, -0.06] },
  { at: [94.2, 96.4], eye: [0, 1.15, 4.35], look: [0, 1.1, 0], drift: [0.015, 0, -0.015] },
  { at: [106.6, 109.0], eye: [0, 2.35, 4.4], look: [0, 0.98, 0], drift: [0.06, -0.02, -0.03] },
  { at: [111.8, 114.0], eye: [0, 1.15, 4.4], look: [0, 1.14, 0], drift: [0.01, 0, -0.02] },
];

const AD_WIDE: View[] = [
  { at: [9, 10], eye: [2.3, 1.1, 3.3], look: [1.75, 0.42, 0] },
  { at: [10.7, 13.0], eye: [1.6, 1.9, 5.1], look: [1.72, 0.52, 0], drift: [0.1, -0.02, -0.05] },
  { at: [13.3, 15.6], eye: [0.3, 0.62, 3.0], look: [0, 0.42, -0.6], drift: [-0.05, 0.01, -0.03] },
  { at: [17.5, 20.0], eye: [-1.0, 1.45, 5.3], look: [-0.1, 0.85, -0.6], drift: [0.06, 0, -0.02] },
];
const AD_TALL: View[] = [
  { at: [9, 10], eye: [0.5, 1.4, 3.4], look: [0.2, 0.7, -0.4] },
  { at: [10.7, 13.0], eye: [0.25, 2.9, 5.2], look: [0.25, 0.95, -0.6], drift: [0.04, -0.03, -0.06] },
  { at: [13.3, 15.6], eye: [0.15, 0.85, 3.0], look: [0, 0.82, -0.6], drift: [-0.03, 0.01, -0.04] },
  { at: [17.5, 20.0], eye: [-0.35, 1.7, 3.9], look: [0, 1.45, -1.5], drift: [0.05, 0, -0.03] },
];

export async function createStage(scene: THREE.Scene, tex: (p: string) => Promise<THREE.Texture>, shows: Show[], key: THREE.Vector3, bead: string, ad = false, narrow = false) {
  const [ringMaps, wallMaps, logoMaps] = ad ? [[], [], []] : await Promise.all([
    Promise.all((sets.ring as [string, string][]).map(([f]) => tex(`photos/${f}.jpg`))),
    Promise.all(sets.wall.map((f) => tex(`wall/${f}.jpg`))),
    Promise.all(sets.logos.map((f) => tex(`logos/${f}.png`))),
  ]);
  const group = new THREE.Group();
  group.position.copy(S);
  scene.add(group);

  const forms = buildForms(shows, narrow);
  const seed = new Float32Array(CARS), delay = new Float32Array(CARS);
  for (let i = 0; i < CARS; i++) {
    seed[i] = hash(i, 5);
    delay[i] = i / CARS;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(CARS * 3), 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  geo.setAttribute("aDelay", new THREE.BufferAttribute(delay, 1));
  const u = { uKey: { value: key }, uPx: { value: 1 }, uK: { value: 0 }, uW: { value: 0.8 }, uLift: { value: 0 }, uFall: { value: 0 }, uT: { value: 0 }, uWave: { value: 0 }, uSpin: { value: 0 }, uSpinB: { value: 0 }, uC: { value: S }, uFar: { value: narrow ? new THREE.Vector2(15, 7) : new THREE.Vector2(11, 4.5) }, uDisc: { value: new THREE.Vector4(DISC.x, 0, 0, 0) } };
  const flock = new THREE.Points(geo, new THREE.ShaderMaterial({ vertexShader: FLOCK, fragmentShader: bead, uniforms: u }));
  flock.frustumCulled = false;
  scene.add(flock);

  /** A rounded print. `cover` crops the picture to the tile without stretching it. */
  const plane = new THREE.PlaneGeometry(1, 1);
  const print = (map: THREE.Texture, w: number, h: number, radius: number, cover: boolean, order: number) => {
    const img = map.image as HTMLImageElement, a = img.width / img.height, b = w / h;
    const crop = cover ? new THREE.Vector2(Math.min(1, b / a), Math.min(1, a / b)) : new THREE.Vector2(1, 1);
    const mat = new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide,
      uniforms: { uMap: { value: map }, uSize: { value: new THREE.Vector2(w, h) }, uR: { value: radius }, uCrop: { value: crop }, uK: { value: 1 }, uDim: { value: 1 }, uEdge: { value: 0.5 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform sampler2D uMap; uniform vec2 uSize, uCrop; uniform float uR, uK, uDim, uEdge; varying vec2 vUv;
void main(){ vec2 q = abs((vUv - .5) * uSize) - uSize * .5 + uR; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - uR; float w = fwidth(d), a = 1. - smoothstep(-w, w * .2, d); if (a < .01) discard;
 vec3 c = gl_FrontFacing ? texture2D(uMap, (vUv - .5) * uCrop + .5).rgb * uDim : vec3(.007, .026, .115);
 c += vec3(.30, .50, 1.) * smoothstep(-uR * .16, 0., d) * uEdge * (gl_FrontFacing ? 1. : .35); gl_FragColor = vec4(c, a * uK); }`,
    });
    const m = new THREE.Mesh(plane, mat);
    m.renderOrder = order;
    m.scale.set(w, h, 1);
    group.add(m);
    return m;
  };
  const RHO = 1.62;
  const ring = ringMaps.map((map) => {
    const img = map.image as HTMLImageElement, a = img.width / img.height, area = 0.72;
    return print(map, Math.sqrt(area * a), Math.sqrt(area / a), 0.03, false, 5);
  });
  const TW = 0.62, TH = 0.465;
  const wall = wallMaps.map((map) => print(map, TW, TH, 0.018, true, 5));
  const wallTurn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.38, 0));
  const cards = logoMaps.map((map) => print(map, 0.56, 0.308, 0.026, false, 6));
  const E = new THREE.Vector3(), L = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion();
  const setK = (m: THREE.Mesh, k: number) => {
    (m.material as THREE.ShaderMaterial).uniforms.uK!.value = k;
    m.visible = k > 0.003;
  };
  const turn = (t: number) => RING_STEPS.reduce((s, a) => s + span(t, a, a + 0.8), 0);

  const fly = (views: View[], t: number, eye: THREE.Vector3, at: THREE.Vector3) => {
    for (const v of views) {
      const k = span(t, v.at[0], v.at[1]);
      if (k <= 0) break;
      const s = t - v.at[1], d = v.drift ?? [0, 0, 0];
      E.set(v.eye[0] + d[0] * s, v.eye[1] + d[1] * s, v.eye[2] + d[2] * s).add(S);
      L.set(...v.look).add(S);
      eye.lerp(E, k);
      at.lerp(L, k);
    }
  };
  const arrange = (moves: Move[], t: number, px: number) => {
    let n = -1;
    while (n + 1 < moves.length && t >= moves[n + 1]!.at[0]) n++;
    if (n < 0) return false;
    const m = moves[n]!, from = n ? moves[n - 1]!.to : "seed", A = forms[from]!, B = forms[m.to]!;
    if (geo.getAttribute("aP0") !== A.p || geo.getAttribute("aP1") !== B.p) {
      geo.setAttribute("aP0", A.p); geo.setAttribute("aC0", A.c);
      geo.setAttribute("aP1", B.p); geo.setAttribute("aC1", B.c);
    }
    const spins = (f: string) => (f === "year" || f === "drain" ? 1 : 0);
    u.uK.value = lin(t, ...m.at); u.uW.value = m.w ?? 0.8; u.uLift.value = m.lift ?? 0; u.uFall.value = m.fall ? 1 : 0;
    u.uSpin.value = spins(from); u.uSpinB.value = spins(m.to); u.uT.value = t; u.uPx.value = px;
    return true;
  };

  return {
    poseAd: (t: number, eye: THREE.Vector3, at: THREE.Vector3) => fly(narrow ? AD_TALL : AD_WIDE, t, eye, at),
    updateAd(t: number, px: number, on: boolean) {
      flock.visible = on && arrange(AD_MOVES, t, px);
    },
    /** Moves eye and target from wherever the map left them onto the stage views. */
    pose(t: number, eye: THREE.Vector3, at: THREE.Vector3) {
      fly(VIEWS, t, eye, at);
    },
    update(t: number, px: number) {
      flock.visible = arrange(MOVES, t, px) && t < 121.7;
      u.uWave.value = span(t, 95.8, 97.2) * (1 - span(t, 98.5, 99.8));
      // Photo ring, seen from inside. The print in front steps closer.
      const r = turn(t), rOut = span(t, 35.0, 36.0);
      ring.forEach((m, i) => {
        const a = ((i - r) * TAU) / ring.length, front = Math.exp(-Math.pow((i - r) / 0.45, 2)), rise = span(t, 25.4 + i * 0.09, 26.7 + i * 0.09);
        const rad = RHO - 0.12 * front;
        m.position.set(Math.sin(a) * rad, 0.55 - (1 - rise) * 0.6 - rOut * 0.5, -Math.cos(a) * rad);
        m.quaternion.setFromAxisAngle(Y, -a);
        const s = m.material as THREE.ShaderMaterial, size = s.uniforms.uSize!.value as THREE.Vector2, z = (0.35 + 0.65 * rise) * (1 - 0.8 * rOut);
        m.scale.set(size.x * z, size.y * z, 1);
        s.uniforms.uDim!.value = 0.42 + 0.58 * front;
        setK(m, rise * (1 - rOut));
      });
      // The wall of genuine floors: tiles turn over in a wave, in and out.
      wall.forEach((m, i) => {
        const c = i % 9, w = Math.floor(i / 9), d = (c + (5 - w) * 0.6) * 0.085 + hash(i, 2) * 0.12;
        const on = span(t, 88.0 + d, 89.1 + d), off = span(t, 93.9 + d * 0.8, 94.8 + d * 0.8);
        m.position.set((c - 3.1) * (TW + 0.035), (2.5 - w) * (TH + 0.035), 0).applyQuaternion(wallTurn).add(E.set(1.32, 1.18, -0.75));
        m.position.z += Math.sin(on * Math.PI) * 0.25 - off * 0.5;
        m.quaternion.copy(wallTurn).multiply(q.setFromAxisAngle(Y, Math.PI * (1 - on) - Math.PI * off));
        (m.material as THREE.ShaderMaterial).uniforms.uEdge!.value = 0.12;
        setK(m, clamp01(on * 3) * (1 - clamp01((off - 0.55) * 2.4)));
      });
      // Eighteen seats at the table become eighteen cards: seven banks, then eleven finance companies.
      cards.forEach((m, i) => {
        const row = i < 7 ? 0 : i < 13 ? 1 : 2, n0 = [7, 6, 5][row]!, j = i - [0, 7, 13][row]!;
        const t0 = (row ? 115.9 : 112.7) + j * 0.09 + (row === 2 ? 0.55 : 0), k = span(t, t0, t0 + 1.0), off = span(t, 119.6 + i * 0.015, 120.4 + i * 0.015);
        const a = (i / 18) * TAU + 0.17;
        E.set(Math.cos(a) * 1.75, 0.85, Math.sin(a) * 1.15);
        m.position.set((j - (n0 - 1) / 2) * 0.625, 1.66 - row * 0.39, 0).lerp(E, 1 - k);
        m.position.y += off * 0.35;
        m.quaternion.setFromAxisAngle(Y, (1 - k) * Math.PI * 0.55 - off * Math.PI * 0.5);
        const z = 0.3 + 0.7 * k;
        m.scale.set(0.56 * z, 0.308 * z, 1);
        const s = (m.material as THREE.ShaderMaterial).uniforms;
        s.uEdge!.value = 0; s.uDim!.value = 0.93;
        setK(m, clamp01(k * 2.5) * (1 - off));
      });
    },
  };
}
