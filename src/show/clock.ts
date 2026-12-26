import type { Phase } from '../trick/coach.ts';
import type { Take } from '../trick/take.ts';

export const FIRST = -1.2;
export const LAST = 2;
export const LIP = 0;
export const LANDING = 1;

export const STOPS: Readonly<Record<Phase, number>> = { set: -0.42, pop: 0, throw: 0.13, air: 0.47, spot: 0.74, land: 1.12 };
export const PHASES = Object.keys(STOPS) as Phase[];

export const secondsOf = ({ flight }: Pick<Take, 'flight'>, moment: number): number =>
  moment < LIP ? moment : moment < LANDING ? moment * flight : flight + moment - LANDING;

export const momentOf = ({ flight }: Pick<Take, 'flight'>, seconds: number): number =>
  seconds < 0 ? seconds : seconds < flight ? seconds / flight : LANDING + seconds - flight;

export const advance = (moment: number, seconds: number, longest: Pick<Take, 'flight'>): number => {
  const next = momentOf(longest, secondsOf(longest, moment) + seconds);
  return next > LAST ? FIRST : next;
};

export const phaseAt = (moment: number): Phase =>
  PHASES.reduce((best, name) => (Math.abs(STOPS[name] - moment) < Math.abs(STOPS[best] - moment) ? name : best));

export const nextStop = (moment: number, way: 1 | -1): number => {
  const ahead = PHASES.map((name) => STOPS[name]).filter((at) => (at - moment) * way > 0.01);
  return (way > 0 ? ahead[0] : ahead.at(-1)) ?? (way > 0 ? FIRST : LAST);
};
