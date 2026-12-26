import type { Place } from '../trick/take.ts';
import snowSkier from './art/snow.bin?url';
import summerBehindLeft from './art/summer-behind-left.avif?url';
import summerBehindRight from './art/summer-behind-right.avif?url';
import summerFront from './art/summer-front.avif?url';
import summerLeft from './art/summer-left.avif?url';
import summerRight from './art/summer-right.avif?url';
import trampolineSkier from './art/trampoline.bin?url';
import winterBehindLeft from './art/winter-behind-left.avif?url';
import winterBehindRight from './art/winter-behind-right.avif?url';
import winterFront from './art/winter-front.avif?url';
import winterLeft from './art/winter-left.avif?url';
import winterRight from './art/winter-right.avif?url';
import { SPANS, type Span } from './range.ts';

export interface Sector extends Span {
  readonly image: ImageBitmap;
}

export interface Art {
  readonly skier: ArrayBuffer;
  readonly front: Sector;
  readonly sides: () => readonly Promise<Sector | undefined>[];
}

const FILES: Readonly<Record<Place, Readonly<Record<'skier' | keyof typeof SPANS, string>>>> = {
  snow: { skier: snowSkier, front: winterFront, right: winterRight, behindRight: winterBehindRight, behindLeft: winterBehindLeft, left: winterLeft },
  trampoline: { skier: trampolineSkier, front: summerFront, right: summerRight, behindRight: summerBehindRight, behindLeft: summerBehindLeft, left: summerLeft },
};

const SIDES = ['right', 'left', 'behindRight', 'behindLeft'] as const;
const PATIENCE = 30_000;

const bring = async (file: string): Promise<Response> => {
  const answer = await fetch(file, { signal: AbortSignal.timeout(PATIENCE) });
  if (!answer.ok) throw new Error(`${answer.status} for ${file}`);
  return answer;
};
const unzipped = async (file: string): Promise<ArrayBuffer> =>
  new Response((await bring(file)).body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
const pictured = async (file: string, span: Span): Promise<Sector> => ({
  ...span,
  image: await createImageBitmap(await (await bring(file)).blob(), { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' }),
});

const miss = (error: unknown): undefined => {
  console.error(error);
};

export const artFor = async (place: Place): Promise<Art> => {
  const files = FILES[place];
  const [skier, front] = await Promise.all([unzipped(files.skier), pictured(files.front, SPANS.front)]);
  return { skier, front, sides: () => SIDES.map((side) => pictured(files[side], SPANS[side]).catch(miss)) };
};
