import type { Vec } from '../math.ts';
import type { Glass } from '../look/colours.ts';
import type { Painter, Program, Target } from './gl.ts';
import { project } from './matrix.ts';
import { type Picture, UNIT } from './scene.ts';
import blurFragment from './shaders/blur.frag?raw';
import frostFragment from './shaders/frost.frag?raw';
import glowFragment from './shaders/glow.frag?raw';
import wholeVertex from './shaders/whole.vert?raw';

const SMALLER = 8;
const FAR_OFF = 1e5;
const BRIGHT = 0.7;

export interface Optics {
  readonly over: (pictures: readonly Picture[], redraw: (into: Target, smaller: number) => void) => void;
}

export const optics = ({ gl, program, target, bind, drop }: Painter, sun: Vec, { tint, strength }: Glass): Optics => {
  const blurs = program(wholeVertex, blurFragment);
  const veils = program(wholeVertex, glowFragment);
  const frosts = program(wholeVertex, frostFragment);
  const empty = gl.createVertexArray();
  let small: readonly [scene: Target, half: Target, glow: Target] | undefined;

  const sized = (): NonNullable<typeof small> => {
    const width = Math.ceil(gl.drawingBufferWidth / SMALLER);
    const height = Math.ceil(gl.drawingBufferHeight / SMALLER);
    if (small?.[0].width === width && small[0].height === height) return small;
    small?.forEach(drop);
    const made = (deep: boolean): Target => target(UNIT.soft, width, height, gl.RGBA8, deep);
    small = [made(true), made(false), made(false)];
    return small;
  };

  const fill = (): void => {
    gl.bindVertexArray(empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const blur = (from: Target, half: Target, into: Target, lowest: number): void => {
    for (const [source, goal, step, floor] of [
      [from, half, [1 / from.width, 0], lowest],
      [half, into, [0, 1 / from.height], 0],
    ] as const) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, goal.buffer);
      bind(UNIT.soft, source.map);
      blurs.use({ from: UNIT.soft, step, lowest: floor });
      fill();
    }
  };
  const lay = (layer: Program, map: Target, pictures: readonly Picture[], shown: (picture: Picture) => Readonly<Record<string, number | readonly number[]>>, tall: (picture: Picture) => number): void => {
    bind(UNIT.soft, map.map);
    for (const picture of pictures) {
      gl.scissor(picture.area.x, picture.area.y, picture.area.width - picture.melts[1], tall(picture));
      layer.use({ from: UNIT.soft, size: [gl.drawingBufferWidth, gl.drawingBufferHeight], ...shown(picture) });
      fill();
    }
  };

  return {
    over: (pictures, redraw) => {
      const [scene, half, glow] = sized();
      redraw(scene, SMALLER);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.SCISSOR_TEST);
      gl.viewport(0, 0, scene.width, scene.height);
      blur(scene, half, glow, BRIGHT);
      blur(scene, half, scene, 0);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.enable(gl.SCISSOR_TEST);
      lay(frosts, scene, pictures, () => ({ tint, strength }), ({ glass }) => glass);
      gl.enable(gl.BLEND);
      gl.blendFuncSeparate(gl.ONE_MINUS_DST_COLOR, gl.ONE, gl.ZERO, gl.ONE);
      lay(veils, glow, pictures, ({ area, sight }) => {
        const [x, y, depth] = project(sight.turn, sun);
        const seen = depth > 0.02;
        return { sunAt: seen ? [area.x + (x * 0.5 + 0.5) * area.width, area.y + (y * 0.5 + 0.5) * area.height] : [FAR_OFF, FAR_OFF], reach: area.height };
      }, ({ area }) => area.height);
      gl.disable(gl.BLEND);
      gl.enable(gl.DEPTH_TEST);
    },
  };
};
