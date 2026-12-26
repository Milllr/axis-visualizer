import { type Vec, add, clamp, cross, mix, scale, sub, unit } from '../math.ts';
import type { Palette } from '../look/colours.ts';
import { BROW, LAWN } from './floor.ts';
import { type Mesh, type Target, define } from './gl.ts';
import { sheet } from './hill.ts';
import { type Matrix, project } from './matrix.ts';
import { type Ground, type Picture, type Scene, UNIT, joining } from './scene.ts';
import { HELD } from './seam.ts';
import bedVertex from './shaders/bed.vert?raw';
import bedFragment from './shaders/bed.frag?raw';
import bladeFragment from './shaders/blade.frag?raw';
import bladeVertex from './shaders/blade.vert?raw';
import hillock from './shaders/hillock.glsl?raw';
import lawnFragment from './shaders/lawn.frag?raw';
import lawnVertex from './shaders/lawn.vert?raw';
import light from './shaders/light.glsl?raw';
import meadow from './shaders/meadow.glsl?raw';
import shadowFragment from './shaders/shadow.frag?raw';

const BED = { across: 1.07, along: 2.13 } as const;
const FRAME = { across: 1.52, along: 2.58, tube: 0.032, pad: 0.05, under: -0.05 } as const;
const PART = { bed: 0, pad: 1, steel: 2 } as const;
const FLOATS = 7;
const ROUND = 10;
const RINGS = 56;
const SPOKES = 144;
const TILE = 2;
const TILES = 120;
const BLADES = 1500;
const REACHES = [34, 16, 7] as const;
const CLOSE = 8;
const SHARES = [0.16, 0.42, 1] as const;
const FLOWER = 0.965;
const BLOSSOM = [0, 1, 2, 2, 1, 3, 2, 3, 4] as const;
const LEAF = [0, 3, 2, 2, 3, 4, 4, 4, 4] as const;

interface Solid {
  readonly vertices: number[];
  readonly indices: number[];
}

const grid = ({ vertices, indices }: Solid, across: number, down: number, part: number, at: (i: number, j: number) => { point: Vec; normal: Vec }): void => {
  const base = vertices.length / FLOATS;
  for (let j = 0; j <= down; j++)
    for (let i = 0; i <= across; i++) {
      const { point, normal } = at(i / across, j / down);
      vertices.push(...point, ...normal, part);
    }
  for (const corner of sheet(across + 1, down + 1)) indices.push(base + corner);
};

const tube = (solid: Solid, from: Vec, to: Vec, radius: number): void => {
  const way = unit(sub(to, from));
  const side = unit(cross(way, Math.abs(way[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
  const over = cross(side, way);
  grid(solid, ROUND, 1, PART.steel, (around, along) => {
    const angle = around * 2 * Math.PI;
    const normal = add(scale(side, Math.cos(angle)), scale(over, Math.sin(angle)));
    return { point: add(add(from, scale(sub(to, from), along)), scale(normal, radius)), normal };
  });
};

const trampoline = (): Solid => {
  const solid: Solid = { vertices: [], indices: [] };
  grid(solid, 28, 48, PART.bed, (i, j) => ({ point: [mix(-BED.across, BED.across, i), 0, mix(-BED.along, BED.along, j)], normal: [0, 1, 0] }));
  const corner = (k: number, x: number, z: number, y = 0): Vec => [[-x, x, x, -x][k % 4]!, y, [-z, -z, z, z][k % 4]!];
  for (let k = 0; k < 4; k++) {
    const inner = [corner(k, BED.across - 0.03, BED.along - 0.03), corner(k + 1, BED.across - 0.03, BED.along - 0.03)] as const;
    const outer = [corner(k, FRAME.across + 0.05, FRAME.along + 0.05), corner(k + 1, FRAME.across + 0.05, FRAME.along + 0.05)] as const;
    const out = unit(cross(sub(outer[1], outer[0]), [0, 1, 0]));
    grid(solid, 1, 10, PART.pad, (along, over) => {
      const share = Math.min(1, over * 1.25);
      const edge = add(scale(add(inner[0], scale(sub(inner[1], inner[0]), along)), 1 - share), scale(add(outer[0], scale(sub(outer[1], outer[0]), along)), share));
      const puff = Math.sin(Math.min(1, share * 1.02) * Math.PI);
      const down = over > 0.8 ? (over - 0.8) * 5 : 0;
      const tilt = down ? 1 : Math.cos(share * Math.PI) * -0.35;
      return { point: [edge[0], 0.012 + FRAME.pad * puff ** 0.5 - down * 0.17, edge[2]], normal: unit(add([0, down ? 0.15 : 1, 0], scale(out, tilt))) };
    });
    tube(solid, corner(k, FRAME.across, FRAME.along, FRAME.under), corner(k + 1, FRAME.across, FRAME.along, FRAME.under), FRAME.tube);
  }
  for (const z of [-1.75, 0, 1.75]) {
    for (const x of [-1, 1]) tube(solid, [x * FRAME.across, FRAME.under, z], [x * FRAME.across, LAWN + 0.03, z], FRAME.tube);
    tube(solid, [-FRAME.across, LAWN + 0.03, z], [FRAME.across, LAWN + 0.03, z], FRAME.tube);
  }
  return solid;
};

const scatter = (seed: number): (() => number) => {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
};

const tuft = (): { vertices: Float32Array; indices: Uint16Array } => {
  const next = scatter(7);
  const vertices = new Float32Array(BLADES * 5 * 6);
  const indices = new Uint16Array(BLADES * 9);
  for (let blade = 0; blade < BLADES; blade++) {
    const root = [next() * TILE, next() * TILE, next(), next()];
    for (let corner = 0; corner < 5; corner++) vertices.set([...root, [-1, 1, -0.7, 0.7, 0][corner]!, [0, 0, 0.55, 0.55, 1][corner]!], (blade * 5 + corner) * 6);
    indices.set((root[2]! > FLOWER ? BLOSSOM : LEAF).map((corner) => blade * 5 + corner), blade * 9);
  }
  return { vertices, indices };
};

interface Patch {
  readonly share: number;
  readonly tiles: Float32Array;
}

const reachesFrom = (away: number): readonly [number, number, number] => {
  const more = clamp(away / CLOSE, 1, 2.2);
  return [REACHES[0], REACHES[1] * more, REACHES[2] * more];
};

const patchesSeen = ({ sight: { eye, view } }: Picture, reaches: readonly number[]): Patch[] => {
  const found: { x: number; z: number; far: number }[] = [];
  const [cx, cz] = [Math.round(eye[0] / TILE), Math.round(eye[2] / TILE)];
  const reach = Math.ceil(REACHES[0] / TILE);
  for (let i = -reach; i <= reach; i++)
    for (let j = -reach; j <= reach; j++) {
      const [x, z] = [(cx + i) * TILE, (cz + j) * TILE];
      const middle: Vec = [x + TILE / 2, LAWN, z + TILE / 2];
      const far = Math.hypot(middle[0] - eye[0], middle[2] - eye[2]);
      if (far > REACHES[0]) continue;
      const [across, up, depth] = project(view, middle);
      const spare = 1 + (3 * TILE) / Math.max(depth, 0.1);
      if (far < 2 * TILE || (depth > 0 && Math.abs(across) < spare && Math.abs(up) < spare)) found.push({ x, z, far });
    }
  found.sort((a, b) => a.far - b.far);
  return SHARES.flatMap((share, i): Patch[] => {
    const inner = reaches[i + 1] ?? -TILE;
    const own = found.filter(({ far }) => far - TILE > inner && far - TILE <= reaches[i]!).slice(0, TILES);
    return own.length ? [{ share, tiles: new Float32Array(own.flatMap(({ x, z }) => [x, z])) }] : [];
  });
};

export const yard = ({ paint, shade, lightFrom, sampled }: Scene, { grass: green, straw, black, pads, steel, shell }: Palette): Ground => {
  const { gl, program, upload, mesh, bind } = paint;
  const sized = define({ BED_ACROSS: BED.across, BED_ALONG: BED.along }) + bedVertex;
  const beds = program(sized, light + bedFragment);
  const bedShadows = program(sized, shadowFragment);
  const seamed = define({ TILES, FLOWER, ...HELD }) + hillock + meadow;
  const lawns = program(seamed + lawnVertex, light + meadow + lawnFragment);
  const blades = program(seamed + bladeVertex, light + bladeFragment);

  let parts: { trampoline: Mesh; lawn: Mesh; grass: Mesh; shadow: Target; light: Matrix } | undefined;
  const build = () => {
    const solid = trampoline();
    const made = mesh(upload(new Float32Array(solid.vertices)), FLOATS * 4, [
      { place: 0, size: 3, type: gl.FLOAT, offset: 0 },
      { place: 1, size: 3, type: gl.FLOAT, offset: 12 },
      { place: 2, size: 1, type: gl.FLOAT, offset: 24 },
    ], new Uint16Array(solid.indices));
    const seen = lightFrom([0, 0, 0], 3.4);
    const { vertices, indices } = tuft();
    return {
      trampoline: made,
      lawn: mesh(null, 0, [], sheet(SPOKES + 1, RINGS + 1)),
      grass: mesh(upload(vertices), 24, [
        { place: 0, size: 4, type: gl.FLOAT, offset: 0 },
        { place: 1, size: 2, type: gl.FLOAT, offset: 16 },
      ], indices),
      light: seen,
      shadow: shade(UNIT.stillShadow, () => {
        bedShadows.use({ view: seen, sunk: [0, 0, 0] });
        made.draw();
      }),
    };
  };

  return {
    ready: () => {
      const growing = { ground: LAWN, brow: BROW, grass: green, straw };
      beds.use({ ...sampled, mat: black, pads, pipe: steel, tape: shell });
      lawns.use({ ...sampled, ...growing, spokes: SPOKES, rings: RINGS });
      blades.use({ ...sampled, ...growing, shares: SHARES.map((share) => share * BLADES) });
    },
    prepare: () => {
      parts ??= build();
    },
    draw: (picture, { nearLight, quick }) => {
      const { trampoline: bed, lawn, grass, shadow, light: stillLight } = (parts ??= build());
      const { area, sight, frames: [now] } = picture;
      bind(UNIT.stillShadow, shadow.map);
      const same = { view: sight.view, eye: sight.eye, nearLight, stillLight };
      const joined = joining(picture);
      beds.use({ ...same, sunk: [now.centre[0], now.bed, now.centre[2]] });
      bed.draw();
      if (!quick) {
        const reaches = reachesFrom(sight.away);
        for (const { share, tiles } of patchesSeen(picture, reaches)) {
          blades.use({ ...same, ...joined, tiles, reaches, time: now.time, pixels: area.height });
          grass.draw(tiles.length / 2, 0, share);
        }
      }
      lawns.use({ ...same, ...joined });
      lawn.draw();
    },
  };
};
