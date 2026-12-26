const SLOP = 6;
const TURN = 0.32;
const WHEEL = 0.0014;
const GLIDE = 0.22;
const REMEMBER = 80;

export interface Hands {
  readonly turn: (across: number, up: number) => void;
  readonly glide: (across: number, up: number) => void;
  readonly zoom: (by: number) => void;
  readonly straighten: () => void;
}

interface Finger {
  x: number;
  y: number;
}

export const feel = (stage: HTMLElement, { turn, glide, zoom, straighten }: Hands): void => {
  const fingers = new Map<number, Finger>();
  let trail: { x: number; y: number; at: number }[] = [];
  let dragging = false;

  const spread = (): number => {
    const [a, b] = [...fingers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };

  stage.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    dragging = false;
    trail = [];
  });

  stage.addEventListener('pointermove', (event) => {
    const finger = fingers.get(event.pointerId);
    if (!finger) return;
    const across = event.clientX - finger.x;
    const up = event.clientY - finger.y;
    if (!dragging && fingers.size === 1 && Math.hypot(across, up) < SLOP) return;
    if (!dragging) {
      dragging = true;
      stage.setPointerCapture(event.pointerId);
      stage.dataset['held'] = '';
    }
    const before = spread();
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size > 1) {
      if (before) zoom(spread() / before);
      return;
    }
    trail = [...trail.filter(({ at }) => event.timeStamp - at < REMEMBER), { x: event.clientX, y: event.clientY, at: event.timeStamp }];
    turn(-across * TURN, up * TURN);
  });

  const lift = (event: PointerEvent): void => {
    if (!fingers.delete(event.pointerId) || fingers.size || !dragging) return;
    delete stage.dataset['held'];
    const [first, last] = [trail[0], trail.at(-1)];
    const flung = first && last && last.at > first.at && event.timeStamp - last.at < REMEMBER;
    const each = flung ? (TURN * GLIDE * 1000) / (last.at - first.at) : 0;
    glide(flung ? (first.x - last.x) * each : 0, flung ? (last.y - first.y) * each : 0);
  };
  addEventListener('pointerup', lift);
  addEventListener('pointercancel', lift);
  stage.addEventListener(
    'click',
    (event) => {
      if (dragging && event.detail) event.stopImmediatePropagation();
    },
    { capture: true },
  );
  stage.addEventListener('dblclick', straighten);
  stage.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
      zoom(Math.exp(-event.deltaY * WHEEL * (event.ctrlKey ? 6 : 1)));
    },
    { passive: false },
  );
};
