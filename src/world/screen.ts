import { palette } from '../look/colours.ts';
import { prints } from '../look/prints.ts';
import type { Pane } from '../show/layout.ts';
import type { Place } from '../trick/take.ts';
import type { Answer, Instruction } from './projector.ts';
import type { Picture } from './scene.ts';

export interface Screen {
  readonly open: (canvas: HTMLCanvasElement) => Promise<void>;
  readonly dress: (place: Place) => void;
  readonly show: (pictures: readonly Picture[], pane: Pane) => void;
}

export const screenFor = (hear: (answer: Answer) => void): Screen => {
  const projector = new Worker(new URL('./projector.ts', import.meta.url), { type: 'module' });
  projector.addEventListener('message', ({ data }: MessageEvent<Answer>) => hear(data));
  projector.addEventListener('error', (event) =>
    hear(event instanceof ErrorEvent ? { failed: 'drawing', reason: event.message } : { failed: 'loading', reason: 'the projector did not load' }),
  );
  const tell = (instruction: Instruction, given: Transferable[] = []): void => projector.postMessage(instruction, given);
  return {
    open: async (canvas) => {
      const [far, print] = [canvas.transferControlToOffscreen(), await prints()];
      tell({ opening: { canvas: far, palette: palette(), print } }, [far, print]);
    },
    dress: (place) => tell({ place }),
    show: (pictures, pane) => tell({ showing: { pictures, pane } }),
  };
};
