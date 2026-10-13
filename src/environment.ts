import * as THREE from 'three';
import { buildApproachPath, landingSurface, KICKER } from './timeline';
import type { SceneMode, KickerParams } from './timeline';
import { createNoise2D, fbm, ridged } from './noise';

/*
 * The world around the jump: a bluebird day in the mountains for skis, a sunny
 * field for the trampoline. One sun lights both, casts the skier's shadow and
 * glows in the sky. The sky is painted once per mode into a cube map, so a frame
 * only pays for the terrain, the trees and the skier.
 *
 * Everything heavy is built once and shared by every panel (geometry, materials,
 * sky cubes); a panel owns only its lights and the meshes that point at them.
 */

// the sun: high and off to the side of the usual working view, so the skier is
// modelled in light and shade and its shadow falls where the camera sees it
const SUN_AZ = 280 * Math.PI / 180;
const SUN_EL = 40 * Math.PI / 180;
export const SUN_DIR = new THREE.Vector3(
  Math.cos(SUN_EL) * Math.sin(SUN_AZ),
  Math.sin(SUN_EL),
  Math.cos(SUN_EL) * Math.cos(SUN_AZ),
).normalize();

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const noise = createNoise2D(7);
const noise2 = createNoise2D(31);
function seeded(seed: number) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }

/* ------------------------------------------------------------------ sky */

/*
 * A painted sky rather than a physical one: the working views look within twenty
 * degrees of the horizon, where real air is pale, and the day should read as
 * deep blue. Colours are linear; the sun is a hot disc inside a soft glow, so
 * the bloom catches it; the field's sky carries fair weather cumulus.
 */
interface SkyLook { zenith: number; mid: number; horizon: number; below: number; clouds: number }
const SKY: Record<SceneMode, SkyLook> = {
  skis: { zenith: 0x0a43b0, mid: 0x2a7fe6, horizon: 0xa4d0fa, below: 0xdfeefc, clouds: 0 },
  trampoline: { zenith: 0x1a5fcf, mid: 0x4598ee, horizon: 0xc8e6ff, below: 0xe7f3ff, clouds: 0.46 },
};

const skyVert = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const skyFrag = /* glsl */`
varying vec3 vDir;
uniform vec3 sunDir, zenith, mid, horizon, below;
uniform float clouds;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { v += a * vnoise(p); p = p * 2.03 + 1.7; a *= 0.5; } return v; }
void main() {
  vec3 d = normalize(vDir);
  float e = d.y;
  vec3 c = mix(horizon, mid, smoothstep(0.0, 0.13, e));
  c = mix(c, zenith, smoothstep(0.1, 0.7, e));
  if (e < 0.0) c = mix(horizon, below, smoothstep(0.0, -0.25, e));
  float s = max(dot(d, sunDir), 0.0);
  vec3 warm = vec3(1.0, 0.93, 0.8);
  c += warm * (pow(s, 900.0) * 60.0 + pow(s, 60.0) * 1.1 + pow(s, 8.0) * 0.22);
  if (clouds > 0.0 && e > 0.0) {
    vec2 uv = d.xz / (e + 0.12) * 1.6;
    float n = fbm(uv + vec2(4.0, 9.0));
    float m = smoothstep(1.0 - clouds, 1.0 - clouds + 0.2, n) * smoothstep(0.0, 0.12, e);
    // lit from the sun's side, a cool grey belly
    float lit = 0.6 + 0.4 * dot(normalize(vec3(d.x, 0.2, d.z)), normalize(vec3(sunDir.x, 0.2, sunDir.z)));
    vec3 cc = mix(vec3(0.62, 0.68, 0.8), vec3(1.35, 1.32, 1.26), smoothstep(0.45, 0.85, n) * lit);
    c = mix(c, cc, m * 0.95);
  }
  gl_FragColor = vec4(c, 1.0);
}`;

const skyCubes: Partial<Record<SceneMode, THREE.CubeTexture>> = {};
function renderSkyCube(renderer: THREE.WebGLRenderer, mode: SceneMode): THREE.CubeTexture {
  const look = SKY[mode];
  const lin = (hex: number) => new THREE.Color(hex);
  const mat = new THREE.ShaderMaterial({
    vertexShader: skyVert,
    fragmentShader: skyFrag,
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      sunDir: { value: SUN_DIR.clone() },
      zenith: { value: lin(look.zenith) }, mid: { value: lin(look.mid) },
      horizon: { value: lin(look.horizon) }, below: { value: lin(look.below) },
      clouds: { value: look.clouds },
    },
  });
  const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  box.scale.setScalar(1000);
  const scene = new THREE.Scene();
  scene.add(box);
  const rt = new THREE.WebGLCubeRenderTarget(768, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cam = new THREE.CubeCamera(1, 4000, rt);
  const prev = renderer.getRenderTarget();
  cam.update(renderer, scene);
  renderer.setRenderTarget(prev);
  box.geometry.dispose();
  mat.dispose();
  return rt.texture as unknown as THREE.CubeTexture;
}

/*
 * The sky drawn last of the solid things, at the far plane: only the pixels nothing else covered
 * pay for it (a background is painted under the whole frame first, and then mostly painted over).
 */
function skyDome(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: { cube: { value: null } },
    vertexShader: /* glsl */`
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */`
      uniform samplerCube cube;
      varying vec3 vDir;
      void main() { gl_FragColor = vec4(textureCube(cube, vDir).rgb, 1.0); }`,
    side: THREE.BackSide, depthWrite: false, depthTest: true, depthFunc: THREE.LessEqualDepth, fog: false,
  });
  const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat);
  m.frustumCulled = false;
  m.renderOrder = 1e6;
  m.visible = false;
  return m;
}

/* ------------------------------------------------------------------ meshes */

/** sample positions on [-extent, extent]: `fine` apart inside [lo, hi], then growing */
function axisSamples(lo: number, hi: number, fine: number, extent: number, grow: number, maxStep: number, extra: number[] = []): number[] {
  const out = new Set<number>();
  for (let v = lo; v <= hi + 1e-9; v += fine) out.add(+v.toFixed(4));
  let step = fine, v = hi;
  while (v < extent) { step = Math.min(maxStep, step * grow); v += step; out.add(+Math.min(v, extent).toFixed(3)); }
  step = fine; v = lo;
  while (v > -extent) { step = Math.min(maxStep, step * grow); v -= step; out.add(+Math.max(v, -extent).toFixed(3)); }
  for (const e of extra) out.add(e);
  return [...out].sort((a, b) => a - b);
}

function gridMesh(xs: number[], zs: number[], H: (x: number, z: number) => number): THREE.BufferGeometry {
  const nx = xs.length, nz = zs.length;
  const pos = new Float32Array(nx * nz * 3);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) pos.set([xs[i], H(xs[i], zs[j]), zs[j]], (j * nx + i) * 3);
  const idx: number[] = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** rings out from the origin: no long thin triangles anywhere, fine near, coarse far */
function polarMesh(rMax: number, first: number, grow: number, maxStep: number, segs: number, H: (x: number, z: number) => number): THREE.BufferGeometry {
  const rs = [0];
  let r = 0, step = first;
  while (r < rMax) { r += step; rs.push(Math.min(r, rMax)); step = Math.min(maxStep, step * grow); }
  const pos: number[] = [];
  pos.push(0, H(0, 0), 0);
  for (let i = 1; i < rs.length; i++) for (let k = 0; k < segs; k++) {
    const a = (k / segs) * Math.PI * 2, x = Math.cos(a) * rs[i], z = Math.sin(a) * rs[i];
    pos.push(x, H(x, z), z);
  }
  const idx: number[] = [];
  for (let k = 0; k < segs; k++) idx.push(0, 1 + ((k + 1) % segs), 1 + k);
  for (let i = 1; i < rs.length - 1; i++) {
    const a0 = 1 + (i - 1) * segs, b0 = 1 + i * segs;
    for (let k = 0; k < segs; k++) {
      const k1 = (k + 1) % segs;
      idx.push(a0 + k, a0 + k1, b0 + k, b0 + k, a0 + k1, b0 + k1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Cut one polar land mesh into pieces the camera can skip: a core round the jump, then wedges by
 * bearing (each lens sees two or three of sixteen). Every piece copies its vertices with the
 * normals and colours the whole mesh computed, so neighbouring pieces meet without a seam.
 * Faces nearer than rCore go to the core; the rest to wedges, split again at rCut (near / far).
 */
function sectors(g: THREE.BufferGeometry, n: number, rCore: number, rCut = Infinity, hidden?: (x: number, z: number) => boolean): { core: THREE.BufferGeometry; near: THREE.BufferGeometry[]; far: THREE.BufferGeometry[] } {
  const pos = g.attributes.position as THREE.BufferAttribute;
  const all = g.index!.array;
  const names = Object.keys(g.attributes);
  const buckets: number[][] = Array.from({ length: 1 + 2 * n }, () => []);
  for (let t = 0; t < all.length; t += 3) {
    // a face wholly under another mesh (the fine land round the run) is never seen: drop it
    if (hidden && [0, 1, 2].every((k) => hidden(pos.getX(all[t + k]), pos.getZ(all[t + k])))) continue;
    let cx = 0, cz = 0;
    for (let k = 0; k < 3; k++) { cx += pos.getX(all[t + k]); cz += pos.getZ(all[t + k]); }
    cx /= 3; cz /= 3;
    const r = Math.hypot(cx, cz);
    let b = 0;
    if (r >= rCore) {
      const a = (Math.atan2(cz, cx) / (Math.PI * 2) + 1) % 1;
      b = 1 + Math.min(n - 1, Math.floor(a * n)) + (r >= rCut ? n : 0);
    }
    buckets[b].push(all[t], all[t + 1], all[t + 2]);
  }
  const piece = (idx: number[]) => {
    const map = new Map<number, number>();
    const local: number[] = [];
    for (const v of idx) { let j = map.get(v); if (j == null) { j = map.size; map.set(v, j); } local.push(j); }
    const out = new THREE.BufferGeometry();
    for (const name of names) {
      const src = g.attributes[name] as THREE.BufferAttribute, w = src.itemSize;
      const arr = new Float32Array(map.size * w);
      for (const [v, j] of map) for (let c = 0; c < w; c++) arr[j * w + c] = src.array[v * w + c];
      out.setAttribute(name, new THREE.BufferAttribute(arr, w));
    }
    out.setIndex(local);
    out.computeBoundingSphere();
    return out;
  };
  const near: THREE.BufferGeometry[] = [], far: THREE.BufferGeometry[] = [];
  for (let s = 0; s < n; s++) {
    if (buckets[1 + s].length) near.push(piece(buckets[1 + s]));
    if (buckets[1 + n + s].length) far.push(piece(buckets[1 + n + s]));
  }
  return { core: piece(buckets[0]), near, far };
}

/** an instanced scatter cut the same way: one instanced mesh per wedge, and one for the core */
function scatterSectors(geom: THREE.BufferGeometry, mat: THREE.Material, count: number, seed: number,
  place: (rand: () => number) => { x: number; z: number; s: number } | null, height: (x: number, z: number) => number, n = 16, rCore = 120): THREE.Group {
  const one = scatter(geom, mat, count, seed, place, height);
  const m = new THREE.Matrix4(), p = new THREE.Vector3();
  const groups: THREE.Matrix4[][] = Array.from({ length: n + 1 }, () => []);
  for (let i = 0; i < one.count; i++) {
    one.getMatrixAt(i, m);
    p.setFromMatrixPosition(m);
    const r = Math.hypot(p.x, p.z);
    const b = r < rCore ? 0 : 1 + Math.min(n - 1, Math.floor(((Math.atan2(p.z, p.x) / (Math.PI * 2) + 1) % 1) * n));
    groups[b].push(m.clone());
  }
  one.dispose();
  const out = new THREE.Group();
  for (const list of groups) {
    if (!list.length) continue;
    const im = new THREE.InstancedMesh(geom, mat, list.length);
    list.forEach((mm, i) => im.setMatrixAt(i, mm));
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    out.add(im);
  }
  return out;
}

function mergeGeometries(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const ni = gs.map((g) => (g.index ? g.toNonIndexed() : g));
  const total = ni.reduce((n, g) => n + g.attributes.position.count, 0);
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3), col = new Float32Array(total * 3);
  let o = 0;
  for (const g of ni) {
    g.computeVertexNormals();
    pos.set(g.attributes.position.array as Float32Array, o * 3);
    nor.set(g.attributes.normal.array as Float32Array, o * 3);
    col.set(g.attributes.color.array as Float32Array, o * 3);
    o += g.attributes.position.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return out;
}

function gradient(g: THREE.BufferGeometry, top: THREE.Color, bottom: THREE.Color): THREE.BufferGeometry {
  const p = g.attributes.position as THREE.BufferAttribute;
  g.computeBoundingBox();
  const y0 = g.boundingBox!.min.y, y1 = g.boundingBox!.max.y;
  const cs = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { c.copy(bottom).lerp(top, (p.getY(i) - y0) / Math.max(1e-6, y1 - y0)); cs.set([c.r, c.g, c.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(cs, 3));
  return g;
}

function scatter(geom: THREE.BufferGeometry, mat: THREE.Material, n: number, seed: number,
  place: (rand: () => number) => { x: number; z: number; s: number } | null, height: (x: number, z: number) => number): THREE.InstancedMesh {
  const rand = seeded(seed);
  const mats: THREE.Matrix4[] = [];
  const q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) {
    const at = place(rand);
    if (!at) continue;
    p.set(at.x, height(at.x, at.z) - 0.25, at.z);
    q.setFromAxisAngle(up, rand() * Math.PI * 2);
    s.set(at.s, at.s * (0.88 + rand() * 0.3), at.s);
    mats.push(new THREE.Matrix4().compose(p, q, s));
  }
  const mesh = new THREE.InstancedMesh(geom, mat, mats.length);
  mats.forEach((m, i) => mesh.setMatrixAt(i, m));
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

/* ------------------------------------------------------------------ the mountain */

/** the run's own profile across its full width (the lane the app draws, kicker included) */
function laneProfile(k: KickerParams): (z: number) => number | null {
  const path = buildApproachPath(k);
  const z0 = path[0].z;
  const endZ = k.knuckleZ + k.landingLength * Math.cos(k.landingAngle * Math.PI / 180);
  return (z: number) => {
    if (z < z0 || z > endZ + 6) return null;
    if (z < 0) {
      let lo = 0, hi = path.length - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (path[m].z <= z) lo = m; else hi = m; }
      const a = path[lo], b = path[hi];
      return a.y + (b.y - a.y) * (z - a.z) / Math.max(1e-9, b.z - a.z);
    }
    if (z <= endZ) return landingSurface(z, k).y;
    return landingSurface(endZ, k).y - 0.4 * (z - endZ) / 6;
  };
}

/**
 * The slope the run is cut into. The park sits on a broad crest, like a big air
 * ramp built on a ridge: the in-run rises a few metres behind the kicker, rounds
 * over and falls away, so looking up the run the camera sees over it into open
 * sky and the range on the horizon instead of a wall of snow.
 */
function baseProfile(k: KickerParams): (z: number) => number {
  const path = buildApproachPath(k);
  const a = path[0], b = path[12];
  const inSlope = (a.y - b.y) / (b.z - a.z);
  const arcStartZ = b.z, arcStartY = b.y;
  const endZ = k.knuckleZ + k.landingLength * Math.cos(k.landingAngle * Math.PI / 180);
  const endY = landingSurface(endZ, k).y;
  const tan34 = Math.tan(k.landingAngle * Math.PI / 180);
  const up: number[] = [arcStartY];
  // the far side of the crest falls into a valley and levels out on its floor
  for (let d = 1; d <= 15000; d++) up.push(up[d - 1] + inSlope * (1 - smooth(5, 16, d)) - 0.2 * smooth(16, 45, d) * (1 - smooth(1100, 2600, d)));
  const down: number[] = [endY];
  for (let d = 1; d <= 15000; d++) down.push(down[d - 1] - lerp(tan34, 0.176, smooth(0, 18, d)) * (1 - smooth(1100, 2600, d)));
  const at = (t: number[], d: number) => { d = Math.min(15000, Math.max(0, d)); const i = Math.floor(d); return lerp(t[i], t[Math.min(15000, i + 1)], d - i); };
  return (z: number) => {
    if (z < arcStartZ) return at(up, arcStartZ - z);
    if (z < 0) {
      const t = smooth(arcStartZ, -0.4, z);
      return lerp(arcStartY + (arcStartZ - z) * inSlope * (1 - t), -k.deckDrop, t);
    }
    if (z <= endZ) return landingSurface(z, k).y;
    return at(down, z - endZ);
  };
}

/**
 * The ridge falls away either side into valleys, and across them the range: broad
 * massifs (low frequency, so no feature is finer than the far mesh can draw) with
 * ridged crests on top, warped so the ranges wander instead of lining up on a grid.
 */
function macro(x: number, z: number, base: number): number {
  const ax = Math.abs(x);
  const r = Math.hypot(x, z);
  let h = base;
  h -= Math.pow(smooth(26, 1100, ax), 1.25) * 300;
  h += fbm(noise, x / 110, z / 110, 4) * 7 * smooth(5, 45, ax + Math.max(0, -z - 25) * 0.4);
  h += fbm(noise2, x / 900, z / 900, 3) * 70 * smooth(500, 1500, r);
  h += fbm(noise, x / 2600 + 2.2, z / 2600, 3) * 260 * smooth(1800, 3600, r);
  const R = smooth(4200, 9800, r);
  if (R > 0) {
    const wx = fbm(noise, x / 9000 + 7.3, z / 9000 - 2.1, 2) * 2600;
    const wz = fbm(noise, x / 9000 - 4.4, z / 9000 + 5.6, 2) * 2600;
    const mass = smooth(-0.4, 0.5, fbm(noise2, (x + wx) / 12000 + 1.3, (z + wz) / 12000 - 0.6, 3));
    const crest = ridged(noise2, (x + wx) / 4600 + 3.1, (z + wz) / 4600 - 1.7, 4);
    // a col where every working view looks (up the run, toward az 143): the range dips there,
    // so a skier at the top of the arc is against the sky and the peaks stand either side
    let d = Math.atan2(x, z) * 180 / Math.PI - 143;
    d -= 360 * Math.round(d / 360);
    const col = 1 - 0.5 * Math.exp(-((d / 6.5) ** 2));
    h += R * col * (450 + mass * (800 + 2300 * crest * crest));
  }
  return h;
}

interface SkiWorld { near: THREE.Mesh; far: THREE.Group; trees: THREE.Group }
const skiCache = new Map<string, SkiWorld>();
const kickerKey = (k: KickerParams) => `${k.speed}|${k.knuckleZ}|${k.lipLength}|${k.deckDrop}|${k.landingLength}|${k.transitionRadius}`;

// matte surfaces, so Lambert: the same light as a rough standard material at a fraction of the cost
// pushed back a touch in depth, so where it runs under the table's own faces the table wins
const snowNear = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
const snowFar = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 });
const pineMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide });

const SNOW = new THREE.Color(0xffffff), ROCK = new THREE.Color(0x4d586b), ROCK_WARM = new THREE.Color(0x6f655c);
const FOREST = new THREE.Color(0x23402f);
/** how bare (rock) the last face or vertex snowAt coloured was: rock faces are cut sharp */
let lastBare = 0;
function snowAt(x: number, y: number, z: number, ny: number, c: THREE.Color): THREE.Color {
  const r = Math.hypot(x, z);
  const streak = 0.5 + 0.5 * noise(x / 140, z / 140);
  // rock shows only on faces too steep to hold snow, out on the range; snow holds
  // longer up high, where the glaciers are
  const high = smooth(900, 2200, y);
  const bare = smooth(0.68, 0.54, ny + 0.1 * (streak - 0.5) + 0.1 * high) * smooth(3400, 4800, r);
  lastBare = bare;
  // the valley floors and the range's lower slopes are dark with forest, in broad stands
  const stand = noise2(x / 700, z / 700);
  const wood = smooth(-140, -330, y + 120 * stand) * smooth(1300, 2600, r) * smooth(0.5, 0.75, ny);
  return c.copy(ROCK).lerp(ROCK_WARM, streak).lerp(SNOW, 1 - bare).lerp(FOREST, wood * 0.8 * (1 - bare));
}

function snowColours(g: THREE.BufferGeometry): void {
  const p = g.attributes.position as THREE.BufferAttribute, n = g.attributes.normal as THREE.BufferAttribute;
  const col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let v = 0; v < p.count; v++) {
    snowAt(p.getX(v), p.getY(v), p.getZ(v), n.getY(v), c);
    col.set([c.r, c.g, c.b], v * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
}

/**
 * The land beyond the park, cut into flat facets: every face its own normal and
 * its own colour (snow or rock decided per face), so the range reads crisp and
 * carved, like the trees, instead of smeared across triangles a hundred metres long.
 */
function facets(g: THREE.BufferGeometry, rFrom: number, colour: (x: number, y: number, z: number, ny: number, c: THREE.Color) => THREE.Color): { smooth: THREE.BufferGeometry; cut: THREE.BufferGeometry } {
  const src = g.attributes.position as THREE.BufferAttribute;
  const all = g.index!.array;
  // faces nearer than rFrom stay smooth (shared vertices), the rest are cut
  const keep: number[] = [], cutIdx: number[] = [];
  for (let t = 0; t < all.length; t += 3) {
    let cx = 0, cz = 0;
    for (let k = 0; k < 3; k++) { cx += src.getX(all[t + k]); cz += src.getZ(all[t + k]); }
    (Math.hypot(cx / 3, cz / 3) < rFrom ? keep : cutIdx).push(all[t], all[t + 1], all[t + 2]);
  }
  const idx = cutIdx;
  const n = idx.length;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const c = new THREE.Color(), sn = new THREE.Vector3();
  const srcN = g.attributes.normal as THREE.BufferAttribute;
  for (let t = 0; t < n; t += 3) {
    a.fromBufferAttribute(src, idx[t]); b.fromBufferAttribute(src, idx[t + 1]); d.fromBufferAttribute(src, idx[t + 2]);
    e1.subVectors(b, a); e2.subVectors(d, a); e1.cross(e2).normalize();
    colour((a.x + b.x + d.x) / 3, (a.y + b.y + d.y) / 3, (a.z + b.z + d.z) / 3, e1.y, c);
    // rock is cut sharp; snow keeps most of the smooth normal, so snowfields read as
    // drifts instead of a checkerboard of facets
    const cutness = lerp(0.25, 1, lastBare);
    for (let k = 0; k < 3; k++) {
      const v = k === 0 ? a : k === 1 ? b : d, o = (t + k) * 3;
      pos[o] = v.x; pos[o + 1] = v.y; pos[o + 2] = v.z;
      sn.fromBufferAttribute(srcN, idx[t + k]).lerp(e1, cutness).normalize();
      nor[o] = sn.x; nor[o + 1] = sn.y; nor[o + 2] = sn.z;
      col[o] = c.r; col[o + 1] = c.g; col[o + 2] = c.b;
    }
  }
  const cut = new THREE.BufferGeometry();
  cut.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  cut.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  cut.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(keep);
  return { smooth: g, cut };
}

function pineGeometry(): THREE.BufferGeometry {
  const green = new THREE.Color(0x163d28), frost = new THREE.Color(0xdfe9ee), trunk = new THREE.Color(0x4a3426);
  // open ended: the undersides are never seen, and half the triangles go with them
  const t1 = new THREE.ConeGeometry(1.6, 3.4, 9, 1, true); t1.translate(0, 2.6, 0);
  const t2 = new THREE.ConeGeometry(1.25, 2.8, 9, 1, true); t2.translate(0, 4.4, 0);
  const t3 = new THREE.ConeGeometry(0.85, 2.4, 9, 1, true); t3.translate(0, 6.0, 0);
  const tr = new THREE.CylinderGeometry(0.18, 0.24, 1.4, 6, 1, true); tr.translate(0, 0.7, 0);
  return mergeGeometries([
    gradient(t1, green.clone().lerp(frost, 0.22), green), gradient(t2, green.clone().lerp(frost, 0.3), green),
    gradient(t3, green.clone().lerp(frost, 0.75), green), gradient(tr, trunk, trunk),
  ]);
}

function buildSkiWorld(k: KickerParams): SkiWorld {
  const lane = laneProfile(k);
  const base = baseProfile(k);
  const H = (x: number, z: number) => {
    const L = lane(z);
    // the lane's own profile (the kicker included), snow banks shaped down to the slope beside it
    const y0 = L == null ? base(z) : lerp(L - 0.025, base(z), smooth(1.62, 2.9, Math.abs(x)));
    return macro(x, z, y0);
  };
  const nearG = gridMesh(axisSamples(-3.4, 3.4, 0.17, 18, 1.12, 1.2), axisSamples(-10, 36, 0.12, 90, 1.08, 1.5, [-0.0006, 0.0006]), H);
  snowColours(nearG);
  const near = new THREE.Mesh(nearG, snowNear);
  near.receiveShadow = true;
  const polar = polarMesh(16000, 1.5, 1.035, 110, 560, H);
  snowColours(polar);
  // smooth land to 3400 m, the range beyond it cut into facets; in wedges the lens can skip
  const parts = sectors(polar, 16, 650, 3400, (x, z) => Math.abs(x) < 17.5 && z > -89.5 && z < 89.5);
  polar.dispose();
  const far = new THREE.Group();
  // only the land round the jump takes the skier's shadow (the sun's shadow box is 18 m across)
  const land = (geom: THREE.BufferGeometry, shade = false) => { const m = new THREE.Mesh(geom, snowFar); m.receiveShadow = shade; far.add(m); };
  land(parts.core, true);
  parts.near.forEach((g) => land(g));
  for (const g of parts.far) { const { cut } = facets(g, 0, snowAt); cut.computeBoundingSphere(); land(cut); }
  // snow dusted pines on the falling slopes: never on the run, out of the lens's foreground
  // (the working views look up the run from downhill and to the left) and out of the sky
  // straight behind the kicker
  const trees = scatterSectors(pineGeometry(), pineMat, 2800, 11, (rand) => {
    const r = 16 + Math.pow(rand(), 1.4) * 1100, a = rand() * Math.PI * 2;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (Math.abs(x) < 15) return null;
    if (x < 0 && z > -25 && r < 170) return null;
    if (x > -30 && x < 80 && z < -8 && z > -300) return null;
    // nor right of the table and the landing, where the lens looks past into the sky and
    // follows the skier down
    if (x > 12 && x < 34 && z > -22 && z < 75) return null;
    if (noise(x / 60, z / 60) < 0.05) return null;
    return { x, z, s: 0.7 + rand() * 0.7 };
  }, H);
  return { near, far, trees };
}

/* ------------------------------------------------------------------ the field */

interface FieldWorld { ground: THREE.Group; trees: THREE.Group }
let fieldCache: FieldWorld | null = null;

function grassTexture(): THREE.CanvasTexture {
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#5a9338';
  ctx.fillRect(0, 0, S, S);
  const rand = seeded(5);
  // blades: short strokes in a spread of greens, lighter at the tips
  for (let i = 0; i < 16000; i++) {
    const x = rand() * S, y = rand() * S;
    const len = 4 + rand() * 10, lean = (rand() - 0.5) * 4;
    const g = 116 + Math.floor(rand() * 70), r = 66 + Math.floor(rand() * 56), b = 38 + Math.floor(rand() * 30);
    ctx.strokeStyle = `rgba(${r},${g},${b},${0.5 + rand() * 0.45})`;
    ctx.lineWidth = 1 + rand() * 1.3;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + lean, y - len); ctx.stroke();
  }
  // a few soft flowers, not pinpoints (pinpoints crawl when the lens moves)
  for (let i = 0; i < 36; i++) {
    const x = rand() * S, y = rand() * S;
    ctx.fillStyle = rand() < 0.6 ? 'rgba(255,255,244,0.55)' : 'rgba(255,214,70,0.55)';
    ctx.beginPath(); ctx.arc(x, y, 2.6 + rand() * 1.6, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function buildField(): FieldWorld {
  const H = (x: number, z: number) => {
    const r = Math.hypot(x, z);
    // a flat lawn round the trampoline, then gentle rolling hills and a hazy ridge far off
    let h = -1.0;
    h += fbm(noise, x / 420, z / 420, 4) * 34 * smooth(45, 500, r);
    // rounded downs beyond the trees, and far off a blue range in the haze
    h += (0.45 + 0.55 * fbm(noise2, x / 2400 + 4.1, z / 2400, 4)) * 380 * smooth(900, 4200, r);
    h += Math.pow(ridged(noise2, x / 4200 - 2.3, z / 4200 + 1.1, 4), 1.5) * 1500 * smooth(7500, 11500, r);
    return h;
  };
  const g = polarMesh(16000, 0.35, 1.04, 140, 360, H);
  const p = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(p.count * 3), uv = new Float32Array(p.count * 2);
  const base = new THREE.Color(0xffffff), dry = new THREE.Color(0xe7f0a6), deep = new THREE.Color(0xa9cf8e), hazeHill = new THREE.Color(0x9cc2a0), blueRange = new THREE.Color(0x7b98c4), c = new THREE.Color();
  for (let v = 0; v < p.count; v++) {
    const x = p.getX(v), z = p.getZ(v);
    uv.set([x / 2.4, z / 2.4], v * 2);
    const n = fbm(noise2, x / 75, z / 75, 3);
    c.copy(base).lerp(n > 0 ? dry : deep, Math.min(1, Math.abs(n) * 1.7));
    c.lerp(hazeHill, smooth(2500, 6000, Math.hypot(x, z))).lerp(blueRange, smooth(7000, 10000, Math.hypot(x, z)));
    col.set([c.r, c.g, c.b], v * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const grass = new THREE.MeshLambertMaterial({ map: grassTexture(), vertexColors: true });
  const ground = new THREE.Group();
  const parts = sectors(g, 16, 400);
  g.dispose();
  for (const geom of [parts.core, ...parts.near]) { const m = new THREE.Mesh(geom, grass); m.receiveShadow = geom === parts.core; ground.add(m); }

  const top = new THREE.Color(0x76b83f), under = new THREE.Color(0x2b5b20), bark = new THREE.Color(0x5a4230);
  const c1 = new THREE.IcosahedronGeometry(3.2, 1); c1.translate(0, 6.2, 0);
  const c2 = new THREE.IcosahedronGeometry(2.4, 1); c2.translate(1.8, 5.2, 0.8);
  const c3 = new THREE.IcosahedronGeometry(2.2, 1); c3.translate(-1.6, 5.4, -0.6);
  const tr = new THREE.CylinderGeometry(0.3, 0.42, 4.2, 7); tr.translate(0, 2.1, 0);
  const treeG = mergeGeometries([gradient(c1, top, under), gradient(c2, top, under), gradient(c3, top, under), gradient(tr, bark, bark)]);
  const leafMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  // hedgerows and copses: trees in clumps on a few loose rings, none close enough to crowd the lens
  const trees = scatterSectors(treeG, leafMat, 1800, 17, (rand) => {
    const ring = [150, 240, 380, 600, 950, 1300][Math.floor(rand() * 6)];
    const a = rand() * Math.PI * 2, r = ring * (0.85 + rand() * 0.3);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (noise(x / 55, z / 55) < 0.12) return null;
    // the working view looks across the trampoline toward +x, -z: keep that way open
    // near by, so a skier at the top of the bounce flies against the hills and the sky
    if (r < 480 && (x * 0.56 - z * 0.83) / r > 0.72) return null;
    return { x, z, s: 0.8 + rand() * 0.8 };
  }, H);
  return { ground, trees };
}

/* ------------------------------------------------------------------ per panel */

export interface Environment {
  group: THREE.Group;
  setMode(mode: SceneMode): void;
  setKicker(k: KickerParams): void;
  /** keep the sun's shadow box on the skier */
  update(focus: THREE.Vector3): void;
  /** the sky cubes need the renderer, so they are painted on the first frame */
  prepare(renderer: THREE.WebGLRenderer): void;
}

const LOOK: Record<SceneMode, { hemiSky: number; hemiGround: number; hemi: number; sun: number; fog: number; fogNear: number; fogFar: number }> = {
  skis: { hemiSky: 0x8fbcf7, hemiGround: 0xf2f6fb, hemi: 2.1, sun: 5.4, fog: 0xa3cbf2, fogNear: 1500, fogFar: 30000 },
  trampoline: { hemiSky: 0x9cc6ff, hemiGround: 0x6a9a44, hemi: 2.1, sun: 5.6, fog: 0xb4d6f5, fogNear: 600, fogFar: 23000 },
};

export function createEnvironment(scene: THREE.Scene): Environment {
  const group = new THREE.Group();
  scene.add(group);

  const hemi = new THREE.HemisphereLight(0x7fb0f5, 0xeaf0fa, 0.85);
  group.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = -9; sc.right = 9; sc.top = 9; sc.bottom = -9; sc.near = 1; sc.far = 220;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 2;
  group.add(sun, sun.target);

  let mode: SceneMode = 'skis';
  let kicker: KickerParams = KICKER;
  let ski: SkiWorld | null = null;
  const skiGroup = new THREE.Group();
  const fieldGroup = new THREE.Group();
  group.add(skiGroup, fieldGroup);
  let prepared = false;

  const sky = skyDome();
  group.add(sky);
  const showSky = () => {
    const cube = skyCubes[mode] ?? null;
    (sky.material as THREE.ShaderMaterial).uniforms.cube.value = cube;
    sky.visible = !!cube;
  };

  const fog = new THREE.Fog(LOOK.skis.fog, LOOK.skis.fogNear, LOOK.skis.fogFar);
  scene.fog = fog;

  const buildSki = () => {
    const key = kickerKey(kicker);
    let w = skiCache.get(key);
    if (!w) { w = buildSkiWorld(kicker); skiCache.set(key, w); }
    if (w === ski) return;
    skiGroup.clear();
    ski = w;
    // the geometry and materials are shared by every panel, the objects are not: an object has
    // one parent, so adding the cached ones here would take them out of the panel that had them
    skiGroup.add(w.near.clone(), w.far.clone(), w.trees.clone());
  };
  const apply = () => {
    const L = LOOK[mode];
    hemi.color.setHex(L.hemiSky); hemi.groundColor.setHex(L.hemiGround); hemi.intensity = L.hemi;
    sun.intensity = L.sun;
    fog.color.setHex(L.fog); fog.near = L.fogNear; fog.far = L.fogFar;
    skiGroup.visible = mode === 'skis';
    fieldGroup.visible = mode === 'trampoline';
    if (mode === 'skis') buildSki();
    else if (!fieldGroup.children.length) { fieldCache ??= buildField(); fieldGroup.add(fieldCache.ground.clone(), fieldCache.trees.clone()); }
    if (prepared) showSky();
  };
  apply();

  return {
    group,
    setMode(m) { mode = m; apply(); },
    setKicker(k) { kicker = k; if (mode === 'skis') buildSki(); },
    update(focus) {
      sun.target.position.copy(focus);
      sun.position.copy(focus).addScaledVector(SUN_DIR, 110);
      sun.target.updateMatrixWorld();
    },
    prepare(renderer) {
      if (prepared) return;
      for (const m of ['skis', 'trampoline'] as SceneMode[]) skyCubes[m] ??= renderSkyCube(renderer, m);
      prepared = true;
      showSky();
    },
  };
}
