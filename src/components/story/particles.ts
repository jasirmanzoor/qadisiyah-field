import * as THREE from "three";

/** Cars counted on the floor, 21 October census: one particle each. */
export const CARS_Q = 20831;
export const CARS_S = 11038;
export const CARS = CARS_Q + CARS_S;

const ORB_Y = 15;
const ORB_R = 9.5;

const VERT = /* glsl */ `
uniform float uTime, uCity, uSort, uPx, uSize, uIdle;
attribute vec4 aOrb;   // unit direction, radius factor (>1.2 = orbiting ring)
attribute vec2 aCity;  // km east, km south
attribute vec3 aSort;
attribute float aSeed;
varying float vTone, vLift, vFar, vShade;

vec3 turn(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x); }
float wave(vec3 p, float t) {
  return sin(p.x * 3.1 + t) * sin(p.y * 2.7 - t * .8) + .5 * sin(p.z * 6.3 + p.x * 4.0 + t * 1.3) * sin(p.y * 5.1 + t * .6);
}
float stagger(float u, float d) { float k = clamp(u * 1.55 - d * .55, 0., 1.); return k * k * (3. - 2. * k); }

void main() {
  float t = uTime * uIdle;
  // Orb: a breathing shell, fed by a flat ring that turns faster near the centre.
  float ring = step(1.2, aOrb.w);
  vec3 dir = turn(aOrb.xyz, t * mix(.10, .55 / pow(aOrb.w, 1.5), ring));
  float bump = wave(dir * 1.25, t * .55);
  vec3 orb = dir * ${ORB_R.toFixed(1)} * mix(aOrb.w * (1. + bump * .055), aOrb.w, ring);
  float ct = cos(.42), st = sin(.42);
  orb = vec3(ct * orb.x - st * orb.y, st * orb.x + ct * orb.y, orb.z);
  orb.y += ${ORB_Y.toFixed(1)};

  float d = clamp(length(aCity) / 36. * .7 + aSeed * .3, 0., 1.);
  float a = stagger(uCity, d);
  vec3 city = vec3(aCity.x, aSeed * aSeed * .5, aCity.y);
  vec3 p = mix(orb, city, a);
  float mid = a * (1. - a) * 4.;
  p = mix(p, turn(p, 1.1 * (1. - a)), mid);
  p.y += mid * (2.5 + aSeed * 5.);

  float b = stagger(uSort, aSeed);
  float arc = b * (1. - b) * 4.;
  p = mix(p, aSort, b);
  p.y += arc * (3. + aSeed * 7.);

  vec4 mv = modelViewMatrix * vec4(p, 1.);
  gl_Position = projectionMatrix * mv;
  float size = uSize * mix(mix(1., .72, ring), mix(.62, .8, b), max(a, b)) * (.75 + .5 * aSeed);
  gl_PointSize = clamp(size * uPx / -mv.z, 1.0, 26.);
  vTone = mix(mix(.55 + bump * .35, .3 + .5 * aSeed, ring), .38 + aSeed * .45, max(a, b));
  // One studio light for the whole orb, so it reads as a body and not a texture.
  vec3 body = normalize(vec3(ct * dir.x - st * dir.y, st * dir.x + ct * dir.y, dir.z));
  float lit = .10 + 1.25 * pow(max(dot(body, normalize(vec3(-.55, .72, .42))), 0.), 1.25) + .34 * pow(max(dot(body, normalize(vec3(.95, -.35, -.05))), 0.), 2.5);
  vShade = mix(mix(lit * (1. + bump * .3), .62, ring), 1., max(a, b));
  vLift = max(mid, arc);
  vFar = smoothstep(95., 22., -mv.z);
}`;

const FRAG = /* glsl */ `
precision highp float;
varying float vTone, vLift, vFar, vShade;
void main() {
  // Each particle is lit as a small bead rather than drawn as a glow.
  vec2 q = gl_PointCoord * 2. - 1.;
  float r2 = dot(q, q);
  if (r2 > 1.) discard;
  vec3 n = vec3(q.x, -q.y, sqrt(1. - r2));
  float key = max(dot(n, normalize(vec3(-.45, .75, .55))), 0.);
  float spec = pow(max(dot(n, normalize(vec3(-.3, .55, .85))), 0.), 28.);
  vec3 deep = vec3(.012, .05, .19), mid = vec3(.09, .33, .98), pale = vec3(.70, .85, 1.);
  float tone = clamp(vTone + vLift * .25, 0., 1.);
  vec3 base = mix(mix(deep, mid, smoothstep(0., .6, tone)), pale, smoothstep(.62, 1.05, tone));
  vec3 c = base * (.22 + key * 1.05) + spec * .5 * pale;
  gl_FragColor = vec4(c * vShade * mix(.25, 1., vFar), 1.);
  #include <colorspace_fragment>
}`;

function hash(i: number, salt: number) {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

export type View = { eye: [number, number, number]; at: [number, number, number] };

export type ParticleField = {
  resize: (w: number, h: number) => void;
  draw: (state: { time: number; city: number; sort: number; view: View; idle: number }) => void;
  /** Projects a point on the ground (km from the origin) to view pixels. */
  project: (x: number, y: number, z: number) => { x: number; y: number; front: boolean };
  dispose: () => void;
};

/** Centres of the two sorted discs; equal density, so area is the car count. */
export const DISC_Q = { x: -9, r: Math.sqrt(CARS_Q) * 0.083 };
export const DISC_S = { x: 14.5, r: Math.sqrt(CARS_S) * 0.083 };

export async function createParticles(canvas: HTMLCanvasElement): Promise<ParticleField> {
  const res = await fetch("/story/city.bin");
  if (!res.ok) throw new Error(`city points: HTTP ${res.status}`);
  const raw = new Int16Array(await res.arrayBuffer());
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, powerPreference: "high-performance" });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.5, 260);

  const orb = new Float32Array(CARS * 4);
  const city = new Float32Array(CARS * 2);
  const sort = new Float32Array(CARS * 3);
  const seed = new Float32Array(CARS);
  const golden = Math.PI * (3 - Math.sqrt(5));
  const shell = Math.floor(CARS * 0.8);
  for (let i = 0; i < CARS; i++) {
    if (i < shell) {
      const y = 1 - (2 * (i + 0.5)) / shell;
      const r = Math.sqrt(1 - y * y);
      orb.set([Math.cos(i * golden) * r, y, Math.sin(i * golden) * r, 1], i * 4);
    } else {
      const a = hash(i, 1) * Math.PI * 2;
      const rad = 1.34 + Math.pow(hash(i, 2), 1.7) * 0.95;
      orb.set([Math.cos(a), (hash(i, 3) - 0.5) * 0.035, Math.sin(a), rad], i * 4);
    }
    city[i * 2] = (raw[i * 2] ?? 0) / 1000;
    city[i * 2 + 1] = (raw[i * 2 + 1] ?? 0) / 1000;
    seed[i] = hash(i, 5);
  }
  // Which car goes to which disc is spread through the index so both fill evenly.
  let q = 0;
  let s = 0;
  for (let i = 0; i < CARS; i++) {
    const toQ = q * CARS <= i * CARS_Q && q < CARS_Q;
    const n = toQ ? q++ : s++;
    const disc = toQ ? DISC_Q : DISC_S;
    const r = Math.sqrt(n + 0.5) * 0.083;
    sort.set([disc.x + Math.cos(n * golden) * r, 0.1, Math.sin(n * golden) * r], i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(CARS * 3), 3));
  geo.setAttribute("aOrb", new THREE.BufferAttribute(orb, 4));
  geo.setAttribute("aCity", new THREE.BufferAttribute(city, 2));
  geo.setAttribute("aSort", new THREE.BufferAttribute(sort, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: { uTime: { value: 0 }, uCity: { value: 0 }, uSort: { value: 0 }, uPx: { value: 1 }, uSize: { value: 0.2 }, uIdle: { value: 1 } },
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  // A dark glass core hides the far side of the shell and catches a cold rim.
  const coreMat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: { uFade: { value: 1 } },
    vertexShader: `varying vec3 vN, vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vN, vV; uniform float uFade; void main(){ float f = pow(1.-max(dot(vN,vV),0.),2.6); vec3 c = mix(vec3(.004,.012,.04), vec3(.05,.24,.85), f); c += vec3(.02,.08,.26)*pow(max(dot(vN, normalize(vec3(-.5,.7,.4))),0.),3.); gl_FragColor = vec4(c, uFade); 
#include <colorspace_fragment>
}`,
  });
  const core = new THREE.Mesh(new THREE.SphereGeometry(ORB_R * 0.9, 64, 48), coreMat);
  core.position.y = ORB_Y;
  scene.add(core);

  let w = 1;
  let h = 1;
  const v = new THREE.Vector3();
  return {
    resize(nw, nh) {
      w = Math.max(1, nw);
      h = Math.max(1, nh);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      renderer.setPixelRatio(dpr);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      // Hold the horizontal field on narrow phones so the subject still fits.
      camera.fov = w / h < 1 ? Math.min(74, 2 * THREE.MathUtils.radToDeg(Math.atan(Math.tan(THREE.MathUtils.degToRad(19)) * Math.min(2.1, 1.05 / (w / h))))) : 38;
      camera.updateProjectionMatrix();
      mat.uniforms.uPx.value = (h * dpr) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    },
    draw({ time, city: c, sort: so, view, idle }) {
      mat.uniforms.uTime.value = time;
      mat.uniforms.uCity.value = c;
      mat.uniforms.uSort.value = so;
      mat.uniforms.uIdle.value = idle;
      const fade = Math.max(0, 1 - c * 3.2);
      core.visible = fade > 0 && so === 0;
      core.scale.setScalar(0.4 + fade * 0.6);
      coreMat.uniforms.uFade.value = fade;
      camera.position.set(...view.eye);
      camera.lookAt(...view.at);
      renderer.render(scene, camera);
    },
    project(x, y, z) {
      v.set(x, y, z).project(camera);
      return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, front: v.z < 1 };
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      core.geometry.dispose();
      coreMat.dispose();
      renderer.dispose();
    },
  };
}
