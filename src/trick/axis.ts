import { LEFT, type Quat, RADIANS, UP, type Vec, compose, cross, mixQuat, ramp, rotate, turn, unit } from '../math.ts';
import { type Trick, degrees, kindOf } from './language.ts';

const REVERSED = turn(UP, Math.PI);

export interface Axis {
  readonly momentum: Vec;
  readonly felt: Vec;
  readonly drop: Vec;
  readonly over: number;
  readonly twists: readonly number[];
  readonly facing: (dips: number, twist: number, air: number, lip: number, slope: number) => Quat;
}

export const axisOf = (trick: Trick): Axis => {
  const kind = kindOf(trick.family);
  const tilt = (kind.tilt + (trick.family === 'cork' && trick.corks.length > 1 ? 4 : 0)) * RADIANS;
  const share = kind.roll * 90 * RADIANS;
  const way = kind.back ? -1 : 1;
  const thrown: Vec = [way * Math.sin(tilt) * Math.cos(share), Math.cos(tilt), way * Math.sin(tilt) * Math.sin(share)];
  const reversed = trick.switch ? REVERSED : turn(UP, 0);
  const asFaced = kind.counted === 'flips';
  const momentum = unit(asFaced ? rotate(reversed, thrown) : thrown);
  const felt = rotate(reversed, momentum);
  const sideways = cross(UP, momentum);
  const set = turn(unit(sideways, LEFT), kind.lean * RADIANS);
  const inverts = kind.tilt > 0;
  return {
    momentum,
    felt,
    drop: cross(felt, UP),
    over: inverts ? trick.corks.length : 0,
    twists: inverts ? trick.corks.map((cork) => (cork - 360) * RADIANS) : [degrees(trick) * RADIANS],
    facing: (dips, twist, air, lip, slope) => {
      const leaving = mixQuat(turn(LEFT, -lip), set, ramp(air, 0, 0.26));
      const stance = mixQuat(leaving, turn(LEFT, -slope), ramp(air, 0.66, 1));
      return compose(compose(turn(momentum, dips), stance), compose(turn(UP, twist), reversed));
    },
  };
};
