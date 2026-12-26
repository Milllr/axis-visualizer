import assert from 'node:assert/strict';
import { test } from 'node:test';
import { jumpOf } from '../src/trick/jump.ts';
import { BENEATH, FOOT_HALF_WIDTH, groundOf } from '../src/world/floor.ts';
import { SLOPE_SHEET, slopeVertices, tilesOf } from '../src/world/hill.ts';
import { looking, perspective, project, times, touches } from '../src/world/matrix.ts';

const FLOATS = 6;
const IN_VIEW = 45;
const SKIPS = 41;

test('the hill that is drawn is the hill the camera knows', () => {
  for (const table of [6, 11, 29]) {
    const jump = jumpOf(table);
    const vertices = slopeVertices(jump);
    const ground = groundOf({ place: 'snow', table });
    let [worst, where] = [0, ''];
    for (let i = 0; i < SLOPE_SHEET.length; i += 3) {
      const middle = (axis: number): number => [0, 1, 2].reduce((sum, corner) => sum + vertices[SLOPE_SHEET[i + corner]! * FLOATS + axis]! / 3, 0);
      const [x, y, z] = [middle(0), middle(1), middle(2)];
      if (Math.abs(x) < FOOT_HALF_WIDTH || Math.abs(x) > IN_VIEW || z < jump.from - IN_VIEW || z > jump.to) continue;
      const off = Math.abs(y + BENEATH - ground(x, z));
      if (off > worst) [worst, where] = [off, `${x.toFixed(0)} aside, ${z.toFixed(0)} along`];
    }
    assert.ok(worst < 0.07, `table ${table}: ${(worst * 100).toFixed(0)} cm apart, ${where}`);
  }
});

test('no tile of the hill is left out while any of it is in view', () => {
  const vertices = slopeVertices(jumpOf(11));
  const tiles = tilesOf(vertices);
  const each = SLOPE_SHEET.length / tiles.length;
  const lens = perspective({ height: 0.29, aspect: 0.9, shift: 0.15, lift: 0.2, near: 0.1, far: 700 });
  let hidden = 0;
  for (let turn = 0; turn < 360; turn += 20)
    for (const [far, up, along] of [[7, 3, -4], [7, 6, 14], [30, 12, 6]] as const) {
      const angle = (turn * Math.PI) / 180;
      const view = times(lens, looking([-Math.cos(angle) * far, up, along + Math.sin(angle) * far], [0, 1, along]));
      for (const seen of [[-1, 1], [-1, -0.7], [0.6, 1]] as const)
        tiles.forEach((tile, i) => {
          if (touches(view, tile, seen)) return;
          hidden++;
          for (let k = i * each; k < (i + 1) * each; k += SKIPS) {
            const at = SLOPE_SHEET[k]! * FLOATS;
            const [x, , deep] = project(view, [vertices[at]!, vertices[at + 1]!, vertices[at + 2]!]);
            assert.ok(deep <= 0 || x <= seen[0] || x >= seen[1], `tile ${i} is missing at ${turn}`);
          }
        });
    }
  assert.ok(hidden > 2000, `only ${hidden} tiles skipped`);
});
