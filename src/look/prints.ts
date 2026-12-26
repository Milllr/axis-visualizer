const WIDE = 2048;
const TALL = 512;
const WORD = 'axis';

export const prints = (): Promise<ImageBitmap> => {
  const canvas = document.createElement('canvas');
  canvas.width = WIDE;
  canvas.height = TALL;
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  const tokens = getComputedStyle(document.documentElement);
  pen.font = `${tokens.getPropertyValue('--print')} ${tokens.getPropertyValue('--display')}`;
  pen.textAlign = 'center';
  const { actualBoundingBoxAscent: above, actualBoundingBoxDescent: below } = pen.measureText(WORD);
  const print = (ink: string, middle: number): void => {
    pen.fillStyle = tokens.getPropertyValue(ink);
    pen.fillText(WORD, WIDE / 2, middle + (above - below) / 2);
  };
  print('--black', TALL * 0.25);
  print('--cloud', TALL * 0.75);
  return createImageBitmap(canvas);
};
