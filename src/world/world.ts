import { RADIANS, type Vec, add, distance, scale } from '../math.ts';
import type { Palette } from '../look/colours.ts';
import { MOST_COLUMNS } from '../show/show.ts';
import type { Pane } from '../show/layout.ts';
import type { Place } from '../trick/take.ts';
import type { Sector } from './art.ts';
import { day } from './day.ts';
import { type Target, define, painter } from './gl.ts';
import { optics } from './optics.ts';
import { sheet } from './hill.ts';
import { NUMBERS, kit } from './kit.ts';
import { type Matrix, looking, parallel, times } from './matrix.ts';
import { park } from './park.ts';
import { HEIGHTS } from './range.ts';
import { type Ground, type Picture, type Scene, UNIT } from './scene.ts';
import backdropFragment from './shaders/backdrop.frag?raw';
import backdropVertex from './shaders/backdrop.vert?raw';
import grainFragment from './shaders/grain.frag?raw';
import light from './shaders/light.glsl?raw';
import shadowFragment from './shaders/shadow.frag?raw';
import skierFragment from './shaders/skier.frag?raw';
import skierVertex from './shaders/skier.vert?raw';
import strokeFragment from './shaders/stroke.frag?raw';
import strokeVertex from './shaders/stroke.vert?raw';
import wholeVertex from './shaders/whole.vert?raw';
import { POSE, POSES_FLOATS, type Skier, middleOf, skierFrom, writePose } from './skier.ts';
import { LONGEST } from './strokes.ts';
import { yard } from './yard.ts';

const MOST_STROKES = 16;
const GRAIN = 256;
const SHADOW = 1024;
const PARTS = [24, 12] as const;
const BEHIND_BODY = 0.3;
const FINE = 75;
const SHARP = 1e-3;

interface Dressed {
  readonly skier: Skier;
  readonly range: { readonly map: WebGLTexture; readonly span: readonly number[]; readonly fade: number }[];
}

export type World = Awaited<ReturnType<typeof createWorld>>;

export const createWorld = async ({ canvas, palette, print }: { readonly canvas: OffscreenCanvas; readonly palette: Palette; readonly print: ImageBitmap }) => {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, stencil: true, powerPreference: 'high-performance' });
  if (!gl) throw new Error('no webgl2');
  const paint = painter(gl);
  const { program, mesh, bind, texture, target } = paint;
  const today = day(palette);

  const lightFrom = (middle: Vec, radius: number): Matrix => times(parallel(radius, 0, 60), looking(add(middle, scale(today.sun, 30)), middle));
  const shadeInto = ({ buffer, width, height }: Target, draw: () => void): void => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.viewport(0, 0, width, height);
    gl.disable(gl.SCISSOR_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2);
    draw();
    gl.disable(gl.POLYGON_OFFSET_FILL);
  };
  const scene: Scene = {
    paint,
    lightFrom,
    sampled: { ...today, grain: UNIT.grain, nearShadow: UNIT.nearShadow, stillShadow: UNIT.stillShadow },
    shade: (unit, draw) => {
      const shadow = target(unit, SHADOW, SHADOW, gl.DEPTH_COMPONENT16);
      shadeInto(shadow, draw);
      return shadow;
    },
  };

  const grainer = program(wholeVertex, grainFragment);
  const sized = define({ ...POSE, ...NUMBERS });
  const skiers = program(sized + skierVertex, sized + light + skierFragment);
  const skierShadows = program(sized + skierVertex, shadowFragment);
  const strokes = program(strokeVertex, light + strokeFragment);
  const backdrops = program(backdropVertex, light + backdropFragment);
  const grounds: Readonly<Record<Place, Ground>> = { snow: park(scene), trampoline: yard(scene, palette) };
  const lens = optics(paint, today.sun, palette.glass);
  await paint.ready();

  const empty = gl.createVertexArray();
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);

  const grain = target(UNIT.grain, GRAIN, GRAIN, gl.RGBA8);
  gl.bindFramebuffer(gl.FRAMEBUFFER, grain.buffer);
  gl.viewport(0, 0, GRAIN, GRAIN);
  gl.bindVertexArray(empty);
  grainer.use();
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  texture(UNIT.grain, gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR, () => gl.copyTexImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 0, 0, GRAIN, GRAIN, 0));
  texture(UNIT.graphic, gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR, () =>
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, print),
  );
  texture(UNIT.strokes, gl.CLAMP_TO_EDGE, gl.NEAREST, () => gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, LONGEST, MOST_STROKES));

  const band = mesh(null, 0, [], sheet(PARTS[0] + 1, PARTS[1] + 1));
  const shadows = Array.from({ length: MOST_COLUMNS }, () => target(UNIT.nearShadow, SHADOW, SHADOW, gl.DEPTH_COMPONENT16));

  const poses = new Float32Array(POSES_FLOATS * MOST_COLUMNS);
  const poseBuffer = gl.createBuffer();
  gl.bindBuffer(gl.UNIFORM_BUFFER, poseBuffer);
  gl.bufferData(gl.UNIFORM_BUFFER, poses, gl.DYNAMIC_DRAW);
  const each = poses.byteLength / MOST_COLUMNS;
  const pose = (i: number): void => gl.bindBufferRange(gl.UNIFORM_BUFFER, 0, poseBuffer, i * each, each);

  for (const ground of Object.values(grounds)) ground.ready();
  skiers.use({ ...scene.sampled, graphic: UNIT.graphic, kit: kit(palette) });
  strokes.use({ ...scene.sampled, strokes: UNIT.strokes });
  backdrops.use({ ...today, photo: UNIT.photo, parts: PARTS });
  const dressed = new Map<Place, Dressed>();

  const drawStrokes = ({ sight, strokes: drawn, area }: Picture): void => {
    if (!drawn.length) return;
    gl.activeTexture(gl.TEXTURE0 + UNIT.strokes);
    drawn.forEach(({ points }, row) => gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, row, points.length / 4, 1, gl.RGBA, gl.FLOAT, points));
    gl.bindVertexArray(empty);
    gl.depthMask(false);
    strokes.use({ view: sight.view, eye: sight.eye, pixels: [area.width / 2, area.height / 2] });
    for (const [seen, strength] of [[gl.LEQUAL, 1], [gl.GREATER, BEHIND_BODY]] as const) {
      gl.depthFunc(seen);
      drawn.forEach((stroke, row) => {
        const count = stroke.points.length / 4;
        if (seen === gl.GREATER && !stroke.solid) return;
        strokes.use({ row, count, tail: stroke.tail, solid: stroke.solid, ink: [...palette.axis, stroke.strength * strength] });
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, count * 2);
      });
    }
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
  };

  const behind = (): void => {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE);
  };

  const drawBackdrop = ({ place, sight }: Picture): void => {
    for (const { map, span, fade } of dressed.get(place)!.range) {
      bind(UNIT.photo, map);
      backdrops.use({ turn: sight.turn, span, fade });
      band.draw();
    }
  };

  const hang = ({ image, from, to, soft }: Sector): Dressed['range'][number] => {
    const map = texture(UNIT.photo, gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR, () =>
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image),
    );
    image.close();
    return { map, span: [from, to, ...HEIGHTS].map((degrees) => degrees * RADIANS), fade: (to - from) / Math.max(soft, SHARP) };
  };

  const smallerBy = (picture: Picture, by: number): Picture => {
    const at = (value: number): number => Math.round(value / by);
    const { area: { x, y, width, height }, melts: [before, after] } = picture;
    return {
      ...picture,
      area: { x: at(x), y: at(y), width: at(x + width) - at(x), height: at(y + height) - at(y) },
      melts: [at(x + before) - at(x), at(x + width) - at(x + width - after)],
    };
  };

  const markBand = (quick: boolean) => (picture: Picture): void => {
    const { area, place, melts: [before] } = picture;
    if (!before) return;
    gl.viewport(area.x, area.y, area.width, area.height);
    gl.scissor(area.x, area.y, before, area.height);
    gl.clearStencil(0);
    gl.clear(gl.STENCIL_BUFFER_BIT);
    gl.colorMask(false, false, false, false);
    gl.depthMask(false);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.ALWAYS, 1, 1);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    grounds[place].mark?.(picture, { seen: [-1, (2 * before) / area.width - 1], quick });
    gl.stencilFunc(gl.EQUAL, 1, 1);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    gl.disable(gl.STENCIL_TEST);
    gl.depthMask(true);
    gl.colorMask(true, true, true, true);
  };

  const render = (buffer: WebGLFramebuffer | null, pictures: readonly Picture[], lights: readonly Matrix[], quick: boolean): void => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clearStencil(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST);
    pictures.forEach(markBand(quick));
    pictures.forEach((picture, i) => {
      const { area, sight, frames, place, melts: [before, after] } = picture;
      const only = (from: number, to: number): void => gl.scissor(area.x + from, area.y, to - from, area.height);
      const drawGround = (from: number, to: number): void => {
        only(from, to);
        grounds[place].draw(picture, { nearLight: lights[i]!, seen: [(2 * from) / area.width - 1, (2 * to) / area.width - 1], quick });
      };
      gl.viewport(area.x, area.y, area.width, area.height);
      pose(i);
      bind(UNIT.nearShadow, shadows[i]!.map);
      if (before) {
        only(0, before);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.colorMask(false, false, false, false);
        drawGround(0, before);
        gl.colorMask(true, true, true, true);
        behind();
        drawGround(0, before);
        gl.clear(gl.DEPTH_BUFFER_BIT);
      }
      only(0, area.width);
      gl.disable(gl.BLEND);
      skiers.use({ view: sight.view, eye: sight.eye, nearLight: lights[i]! });
      const { skier } = dressed.get(place)!;
      (!quick && area.height / distance(sight.eye, frames[0].centre) > FINE ? skier.full : skier.light).draw(frames.length);
      drawGround(before, area.width);
      only(0, area.width - after);
      behind();
      drawBackdrop(picture);
      only(0, area.width);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (!quick) drawStrokes(picture);
      gl.disable(gl.BLEND);
    });
  };

  return {
    dress: (place: Place, skier: ArrayBuffer, front: Sector): void => {
      dressed.set(place, { skier: skierFrom(paint, skier), range: [hang(front)] });
    },
    surround: (place: Place, side: Sector): void => {
      dressed.get(place)!.range.push(hang(side));
    },
    draw: (wanted: readonly Picture[], { width, height, dense }: Pane): void => {
      const [across, tall] = [Math.round(width * dense), Math.round(height * dense)];
      if (canvas.width !== across || canvas.height !== tall) Object.assign(canvas, { width: across, height: tall });
      const pictures = wanted.filter(({ place }) => dressed.has(place));
      if (!pictures.length) return;
      pictures.forEach(({ place, frames }, i) => frames.forEach((frame, k) => writePose(poses, i * POSE.MOST + k, dressed.get(place)!.skier.rest, frame)));
      gl.bindBuffer(gl.UNIFORM_BUFFER, poseBuffer);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, poses);
      const lights = pictures.map(({ place, frames }, i) => {
        const middle = middleOf(frames);
        const seen = lightFrom(middle, 1.75 + Math.max(...frames.map(({ centre }) => distance(centre, middle))));
        pose(i);
        shadeInto(shadows[i]!, () => {
          skierShadows.use({ view: seen });
          dressed.get(place)!.skier.light.draw(frames.length);
        });
        return seen;
      });
      for (const picture of pictures) grounds[picture.place].prepare(picture);
      render(null, pictures, lights, false);
      lens.over(pictures, ({ buffer }, smaller) => render(buffer, pictures.map((picture) => smallerBy(picture, smaller)), lights, true));
    },
  };
};
