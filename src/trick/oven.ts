import type { Trick } from './language.ts';
import { type Place, bake } from './take.ts';

export interface Order {
  readonly trick: Trick;
  readonly place: Place;
}

self.addEventListener('message', ({ data: { trick, place } }: MessageEvent<Order>) => {
  const take = bake(trick, place);
  self.postMessage(take, { transfer: Object.values(take).flatMap((part) => (part instanceof Float32Array ? [part.buffer] : [])) });
});
