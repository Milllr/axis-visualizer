import type { Paint, Palette } from '../look/colours.ts';

const PARTS = {
  jacket: ['cloth', 0.8],
  leftSleeve: ['left', 0.8],
  rightSleeve: ['right', 0.8],
  leftTrouser: ['left', 0.8],
  rightTrouser: ['right', 0.8],
  helmet: ['cloth', 0.3],
  goggles: ['rubber', 0.5],
  lens: ['mirror', 0.05],
  neck: ['black', 0.9],
  leftGlove: ['black', 0.7],
  rightGlove: ['black', 0.7],
  boots: ['shell', 0.35],
  buckles: ['black', 0.4],
  bindings: ['black', 0.4],
  leftSki: ['black', 0.25],
  rightSki: ['black', 0.25],
  leftBase: ['left', 0.2],
  rightBase: ['right', 0.2],
  edges: ['steel', 0.15],
  trim: ['black', 0.5],
  skin: ['skin', 0.6],
  hair: ['hair', 0.8],
  cap: ['black', 0.8],
  sunglasses: ['rubber', 0.1],
  shirt: ['cloth', 0.9],
  leftShirtSleeve: ['left', 0.9],
  rightShirtSleeve: ['right', 0.9],
  leftShorts: ['shorts', 0.9],
  rightShorts: ['shorts', 0.9],
  leftSock: ['cloth', 0.9],
  rightSock: ['cloth', 0.9],
  hood: ['cloth', 0.85],
} as const satisfies Readonly<Record<string, readonly [paint: Paint, roughness: number]>>;

const at = (part: keyof typeof PARTS): number => Object.keys(PARTS).indexOf(part);

export const NUMBERS = {
  PARTS: Object.keys(PARTS).length,
  CUTS: at('rightTrouser') + 1,
  LENS: at('lens'),
  FIRST_OF_SKI: at('leftSki'),
  LEFT_BASE: at('leftBase'),
  RIGHT_BASE: at('rightBase'),
  LAST_OF_SKI: at('edges'),
  SHIRT: at('shirt'),
} as const;

export const kit = (palette: Palette): Float32Array => new Float32Array(Object.values(PARTS).flatMap(([paint, roughness]) => [...palette[paint], roughness]));
