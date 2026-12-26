import type { Palette } from '../look/colours.ts';
import type { Pane } from '../show/layout.ts';
import type { Place } from '../trick/take.ts';
import { artFor } from './art.ts';
import type { Picture } from './scene.ts';
import { type World, createWorld } from './world.ts';

interface Opening {
  readonly canvas: OffscreenCanvas;
  readonly palette: Palette;
  readonly print: ImageBitmap;
}
interface Showing {
  readonly pictures: readonly Picture[];
  readonly pane: Pane;
}
export type Instruction = Readonly<{ opening: Opening }> | Readonly<{ place: Place }> | Readonly<{ showing: Showing }>;
export type Answer = Readonly<{ dressed: Place }> | Readonly<{ missing: Place; reason: string }> | Readonly<{ failed: 'drawing' | 'loading'; reason: string }>;

let world: World | undefined;
let made = Promise.withResolvers<World>();
let latest: Showing | undefined;
let waiting = false;
const places = new Set<Place>();
const unseen = new Map<Place, () => Promise<void>>();

const answer = (words: Answer): void => self.postMessage(words);

const show = (): void => {
  waiting = false;
  if (!latest) return;
  world?.draw(latest.pictures, latest.pane);
  for (const { place } of latest.pictures) {
    const surround = unseen.get(place);
    if (surround && unseen.delete(place)) void surround();
  }
};
const soon = (): void => {
  if (waiting) return;
  waiting = true;
  requestAnimationFrame(show);
};

const dress = async (place: Place): Promise<void> => {
  places.add(place);
  try {
    const [dressing, { skier, front, sides }] = await Promise.all([made.promise, artFor(place)]);
    dressing.dress(place, skier, front);
    unseen.set(place, async () => {
      for (const side of sides()) {
        const sector = await side;
        if (!sector) continue;
        dressing.surround(place, sector);
        soon();
        await new Promise(requestAnimationFrame);
      }
    });
    answer({ dressed: place });
    soon();
  } catch (error) {
    places.delete(place);
    answer({ missing: place, reason: String(error) });
  }
};

const open = async (opening: Opening): Promise<void> => {
  try {
    world = await createWorld(opening);
    made.resolve(world);
    soon();
  } catch (error) {
    answer({ failed: 'drawing', reason: String(error) });
  }
};

self.addEventListener('message', ({ data }: MessageEvent<Instruction>) => {
  if ('opening' in data) {
    const { opening } = data;
    opening.canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      world = undefined;
      made = Promise.withResolvers();
    });
    opening.canvas.addEventListener('webglcontextrestored', () => {
      void open(opening);
      for (const place of places) void dress(place);
    });
    void open(opening);
  } else if ('place' in data) void dress(data.place);
  else {
    latest = data.showing;
    soon();
  }
});
