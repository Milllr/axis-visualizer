import { type Quat, LEFT, RADIANS, UP, type Vec, add, clamp, compose, mix, ramp, rotate, sub, turn, undo, unit } from '../math.ts';
import { CHEST, HEAD, type Joints, assemble, on } from './body.ts';
import { TICK } from './course.ts';
import type { Trick } from './language.ts';

const NECK_TURNS = 76;
const NECK_NODS = 46;
const CAN_SEE = 112;
const FOLLOWS = 1 - Math.exp(-TICK / 0.055);

export interface Look {
  readonly yaw: number;
  readonly nod: number;
}

const headFrom = ({ yaw, nod }: Look): Quat => compose(turn(UP, yaw * RADIANS), turn(LEFT, nod * RADIANS));

export const gazer = (trick: Trick, flight: number, touchdown: Vec) => {
  let look: Look = { yaw: trick.switch ? -NECK_TURNS : 0, nod: 0 };
  let seen = false;
  return (joints: Joints, aim: Quat, root: Vec, time: number, lead: Look): Quat => {
    const body = assemble(joints);
    const eyes = add(root, rotate(aim, on(body, HEAD, [0, 0.15, 0.05])));
    const past = Math.max(0, time - flight);
    const target: Vec = time <= 0 ? [0, 0.4, Math.max(4, eyes[2] + 5)] : add(touchdown, [0, 0, past > 0 ? 14 + past * 10 : 1.5]);
    const away = rotate(undo(compose(aim, body.aim[CHEST]!)), unit(sub(target, eyes)));
    const side = Math.atan2(away[0], away[2]) / RADIANS;
    const down = Math.asin(clamp(-away[1], -1, 1)) / RADIANS;
    const visible = Math.abs(side) < CAN_SEE;
    const spotting = time <= 0 ? 1 - ramp(time, -0.18, 0) : ramp(time / flight, 0.5, 0.62);
    if (time > 0 && time / flight < 0.5) seen = false;
    else if (visible) seen = true;
    const over = seen || time <= 0 ? -NECK_TURNS : lead.yaw;
    const found: Look = visible
      ? { yaw: clamp(side, -NECK_TURNS, NECK_TURNS), nod: clamp(down, -NECK_NODS, NECK_NODS) }
      : { yaw: over, nod: 6 };
    look = {
      yaw: mix(look.yaw, mix(lead.yaw, found.yaw, spotting), FOLLOWS),
      nod: mix(look.nod, mix(lead.nod, found.nod, spotting), FOLLOWS),
    };
    return headFrom(look);
  };
};
