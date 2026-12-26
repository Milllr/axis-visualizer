import { hear } from '../trick/language.ts';
import { LOOKS_UP } from '../show/layout.ts';
import { type Change, type Choice, type Choosing, type Column, type Topic, attempt, choicesOf, choose, pick } from '../show/show.ts';
import { CHOICES, SKY, inkOf, largest } from './fit.ts';
import { label, make, pin, write } from './make.ts';

const HINT = 'or type it';
const EXAMPLE = 'sw dub cork 12 mute';
const PAUSE = 700;
const STEPS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

export interface ChoicesView {
  readonly node: HTMLElement;
  readonly show: (column: Column, asked: Choosing | undefined) => void;
  readonly fill: (width: number, height: number) => void;
  readonly end: () => number;
  readonly type: () => void;
}

export const choicesView = (id: number, act: (change: Change) => void): ChoicesView => {
  let topic: Topic | undefined;
  let opener: Element | null = null;
  let later = 0;
  let room = { width: 0, height: 0 };
  let offered: readonly (readonly [HTMLButtonElement, Choice])[] = [];
  let end = 0;

  const typed = make('input', { type: 'text', placeholder: HINT, spellcheck: false, autocomplete: 'off', enterKeyHint: 'done', aria: { label: 'type a trick' } });
  typed.autocapitalize = 'off';
  const unheard = make('p', { role: 'status' });
  const node = make('div', { className: 'choices', role: 'group' });
  pin(node, { wide: SKY.wide, row: CHOICES.row, apart: `${CHOICES.apart}em` });

  const settle = (): void => {
    const alone = typed.value !== '' && node.contains(typed);
    node.toggleAttribute('data-typing', alone);
    const words = alone ? [typed.value] : offered.map(([, { said }]) => said);
    const size = largest(words, room.width * SKY.wide, room.height * LOOKS_UP - (alone ? 0 : typed.offsetHeight));
    pin(node, { size: `${size}px`, typed: `${inkOf(typed.value).wide + 0.1}em` });
    if (!alone) end = node.offsetTop + node.offsetHeight;
  };

  const offer = ({ said, trick }: Choice): HTMLButtonElement =>
    make('button', {
      type: 'button',
      textContent: said,
      onclick: ({ detail }) => detail < 2 && act(pick(id, trick)),
      onfocus: ({ currentTarget }) => (currentTarget as HTMLElement).matches(':focus-visible') && act(attempt(trick)),
      onpointermove: ({ pointerType, movementX, movementY }) => pointerType === 'mouse' && (movementX || movementY) && act(attempt(trick)),
    });
  const light = (trying: Choosing['trying']): void => {
    for (const [button, { trick, on }] of offered) label(button, { pressed: String(trying ? trick === trying : on) });
  };

  const forget = (): void => {
    if (!typed.value) act(attempt(null));
  };
  node.addEventListener('pointerleave', ({ pointerType }) => {
    if (pointerType === 'mouse') forget();
  });
  const keep = (): void => {
    const { trick } = hear(typed.value);
    if (trick) act(pick(id, trick));
  };
  node.addEventListener('focusout', ({ relatedTarget }) => {
    if (node.contains(relatedTarget as Node | null)) return;
    if (!relatedTarget && document.hasFocus()) keep();
    forget();
  });
  node.addEventListener('keydown', (event) => {
    const step = STEPS[event.key];
    if (!step || (event.target === typed && typed.value)) return;
    event.preventDefault();
    event.stopPropagation();
    const all = [...node.querySelectorAll<HTMLElement>('button, input')];
    all[(all.indexOf(event.target as HTMLElement) + step + all.length) % all.length]!.focus();
  });
  for (const [event, words] of [['focus', EXAMPLE], ['blur', HINT]] as const) typed.addEventListener(event, () => (typed.placeholder = words));
  const hush = (): void => {
    clearTimeout(later);
    later = 0;
    write(unheard, '');
  };
  const answer = (): void => {
    hush();
    const { trick, lost } = hear(typed.value);
    if (lost.length) write(unheard, `never heard of ${lost.join(' ')}`);
    act(attempt(trick));
  };
  typed.addEventListener('input', () => {
    hush();
    if (hear(typed.value).lost.length) later = window.setTimeout(answer, PAUSE);
    else answer();
    settle();
  });
  typed.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    if (later) answer();
    else keep();
  });

  const open = ({ trick }: Column, next: Topic): void => {
    topic = next;
    typed.value = '';
    hush();
    const held = document.activeElement;
    opener = held?.matches(':focus-visible') ? held : null;
    offered = choicesOf(trick, next).map((choice) => [offer(choice), choice]);
    light(null);
    node.replaceChildren(...offered.map(([button]) => button), ...(next === 'family' ? [typed, unheard] : []));
    label(node, { label: next === 'family' ? 'trick' : next });
    settle();
    if (opener) node.querySelector<HTMLElement>('[aria-pressed=true]')!.focus();
  };
  const close = (): void => {
    const held = node.contains(document.activeElement);
    topic = undefined;
    offered = [];
    typed.value = '';
    hush();
    node.replaceChildren();
    if (held && opener instanceof HTMLElement) opener.focus();
  };

  return {
    node,
    show: (column, asked) => {
      if (asked && asked.topic !== topic) open(column, asked.topic);
      if (!asked && topic) close();
      light(asked?.trying ?? null);
    },
    fill: (width, height) => {
      room = { width, height };
      if (topic) settle();
    },
    end: () => end,
    type: () => {
      if (topic !== 'family') act(choose(id, 'family'));
      typed.focus();
    },
  };
};
