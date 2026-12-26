import type { Vec } from '../math.ts';
import type { Frame, Place } from '../trick/take.ts';
import type { Area } from '../show/layout.ts';
import type { Sight } from './camera.ts';
import type { Painter, Target, Uniform } from './gl.ts';
import type { Matrix, Pair } from './matrix.ts';
import { type Roll, type Shifts, jointOf } from './seam.ts';
import type { Stroke } from './strokes.ts';

export const UNIT = { grain: 0, nearShadow: 1, stillShadow: 2, graphic: 3, photo: 4, strokes: 5, soft: 6 } as const;

export interface Picture {
  readonly area: Area;
  readonly glass: number;
  readonly sight: Sight;
  readonly rider: number;
  readonly place: Place;
  readonly table: number;
  readonly frames: readonly [Frame, ...Frame[]];
  readonly strokes: readonly Stroke[];
  readonly melts: Pair;
  readonly shifts: Shifts;
  readonly rolls: readonly [left: Roll, right: Roll];
}

export const joining = ({ area, melts, rider, shifts: [left, right] }: Picture): Readonly<Record<string, Uniform>> => ({
  moves: [left.move, right.move],
  overs: [left.over, right.over],
  ...jointOf(area.width, melts[1], rider),
});

export interface Scene {
  readonly paint: Painter;
  readonly sampled: Readonly<Record<string, Uniform>>;
  readonly lightFrom: (middle: Vec, radius: number) => Matrix;
  readonly shade: (unit: number, draw: () => void) => Target;
}

interface Pass {
  readonly seen: Pair;
  readonly quick: boolean;
}

export interface Ground {
  readonly ready: () => void;
  readonly prepare: (picture: Picture) => void;
  readonly draw: (picture: Picture, pass: Pass & { readonly nearLight: Matrix }) => void;
  readonly mark?: (picture: Picture, pass: Pass) => void;
}
