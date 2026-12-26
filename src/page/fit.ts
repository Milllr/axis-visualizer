export const SKY = { edge: 0.07, tall: 0.42, wide: 0.86 } as const;
export const CHOICES = { row: 1.72, apart: 0.62, biggest: 120 } as const;

const SAMPLE = 100;
const BETWEEN_LINES = 0.14;
const ONE_LINE = 0.75;

export interface Ink {
  readonly wide: number;
  readonly above: number;
  readonly below: number;
}

const pen = document.createElement('canvas').getContext('2d')!;
const measured = new Map<string, Ink>();

export const inkOf = (words: string): Ink => {
  const known = measured.get(words);
  if (known) return known;
  pen.font = `${SAMPLE}px Boldonse`;
  const { width, actualBoundingBoxAscent, actualBoundingBoxDescent } = pen.measureText(words);
  const ink = { wide: width / SAMPLE, above: actualBoundingBoxAscent / SAMPLE, below: actualBoundingBoxDescent / SAMPLE };
  measured.set(words, ink);
  return ink;
};

export interface Line extends Omit<Ink, 'wide'> {
  readonly words: string;
  readonly size: number;
}

const stack = (lines: readonly string[], width: number, height: number): Line[] => {
  const inks = lines.map(inkOf);
  const tall = inks.reduce((sum, { wide, above, below }) => sum + (above + below) / wide, 0) + ((lines.length - 1) * BETWEEN_LINES) / Math.max(...inks.map(({ wide }) => wide));
  const across = Math.min(width, height / tall);
  return lines.map((words, i) => ({ words, above: inks[i]!.above, below: inks[i]!.below, size: across / inks[i]!.wide }));
};
const level = (columns: readonly (readonly Line[])[]): Line[][] =>
  columns.map((lines) =>
    lines.map(({ words }, row) => {
      const beside = columns.flatMap((each) => each[row] ?? []);
      return {
        words,
        size: Math.min(...beside.map(({ size }) => size)),
        above: Math.max(...beside.map(({ above }) => above)),
        below: Math.max(...beside.map(({ below }) => below)),
      };
    }),
  );
const smallest = (columns: readonly (readonly Line[])[]): number => Math.min(...columns.flat().map(({ size }) => size));

export const lockups = (columns: readonly (readonly string[])[], width: number, height: number): Line[][] => {
  const apart = level(columns.map((words) => stack(words, width, height)));
  const together = level(columns.map((words) => stack([words.join(' ')], width, height)));
  return smallest(together) > ONE_LINE * smallest(apart) ? together : apart;
};
export const gapUnder = ({ size }: Line, next: Line | undefined): number => (next ? BETWEEN_LINES * Math.min(size, next.size) : 0);

const CUT = 0.45;
export const peakIn = (lines: readonly Line[]): number =>
  lines.reduce((top, line, i) => top + (i === lines.length - 1 ? line.above * (1 - CUT) : line.above + line.below) * line.size + gapUnder(line, lines[i + 1]), 0);
export const pastInitial = ({ words, size }: Line, width: number): number =>
  /^\d/.test(words) ? 0 : (width - inkOf(words).wide * size) / 2 + inkOf(words[0]!).wide * size;

export const largest = (words: readonly string[], width: number, height: number): number => {
  const wides = words.map((each) => inkOf(each).wide);
  const fits = (size: number): boolean => {
    let rows = 1;
    let used = 0;
    for (const wide of wides) {
      if (wide * size > width) return false;
      if (used + wide * size > width) {
        rows++;
        used = 0;
      }
      used += (wide + CHOICES.apart) * size;
    }
    return rows * CHOICES.row * size <= height;
  };
  let low = 6;
  let high: number = CHOICES.biggest;
  for (let i = 0; i < 14; i++) {
    const size = (low + high) / 2;
    if (fits(size)) low = size;
    else high = size;
  }
  return low;
};
