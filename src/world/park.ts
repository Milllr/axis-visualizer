import type { Vec } from '../math.ts';
import { jumpOf } from '../trick/jump.ts';
import { FOOT_HALF_WIDTH } from './floor.ts';
import { type Mesh, type Target, type Uniform, define } from './gl.ts';
import { LIP_HALF_WIDTH, RAMP_SHEET, ROUGH_SHEET, SLOPE_SHEET, WALL_SHEET, rampVertices, slopeVertices, tilesOf, wallVertices } from './hill.ts';
import { type Box, type Matrix, type Pair, touches } from './matrix.ts';
import { type Ground, type Picture, type Scene, UNIT, joining } from './scene.ts';
import { HELD, type Roll, flat } from './seam.ts';
import hillock from './shaders/hillock.glsl?raw';
import light from './shaders/light.glsl?raw';
import packedVertex from './shaders/packed.vert?raw';
import shadowFragment from './shaders/shadow.frag?raw';
import snowFragment from './shaders/snow.frag?raw';

const MIDDLE: Vec = [0, -1, -4];
const AROUND = 13;

interface Hill {
  readonly slope: Mesh;
  readonly rough: Mesh;
  readonly tiles: readonly Box[];
  readonly ramp: Mesh;
  readonly wall: Mesh;
  readonly shadow: Target;
  readonly light: Matrix;
}

export const park = ({ paint, shade, lightFrom, sampled }: Scene): Ground => {
  const { gl, program, upload, mesh, bind } = paint;
  const packedSnow = define(HELD) + hillock + packedVertex;
  const snow = program(packedSnow, define({ FOOT_HALF_WIDTH, LIP_HALF_WIDTH }) + light + snowFragment);
  const shadows = program(packedSnow, shadowFragment);
  const marks = program(packedSnow, shadowFragment);
  const packed = [
    { place: 0, size: 3, type: gl.FLOAT, offset: 0 },
    { place: 1, size: 3, type: gl.FLOAT, offset: 12 },
  ];
  const hills = new Map<number, Hill>();

  const raise = (table: number): Hill => {
    const known = hills.get(table);
    if (known) return known;
    const jump = jumpOf(table);
    const vertices = slopeVertices(jump);
    const points = upload(vertices);
    const slope = mesh(points, 24, packed, SLOPE_SHEET);
    const rough = mesh(points, 24, packed, ROUGH_SHEET);
    const ramp = mesh(upload(rampVertices(jump)), 24, packed, RAMP_SHEET);
    const wall = mesh(upload(wallVertices(jump)), 24, packed, WALL_SHEET);
    const seen = lightFrom(MIDDLE, AROUND);
    const shadow = shade(UNIT.stillShadow, () => {
      shadows.use({ view: seen, border: 1, shoulder: 1 });
      ramp.draw();
      wall.draw();
    });
    const hill = { slope, rough, tiles: tilesOf(vertices), ramp, wall, shadow, light: seen };
    hills.set(table, hill);
    return hill;
  };

  const drawHill = ({ sight, table }: Picture, { seen, quick }: { readonly seen: Pair; readonly quick: boolean }): void => {
    const { slope, rough, tiles } = raise(table);
    tiles.forEach((tile, i) => {
      if (touches(sight.view, tile, seen)) (quick ? rough : slope).draw(1, i / tiles.length, (i + 1) / tiles.length);
    });
  };
  const cutAt = ([left, right]: readonly [Roll, Roll]): Readonly<Record<string, Uniform>> => {
    const both = (part: keyof Roll): Pair => [left[part], right[part]];
    return { starts: both('starts'), crest: both('top'), slope: both('slope'), curve: both('curve'), level: both('level'), tilt: both('tilt') };
  };

  return {
    ready: () => snow.use(sampled),
    prepare: ({ table }) => void raise(table),
    mark: (picture, pass) => {
      marks.use({ view: picture.sight.view, ...joining(picture) });
      drawHill(picture, pass);
    },
    draw: (picture, { nearLight, ...pass }) => {
      const { area, sight, table, rolls, melts: [before, after] } = picture;
      const { ramp, wall, shadow, light: stillLight } = raise(table);
      bind(UNIT.stillShadow, shadow.map);
      snow.use({
        view: sight.view,
        eye: sight.eye,
        nearLight,
        stillLight,
        ...joining(picture),
        ...cutAt(rolls),
        jump: [table, jumpOf(table).foot],
        pane: [area.x, area.y, area.width, area.height],
        cut: 0,
      });
      ramp.draw();
      snow.use({ cut: 1 });
      wall.draw();
      snow.use({ cut: 0, ...cutAt([flat(-1, (2 * before) / area.width), flat(1, (2 * after) / area.width)]) });
      gl.enable(gl.STENCIL_TEST);
      drawHill(picture, pass);
      gl.disable(gl.STENCIL_TEST);
    },
  };
};
