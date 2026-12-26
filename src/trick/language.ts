export interface Kind {
  readonly name: string;
  readonly tilt: number;
  readonly roll: number;
  readonly lean: number;
  readonly back: boolean;
  readonly tuck: number;
  readonly totals: readonly number[];
  readonly usual: number;
  readonly counted: 'degrees' | 'flips';
  readonly sided: boolean;
}

const every180 = (from: number, to: number): number[] =>
  Array.from({ length: (to - from) / 180 + 1 }, (_, i) => from + i * 180);

export const KINDS = {
  spin: {
    name: 'spin',
    tilt: 0,
    roll: 0,
    lean: 0,
    back: false,
    tuck: 0.45,
    totals: every180(180, 1440),
    usual: 720,
    counted: 'degrees',
    sided: true,
  },
  cork: {
    name: 'cork',
    tilt: 46,
    roll: 0.4,
    lean: 8,
    back: true,
    tuck: 0.5,
    totals: every180(360, 2160),
    usual: 720,
    counted: 'degrees',
    sided: true,
  },
  bio: {
    name: 'bio',
    tilt: 43,
    roll: 0.4,
    lean: 8,
    back: false,
    tuck: 0.5,
    totals: every180(360, 2160),
    usual: 900,
    counted: 'degrees',
    sided: true,
  },
  misty: {
    name: 'misty',
    tilt: 55,
    roll: 0.35,
    lean: 14,
    back: false,
    tuck: 0.8,
    totals: every180(540, 1620),
    usual: 540,
    counted: 'degrees',
    sided: true,
  },
  rodeo: {
    name: 'rodeo',
    tilt: 65,
    roll: 0.3,
    lean: 10,
    back: true,
    tuck: 0.85,
    totals: every180(360, 1080),
    usual: 540,
    counted: 'degrees',
    sided: true,
  },
  flatspin: {
    name: 'flatspin',
    tilt: 52,
    roll: 0.3,
    lean: 8,
    back: true,
    tuck: 0.35,
    totals: every180(360, 900),
    usual: 360,
    counted: 'degrees',
    sided: true,
  },
  dspin: {
    name: 'd spin',
    tilt: 64,
    roll: 0.25,
    lean: 10,
    back: true,
    tuck: 0.6,
    totals: every180(540, 1080),
    usual: 720,
    counted: 'degrees',
    sided: true,
  },
  backflip: {
    name: 'backflip',
    tilt: 90,
    roll: 0,
    lean: 0,
    back: true,
    tuck: 1,
    totals: [360, 720, 1080],
    usual: 360,
    counted: 'flips',
    sided: false,
  },
  frontflip: {
    name: 'frontflip',
    tilt: 90,
    roll: 0,
    lean: 0,
    back: false,
    tuck: 1,
    totals: [360, 720, 1080],
    usual: 360,
    counted: 'flips',
    sided: false,
  },
  lincoln: {
    name: 'lincoln loop',
    tilt: 90,
    roll: 1,
    lean: 0,
    back: true,
    tuck: 0.45,
    totals: [360, 720, 1080],
    usual: 360,
    counted: 'flips',
    sided: true,
  },
} as const satisfies Record<string, Kind>;

export type Family = keyof typeof KINDS;
export const FAMILIES = Object.keys(KINDS) as Family[];
export const kindOf = (family: Family): Kind => KINDS[family];

export const GRABS = {
  none: 'no grab',
  safety: 'safety',
  mute: 'mute',
  tail: 'tail',
  japan: 'japan',
  truck: 'truck driver',
  blunt: 'blunt',
  critical: 'critical',
  stale: 'stale',
  cuban: 'cuban',
  nose: 'nose',
} as const;
export type Grab = keyof typeof GRABS;

export interface Trick {
  readonly family: Family;
  readonly corks: readonly number[];
  readonly side: 'left' | 'right';
  readonly switch: boolean;
  readonly grab: Grab;
  readonly lead: boolean;
}

export const COUNTS = ['single', 'double', 'triple'] as const;
const LEAST = 360;

const sum = (corks: readonly number[]): number => corks.reduce((all, cork) => all + cork, 0);
export const degrees = (trick: Trick): number => sum(trick.corks);
export const landsSwitch = (trick: Trick): boolean =>
  (kindOf(trick.family).counted === 'degrees' && degrees(trick) % 360 !== 0) !== trick.switch;

export const mostCorks = (family: Family, total: number): number =>
  family === 'spin' ? 1 : Math.min(COUNTS.length, Math.floor(total / LEAST));

const evenly = (total: number, count: number): number[] => {
  const steps = total / 180;
  return Array.from({ length: count }, (_, i) => (Math.floor(steps / count) + (i < steps % count ? 1 : 0)) * 180);
};

export const splits = (total: number, count: number): number[][] =>
  count === 1
    ? [[total]]
    : every180(LEAST, total - LEAST * (count - 1)).flatMap((first) =>
        splits(total - first, count - 1).map((rest) => [first, ...rest]),
      );

const nearest = (totals: readonly number[], wanted: number): number =>
  totals.reduce((best, total) => (Math.abs(total - wanted) < Math.abs(best - wanted) ? total : best));

export interface Wish extends Partial<Omit<Trick, 'corks'>> {
  readonly total?: number;
  readonly count?: number;
  readonly corks?: readonly number[];
}

export const change = (trick: Trick, wish: Wish): Trick => {
  const family = wish.family ?? trick.family;
  const kind = kindOf(family);
  const moved = family !== trick.family;
  const asked = wish.corks ? sum(wish.corks) : wish.total;
  const wanted = asked ?? (moved && kind.counted !== kindOf(trick.family).counted ? kind.usual : degrees(trick));
  const total = nearest(kind.totals, wanted);
  const count = kind.counted === 'flips' ? total / 360 : Math.min(wish.corks?.length ?? wish.count ?? trick.corks.length, mostCorks(family, total));
  const corks = wish.corks ?? trick.corks;
  const fits = corks.length === count && sum(corks) === total && corks.every((cork) => cork >= Math.min(LEAST, total));
  const grab = wish.grab ?? trick.grab;
  return {
    family,
    corks: fits ? corks : evenly(total, count),
    side: wish.side ?? trick.side,
    switch: wish.switch ?? trick.switch,
    grab,
    lead: grab !== 'none' && (wish.lead ?? trick.lead),
  };
};

const START: Trick = { family: 'cork', corks: [720], side: 'left', switch: false, grab: 'none', lead: false };
export const usual = (family: Family): Trick => change(START, { family, total: kindOf(family).usual, count: 1 });

const SHORT: Record<string, number> = { 1: 180, 3: 360, 5: 540, 7: 720, 9: 900, 10: 1080, 12: 1260, 14: 1440, 16: 1620, 18: 1800, 19: 1980, 21: 2160 };
export const short = (total: number): string => Object.keys(SHORT).find((key) => SHORT[key] === total) ?? String(total);
const even = (corks: readonly number[]): boolean =>
  evenly(sum(corks), corks.length).every((cork, i) => cork === corks[i]);

export const say = (trick: Trick): string => {
  const kind = kindOf(trick.family);
  const count = trick.corks.length;
  const grab = trick.grab === 'none' ? [] : [trick.lead ? 'lead' : '', GRABS[trick.grab]];
  const total = kind.counted === 'degrees' ? [String(degrees(trick)), even(trick.corks) ? '' : trick.corks.map(short).join(' ')] : [];
  return [trick.switch ? 'switch' : '', kind.sided ? trick.side : '', count > 1 ? (COUNTS[count - 1] ?? '') : '', trick.family === 'spin' ? '' : kind.name, ...total, ...grab]
    .filter(Boolean)
    .join(' ');
};

export interface Heard {
  readonly trick: Trick | null;
  readonly lost: readonly string[];
}

const PASSED_OVER = ['a', 'and', 'the', 'to', 'grab', 'with', 'forward'];
const grabs = Object.keys(GRABS) as Grab[];
const SAID: ReadonlyMap<string, Wish> = new Map(
  (
    [
      [PASSED_OVER, {}],
      ...FAMILIES.map((family) => [[KINDS[family].name], { family }] as const),
      [['flat'], { family: 'flatspin' }],
      [['back'], { family: 'backflip' }],
      [['front'], { family: 'frontflip' }],
      [['lincoln'], { family: 'lincoln' }],
      ...grabs.map((grab) => [[grab, GRABS[grab]], { grab }] as const),
      [['stalefish'], { grab: 'stale' }],
      ...COUNTS.map((word, i) => [[word], { count: i + 1 }] as const),
      [['dub', 'dbl'], { count: 2 }],
      [['trip'], { count: 3 }],
      [['switch', 'sw'], { switch: true }],
      [['left', 'l'], { side: 'left' }],
      [['right', 'r'], { side: 'right' }],
      [['lead', 'opposite', 'opp'], { lead: true }],
    ] satisfies readonly (readonly [readonly string[], Wish])[]
  ).flatMap(([words, wish]) => words.map((word) => [word.replace(' ', ''), wish] as const)),
);

const splitFrom = (numbers: readonly number[]): readonly number[] => {
  const [first = 0, ...rest] = numbers;
  return rest.length > 1 && first === sum(rest) ? rest : numbers;
};

export const hear = (typed: string): Heard => {
  const words = typed.toLowerCase().match(/[a-z]+|\d+/g) ?? [];
  const lost: string[] = [];
  const numbers: number[] = [];
  let wish: Wish = {};
  for (let i = 0; i < words.length; i++) {
    const word = words[i]!;
    const both = SAID.get(word + (words[i + 1] ?? ''));
    const meant = both ?? SAID.get(word);
    const number = SHORT[word] ?? Number(word);
    if (both) i++;
    if (meant?.family && wish.family && meant.family !== wish.family) lost.push(word);
    else if (meant) wish = { ...wish, ...meant };
    else if (number > 0 && number % 180 === 0) numbers.push(number);
    else lost.push(word);
  }
  if (!wish.family && numbers.length === 0) return { trick: null, lost };
  const split = splitFrom(numbers);
  const family = wish.family ?? (Math.max(wish.count ?? 1, split.length) > 1 ? 'cork' : 'spin');
  const flips = kindOf(family).counted === 'flips' && wish.count;
  const total = split.length ? sum(split) : flips ? flips * 360 : kindOf(family).usual;
  const trick = change(START, { ...wish, family, total, count: wish.count ?? Math.max(1, split.length), ...(split.length > 1 ? { corks: split } : {}) });
  if (degrees(trick) !== total) lost.push(String(total));
  if (wish.count && wish.count !== trick.corks.length) lost.push(COUNTS[wish.count - 1]!);
  return { trick, lost };
};
