import { type ConsoleMessage, type Locator, type Page, expect, test } from '@playwright/test';

const strip = (page: Page, at: number): Locator => page.locator('.strip').nth(at);
const slot = (page: Page, at: number, name: string): Locator => strip(page, at).getByRole('button', { name: new RegExp(`^${name}`) });
const choices = (page: Page): Locator => page.locator('[data-choosing] .choices');
const ready = (page: Page): Promise<void> => expect(page.locator('canvas[data-ready]')).toBeAttached({ timeout: 45_000 });
const changed = (page: Page, ...pictures: readonly [Buffer, Buffer]): Promise<number> =>
  page.evaluate(
    async (shots) => {
      const [one, other] = await Promise.all(
        shots.map(async (shot) => {
          const image = await createImageBitmap(new Blob([Uint8Array.from(atob(shot), (letter) => letter.charCodeAt(0))]));
          const paper = new OffscreenCanvas(image.width, image.height).getContext('2d', { willReadFrequently: true })!;
          paper.drawImage(image, 0, 0);
          return paper.getImageData(0, 0, image.width, image.height).data;
        }),
      );
      return one!.reduce((sum, level, i) => sum + Number(Math.abs(level - other![i]!) > 8), 0) / one!.length;
    },
    pictures.map((picture) => picture.toString('base64')),
  );

const wordsFit = async (page: Page): Promise<void> => {
  for (const word of await page.locator('h2 button').all()) {
    const { x, width } = (await word.boundingBox())!;
    expect(x).toBeGreaterThan(0);
    expect(x + width).toBeLessThan(page.viewportSize()!.width);
  }
};

const rested = async (page: Page, shot: () => Promise<Buffer>): Promise<Buffer> => {
  let picture = await shot();
  await expect(async () => {
    const earlier = picture;
    await page.waitForTimeout(1500);
    picture = await shot();
    expect(await changed(page, earlier, picture)).toBeLessThan(0.001);
  }).toPass({ timeout: 45_000 });
  return picture;
};

const SAFARI_LOADS_WORKERS_TWICE = 'was preloaded using link preload but not used';
const complain = (message: ConsoleMessage): void => {
  if (message.text().includes(SAFARI_LOADS_WORKERS_TWICE)) return;
  if (message.type() === 'error' || message.type() === 'warning') throw new Error(message.text());
};
test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
  page.on('console', complain);
});

test('opens on a cork next to a bio, playing', async ({ page }) => {
  await page.goto('/');
  await ready(page);
  await expect(page).toHaveTitle('left cork 720 next to left bio 720');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([/cork\s*720/, /bio\s*720/]);
  await expect(page.getByRole('button', { name: 'pause' })).toBeVisible();
  const moment = page.getByRole('slider', { name: 'moment' });
  const before = await moment.inputValue();
  await expect.poll(() => moment.inputValue()).not.toBe(before);
});

test('every word on the glass changes the trick it names', async ({ page, isMobile }) => {
  await page.goto('/#left-cork-1080&at=0.5');
  await ready(page);
  await slot(page, 0, 'takeoff')[isMobile ? 'tap' : 'click']();
  await slot(page, 0, 'spin to the').click();
  await slot(page, 0, 'how many').click();
  await slot(page, 0, 'split').click();
  await choices(page).getByRole('button', { name: '3 + 7' }).click();
  await slot(page, 0, 'grab').click();
  await choices(page).getByRole('button', { name: 'mute' }).click();
  await slot(page, 0, 'on').click();
  await expect(page).toHaveTitle('switch right double cork 1080 3 7 mute');
  await expect(page).toHaveURL(/#switch-right-double-cork-1080-3-7-mute-on-trampoline&at=0\.500$/);
  await page.reload();
  await ready(page);
  await expect(page).toHaveTitle('switch right double cork 1080 3 7 mute');
  await expect(slot(page, 0, 'on')).toHaveText('trampoline');
});

test('nothing jumps while the page opens', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'safari does not report jumps');
  await page.addInitScript(() => {
    new PerformanceObserver((list) => {
      const jumps = list.getEntries().map((entry) => (entry as PerformanceEntry & { value: number }).value);
      document.documentElement.dataset['jumped'] = String(jumps.reduce((sum, each) => sum + each, Number(document.documentElement.dataset['jumped'] ?? 0)));
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await page.goto('/');
  await ready(page);
  await page.waitForTimeout(1000);
  expect(Number((await page.locator('html').getAttribute('data-jumped')) ?? 0)).toBeLessThan(0.07);
});

test('the words fit even when their font comes late and somebody is already busy', async ({ page }) => {
  await page.route(/boldonse/, async (route) => {
    await page.waitForSelector('.sheet', { state: 'attached' });
    await page.evaluate(() => {
      dispatchEvent(new Event('resize'));
      for (const key of [' ', 'q']) dispatchEvent(new KeyboardEvent('keydown', { key }));
      document.querySelector<HTMLElement>('.stage')!.click();
    });
    await page.waitForTimeout(300);
    await route.continue();
  });
  await page.goto('/#left-cork-720&at=0.5');
  await ready(page);
  await expect(page.getByRole('button', { name: 'pause' })).toBeVisible();
  await wordsFit(page);
});

test('the words fit even when the styles come after the script', async ({ page }) => {
  await page.route(/\.css$/, async (route) => {
    await new Promise((later) => setTimeout(later, 1500));
    await route.continue();
  });
  await page.goto('/#left-cork-720&at=0.5');
  await ready(page);
  await wordsFit(page);
});

test('opens without its letters when they are blocked', async ({ page }) => {
  page.off('console', complain);
  await page.route(/boldonse/, (route) => route.abort());
  await page.goto('/#left-cork-720&at=0.5');
  await ready(page);
  await expect(page.getByRole('alert')).toBeHidden();
  await expect(page.locator('h2')).toHaveText(/cork\s*720/);
});

for (const part of ['projector', 'oven'])
  test(`says so when the ${part} does not arrive and tries again`, async ({ page }) => {
    page.off('console', complain);
    const missing = new RegExp(`/${part}`);
    await page.route(missing, (route) => route.abort());
    await page.goto('/#left-cork-720&at=0.5');
    await expect(page.getByRole('alert')).toContainText('did not load');
    await expect(page.locator('.sheet').getByRole('button')).toHaveText(['try again']);
    await page.unroute(missing);
    await page.getByRole('button', { name: 'try again' }).click();
    await ready(page);
    await expect(page.getByRole('alert')).toBeHidden();
  });

test('the clock waits for the first picture', async ({ page }) => {
  let arrive = (): void => {};
  const late = new Promise<void>((resolve) => (arrive = resolve));
  await page.route(/winter-front/, async (route) => {
    await late;
    await route.continue();
  });
  await page.goto('/');
  const moment = page.getByRole('slider', { name: 'moment' });
  await expect(moment).toBeEnabled();
  const before = await moment.inputValue();
  await page.waitForTimeout(600);
  expect(await moment.inputValue()).toBe(before);
  arrive();
  await ready(page);
  await expect.poll(() => moment.inputValue()).not.toBe(before);
});

test('a place that got lost on the way is fetched again when somebody goes there', async ({ page }) => {
  page.off('console', complain);
  const lawn = /summer-front/;
  const lost = page.waitForEvent('requestfailed', (request) => lawn.test(request.url()));
  await page.route(lawn, (route) => route.abort());
  await page.goto('/#left-cork-720&at=0.5');
  await ready(page);
  await page.getByRole('button', { name: 'sequence' }).click();
  await lost;
  await page.waitForTimeout(300);
  await expect(page.getByRole('alert')).toBeHidden();
  await page.unroute(lawn);
  const found = page.waitForResponse(lawn);
  await slot(page, 0, 'on').click();
  expect((await found).ok()).toBe(true);
  await expect(page.getByRole('alert')).toBeHidden();
});

test('says so when the place somebody goes to does not arrive', async ({ page }) => {
  page.off('console', complain);
  await page.route(/summer-front/, (route) => route.abort());
  await page.goto('/#left-cork-720&at=0.5');
  await ready(page);
  await slot(page, 0, 'on').click();
  await expect(page.getByRole('alert')).toContainText('did not load');
  await slot(page, 0, 'on').click();
  await expect(page.getByRole('alert')).toBeHidden();
  await expect(slot(page, 0, 'on')).toHaveText('snow');
});

test('a new trick opens its sky while its place is still on the way', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone shows only the trick being chosen');
  let arrive = (): void => {};
  const late = new Promise<void>((resolve) => (arrive = resolve));
  await page.route(/summer-front/, async (route) => {
    await late;
    await route.continue();
  });
  await page.goto('/#left-cork-720&at=0.5');
  await ready(page);
  await slot(page, 0, 'on').click();
  await page.getByRole('button', { name: 'add' }).click();
  await expect(strip(page, 1)).toBeVisible();
  await expect.poll(async () => (await strip(page, 1).boundingBox())!.width).toBeGreaterThan(700);
  arrive();
});

test('a second link in the same tab shows its tricks in its own order', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#left-cork-720&left-bio-720&at=0.5');
  await ready(page);
  await page.getByRole('button', { name: 'remove left cork 720' }).click();
  await expect(page.locator('.strip')).toHaveCount(1);
  for (const [link, names] of [['#at=0.4&right-misty-540&left-rodeo-540', [/misty/, /rodeo/]], ['#at=0.5&left-rodeo-540', [/rodeo/]]] as const) {
    await page.evaluate((hash) => (location.hash = hash), link);
    await expect(page.locator('h2')).toHaveText([...names]);
    const lefts = await page.locator('h2').evaluateAll((all) => all.map((name) => name.getBoundingClientRect()).map(({ x, y }) => x + y));
    expect(lefts).toEqual(lefts.toSorted((a, b) => a - b));
  }
});

test('the picture on the hill holds still until the timeline moves it', async ({ page }) => {
  await page.goto('/#left-cork-720&at=0.3&show=');
  await ready(page);
  await page.waitForLoadState('networkidle');
  const { width, height } = page.viewportSize()!;
  const middle = (): Promise<Buffer> => page.screenshot({ animations: 'disabled', clip: { x: width * 0.3, y: height * 0.15, width: width * 0.4, height: height * 0.35 } });
  await page.locator('.stage').evaluate((stage: HTMLElement) => { stage.style.visibility = 'hidden'; });
  const before = await rested(page, middle);
  await page.getByRole('slider', { name: 'moment' }).fill('1000');
  await expect.poll(async () => changed(page, before, await middle())).toBeGreaterThan(0.05);
});

test('a double click on a word opens it and picks nothing', async ({ page }) => {
  await page.goto('/#left-cork-720&at=0.5');
  await ready(page);
  await page.locator('h2 button').last().dblclick();
  await expect(choices(page).locator('[aria-pressed=true]')).toHaveText(/^(cork|720)$/);
  await expect(page).toHaveTitle('left cork 720');
});

test('choosing a trick fills the sky and leaves it again', async ({ page }) => {
  await page.goto('/#left-cork-720&at=0.5');
  await ready(page);
  await slot(page, 0, 'trick').click();
  await expect(choices(page).getByRole('button')).toHaveCount(10);
  await expect(choices(page).getByRole('button', { name: 'cork', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(choices(page)).toHaveCount(0);
  await expect(page).toHaveTitle('left cork 720');
  await slot(page, 0, 'trick').click();
  await slot(page, 0, 'trick').click();
  await expect(choices(page)).toHaveCount(0);
  await slot(page, 0, 'trick').click();
  await choices(page).getByRole('button', { name: 'rodeo' }).click();
  await expect(choices(page)).toHaveCount(0);
  await expect(page).toHaveTitle('left rodeo 720');
});

test('the choices stay clear of the summit when motion is reduced', async ({ page }) => {
  const over = async (): Promise<Buffer> => {
    await page.goto('about:blank');
    await page.goto('/#left-cork-720&at=0.36&show=');
    await ready(page);
    await page.waitForLoadState('networkidle');
    await slot(page, 0, 'trick').click();
    return rested(page, () => page.screenshot({ animations: 'disabled' }));
  };
  const moving = await over();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await changed(page, moving, await over())).toBeLessThan(0.02);
});

test('turning the view while choosing keeps the choices, a click beside them puts them away', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a mouse does this');
  await page.goto('/#left-cork-720&at=0.5');
  await ready(page);
  await slot(page, 0, 'grab').click();
  await expect(slot(page, 0, 'grab')).toHaveAttribute('aria-expanded', 'true');
  await page.waitForTimeout(500);
  await page.mouse.move(300, 560);
  await page.mouse.down();
  await page.mouse.move(420, 540, { steps: 6 });
  await page.mouse.up();
  await expect(page).toHaveURL(/turn/);
  await expect(choices(page).getByRole('button')).toHaveCount(11);
  await page.mouse.click(300, 560);
  await expect(choices(page).getByRole('button')).toHaveCount(0);
  await expect(slot(page, 0, 'grab')).toHaveAttribute('aria-expanded', 'false');
});

test('changing a word while choosing keeps the change', async ({ page }) => {
  await page.goto('/#left-cork-720&at=0.5');
  await ready(page);
  await slot(page, 0, 'grab').click();
  await slot(page, 0, 'spin to the').click();
  await expect(choices(page)).toHaveCount(0);
  await slot(page, 0, 'grab').click();
  await choices(page).getByRole('button', { name: 'mute' }).click();
  await expect(page).toHaveTitle('right cork 720 mute');
});

test('on a phone no trick covers the timeline, however long its name is', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'tricks only stack on a phone');
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/#left-cork-720&switch-right-double-cork-1080-3-7-lead-truck-driver-on-trampoline&at=0.5');
  await ready(page);
  await expect.poll(async () => {
    const [words, timeline] = [(await strip(page, 1).boundingBox())!, (await page.locator('.bar').boundingBox())!];
    return words.y + words.height - timeline.y;
  }).toBeLessThan(1);
});

test('every tool is on the page on the narrowest phone', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'a phone is what is narrow');
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/#left-cork-720&left-bio-720&at=0.5');
  await ready(page);
  const tools = page.locator('.tools button');
  await expect(tools).toHaveCount(8);
  for (const tool of await tools.all()) {
    const { x, y, width, height } = (await tool.boundingBox())!;
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(320);
    expect(y + height).toBeLessThanOrEqual(568);
  }
});

test('a phone gives the whole screen to the trick being chosen', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'tricks only stack on a phone');
  await page.goto('/#left-cork-720&left-bio-720&at=0.5');
  await ready(page);
  for (const at of [0, 1]) {
    await slot(page, at, 'degrees').click();
    await expect(strip(page, 1 - at)).toBeHidden();
    await expect.poll(async () => {
      const [words, timeline] = [(await strip(page, at).boundingBox())!, (await page.locator('.bar').boundingBox())!];
      return Math.abs(words.y + words.height - timeline.y);
    }).toBeLessThan(20);
    await page.keyboard.press('Escape');
    await expect(strip(page, 1 - at)).toBeVisible();
  }
});

test('long names keep clear of the cross in windows of any shape', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone keeps its shape');
  await page.goto('/#switch-right-double-misty-1260-lead-safety&left-double-rodeo-1080-truck&at=0.5');
  await ready(page);
  for (const [width, height] of [[820, 1180], [1180, 820], [780, 360]] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(async () => (await page.locator('.sheet').boundingBox())!.y / height).toBeGreaterThan(0.45);
    for (const at of [0, 1]) await expect(async () => {
      const cross = (await slot(page, at, 'remove').boundingBox())!;
      for (const word of await strip(page, at).locator('.slots button:visible:not(.away)').all()) {
        const { x, y, width: wide, height: tall } = (await word.boundingBox())!;
        const beside = y < cross.y + cross.height / 2 && y + tall > cross.y + cross.height / 2;
        expect(beside ? x + wide : 0).toBeLessThan(cross.x + cross.width / 3);
      }
    }).toPass({ timeout: 5000 });
  }
});

test('scrubbing stops the clock and says what to do', async ({ page }) => {
  await page.goto('/#left-misty-540');
  await ready(page);
  await expect(strip(page, 0)).toContainText('a misty is a frontflip');
  await page.getByRole('button', { name: 'throw', exact: true }).click();
  await expect(page.getByRole('button', { name: 'play' })).toBeVisible();
  await expect(strip(page, 0)).toContainText('right hand forward and across your body');
  await page.getByRole('slider', { name: 'moment' }).fill('1500');
  await expect(strip(page, 0)).not.toContainText('right hand forward and across your body');
  await expect(page).toHaveURL(/&at=/);
});

test('puts up to four tricks side by side and takes them away', async ({ page, isMobile }) => {
  test.skip(isMobile, 'two is the most that fits a phone');
  await page.goto('/#left-cork-720&at=0.5');
  await ready(page);
  const add = page.getByRole('button', { name: 'add' });
  for (const count of [2, 3, 4]) {
    await add.click();
    await expect(page.locator('.strip')).toHaveCount(count);
    await page.keyboard.press('Escape');
  }
  await expect(add).toBeDisabled();
  await page.getByRole('button', { name: 'remove left cork 720' }).click();
  await expect(page.locator('.strip')).toHaveCount(3);
  await expect(page).toHaveTitle(/^left misty 720 next to left rodeo 720/);
});

test.describe('on a screen whose pixels do not line up', () => {
  const width = 1975;
  test.use({ viewport: { width, height: 1234 }, deviceScaleFactor: 1.75 });

  test('one sky runs behind all the tricks', async ({ page, isMobile, browserName }) => {
    test.skip(isMobile, 'a phone stacks them');
    test.skip(browserName === 'webkit', 'no apple screen has such pixels');
    await page.goto('/#left-cork-720&left-bio-720&left-misty-720&at=0.4');
    await ready(page);
    const sky = (x: number): Promise<Buffer> => page.screenshot({ animations: 'disabled', clip: { x: Math.round(x), y: 0, width: 16, height: 16 } });
    for (const border of [width / 3, (width / 3) * 2]) expect(await changed(page, await sky(border - 8), await sky(border - 40))).toBe(0);
  });
});

test('the glass never jumps up while a trick comes or goes', async ({ page, isMobile }) => {
  test.skip(isMobile, 'tricks only sit side by side on a wide screen');
  await page.goto('/#left-cork-720&left-bio-720&at=0.5');
  await ready(page);
  const glass = page.locator('.sheet');
  const height = async (): Promise<number> => (await glass.boundingBox())!.height;
  const settled = async (tricks: number): Promise<number> => {
    await expect(page.locator('.strip')).toHaveCount(tricks);
    let last = 0;
    await expect(async () => {
      const earlier = last;
      await page.waitForTimeout(700);
      last = await height();
      expect(last).toBe(earlier);
    }).toPass({ timeout: 30_000 });
    return last;
  };
  await glass.evaluate((sheet) => {
    const note = (): void => {
      sheet.dataset['most'] = String(Math.max(Number(sheet.dataset['most'] ?? 0), sheet.getBoundingClientRect().height));
    };
    new ResizeObserver(note).observe(sheet);
  });
  const before = await height();
  await page.getByRole('button', { name: 'add' }).click();
  const beside = await settled(3);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'remove left cork 720' }).click();
  const after = await settled(2);
  expect(Number(await glass.getAttribute('data-most'))).toBeLessThan(Math.max(before, beside, after) + 1);
});

test('speed, shot and what is drawn', async ({ page }) => {
  await page.goto('/#left-cork-720&at=0.5');
  await ready(page);
  for (const speed of ['quarter speed', 'tenth speed', 'full speed', 'half speed']) {
    await page.locator('.tools button').first().click();
    await expect(page.locator('.tools button').first()).toHaveText(speed);
  }
  await page.getByRole('button', { name: 'tight' }).click();
  await expect(page.getByRole('button', { name: 'wide' })).toBeVisible();
  await page.getByRole('button', { name: 'sequence' }).click();
  await expect(page).toHaveURL(/shot=wide&show=axis\+sweep\+sequence$/);
});

test('works from the keyboard alone', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have no keyboard');
  await page.goto('/#left-cork-720&left-bio-720');
  await ready(page);
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'play' })).toBeVisible();
  await page.keyboard.type('sw dub cork 12 mute');
  await expect(page).toHaveTitle('left cork 720 next to left bio 720');
  await expect(strip(page, 0)).toContainText('double');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(page).toHaveTitle('switch left double cork 1260 mute next to left bio 720');
  await expect(choices(page).getByRole('button')).toHaveCount(0);
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'pause' })).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'play' })).toBeVisible();
  await page.keyboard.type('sideways banana');
  const status = choices(page).getByRole('status');
  expect(await status.textContent()).toBe('');
  await expect(status).toHaveText('never heard of sideways banana');
  await page.keyboard.press('Escape');
  await expect(page).toHaveTitle('switch left double cork 1260 mute next to left bio 720');
  await slot(page, 1, 'degrees').focus();
  await page.keyboard.press('Enter');
  await expect(choices(page).getByRole('button', { name: '720' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(slot(page, 1, 'degrees')).toHaveText('900');
  await slot(page, 1, 'grab').focus();
  await expect(slot(page, 1, 'degrees')).toHaveText('720');
  await choices(page).getByRole('button', { name: '900' }).focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveTitle(/left bio 900$/);
  await expect(slot(page, 1, 'degrees')).toBeFocused();
  for (const key of [']', 'ArrowUp', '+']) await page.keyboard.press(key);
  await expect(page).toHaveURL(/turn=33&tilt=16&zoom=1\.15/);
  await page.keyboard.press('Home');
  await expect(page).not.toHaveURL(/turn|tilt|zoom/);
  const moment = page.getByRole('slider', { name: 'moment' });
  await moment.focus();
  const before = Number(await moment.inputValue());
  await page.keyboard.press('ArrowUp');
  await expect.poll(async () => Number(await moment.inputValue())).toBeGreaterThan(before);
  await page.keyboard.press('Home');
  await expect(moment).toHaveValue('0');
  await expect(page).not.toHaveURL(/tilt/);
});

test('a trick that was typed stays when the keyboard is put away', async ({ page }) => {
  await page.goto('/#left-cork-720&at=0.5');
  await ready(page);
  await slot(page, 0, 'trick').click();
  await choices(page).getByRole('textbox').fill('misty 5');
  await choices(page).getByRole('textbox').blur();
  await expect(choices(page)).toHaveCount(0);
  await expect(page).toHaveTitle('left misty 540');
});

test('turning, zooming and putting the view back', async ({ page, isMobile }) => {
  test.skip(isMobile, 'driven with a mouse');
  await page.goto('/#left-cork-720&at=0.5');
  await ready(page);
  await page.mouse.move(300, 400);
  await page.mouse.down();
  await page.mouse.move(500, 380, { steps: 8 });
  await page.waitForTimeout(150);
  await page.mouse.up();
  await expect(page).toHaveURL(/turn=-\d+/);
  await page.mouse.wheel(0, -300);
  await expect(page).toHaveURL(/zoom=1\.\d+/);
  await page.mouse.dblclick(300, 400);
  await expect(page).not.toHaveURL(/turn|zoom/);
  const glass = (await page.locator('.sheet').boundingBox())!.y;
  await page.mouse.move(700, glass - 2);
  await page.mouse.down();
  await page.mouse.move(700, glass + 2);
  await page.mouse.up();
  await page.mouse.move(300, 400, { steps: 5 });
  await page.waitForTimeout(400);
  await expect(page).not.toHaveURL(/turn|tilt/);
  await page.getByRole('slider', { name: 'moment' }).click();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'pause' })).toBeVisible();
});

test('one finger turns the view, two zoom it, a double tap puts it back', async ({ page, context, isMobile, browserName }) => {
  test.skip(!isMobile || browserName !== 'chromium', 'only chromium can fake fingers');
  await page.goto('/#left-cork-720&at=0.5');
  await ready(page);
  const hand = await context.newCDPSession(page);
  let timestamp = Date.now() / 1000;
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...fingers: readonly (readonly [number, number])[]) =>
    hand.send('Input.dispatchTouchEvent', { type, timestamp: (timestamp += 0.03), touchPoints: fingers.map(([x, y], id) => ({ x, y, id })) });
  await touch('touchStart', [200, 300]);
  await touch('touchMove', [260, 300]);
  await touch('touchMove', [300, 290]);
  await touch('touchEnd');
  await expect(page).toHaveURL(/turn=-\d+/);
  await touch('touchStart', [160, 300], [240, 300]);
  await touch('touchMove', [140, 300], [260, 300]);
  await touch('touchMove', [120, 300], [280, 300]);
  await touch('touchEnd');
  await expect(page).toHaveURL(/zoom=\d/);
  await Promise.all([touch('touchStart', [200, 380]), touch('touchEnd'), touch('touchStart', [200, 380]), touch('touchEnd')]);
  await expect(page).not.toHaveURL(/turn|zoom/);
});

test('share hands over exactly this view', async ({ page }) => {
  await page.addInitScript(() => {
    const keep = (address: string): Promise<void> => {
      document.body.dataset['shared'] = address;
      return Promise.resolve();
    };
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: keep } });
    Object.defineProperty(navigator, 'share', { value: ({ url }: { url: string }) => keep(url) });
  });
  await page.goto('/#left-cork-720&right-misty-540-on-trampoline&at=0.5');
  await ready(page);
  await page.getByRole('button', { name: 'share' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-shared', /#left-cork-720&right-misty-540-on-trampoline&at=0\.500$/);
});

test('a wrong address leads back to the hill', async ({ page }) => {
  await page.goto('/404.html');
  await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
  await page.getByRole('link', { name: 'try a 360' }).click();
  await ready(page);
  await expect(page).toHaveTitle('left 360');
});
