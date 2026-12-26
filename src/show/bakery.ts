import { say } from '../trick/language.ts';
import type { Order } from '../trick/oven.ts';
import type { Take } from '../trick/take.ts';

const KEPT = 40;
const nameOf = ({ trick, place }: Order): string => `${say(trick)} ${place}`;

export interface Bakery {
  readonly take: (order: Order) => Take | undefined;
}

export const openBakery = (ready: () => void, fail: (reason: unknown) => void): Bakery => {
  const oven = new Worker(new URL('../trick/oven.ts', import.meta.url), { type: 'module' });
  const takes = new Map<string, Take | null>();
  oven.addEventListener('message', ({ data }: MessageEvent<Take>) => {
    takes.set(nameOf(data), data);
    ready();
  });
  oven.addEventListener('error', fail);
  return {
    take: (order) => {
      const name = nameOf(order);
      const known = takes.get(name);
      takes.delete(name);
      takes.set(name, known ?? null);
      if (known === undefined) oven.postMessage(order);
      if (takes.size > KEPT) takes.delete(takes.keys().next().value!);
      return known ?? undefined;
    },
  };
};
