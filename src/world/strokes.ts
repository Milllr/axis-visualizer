import { type Vec, add, clamp, mix, scale } from '../math.ts';
import { RATE } from '../trick/course.ts';
import { type Frame, type Take, centreAt, crownAt } from '../trick/take.ts';

export const LONGEST = 128;

export interface Stroke {
  readonly points: Float32Array;
  readonly tail: number;
  readonly solid: number;
  readonly strength: number;
}

const ROD = { below: 1.1, above: 1.45, least: 0.9, thick: 0.014, head: 0.16, wide: 0.048 } as const;
const LEVEL = 0.1;
const SWEEP = { seconds: 1.1, thin: 0.004, thick: 0.03 } as const;

const stroke = (points: readonly (readonly [Vec, number])[], style: Omit<Stroke, 'points'>): Stroke => ({
  points: new Float32Array(points.flatMap(([at, half]) => [...at, half])),
  ...style,
});

export const axisStroke = ({ momentum }: Take, { centre }: Frame, strength: number, reach: number): Stroke => {
  const up = momentum[1] < -LEVEL ? -1 : 1;
  const above = clamp(reach - ROD.head, ROD.least, ROD.above);
  const at = (along: number): Vec => add(centre, scale(momentum, along * up));
  return stroke(
    [
      [at(-Math.min(ROD.below, above)), ROD.thick],
      [at(above), ROD.thick],
      [at(above + 1e-4), ROD.wide],
      [at(above + ROD.head), 0.001],
    ],
    { tail: 0, solid: 1, strength },
  );
};

export const sweepStroke = (take: Take, { time, centre }: Frame, strength: number): Stroke[] => {
  const now = Math.max(time, 0);
  const first = Math.ceil(Math.max(now - SWEEP.seconds, 0) * RATE);
  const count = Math.floor(now * RATE) - first + 1;
  if (count < 3 || !strength) return [];
  const times = [...Array.from({ length: count }, (_, k) => (first + k) / RATE), now];
  const points = times.map((at) => [add(centre, crownAt(take, at)), mix(SWEEP.thick, SWEEP.thin, (now - at) / SWEEP.seconds)] as const);
  return [stroke(points, { tail: 1, solid: 0, strength })];
};

export const pathStroke = (take: Take): Stroke => {
  const points = Array.from({ length: LONGEST }, (_, k) => [centreAt(take, (take.flight * k) / (LONGEST - 1)), 0.008] as const);
  return stroke(points, { tail: 0, solid: 0, strength: 1 });
};
