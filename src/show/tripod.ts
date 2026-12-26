import { wrapped } from '../math.ts';
import type { View } from './show.ts';
import { type Spring, follow, rest } from './spring.ts';

const HELD = 60;
const EASY = 9;
const CLOSE = 1e-3;

export interface Summit {
  readonly peak: number;
  readonly clear: number;
}

export interface Standpoint extends View, Summit {
  readonly wide: number;
  readonly up: number;
}

export interface Tripod {
  readonly now: () => Standpoint;
  readonly aim: (goal: Partial<Standpoint>) => boolean;
  readonly follow: (seconds: number, held: boolean) => boolean;
}

export const openTripod = (): Tripod => {
  const springs = new Map<string, Spring>();
  const at = (name: keyof Standpoint): number => springs.get(name)!.at;
  return {
    now: () => ({ yaw: at('yaw'), pitch: at('pitch'), zoom: at('zoom'), wide: at('wide'), up: at('up'), peak: at('peak'), clear: at('clear') }),
    aim: (goal) => {
      for (const [name, to] of Object.entries(goal)) {
        const spring = springs.get(name);
        if (spring) spring.to = name === 'yaw' ? spring.at + wrapped(to - spring.at) : to;
        else springs.set(name, rest(to));
      }
      return [...springs.values()].some((spring) => spring.at !== spring.to);
    },
    follow: (seconds, held) => [...springs.values()].reduce((moving, spring) => follow(spring, seconds, held ? HELD : EASY, CLOSE) || moving, false),
  };
};
