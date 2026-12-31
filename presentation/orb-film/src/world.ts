import * as THREE from "three";
import { createStage, S, type Show } from "./stage";
import { AD_STAGE, adWorld, clamp01, CUE, lin, span } from "./timeline";

/** Ground units are kilometres: x east, z south, origin 24.735 N 46.75 E (tools/make_assets.py). */
export const Q = new THREE.Vector3(7.25, 0, -10.02);
const KY = 111.32;
const KX = KY * Math.cos((24.73 * Math.PI) / 180);
export const KAFD = new THREE.Vector3((46.6404 - 46.75) * KX, 0, -(24.7625 - 24.735) * KY);
const ORB = new THREE.Vector3(0, 15, 0);
const R = 9.5;

/** Day, then after dark. Every frame is a photograph from the walk with a known door. */
export const AVENUE: [file: string, id: string][] = [
  ["q-street-ibtikar", "D0080"], ["q-street-fullspeed", "D0060"], ["n-rayat", "D0304"], ["n-saber-facade", "D0006"],
  ["d0258-1", "D0258"], ["n-rc-facade", "D0228"], ["d0141-1", "D0141"], ["n-nojoom-facade", "D0055"],
  ["d0261-1", "D0261"], ["n-rc-night", "D0228"], ["q-safh-hall", "D0129"], ["q-barimi-rolls", "D0164"],
  ["d0261-2", "D0261"], ["n-rc-hall", "D0228"],
];
/** The ad shows no dealer names or plates: same walk, floors that carry no signage. */
const AD_AVENUE: [file: string, id: string][] = [
  "q-street-binomaira", "n-porsche-row", "n-redcarpet", "n-mezzanine", "n-gclass-rear", "n-tank", "n-pickups", "q-street-ibtikar", "n-hexhall", "n-rc-merc2", "q-safh-hall", "q-luxhall",
].map((f) => [f, "D0080"]);
const STREET = new THREE.Vector3(Math.cos(0.36), 0, -Math.sin(0.36));
const ACROSS = new THREE.Vector3(Math.sin(0.36), 0, Math.cos(0.36));
const STEP = 0.29;
const HALF = 0.125;
const spotS = (i: number) => -0.62 + Math.floor(i / 2) * STEP + (i % 2) * STEP * 0.5;

const hash = (i: number, salt: number) => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const BEAD = /* glsl */ `
uniform vec3 uKey; varying float vTone, vShade, vA;
void main() {
  vec2 q = gl_PointCoord * 2. - 1.; float r2 = dot(q, q); if (r2 > 1.) discard;
  vec3 n = vec3(q.x, -q.y, sqrt(1. - r2));
  float key = max(dot(n, uKey), 0.), spec = pow(max(dot(n, normalize(uKey + vec3(0., 0., 1.))), 0.), 40.);
  vec3 deep = vec3(.002, .010, .060), mid = vec3(.018, .115, .72), pale = vec3(.66, .83, 1.);
  float t = clamp(vTone, 0., 1.);
  vec3 base = mix(mix(deep, mid, smoothstep(0., .6, t)), pale, smoothstep(.6, 1., t));
  gl_FragColor = vec4((base * (.16 + key * 1.15) + spec * .55 * pale) * vShade * vA, 1.);
}`;

const FIELD = /* glsl */ `
uniform float uT, uWake, uOpen, uPx, uNearQ, uNearS, uLit, uRelief; uniform vec2 uQ, uS;
attribute vec4 aOrb; attribute vec3 aDust; attribute vec2 aCity; attribute float aSeed;
varying float vTone, vShade, vA;
vec3 turn(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
float wave(vec3 p, float t) {
  return .62 * sin(p.x * 2.9 + t) * sin(p.y * 2.5 - t * .8) + .30 * sin(p.z * 6.1 + p.x * 3.7 + t * 1.3) * sin(p.y * 5.3 + t * .6)
    + .14 * sin(p.x * 12.7 - t * 1.7) * sin(p.z * 11.3 + p.y * 9.1 + t);
}
float stag(float u, float d, float w) { float k = clamp(u * (1. + w) - d * w, 0., 1.); return k * k * k * (k * (k * 6. - 15.) + 10.); }
vec3 tilt(vec3 p) { float c = cos(.42), s = sin(.42); return vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z); }
void main() {
  float ring = step(1.2, aOrb.w);
  // Orb: shell with slow relief; ring on Keplerian turns.
  vec3 dir = turn(aOrb.xyz, uT * mix(.13, .62 / pow(aOrb.w, 1.5), ring));
  float bump = wave(dir * 1.2, uT * .62) * uRelief;
  vec3 orb = tilt(dir * ${R.toFixed(1)} * mix(1. + bump * .078, aOrb.w, ring));
  // Before it: an accretion disc winding inward around nothing.
  float inward = stag(uWake, aSeed * .7 + (1. - ring) * .3, .9);
  float spin = 2.6 / pow(aDust.x, 1.5) * (uT + inward * 2.2);
  float rad = aDust.x * mix(1., .55, inward);
  vec3 dust = tilt(vec3(cos(aDust.y + spin), aDust.z, sin(aDust.y + spin)) * vec3(rad, 1., rad) * ${R.toFixed(1)});
  vec3 p = mix(dust, orb, inward);
  p.y += ${ORB.y.toFixed(1)};
  // Riyadh: each bead falls onto a real building.
  float a = stag(uOpen, clamp(length(aCity) / 34. * .75 + aSeed * .25, 0., 1.), .7);
  float mid = a * (1. - a) * 4.;
  vec3 city = vec3(aCity.x, .03 + aSeed * aSeed * .34, aCity.y);
  p = mix(p, city, a); p = mix(p, turn(p, .9 * (1. - a)), mid); p.y += mid * (1.6 + aSeed * 4.5);
  vec4 mv = viewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  // The coarse city thins out where the detailed district takes over.
  float inQ = max(step(max(abs(aCity.x - uQ.x), abs(aCity.y - uQ.y)), 3.4) * uNearQ, step(max(abs(aCity.x - uS.x), abs(aCity.y - uS.y)), 3.4) * uNearS) * a;
  float size = mix(mix(.215, .13 + .1 * aSeed, ring), .10 + .055 * aSeed, a) * mix(.55, 1., max(inward, a));
  gl_PointSize = min(size * uPx / -mv.z, mix(60., 4.6, a)) * (1. - inQ);
  if (inQ > .98 || -mv.z < .05) gl_Position = vec4(2., 2., 2., 1.);
  vec3 body = normalize(tilt(dir));
  float key = max(dot(body, normalize(vec3(-.55, .70, .45))), 0.);
  float rim = pow(max(dot(body, normalize(vec3(.92, -.30, -.25))), 0.), 2.);
  float shell = .035 + 1.9 * key * key * (1. + bump * .55) + .30 * key + .55 * rim;
  float inner = smoothstep(2.6, .9, aDust.x);
  vShade = mix(mix(mix(.35 + .9 * inner, .5 + .35 * aSeed, ring), shell, inward * (1. - ring)), .30 + .62 * uLit, a);
  vTone = mix(mix(.35 + .55 * inner * aSeed, .50 + bump * .62, inward), .30 + .42 * aSeed, a) + mid * .22;
  vTone = mix(vTone, .30 + .35 * aSeed, ring * (1. - a));
  vA = smoothstep(120., 30., -mv.z) * smoothstep(0., .25, uWake + .02 + inward) * smoothstep(.0, .6, uT);
}`;

/** Beads as true spheres in depth. As flat discs, their overlap order flips along a line across the orb and reads as a seam. */
const round = (glsl: string, stage: "vert" | "frag") => stage === "vert"
  ? glsl.replace("void main() {", "varying vec4 vBall;\nvoid main() {").replace(/}$/, "  vBall = vec4(mv.z, gl_PointSize * -mv.z / (2. * uPx), projectionMatrix[2][2], projectionMatrix[3][2]);\n}")
  : glsl.replace("void main() {", "uniform float uBall; varying vec4 vBall;\nvoid main() {").replace(/}$/, "  float z = vBall.x + n.z * vBall.y * uBall;\n  gl_FragDepth = .5 - .5 * (vBall.z * z + vBall.w) / z;\n}");

const DISTRICT = /* glsl */ `
uniform float uShow, uPx, uNear; uniform vec2 uQ; attribute vec2 aAt; attribute float aSeed; varying float vTone, vShade, vA;
void main() {
  float k = clamp(uShow * 1.7 - aSeed * .7, 0., 1.); k = k * k * (3. - 2. * k);
  vec3 p = vec3(aAt.x, .004 + aSeed * aSeed * .03 + (1. - k) * 1.2, aAt.y);
  vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv;
  vec2 off = abs(aAt - uQ); float inside = smoothstep(3.4, 1.9, max(off.x, off.y) + aSeed * .5);
  gl_PointSize = k * uNear * inside * clamp((.013 + .008 * aSeed) * uPx / -mv.z, 1.3, 5.2);
  if (k * uNear * inside < .04 || -mv.z < .06) gl_Position = vec4(2., 2., 2., 1.);
  vTone = .28 + .42 * aSeed; vShade = .9; vA = smoothstep(40., 3., -mv.z) * smoothstep(.06, .3, -mv.z);
}`;

const QUAD = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;

/** Stretches with fast motion, which get the most shutter samples. */
const FAST: [number, number][] = [[6.8, 18], [18.7, 27], [35, 41.1], [46.8, 49.4], [51.5, 54], [55, 57.3], [58.4, 61], [68.2, 73.4], [75.5, 77.5], [80, 90], [93.8, 96.5], [98.6, 100.5], [106.6, 109], [111.8, 114], [119.8, 128]];
const moving = (t: number) => FAST.some(([a, b]) => t >= a && t <= b) || [27.75, 28.85, 29.95, 31.05, 32.15, 33.2, 34.15].some((a) => t >= a && t <= a + 0.8);

export type World = Awaited<ReturnType<typeof createWorld>>;

export async function createWorld(canvas: HTMLCanvasElement, url: (p: string) => string, w: number, h: number, ad = false) {
  const avenue = ad ? AD_AVENUE : AVENUE, narrow = w / h < 1.5;
  const bin = async (p: string) => new Int16Array(await (await fetch(url(p))).arrayBuffer());
  const loader = new THREE.TextureLoader();
  const tex = async (p: string) => {
    const t = await loader.loadAsync(url(p));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  type Door = [string, number, number];
  const json = async <T,>(p: string) => (await (await fetch(url(p))).json()) as T;
  const [cityPts, distPts, distPtsS, doorsAll, shows, sat, satQ, satS, shots] = await Promise.all([
    bin("city.bin"), bin("district-q.bin"), bin("district-s.bin"), json<{ q: Door[]; s: Door[] }>("doors.json"), json<Show[]>("showrooms.json"),
    tex("sat-2k.jpg"), tex("sat-q.jpg"), tex("sat-s.jpg"), Promise.all(avenue.map(([f]) => tex(`photos/${f}.jpg`))),
  ]);
  const NQ = doorsAll.q.length;
  const doors = [...doorsAll.q, ...doorsAll.s];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  renderer.autoClear = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  const camera = new THREE.PerspectiveCamera(!narrow ? 36 : w / h < 0.7 ? 58 : 48, w / h, 0.02, 200);
  const add = <T extends THREE.Object3D>(o: T, order = 0) => {
    o.frustumCulled = false;
    o.renderOrder = order;
    scene.add(o);
    return o;
  };
  const key = new THREE.Vector3(-0.45, 0.72, 0.53).normalize();

  // --- ground: real imagery, held down to near-black so beads and photographs carry the light
  const groundMat = (map: THREE.Texture) =>
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uMap: { value: map }, uK: { value: 0 }, uCenter: { value: new THREE.Vector2(0.5, 0.5) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
      fragmentShader: `uniform sampler2D uMap; uniform float uK; varying vec2 vUv; void main(){ vec3 c = texture2D(uMap, vUv).rgb; float l = dot(c, vec3(.3,.55,.15)); l = smoothstep(.03,.62,l); vec2 e = abs(vUv-.5)*2.; float edge = smoothstep(1., .55, max(e.x,e.y)); gl_FragColor = vec4(mix(vec3(.0003,.001,.004), vec3(.0095,.020,.056), l) , uK * edge); }`,
    });
  const ground = (map: THREE.Texture, cx: number, cz: number, sx: number, sz: number, y: number, order: number) => {
    const m = add(new THREE.Mesh(new THREE.PlaneGeometry(sx, sz), groundMat(map)), order);
    m.rotation.x = -Math.PI / 2;
    m.position.set(cx, y, cz);
    return m;
  };
  const cityGround = ground(sat, 0, 0, 0.54 * KX, 0.57 * KY, -0.02, -10);
  const distGround = ground(satQ, Q.x, Q.z, 6.8, 6.8, -0.012, -9);
  const distGroundS = ground(satS, S.x, S.z, 6.8, 6.8, -0.012, -9);

  // --- the field of beads
  const N = cityPts.length / 2;
  const shellN = Math.floor(N * 0.74);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const orb = new Float32Array(N * 4), dust = new Float32Array(N * 3), city = new Float32Array(N * 2), seed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    if (i < shellN) {
      const y = 1 - (2 * (i + 0.5)) / shellN, r = Math.sqrt(1 - y * y);
      orb.set([Math.cos(i * golden) * r, y, Math.sin(i * golden) * r, 1], i * 4);
    } else {
      const a = hash(i, 1) * Math.PI * 2;
      orb.set([Math.cos(a), (hash(i, 3) - 0.5) * 0.03, Math.sin(a), 1.32 + Math.pow(hash(i, 2), 1.9) * 1.25], i * 4);
    }
    const r = 0.62 + Math.pow(hash(i, 6), 1.6) * 2.9;
    // Two loose arms, so the disc winds instead of spinning like a plate.
    const arm = Math.floor(hash(i, 7) * 2) * Math.PI + Math.log(r) * -2.1 + (hash(i, 8) + hash(i, 9) - 1) * 1.7;
    dust.set([r, arm, (hash(i, 10) + hash(i, 11) - 1) * 0.10 * r], i * 3);
    city.set([cityPts[i * 2]! / 1000, cityPts[i * 2 + 1]! / 1000], i * 2);
    seed[i] = hash(i, 5);
  }
  const pts = (n: number, attrs: Record<string, [Float32Array, number]>, vs: string, uniforms: Record<string, { value: unknown }>) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    for (const [k, [a, s]] of Object.entries(attrs)) g.setAttribute(k, new THREE.BufferAttribute(a, s));
    const m = new THREE.ShaderMaterial({ vertexShader: vs === FIELD ? round(vs, "vert") : vs, fragmentShader: vs === FIELD ? round(BEAD, "frag") : BEAD, uniforms: { uKey: { value: key }, uPx: { value: 1 }, ...uniforms } });
    add(new THREE.Points(g, m));
    return m.uniforms;
  };
  const field = pts(N, { aOrb: [orb, 4], aDust: [dust, 3], aCity: [city, 2], aSeed: [seed, 1] }, FIELD, { uBall: { value: 1 },
    uT: { value: 0 }, uWake: { value: 0 }, uOpen: { value: 0 }, uNearQ: { value: 0 }, uLit: { value: 0 }, uQ: { value: new THREE.Vector2(Q.x, Q.z) }, uNearS: { value: 0 }, uRelief: { value: 1 }, uS: { value: new THREE.Vector2(S.x, S.z) },
  });
  const fieldPoints = scene.children[scene.children.length - 1]!;
  const makeDistrict = (raw: Int16Array, c: THREE.Vector3) => {
    const n = raw.length / 2, at = new Float32Array(n * 2), ds = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      at.set([raw[i * 2]! / 1000, raw[i * 2 + 1]! / 1000], i * 2);
      ds[i] = hash(i, 12);
    }
    const u = pts(n, { aAt: [at, 2], aSeed: [ds, 1] }, DISTRICT, { uShow: { value: 0 }, uNear: { value: 0 }, uQ: { value: new THREE.Vector2(c.x, c.z) } });
    return { u, points: scene.children[scene.children.length - 1]! };
  };
  const district = makeDistrict(distPts, Q), districtS = makeDistrict(distPtsS, S);

  // --- dark glass core
  const coreMat = new THREE.ShaderMaterial({
    transparent: true, uniforms: { uFade: { value: 0 } },
    vertexShader: `varying vec3 vN, vV; void main(){ vec4 mv = modelViewMatrix*vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform float uFade; varying vec3 vN, vV; void main(){ float f = pow(1.-max(dot(vN,vV),0.),3.); gl_FragColor = vec4(mix(vec3(.0008,.002,.008), vec3(.02,.09,.36), f), uFade); }`,
  });
  const core = add(new THREE.Mesh(new THREE.SphereGeometry(R * 0.905, 96, 64), coreMat), -1);
  core.position.copy(ORB);

  // --- photographs: lit prints on a dark polished street, each with its reflection
  const photoGeo = new THREE.PlaneGeometry(1, 1);
  const photoMat = (map: THREE.Texture, aspect: number, mirror: boolean) =>
    new THREE.ShaderMaterial({
      transparent: true, side: THREE.DoubleSide, depthWrite: !mirror,
      uniforms: { uMap: { value: map }, uAspect: { value: aspect }, uK: { value: 0 }, uFog: { value: 1 }, uSolid: { value: 0 } },
      vertexShader: `varying vec2 vUv; varying float vZ; void main(){ vUv = uv; vec4 mv = modelViewMatrix*vec4(position,1.); vZ = -mv.z; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `uniform sampler2D uMap; uniform float uAspect, uK, uFog, uSolid; varying vec2 vUv; varying float vZ;
void main(){ vec2 hs = vec2(uAspect,1.)*.5, p = (vUv-.5)*vec2(uAspect,1.); vec2 q = abs(p)-hs+.035; float d = length(max(q,0.))+min(max(q.x,q.y),0.)-.035;
 float w = fwidth(d); float a = 1.-smoothstep(-w, w*.2, d); if (a < .01) discard;
 vec3 c = texture2D(uMap, ${mirror ? "vec2(vUv.x, vUv.y)" : "vUv"}).rgb;
 float fog = mix(1., smoothstep(2.5, .55, vZ), uFog);
 float k = uK * a * mix(fog, 1., uSolid)${mirror ? " * .42 * pow(1.-vUv.y, 2.)" : ""} * smoothstep(.05, .16, vZ);
 vec3 edge = vec3(.35,.55,1.) * smoothstep(-.010, -.002, d) * .5;
 gl_FragColor = vec4(c${mirror ? "" : " + edge"}, k); }`,
    });
  const doorAt = new Map(doors.map(([id, x, z]) => [id, new THREE.Vector3(x, 0, z)]));
  const photos = avenue.map(([, id], i) => {
    const map = shots[i]!;
    const img = map.image as HTMLImageElement;
    const aspect = img.width / img.height;
    const area = 0.036;
    const size = new THREE.Vector2(Math.sqrt(area * aspect), Math.sqrt(area / aspect));
    const mk = (mirror: boolean) => add(new THREE.Mesh(photoGeo, photoMat(map, aspect, mirror)), mirror ? 1 : 2);
    const side = i % 2 ? 1 : -1;
    const stand = Q.clone().addScaledVector(STREET, spotS(i)).addScaledVector(ACROSS, side * (HALF + size.x * 0.18));
    const door = doorAt.get(id);
    if (!door) throw new Error(`no door for ${id}`);
    return { print: mk(false), glass: mk(true), size, side, stand, door, s: spotS(i) };
  });

  // --- doors: 309 lit pins, and one bead per kilometre from KAFD
  const lit = (emit: number) =>
    new THREE.ShaderMaterial({
      uniforms: { uKey: { value: key } },
      vertexShader: `varying vec3 vN; varying float vY; void main(){ vN = normalize(mat3(instanceMatrix)*normal); vY = position.y; gl_Position = projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.); }`,
      fragmentShader: `uniform vec3 uKey; varying vec3 vN; void main(){ float k = max(dot(normalize(vN),uKey),0.); gl_FragColor = vec4(mix(vec3(.05,.20,.85), vec3(.72,.87,1.), k * k) * (${emit.toFixed(2)} + k * .9), 1.); }`,
    });
  const heads = add(new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 14), lit(0.55), doors.length));
  const stems = add(new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0), lit(0.12), doors.length));
  // Doors light outward from the middle of the market.
  const rank = new Float32Array(doors.length);
  for (const [from, to, c] of [[0, NQ, Q], [NQ, doors.length, S]] as const) {
    const order = doors.slice(from, to).map(([, x, z], i) => ({ i: i + from, d: Math.hypot(x - c.x, z - c.z) })).sort((a, b) => a.d - b.d);
    order.forEach((o, n) => (rank[o.i] = n / (to - from)));
  }
  const KM = 19;
  const track = add(new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 14), lit(0.6), KM + 1));
  const KMS = 24;
  const trackS = add(new THREE.InstancedMesh(new THREE.SphereGeometry(1, 20, 14), lit(0.6), KMS + 1));

  const stage = await createStage(scene, tex, shows, key, BEAD, ad, narrow);

  // --- shutter: N samples averaged in linear light
  const opts = { type: THREE.HalfFloatType, colorSpace: THREE.LinearSRGBColorSpace, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter };
  const one = new THREE.WebGLRenderTarget(w, h, { ...opts, samples: 4 });
  const sum = new THREE.WebGLRenderTarget(w, h, { ...opts, depthBuffer: false });
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quadGeo = new THREE.PlaneGeometry(2, 2);
  const addMat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: one.texture }, uW: { value: 1 } }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, depthWrite: false, transparent: true,
    vertexShader: QUAD, fragmentShader: `uniform sampler2D uMap; uniform float uW; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(uMap, vUv).rgb * uW, uW); }`,
  });
  const outMat = new THREE.ShaderMaterial({
    uniforms: { uMap: { value: sum.texture }, uFrame: { value: 0 }, uOut: { value: 1 } }, depthTest: false, depthWrite: false,
    vertexShader: QUAD,
    fragmentShader: `uniform sampler2D uMap; uniform float uFrame, uOut; varying vec2 vUv;
float n(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + uFrame*.61803) * 43758.5453); }
void main(){ vec3 c = texture2D(uMap, vUv).rgb; vec2 q = vUv-.5; c *= 1. - dot(q,q)*.42; c *= uOut;
 c = mix(c*12.92, 1.055*pow(max(c, vec3(0.)), vec3(1./2.4))-.055, step(.0031308, c));
 gl_FragColor = vec4(c + (n(gl_FragCoord.xy)-.5)*(2.2/255.), 1.); }`,
  });
  const addScene = new THREE.Scene().add(new THREE.Mesh(quadGeo, addMat));
  const outScene = new THREE.Scene().add(new THREE.Mesh(quadGeo, outMat));

  const M = new THREE.Matrix4(), QT = new THREE.Quaternion(), P = new THREE.Vector3(), SC = new THREE.Vector3(), E = new THREE.Vector3(), L = new THREE.Vector3(), T1 = new THREE.Vector3(), T2 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
  const look = new THREE.Object3D();

  const streetS = (t: number) => -1.12 + 1.92 * lin(t, 8.35, 12.75) - 0.12 * Math.cos(lin(t, 8.35, 12.75) * Math.PI);
  /** Camera: keyed views blended with overlapping eases so it never stops between scenes. */
  function pose(clock: number) {
    const t = ad ? adWorld(clock) : clock;
    if (ad && t === AD_STAGE) return void stage.poseAd(clock, E, L);
    const orbEye = T1.set(-9.5 + t * 0.55, 18.5 - t * 0.35, 46 - t * 1.75).clone();
    const orbAt = new THREE.Vector3(narrow ? -9.5 + t * 0.55 : -10.6, narrow ? 18.2 : 14.4, 0);
    const high = new THREE.Vector3(-2, 50, 41), highAt = new THREE.Vector3(-1, 0, 1.5);
    const s = streetS(t);
    const st = Q.clone().addScaledVector(STREET, s).setY(0.115);
    const stAt = Q.clone().addScaledVector(STREET, s + 0.7).setY(0.118);
    const wide = new THREE.Vector3(-1.4, 21, 14.5), wideAt = new THREE.Vector3(-1.2, 0, -6.1);
    const mid = Q.clone().add(new THREE.Vector3(-0.3, 1.9, 2.45)), midAt = Q.clone().add(new THREE.Vector3(-0.05, 0, 0.1));
    const close = Q.clone().add(new THREE.Vector3(-0.55 + (t - 16) * 0.055, 2.0 - (t - 16) * 0.03, 2.3)), closeAt = Q.clone().add(new THREE.Vector3(-0.42, 0, 0.0));
    const a = span(t, 4.7, 7.2), b = span(t, 6.8, 8.85), c = span(t, 12.2, 13.75), w2 = span(t, 13.85, 15.15), d = span(t, 15.7, 17.75);
    E.copy(orbEye).lerp(high, a);
    L.copy(orbAt).lerp(highAt, a);
    // The dive: ground first, height last, so it lands on the street like an aircraft.
    const mix3 = (from: THREE.Vector3, to: THREE.Vector3, k: number, ky: number) => {
      from.x += (to.x - from.x) * k;
      from.z += (to.z - from.z) * k;
      from.y = from.y * Math.pow(Math.max(to.y, 1e-3) / Math.max(from.y, 1e-3), ky);
    };
    if (b > 0) {
      mix3(E, st, b, span(t, 6.95, 8.95));
      L.lerp(stAt, Math.min(1, b * 1.04));
    }
    if (c > 0) {
      mix3(E, mid, c, span(t, 12.1, 13.7));
      L.lerp(midAt, span(t, 12.1, 13.3));
    }
    E.lerp(wide, w2);
    L.lerp(wideAt, w2);
    E.lerp(close, d);
    L.lerp(closeAt, d);
    if (t < 18.6) return;
    // Up over the city, south past KAFD, down onto Al Shifa.
    const over = new THREE.Vector3(-3.4 + (t - 21) * 0.15, 36, 41), overAt = new THREE.Vector3(-4.6, 0, 9.4);
    const g = span(t, 18.8, 21.5), f = span(t, 22.7, 24.7);
    E.lerp(over, g);
    L.lerp(overAt, span(t, 18.8, 21.2));
    const low = S.clone().add(new THREE.Vector3(-0.5 + (t - 24) * 0.05, 1.75, 2.1)), lowAt = S.clone().add(new THREE.Vector3(-0.28, 0, 0.02));
    mix3(E, low, f, span(t, 22.5, 24.6));
    L.lerp(lowAt, span(t, 22.6, 24.5));
    if (t < 25) return;
    stage.pose(t, E, L);
    if (t < CUE.back[0]) return;
    // The close: Riyadh again, then the orb, then its rim as a horizon under the name.
    const v = t - 121;
    // Straight up off the lot: the same ground, seen as a city.
    mix3(E, T1.set(-2 + v * 0.35, 50 - v * 0.7, 43 - v * 0.6), span(t, 120.0, 122.0), span(t, 119.9, 121.9));
    L.lerp(T1.set(-1, 0, 2.5), span(t, 120.0, 121.9));
    const h = span(t, 123.3, 126.0), j = span(t, 125.2, 128.0);
    E.lerp(T1.set(-1.5, 17.5, 47), h);
    L.lerp(T1.set(0, 15.2, 0), h);
    E.lerp(T1.set(0, 24.6 + (t - 128) * 0.03, 25 - (t - 128) * 0.12), j);
    L.lerp(T1.set(0, 27.6, 0), j);
  }

  function sample(clock: number) {
    const t = ad ? adWorld(clock) : clock;
    pose(clock);
    camera.position.copy(E);
    camera.near = Math.max(0.02, Math.min(1, E.y * 0.12));
    camera.updateProjectionMatrix();
    camera.lookAt(L);
    camera.updateMatrixWorld();
    const px = h / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const wake = lin(t, ...CUE.wake), open = t < 60 ? lin(t, ...CUE.open) : 1 - lin(t, ...CUE.gather);
    const onMap = 1 - span(t, ...CUE.stage) + span(t, ...CUE.back);
    const world = onMap > 0.001;
    const inDistrict = lin(t, ...CUE.district) * 1;
    field.uBall.value = ad || t > 60 ? 1 : 0;
    field.uT.value = t; field.uRelief.value = t < 60 ? 1 : 0.5; field.uWake.value = wake; field.uOpen.value = open; field.uPx.value = px;
    const dist = E.distanceTo(Q);
    const near = 1 - span(dist, 13, 23);
    field.uNearQ.value = 1 - span(dist, 6, 13);
    const distS = E.distanceTo(S), nearS = 1 - span(distS, 13, 23);
    field.uNearS.value = t < 60 ? 1 - span(distS, 6, 13) : 0;
    district.u.uNear!.value = near;
    districtS.u.uNear!.value = nearS;
    fieldPoints.visible = world && !(t > 25.8 && t < 60);
    district.points.visible = near > 0.001 && t < 60;
    districtS.points.visible = nearS > 0.001 && t > 22 && t < 36;
    field.uLit.value = span(t, 6.2, 7.6) * (t < 60 ? 0.5 : 0.62) * onMap - (t < 60 ? 0 : (1 - onMap) * 0.48);
    district.u.uShow!.value = inDistrict; district.u.uPx!.value = px;
    districtS.u.uShow!.value = lin(t, 23.0, 24.6) * (1 - lin(t, 35.0, 36.2)); districtS.u.uPx!.value = px;
    const coreK = span(t, 1.5, 3.1) * (1 - span(t, 4.95, 5.7)) + span(t, 125.2, 126.4);
    core.visible = coreK > 0.001;
    coreMat.uniforms.uFade.value = coreK;
    (cityGround.material as THREE.ShaderMaterial).uniforms.uK.value = span(t, 5.6, 7.4) * 0.85 * onMap * (t < 60 ? 1 : 1 - span(t, 123.9, 125.6)) * (0.12 + 0.88 * span(E.y, 0.15, 1.3));
    (distGround.material as THREE.ShaderMaterial).uniforms.uK.value = t < 60 ? near * (0.10 + 0.9 * span(E.y, 0.15, 1.3)) : 0;
    (distGroundS.material as THREE.ShaderMaterial).uniforms.uK.value = t < 60 ? nearS * onMap * (0.18 + 0.82 * span(E.y, 0.45, 1.3)) : 0;

    const cs = streetS(t);
    photos.forEach((p, i) => {
      const home = span(t, CUE.home[0] + (photos.length - 1 - i) * 0.028, CUE.home[1] + (photos.length - 1 - i) * 0.028);
      const near = Math.abs(p.s - cs);
      const rise = span(t, 7.85 + i * 0.05, 8.6 + i * 0.05);
      const night = i >= 8;
      // Prints ahead open toward the camera, then turn flat to the street as it passes.
      const facing = 1.25 - 0.55 * clamp01(1 - near / 0.4);
      T1.copy(p.stand).setY(p.size.y * 0.5 * rise + 0.012);
      T2.copy(p.door).setY(0.10);
      P.copy(T1).lerp(T2, home);
      P.y += Math.sin(home * Math.PI) * 0.16;
      look.position.copy(P);
      look.up.copy(UP);
      T2.copy(p.stand).addScaledVector(STREET, -facing).addScaledVector(ACROSS, -p.side * (1 - facing * 0.35)).setY(P.y);
      look.lookAt(T2);
      const q0 = QT.copy(look.quaternion);
      if (home > 0) {
        look.lookAt(E);
        q0.slerp(look.quaternion, clamp01(home * 2.2));
      }
      const scale = (1 + 0.75 * Math.sin(home * Math.PI)) * (1 - 0.8 * home * home * home);
      p.print.position.copy(P);
      p.print.quaternion.copy(q0);
      p.print.scale.set(p.size.x * scale, p.size.y * scale, 1);
      const um = (p.print.material as THREE.ShaderMaterial).uniforms;
      // After dark: night prints are held back until the day has gone by.
      const show = rise * (night ? 0.25 + 0.75 * span(t, ...CUE.dusk) : 1) * (1 - span(t, 14.0, 14.5));
      um.uK.value = show; um.uSolid.value = home;
      p.print.visible = show > 0.002;
      p.glass.visible = show > 0.002 && home < 0.4;
      p.glass.position.copy(P).setY(-P.y + 0.004);
      p.glass.quaternion.copy(q0);
      p.glass.scale.set(p.size.x, -p.size.y, 1);
      const ug = (p.glass.material as THREE.ShaderMaterial).uniforms;
      ug.uK.value = show * (1 - clamp01(home * 2.6));
    });

    const photographed = new Set(avenue.map(([, id]) => id));
    doors.forEach(([id, x, z], i) => {
      const south = i >= NQ, early = !south && photographed.has(id), win = south ? CUE.doorsS : CUE.doors;
      const t0 = early ? 13.55 : win[0] + rank[i]! * (win[1] - win[0]);
      const close = t > 60;
      const k = close ? span(t, 121.2 + rank[i]! * 0.8, 121.9 + rank[i]! * 0.8) * (1 - span(t, 123.5, 124.4)) : span(t, t0, t0 + 0.42) * (south ? 1 - span(t, 24.9, 25.6) : 1 - span(t, 25, 26));
      const settle = 1 + Math.sin(clamp01((t - t0 - 0.2) / 0.5) * Math.PI) * 0.12 * (k > 0 ? 1 : 0);
      const hgt = (0.085 + 0.05 * hash(i, 21)) * k * settle;
      const far = Math.max(1, Math.min(4.5, E.distanceTo(Q) / 5.2));
      const r = k * 0.0135 * (close ? 5.5 : early && t < 19 ? 1 + (far - 1) * 0.8 : 1 + (Math.min(far, 5) - 1) * 0.8 * span(t, 18.8, 20.5) * (south ? 0 : 1));
      M.compose(P.set(x, hgt, z), QT.identity(), SC.setScalar(Math.max(r, 1e-5)));
      heads.setMatrixAt(i, M);
      M.compose(P.set(x, 0, z), QT, SC.set(0.0028 * k + 1e-6, Math.max(hgt, 1e-5), 0.0028 * k + 1e-6));
      stems.setMatrixAt(i, M);
    });
    heads.instanceMatrix.needsUpdate = stems.instanceMatrix.needsUpdate = true;
    for (let i = 0; i <= KM; i++) {
      const t0 = CUE.line[0] + (i / KM) * (CUE.line[1] - CUE.line[0] - 0.25);
      const k = span(t, t0, t0 + 0.28) * (1 - span(t, 16.6, 17.3));
      P.copy(KAFD).lerp(Q, i / (Q.distanceTo(KAFD)));
      P.y = 0.12 + (1 - k) * 0.8;
      M.compose(P, QT.identity(), SC.setScalar(Math.max(1e-5, k * (i === 0 ? 0.24 : 0.125))));
      track.setMatrixAt(i, M);
    }
    track.instanceMatrix.needsUpdate = true;
    for (let i = 0; i <= KMS; i++) {
      const t0 = CUE.lineS[0] + (i / KMS) * (CUE.lineS[1] - CUE.lineS[0] - 0.25);
      const k = span(t, t0, t0 + 0.28) * (1 - span(t, 23.5, 24.0));
      P.copy(KAFD).lerp(S, i / S.distanceTo(KAFD));
      P.y = 0.12 + (1 - k) * 0.8;
      M.compose(P, QT.identity(), SC.setScalar(Math.max(1e-5, k * (i === 0 ? 0.3 : 0.16))));
      trackS.setMatrixAt(i, M);
    }
    trackS.instanceMatrix.needsUpdate = true;
    heads.visible = stems.visible = t < 36 || t > 121;
    track.visible = t < 18;
    trackS.visible = t > 21 && t < 24.2;
    core.position.y = ORB.y;
    // Satellite imagery is licensed for the film's credit line, not for paid media: the ad draws the city from open data alone.
    if (ad) cityGround.visible = distGround.visible = distGroundS.visible = false;
    if (ad) stage.updateAd(clock, px, t === AD_STAGE);
    else stage.update(t, px);
    renderer.setRenderTarget(one);
    renderer.clear();
    renderer.render(scene, camera);
  }

  return {
    draw(frame: number, fps: number, shutter: boolean) {
      const now = frame / fps;
      // Photographs stay legible under a 72-degree shutter; elsewhere 180. Fast moves take more samples so edges smear, not strobe.
      const photo = ad ? span(now, 7.3, 8.1) : span(now, 8.0, 8.8) * (1 - span(now, 13.3, 14.0)) + span(now, 25.2, 26.2) * (1 - span(now, 35.4, 36.4));
      const open = 0.5 - 0.3 * photo;
      const samples = !shutter ? 1 : ad ? (now < 3.4 ? 4 : 8) : now < 4.7 ? 4 : now < 6.8 ? 6 : moving(now) ? 9 : 4;
      renderer.setRenderTarget(sum);
      renderer.setClearColor(0x000000, 0);
      renderer.clear();
      addMat.uniforms.uW.value = 1 / samples;
      for (let i = 0; i < samples; i++) {
        // Shutter centred on the frame.
        sample(Math.max(0, (frame + (samples > 1 ? ((i + 0.5) / samples - 0.5) * open : 0)) / fps));
        renderer.setRenderTarget(sum);
        renderer.render(addScene, quadCam);
      }
      const t = frame / fps;
      outMat.uniforms.uFrame.value = frame;
      outMat.uniforms.uOut.value = ad ? 1 : 1 - span(t, ...CUE.out);
      renderer.setRenderTarget(null);
      renderer.render(outScene, quadCam);
    },
    /** Where a ground point lands on screen, for type pinned to the map. */
    project(t: number, p: THREE.Vector3) {
      pose(t);
      camera.position.copy(E);
      camera.lookAt(L);
      camera.updateMatrixWorld();
      const v = p.clone().project(camera);
      return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h };
    },
  };
}
