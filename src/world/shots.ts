import { RADIANS, type Vec, add, mix, mixVec, ramp } from '../math.ts';
import { type Frame, type Take, moved, newFrame, seek } from '../trick/take.ts';
import { LANDING, LIP, secondsOf } from '../show/clock.ts';
import { type Area, LOOKS_UP, type Pane, type Player, type Plot } from '../show/layout.ts';
import { type Show, VIEWS } from '../show/show.ts';
import type { Standpoint } from '../show/tripod.ts';
import { HALF_TALL, type Way, frameUp, lowered, sagOf, see, summitAt } from './camera.ts';
import { lowest } from './floor.ts';
import { type Pair, project } from './matrix.ts';
import { SUMMITS } from './range.ts';
import type { Picture } from './scene.ts';
import { type Ridge, type Roll, UNMOVED, flat, joined, jointOf, meeting, ridgeAt, rollOff } from './seam.ts';
import { type Stroke, axisStroke, pathStroke, sweepStroke } from './strokes.ts';

const STEP_BACK = 0.55;
const MELT = 0.16;
const PRINT_EVERY = 0.27;
const TRAIL = 5.2;
const MOST_PRINTS = 12;
const SPUN = 0.86;
const SKIS: Vec = [0, -0.85, 0];
const SKIS_DEEP = 0.4;

const printed = new WeakMap<Take, readonly Frame[]>();
const printsOf = (take: Take): readonly Frame[] => {
  const known = printed.get(take);
  if (known) return known;
  const count = Math.min(MOST_PRINTS, Math.max(4, Math.round(take.flight / PRINT_EVERY) + 1));
  const prints = Array.from({ length: count }, (_, i) => seek(take, (take.flight * i) / (count - 1), newFrame()));
  printed.set(take, prints);
  return prints;
};

const strokesOf = (take: Take, frame: Frame, prints: readonly Frame[], { layers, moment }: Show, reach: number): Stroke[] => {
  const on = (layer: Show['layers'][number]): boolean => layers.includes(layer);
  const flying = ramp(moment, LIP - 0.05, LIP + 0.03) * (1 - ramp(moment, LANDING - 0.01, LANDING + 0.06));
  return [
    ...(on('path') ? [pathStroke(take)] : []),
    ...(on('sweep') ? sweepStroke(take, frame, 1 - ramp(moment, SPUN, LANDING)) : []),
    ...(on('axis') ? prints.map((print) => axisStroke(take, print, 1, reach)) : []),
    ...(on('axis') && flying ? [axisStroke(take, frame, flying, reach)] : []),
  ];
};

export const shoot = (players: readonly Player[], plots: readonly Plot[], { width, height, dense }: Pane, show: Show, { wide, up, peak, clear, ...view }: Standpoint): Picture[] => {
  const home: Way = { yaw: mix(VIEWS.tight.yaw, VIEWS.wide.yaw, wide), pitch: mix(VIEWS.tight.pitch, VIEWS.wide.pitch, wide) };
  const turned = (1 - Math.cos((view.yaw - home.yaw) * RADIANS)) / 2;
  const isOpen = ({ width: wide, height: tall }: Area): boolean => wide >= 1 && tall >= 1;
  const meets = (i: number): boolean => {
    const [left, right] = [plots[i], plots[i + 1]];
    const ground = players[i]?.take?.place;
    return !!left && !!right && !!ground && ground === players[i + 1]?.take?.place && isOpen(left.area) && isOpen(right.area) && left.area.y === right.area.y;
  };
  const melting = (i: number): number =>
    meets(i) && players[i]!.take!.place === 'snow' ? Math.ceil(Math.min(plots[i]!.area.width, plots[i + 1]!.area.width) * dense * MELT) : 0;
  const framed = players.flatMap(({ take, frame }, i) => {
    const { area, covered } = plots[i]!;
    if (!take || !isOpen(area)) return [];
    const from = Math.round(area.x * dense);
    const bottom = Math.round((height - area.y - area.height) * dense);
    const own = Math.round((area.x + area.width) * dense) - from;
    const over = melting(i);
    const across = own + over;
    const tall = Math.round((height - area.y) * dense) - bottom;
    seek(take, secondsOf(take, show.moment), frame);
    const past = show.layers.includes('sequence') ? printsOf(take).filter(({ time }) => time <= frame.time) : [];
    const prints = take.place === 'snow' ? past : past.map((print) => moved(print, (print.time - frame.time) * TRAIL));
    const free = 1 - covered / area.height;
    const { target, away } = frameUp(take, frame.centre, view, own / tall, free, wide);
    const stands = away * (1 + STEP_BACK * up);
    const near = lowered(take, frame.centre[2]);
    const sag = (near.sag * free + sagOf(away, free)) * (1 - wide) * (1 - up);
    const reach = stands * HALF_TALL * Math.min(own / tall, free * (1 - LOOKS_UP * up));
    const { swing, sink } = summitAt(take.place, home, width / area.height, 1 - (2 * peak + covered) / area.height, (2 * clear) / width - 1);
    const way: Way = { yaw: view.yaw + near.yaw * (1 - wide), pitch: view.pitch + near.pitch * (1 - wide) };
    const lift = (up * LOOKS_UP * (area.height - covered) - covered) / area.height + sag;
    const sight = see(
      way,
      mixVec(target, frame.centre, up * (1 - wide)),
      stands,
      { yaw: view.yaw + swing, pitch: view.pitch },
      {
        aspect: across / tall,
        aside: over / across,
        shift: (from * 2 + across - width * dense) / across,
        lift,
        sink: sink + SUMMITS[take.place].behind * turned - sag,
      },
      (eye) => lowest(take, eye, mixVec(add(frame.centre, SKIS), target, wide)),
    );
    const rider = project(sight.view, frame.centre)[2] + SKIS_DEEP;
    const line = (across: number): Ridge => ridgeAt(take, sight, across / tall, lift, rider);
    const picture = {
      area: { x: from, y: bottom, width: across, height: tall },
      glass: Math.round(Math.min(covered, area.height) * dense),
      place: take.place,
      table: take.table,
      frames: [frame, ...prints] as const,
      strokes: strokesOf(take, frame, prints, show, reach),
      melts: [melting(i - 1), over] as const,
      rider,
      sight,
    };
    const ridges = {
      left: meets(i - 1) ? line(-own) : undefined,
      within: melting(i - 1) ? line(2 * melting(i - 1) - own) : undefined,
      right: meets(i) ? line(own) : undefined,
    };
    return [{ picture, ridges }];
  });
  const seams = framed.map(({ picture, ridges: { right } }, i) => {
    const next = framed[i + 1];
    return right && next?.ridges.left && meeting([right, picture.rider], [next.ridges.left, next.picture.rider]);
  });
  const joints = framed.map(({ picture: { area, melts, rider }, ridges: { within } }, i) => {
    const shifts = [seams[i - 1]?.shifts[1] ?? UNMOVED, seams[i]?.shifts[0] ?? UNMOVED] as const;
    const rise = (x: number): ((deep: number) => number) => joined(shifts, jointOf(area.width, melts[1], rider), x);
    const [entry, exit] = [(2 * melts[0]) / area.width, (2 * melts[1]) / area.width];
    return { shifts, rise, entry, exit, inside: within?.exactly(rise(entry - 1))[0] ?? 0 };
  });
  return framed.map(({ picture }, i): Picture => {
    const { shifts, rise, entry, exit, inside } = joints[i]!;
    const roll = (way: 1 | -1, wide: number, ends: () => Pair): Roll => (wide ? rollOff(picture.table, picture.sight, way, wide, rise, ends()) : flat(way));
    return {
      ...picture,
      shifts,
      rolls: [roll(-1, entry, () => [inside, seams[i - 1]!.level]), roll(1, exit, () => [seams[i]!.level, joints[i + 1]!.inside])],
    };
  });
};
