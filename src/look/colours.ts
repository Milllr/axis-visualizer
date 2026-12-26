import type { Vec } from '../math.ts';

const PAINTS = [
  'axis',
  'black',
  'cloth',
  'grass',
  'hair',
  'haze',
  'left',
  'mirror',
  'pads',
  'right',
  'rubber',
  'shell',
  'shorts',
  'skin',
  'steel',
  'straw',
] as const;
export type Paint = (typeof PAINTS)[number];
export interface Glass {
  readonly tint: Vec;
  readonly strength: number;
}
export interface Palette extends Readonly<Record<Paint, Vec>> {
  readonly glass: Glass;
}

const linear = (channel: number): number => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);

export const palette = (): Palette => {
  const tokens = getComputedStyle(document.documentElement);
  const token = (name: string): string => tokens.getPropertyValue(`--${name}`).trim();
  const shown = (name: string): Vec => {
    const hex = token(name);
    const channel = (at: number): number => Number.parseInt(hex.slice(at, at + 2), 16) / 255;
    return [channel(1), channel(3), channel(5)];
  };
  const read = (paint: Paint): Vec => {
    const [red, green, blue] = shown(paint);
    return [linear(red), linear(green), linear(blue)];
  };
  const paints = Object.fromEntries(PAINTS.map((paint) => [paint, read(paint)])) as Record<Paint, Vec>;
  return { ...paints, glass: { tint: shown('glass'), strength: Number(token('frost')) } };
};
