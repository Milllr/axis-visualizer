import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildApproachPath, landingSurface, KICKER } from './timeline';
import type { SceneMode, KickerParams } from './timeline';
import { createEnvironment } from './environment';
import type { Environment } from './environment';

export interface PanelScene {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  setMode(mode: SceneMode): void;
  setKicker(kicker: KickerParams): void;
  setBedDepth(depth: number): void;
  // keep the orbit target on the skier while preserving the camera offset
  follow(target: THREE.Vector3, snap?: boolean): void;
  /** the skier's position this frame: the sun keeps its shadow box on it */
  setFocus(target: THREE.Vector3): void;
  env: Environment;
  mode: SceneMode;
}

// the groomed lane: a shade off the fresh snow around it, its edges and fall line drawn in cold blue
const SNOW = 0xeef3f8;
const SNOW_EDGE = 0x9db3c9;
const LANE_LINE = 0x8aa2bb;
// a backyard trampoline: black mat, blue pads, galvanised frame
const TRAMP_BED = 0x17191d;
const TRAMP_PAD = 0x2f86e0;
const TRAMP_FRAME = 0xb9c1ca;

function buildSkiTerrain(k: KickerParams): THREE.Group {
  const g = new THREE.Group();
  const width = 3.2;
  const half = width / 2;

  // profile of the whole hill in the yz plane
  const profile: { z: number; y: number }[] = [];
  const path = buildApproachPath(k);
  for (const p of path) profile.push({ z: p.z, y: p.y });
  // vertical back of the kicker down to the deck, then the table and the landing
  profile.push({ z: 0.001, y: -k.deckDrop });
  const endZ = k.knuckleZ + k.landingLength * Math.cos(k.landingAngle * Math.PI / 180);
  const steps = 60;
  for (let i = 0; i <= steps; i++) {
    const z = 0.001 + (endZ - 0.001) * (i / steps);
    profile.push({ z, y: landingSurface(z, k).y });
  }
  // runout
  const runY = landingSurface(endZ, k).y;
  profile.push({ z: endZ + 6, y: runY - 0.4 });

  const verts: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < profile.length; i++) {
    const p = profile[i];
    verts.push(-half, p.y, p.z, half, p.y, p.z);
    if (i > 0) {
      const a = (i - 1) * 2, b = a + 1, c = i * 2, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geom.setIndex(idx);
  geom.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ color: SNOW, side: THREE.DoubleSide, roughness: 0.78 });
  const lane = new THREE.Mesh(geom, mat);
  lane.receiveShadow = true;
  // the run takes the skier's shadow but casts none: the sun's shadow box rides with the skier,
  // so a shadow from the table would slide in and out at its edge
  lane.castShadow = false;
  g.add(lane);

  // the lines sit 8 mm off the surface along its normal (up on the slopes, out from the table's
  // vertical face), so on the face they no longer fight it in depth
  const lift = profile.map((p, i) => {
    const a = profile[Math.max(0, i - 1)], b = profile[Math.min(profile.length - 1, i + 1)];
    const tz = b.z - a.z, ty = b.y - a.y, l = Math.hypot(tz, ty) || 1;
    return { z: p.z - (ty / l) * 0.008, y: p.y + (tz / l) * 0.008 };
  });
  // edge lines so the profile reads from any angle
  for (const x of [-half, half]) {
    const pts = lift.map((p) => new THREE.Vector3(x, p.y, p.z));
    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: SNOW_EDGE })));
  }
  // center line down the hill
  const center = lift.map((p) => new THREE.Vector3(0, p.y, p.z));
  const centerLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(center),
    new THREE.LineDashedMaterial({ color: LANE_LINE, dashSize: 0.3, gapSize: 0.2 }),
  );
  centerLine.computeLineDistances();
  g.add(centerLine);

  // lip marker
  const lip = new THREE.Mesh(new THREE.BoxGeometry(width, 0.04, 0.06), new THREE.MeshBasicMaterial({ color: 0xff6644 }));
  lip.position.set(0, 0.01, 0);
  g.add(lip);
  // knuckle marker
  const knuckle = new THREE.Mesh(new THREE.BoxGeometry(width, 0.04, 0.06), new THREE.MeshBasicMaterial({ color: 0x7f97b0 }));
  knuckle.position.set(0, -k.deckDrop + 0.01, k.knuckleZ);
  g.add(knuckle);

  return g;
}

interface Trampoline {
  group: THREE.Group;
  bed: THREE.Mesh;
  setDepth(d: number): void;
}

function buildTrampoline(): Trampoline {
  const g = new THREE.Group();
  const R = 2.1;
  const bedGeom = new THREE.CircleGeometry(R, 48);
  const bedMat = new THREE.MeshStandardMaterial({ color: TRAMP_BED, side: THREE.DoubleSide, roughness: 0.55 });
  const bed = new THREE.Mesh(bedGeom, bedMat);
  bed.rotation.x = -Math.PI / 2;
  bed.receiveShadow = true;
  bed.castShadow = true;
  g.add(bed);

  // radial rings drawn on the bed help the eye read the dent
  for (const r of [0.7, 1.4]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.012, r + 0.012, 48), new THREE.MeshBasicMaterial({ color: 0x4a515c, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.002;
    g.add(ring);
  }

  // the safety pad over the springs
  const pad = new THREE.Mesh(new THREE.TorusGeometry(R + 0.13, 0.17, 10, 64), new THREE.MeshStandardMaterial({ color: TRAMP_PAD, roughness: 0.42 }));
  pad.rotation.x = Math.PI / 2;
  pad.scale.set(1, 1, 0.32);
  pad.position.y = 0.02;
  pad.castShadow = true;
  pad.receiveShadow = true;
  g.add(pad);
  const frame = new THREE.Mesh(new THREE.TorusGeometry(R + 0.3, 0.045, 8, 64), new THREE.MeshStandardMaterial({ color: TRAMP_FRAME, metalness: 0.75, roughness: 0.32 }));
  frame.rotation.x = Math.PI / 2;
  frame.position.y = -0.04;
  frame.castShadow = true;
  g.add(frame);
  // springs as a ring of thin lines under the pad
  const springPts: THREE.Vector3[] = [];
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2;
    springPts.push(new THREE.Vector3(Math.cos(a) * R, -0.01, Math.sin(a) * R), new THREE.Vector3(Math.cos(a) * (R + 0.28), -0.03, Math.sin(a) * (R + 0.28)));
  }
  g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(springPts), new THREE.LineBasicMaterial({ color: 0xd8dde3 })));
  // legs, W shaped pairs on the grass a metre below
  const legGeom = new THREE.CylinderGeometry(0.04, 0.04, 1.0, 8);
  const legMat = new THREE.MeshStandardMaterial({ color: TRAMP_FRAME, metalness: 0.75, roughness: 0.32 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const leg = new THREE.Mesh(legGeom, legMat);
    leg.position.set(Math.cos(a) * (R + 0.3), -0.52, Math.sin(a) * (R + 0.3));
    leg.castShadow = true;
    g.add(leg);
  }

  const pos = bedGeom.attributes.position as THREE.BufferAttribute;
  const base = new Float32Array(pos.array as Float32Array);
  const setDepth = (d: number) => {
    // circle geometry lies in its own xy plane before the mesh rotation, z is up after rotation
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3], y = base[i * 3 + 1];
      const r = Math.hypot(x, y) / R;
      const dent = d * Math.pow(Math.max(0, 1 - r * r), 1.4);
      pos.setZ(i, -dent);
    }
    pos.needsUpdate = true;
    bedGeom.computeVertexNormals();
  };
  return { group: g, bed, setDepth };
}

export function createPanelScene(canvas: HTMLCanvasElement): PanelScene {
  const scene = new THREE.Scene();
  // the sky, the mountains or the field, the sun and its shadows
  const env = createEnvironment(scene);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 30000);
  camera.position.set(6, 3, -4);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 1, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.1;
  controls.update();

  let kicker: KickerParams = KICKER;
  let skiTerrain = buildSkiTerrain(kicker);
  const tramp = buildTrampoline();
  scene.add(skiTerrain);
  scene.add(tramp.group);

  let mode: SceneMode = 'skis';
  const applyMode = () => {
    skiTerrain.visible = mode === 'skis';
    tramp.group.visible = mode === 'trampoline';
    env.setMode(mode);
  };
  applyMode();

  const disposeGroup = (g: THREE.Group) => {
    g.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        obj.geometry.dispose();
        const m = obj.material;
        if (Array.isArray(m)) m.forEach((x) => x.dispose()); else m.dispose();
      }
    });
  };

  const _delta = new THREE.Vector3();
  const _goal = new THREE.Vector3();

  const panel: PanelScene = {
    scene,
    camera,
    controls,
    env,
    get mode() { return mode; },
    setMode(m: SceneMode) {
      if (m === mode) return;
      mode = m;
      applyMode();
    },
    setKicker(k: KickerParams) {
      if (k.speed === kicker.speed && k.knuckleZ === kicker.knuckleZ && k.lipLength === kicker.lipLength) return;
      kicker = k;
      scene.remove(skiTerrain);
      disposeGroup(skiTerrain);
      skiTerrain = buildSkiTerrain(kicker);
      scene.add(skiTerrain);
      env.setKicker(kicker);
      applyMode();
    },
    setFocus(target: THREE.Vector3) {
      env.update(target);
    },
    setBedDepth(d: number) {
      tramp.setDepth(d);
    },
    follow(target: THREE.Vector3, snap = false) {
      _goal.copy(target);
      _delta.subVectors(_goal, controls.target);
      // ease toward the skier, but jump straight there after a big scrub
      if (!snap && _delta.length() < 2.5) _delta.multiplyScalar(0.25);
      controls.target.add(_delta);
      camera.position.add(_delta);
    },
  };
  return panel;
}
