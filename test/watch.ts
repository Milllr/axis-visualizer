import { FORWARD, type Quat, type Vec, add, rotate, sub } from '../src/math.ts';
import { BONES, HEAD, LIMBS, SHOE, SKI, SPAN, type Side, skiShape } from '../src/trick/body.ts';
import { hear } from '../src/trick/language.ts';
import { type Frame, type Place, type Take, bake, boneAt, newFrame, seek } from '../src/trick/take.ts';

export const BOTH = ['L', 'R'] as const;

export const watch = (words: string, place: Place = 'snow'): Take => {
  const { trick } = hear(words);
  if (!trick) throw new Error(`nobody calls a trick "${words}"`);
  return bake(trick, place);
};

export const frameAt = (take: Take, time: number): Frame => seek(take, time, newFrame());

export function* frames(take: Take, from = take.start, to = take.end, rate = 120): Generator<Frame> {
  const frame = newFrame();
  for (let time = from; time <= to; time += 1 / rate) yield seek(take, time, frame);
}

const from = ({ bones }: Frame, bone: number, off: Vec): Vec => {
  const { aim, at } = boneAt(bones, bone);
  return add(at, rotate(aim, off));
};

export const aims = ({ bones }: Frame): Quat[] => BONES.map((_, bone) => boneAt(bones, bone).aim);
export const jointsAroundCentre = ({ bones, centre }: Frame): Vec[] => BONES.map((_, bone) => sub(boneAt(bones, bone).at, centre));
export const headAt = ({ bones }: Frame): Vec => boneAt(bones, HEAD).at;
export const eyesAhead = ({ bones }: Frame): Vec => rotate(boneAt(bones, HEAD).aim, FORWARD);
export const handAt = (frame: Frame, hand: Side): Vec => from(frame, LIMBS[hand].hand, [0, -SPAN.hand, 0]);
export const skiAt = (frame: Frame, ski: Side, along: number): Vec => from(frame, LIMBS[ski].foot, [0, SKI.sole + skiShape(along - SKI.mount).rise, along]);
export const shoeAt = (frame: Frame, foot: Side, along: number): Vec => from(frame, LIMBS[foot].foot, [0, SHOE.sole, along]);
