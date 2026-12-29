import * as THREE from "three";

const DEPTH = 64;

function hash(i: number, salt: number) {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

const VERT = /* glsl */ `
varying vec2 vUv; varying float vZ;
void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.); vZ = -mv.z; gl_Position = projectionMatrix * mv; }`;
const FRAG = /* glsl */ `
uniform sampler2D uMap; uniform float uAspect, uReady; uniform vec3 uBg;
varying vec2 vUv; varying float vZ;
void main() {
  vec2 half_ = vec2(uAspect, 1.) * .5; vec2 p = (vUv - .5) * vec2(uAspect, 1.);
  vec2 q = abs(p) - half_ + .06; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.) - .06;
  float a = 1. - smoothstep(-fwidth(d), fwidth(d), d);
  vec4 c = texture2D(uMap, vUv);
  // Photographs come out of the paper colour and are full strength up close.
  float fog = smoothstep(46., 13., vZ) * uReady;
  a *= smoothstep(1.2, 4.5, vZ) * smoothstep(0., .25, fog);
  gl_FragColor = vec4(mix(uBg, c.rgb, fog), a);
  #include <colorspace_fragment>
}`;

export type Tunnel = { resize: (w: number, h: number) => void; draw: (travel: number, px: number, py: number) => void; dispose: () => void };

/** Field photographs flown past the camera, hollow in the middle so copy stays readable. */
export function createTunnel(canvas: HTMLCanvasElement, urls: string[], bg: string): Tunnel {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 100);
  const loader = new THREE.TextureLoader();
  const plane = new THREE.PlaneGeometry(1, 1);
  const color = new THREE.Color(bg);
  const items = urls.map((url, i) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: { uMap: { value: null }, uAspect: { value: 1.5 }, uReady: { value: 0 }, uBg: { value: color } },
    });
    const mesh = new THREE.Mesh(plane, mat);
    const angle = i * 2.39996 + hash(i, 1) * 0.5;
    const radius = 4.1 + Math.sqrt(hash(i, 2)) * 3.6;
    mesh.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius * 0.78, 0);
    mesh.scale.set(4.4, 2.9, 1);
    const tex = loader.load(url, (t) => {
      const img = t.image as HTMLImageElement;
      const aspect = img.naturalWidth / img.naturalHeight;
      const area = 11.5;
      mesh.scale.set(Math.sqrt(area * aspect), Math.sqrt(area / aspect), 1);
      mat.uniforms.uAspect.value = aspect;
      mat.uniforms.uReady.value = 1;
    });
    tex.colorSpace = THREE.SRGBColorSpace;
    mat.uniforms.uMap.value = tex;
    scene.add(mesh);
    return { mesh, mat, tex, z: (i / urls.length) * DEPTH };
  });
  return {
    resize(w, h) {
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.setSize(Math.max(1, w), Math.max(1, h), false);
      camera.aspect = w / Math.max(1, h);
      camera.fov = camera.aspect < 1 ? 80 : 58;
      camera.updateProjectionMatrix();
    },
    draw(travel, px, py) {
      for (const it of items) {
        const depth = (((it.z - travel) % DEPTH) + DEPTH) % DEPTH;
        it.mesh.position.z = -depth;
        it.mesh.renderOrder = -depth;
      }
      camera.position.set(px * 0.7, -py * 0.5, 0);
      camera.rotation.set(-py * 0.03, -px * 0.04, 0);
      renderer.render(scene, camera);
    },
    dispose() {
      for (const it of items) {
        it.mat.dispose();
        it.tex.dispose();
      }
      plane.dispose();
      renderer.dispose();
    },
  };
}
