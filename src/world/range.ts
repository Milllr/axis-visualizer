import type { Place } from '../trick/take.ts';

export interface Span {
  readonly from: number;
  readonly to: number;
  readonly soft: number;
}

export const SPANS = {
  front: { from: -62, to: 16, soft: 5 },
  right: { from: 11, to: 84.25, soft: 0 },
  behindRight: { from: 84, to: 157.25, soft: 0 },
  behindLeft: { from: 157, to: 230.25, soft: 0 },
  left: { from: 230, to: 303, soft: 0 },
} as const satisfies Readonly<Record<string, Span>>;
export const HEIGHTS = [-14, 22] as const;

export const SUMMITS: Readonly<Record<Place, { readonly around: number; readonly up: number; readonly behind: number }>> = {
  snow: { around: -33.6, up: 15.6, behind: 0.1 },
  trampoline: { around: -34.2, up: 12.6, behind: 0.4 },
};
