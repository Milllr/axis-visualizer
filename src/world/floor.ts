import { type Vec, mix, mixVec, ramp } from '../math.ts';
import { type Jump, jumpOf } from '../trick/jump.ts';
import type { Take } from '../trick/take.ts';

const CREST = 22;
const SKIRT = 2;
const GLANCES = 24;
const PAST = 0.35;
const CLEAR = 0.1;
const OVER = { snow: 0.6, trampoline: 0.55 } as const;

export const LAWN = -1.05;
export const GROOMED = 8;
export const BANK = GROOMED + 0.7;
export const FOOT_HALF_WIDTH = 3.3;
export const BENEATH = 0.02;
export const BROW = [11, 0.012] as const;
const fallen = (far: number): number => BROW[1] * Math.max(0, far - BROW[0]) ** 2;

export const lineOf = (jump: Jump): ((z: number) => number) => {
  const { foot, from, to, lip } = jump;
  const bottom = jump.ground(foot).height;
  const top = jump.ground(from + 1);
  const end = jump.ground(to - 1);
  return (z) => {
    if (z < from + 1) {
      const past = from + 1 - z;
      return top.height - Math.tan(top.slope) * past * (1 - past / (2 * CREST));
    }
    if (z > to - 1) return end.height + Math.tan(end.slope) * (z - to + 1) - 0.012 * (z - to + 1) ** 2;
    if (z > foot && z <= 0) return mix(bottom, -lip, ramp(z, foot, 0));
    return jump.ground(z).height;
  };
};

const drift = (x: number, z: number): number => 0.75 * Math.sin(x / 6.3 + 1.4 * Math.sin(z / 11)) * Math.sin(z / 9.1 + x / 23 + 2) + 0.12 * Math.sin(x / 1.9 + z / 2.7);

export const slopeOf = (jump: Jump): ((z: number) => (x: number) => number) => {
  const line = lineOf(jump);
  return (z) => {
    const groomed = line(z);
    const worn = (line(z - 9) + 2 * groomed + line(z + 9)) / 4;
    const banked = 0.35 * ramp(Math.abs(z + 2), 2, 9);
    return (x) => {
      const far = Math.abs(x);
      const wild = ramp(far, GROOMED, GROOMED + 16);
      return mix(groomed, worn, wild) + (wild && wild * drift(x, z)) + banked * Math.exp(-(((far - BANK) / 0.8) ** 2)) - fallen(far);
    };
  };
};

export const groundOf = ({ place, table }: Pick<Take, 'place' | 'table'>): ((x: number, z: number) => number) => {
  if (place === 'trampoline') return (x, z) => LAWN - fallen(Math.hypot(x, z));
  const slope = slopeOf(jumpOf(table));
  return (x, z) => slope(z)(x);
};

const standingOn = ({ place, table }: Take, ground: (x: number, z: number) => number): ((x: number, z: number) => number) => {
  if (place === 'trampoline') return ground;
  const { foot, ground: kicker } = jumpOf(table);
  return (x, z) => {
    const under = ground(x, z);
    if (z < foot || z > SKIRT) return under;
    const near = (1 - ramp(Math.abs(x), FOOT_HALF_WIDTH, FOOT_HALF_WIDTH + SKIRT)) * (1 - ramp(z, 0, SKIRT));
    return Math.max(under, mix(under, kicker(Math.min(z, 0)).height, near));
  };
};

export const lowest = (take: Take, eye: Vec, target: Vec): number => {
  const ground = groundOf(take);
  const solid = standingOn(take, ground);
  const seen = Math.max(target[1], solid(target[0], target[2]) + CLEAR);
  const glances = Array.from({ length: GLANCES }, (_, i) => {
    const share = (i + 1) / GLANCES;
    const [x, , z] = mixVec(target, eye, share);
    return seen + (solid(x, z) - seen) / share + PAST;
  });
  return Math.max(ground(eye[0], eye[2]) + OVER[take.place], ...glances);
};
