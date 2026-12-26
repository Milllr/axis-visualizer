import { type Vec, clamp, mix, ramp } from '../math.ts';
import type { Jump } from '../trick/jump.ts';
import { BENEATH, FOOT_HALF_WIDTH, GROOMED, lineOf, slopeOf } from './floor.ts';
import type { Box, Pair } from './matrix.ts';

export const LIP_HALF_WIDTH = 2.6;
const REACH = 80;
const UPHILL = 80;
const RUNOUT = 60;
const WALL_LEAN = 0.3;
const SPILL = 0.55;
const LIFT = 0.012;
const DUG = 2.7;
const FLOATS = 6;

type Stops = readonly (readonly [at: number, steps: number])[];
const between = (stops: Stops): number[] => [
  ...stops.slice(0, -1).flatMap(([from, steps], i) => Array.from({ length: steps }, (_, k) => mix(from, stops[i + 1]![0], k / steps))),
  stops.at(-1)![0],
];

const HALF = between([[0, 4], [LIP_HALF_WIDTH, 8], [GROOMED, 8], [GROOMED + 3, 24], [REACH / 2, 16], [REACH, 0]]);
const COLUMNS = [...HALF.slice(1).map((x) => -x).toReversed(), ...HALF];

const rowsOf = ({ foot, from, to, table }: Jump): number[] =>
  between([[from - UPHILL, 40], [from, 100], [foot, 24], [0.4, 44], [table - 2, 24], [table + 3, 180], [table + 39, 40], [to, 28], [to + RUNOUT, 0]]);
const ROWS = 481;
const TILES = [4, 8] as const;

const LANES = 12;
const RUNS = 40;
const LAYERS = 9;
const FRONT = 14;
const AROUND = 2 * (RUNS + 1) + FRONT + 1;

export const sheet = (across: number, down: number, [aside, along]: Pair = [1, 1], [wider, deeper]: Pair = [1, 1]): Uint16Array => {
  const [wide, deep] = [(across - 1) / aside / wider, (down - 1) / along / deeper];
  const indices = new Uint16Array(aside * along * wide * deep * 6);
  let n = 0;
  for (let tile = 0; tile < aside * along; tile++)
    for (let j = 0; j < deep; j++)
      for (let i = 0; i < wide; i++) {
        const a = (Math.floor(tile / aside) * deep + j) * across * deeper + ((tile % aside) * wide + i) * wider;
        const b = a + across * deeper;
        indices.set([a, b, a + wider, a + wider, b, b + wider], n);
        n += 6;
      }
  return indices;
};

export const SLOPE_SHEET = sheet(COLUMNS.length, ROWS, TILES);
export const ROUGH_SHEET = sheet(COLUMNS.length, ROWS, TILES, [2, 4]);
export const RAMP_SHEET = sheet(LANES + 1, RUNS + 1);
export const WALL_SHEET = sheet(LAYERS + 1, AROUND);

const halfWidth = ({ foot }: Jump, z: number): number => mix(FOOT_HALF_WIDTH, LIP_HALF_WIDTH, clamp((z - foot) / -foot, 0, 1));

export const slopeVertices = (jump: Jump): Float32Array => {
  const slope = slopeOf(jump);
  const rows = rowsOf(jump);
  const wide = COLUMNS.length;
  const heights = new Float32Array(ROWS * wide);
  rows.forEach((z, j) => heights.set(COLUMNS.map(slope(z)), j * wide));
  const vertices = new Float32Array(ROWS * wide * FLOATS);
  rows.forEach((z, j) => {
    const under = z > jump.foot && z < 0.3 ? 0.35 * ramp(z, jump.foot, jump.foot * 0.8) : 0;
    const [behind, ahead] = [Math.max(j - 1, 0), Math.min(j + 1, ROWS - 1)];
    const deep = rows[ahead]! - rows[behind]!;
    COLUMNS.forEach((x, i) => {
      const [right, left] = [Math.max(i - 1, 0), Math.min(i + 1, wide - 1)];
      const here = j * wide + i;
      const across = (heights[j * wide + left]! - heights[j * wide + right]!) / (COLUMNS[left]! - COLUMNS[right]!);
      const along = (heights[ahead * wide + i]! - heights[behind * wide + i]!) / deep;
      const size = Math.sqrt(across ** 2 + along ** 2 + 1);
      vertices[here * FLOATS] = x;
      vertices[here * FLOATS + 1] = heights[here]! - BENEATH - (Math.abs(x) < DUG ? under : 0);
      vertices[here * FLOATS + 2] = z;
      vertices[here * FLOATS + 3] = -across / size;
      vertices[here * FLOATS + 4] = 1 / size;
      vertices[here * FLOATS + 5] = -along / size;
    });
  });
  return vertices;
};

export const tilesOf = (vertices: Float32Array): Box[] => {
  const [aside, along] = TILES;
  const each = SLOPE_SHEET.length / (aside * along);
  return Array.from({ length: aside * along }, (_, tile) => {
    const low: [number, number, number] = [Infinity, Infinity, Infinity];
    const high: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (const corner of SLOPE_SHEET.subarray(tile * each, (tile + 1) * each))
      for (let axis = 0; axis < 3; axis++) {
        const at = vertices[corner * FLOATS + axis]!;
        low[axis] = Math.min(low[axis]!, at);
        high[axis] = Math.max(high[axis]!, at);
      }
    return { low, high };
  });
};

export const rimOf = (jump: Jump): Vec[] => {
  const side = (way: 1 | -1): Vec[] =>
    Array.from({ length: RUNS + 1 }, (_, k) => {
      const z = mix(jump.foot, 0, k / RUNS);
      return [way * halfWidth(jump, z), jump.ground(z).height + LIFT - BENEATH, z];
    });
  return [...side(-1), ...side(1).toReversed()];
};

export const rampVertices = (jump: Jump): Float32Array => {
  const vertices = new Float32Array((LANES + 1) * (RUNS + 1) * FLOATS);
  const start = jump.foot - 1.5;
  for (let j = 0; j <= RUNS; j++) {
    const z = mix(start, 0, j / RUNS);
    const { height, slope } = jump.ground(z);
    for (let i = 0; i <= LANES; i++)
      vertices.set(
        [mix(-1, 1, i / LANES) * halfWidth(jump, z), height - BENEATH + LIFT * ramp(z, start, jump.foot), z, 0, Math.cos(slope), -Math.sin(slope)],
        (j * (LANES + 1) + i) * FLOATS,
      );
  }
  return vertices;
};

interface Edge {
  readonly x: number;
  readonly z: number;
  readonly faces: readonly [x: number, z: number];
  readonly spreads: readonly [x: number, z: number];
}

export const wallVertices = (jump: Jump): Float32Array => {
  const line = lineOf(jump);
  const vertices = new Float32Array((LAYERS + 1) * AROUND * FLOATS);
  const along = Array.from({ length: RUNS + 1 }, (_, k) => mix(jump.foot, 0, k / RUNS));
  const side = (way: 1 | -1): Edge[] => along.map((z, k) => ({ x: way * halfWidth(jump, z), z, faces: [way, 0], spreads: [way, k === RUNS ? 1 : 0] }));
  const front = Array.from({ length: FRONT + 1 }, (_, k): Edge => {
    const share = mix(-1, 1, k / FRONT);
    return { x: share * LIP_HALF_WIDTH, z: 0, faces: [0, 1], spreads: [Math.trunc(share), 1] };
  });
  [...side(-1), ...front, ...side(1).toReversed()].forEach(({ x, z, faces, spreads }, j) => {
    const top = jump.ground(z).height + LIFT - BENEATH;
    const tall = top - line(z);
    for (let i = 0; i <= LAYERS; i++) {
      const down = i / LAYERS;
      const push = down * tall * WALL_LEAN + SPILL * ramp(down, 0.7, 1) * Math.min(1, tall);
      const lean = mix(WALL_LEAN, 4, ramp(down, 0.6, 1) ** 2);
      const size = Math.hypot(1, lean);
      vertices.set(
        [x + spreads[0] * push, top - down * tall - 0.05 * down, z + spreads[1] * push, faces[0] / size, lean / size, faces[1] / size],
        (j * (LAYERS + 1) + i) * FLOATS,
      );
    }
  });
  return vertices;
};
