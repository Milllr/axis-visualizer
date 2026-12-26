import { RADIANS, type Vec } from '../math.ts';
import type { Palette } from '../look/colours.ts';

const SUN = { around: -178 * RADIANS, up: 25 * RADIANS } as const;
const sun: Vec = [Math.cos(SUN.around) * Math.cos(SUN.up), Math.sin(SUN.up), Math.sin(SUN.around) * Math.cos(SUN.up)];

export const day = ({ haze }: Palette) => ({
  sun,
  sunlight: [0.86, 0.8, 0.7],
  skylight: [0.33, 0.42, 0.58],
  bounce: [0.5, 0.53, 0.58],
  haze,
  dye: [0.05, 0.3, 0.55],
});
