import { test, expect, type Page } from '@playwright/test';
import { signUp } from './session';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const timeline = (page: Page) => page.getByRole('slider', { name: 'Process timeline' });
const ball = (page: Page) => page.locator('.drawing-layer [data-shape=ellipse] [data-animation]');
const center = (page: Page) =>
  ball(page).evaluate((el: SVGGElement) => {
    const matrix = el.transform.baseVal.consolidate()!.matrix;
    return [matrix.e, matrix.f];
  });

async function ask(page: Page, prompt: string) {
  await page.getByRole('tab', { name: 'Chat', exact: true }).click();
  await page.getByLabel('Agent', { exact: true }).selectOption('demo');
  await page.getByLabel('What would you like to understand?').fill(prompt);
  await button(page, 'Generate diagram').click();
}

async function saved(page: Page) {
  const [entry] = await (await page.request.get('/v1/boards')).json();
  return await (await page.request.get('/v1/boards/' + entry.id)).json();
}

test('Chat builds a playable 2D drawing with a moving ball and fixed floor that guests can seek without edits', async ({
  page,
  browser,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await signUp(page);
  await page.goto('/canvas');
  await ask(page, 'Animate a 2D bouncing ball');
  await expect(page.getByRole('log')).toContainText('Choose Play the process');
  await page.getByRole('tab', { name: /Canvas/ }).click();
  await expect(page.locator('[data-drawing]')).toHaveCount(2);
  await expect(page.locator('.save-status')).toHaveText('Saved');
  const entry = await saved(page);
  expect(entry.snapshot.board.nodes).toEqual([]);
  expect(entry.snapshot.board.edges).toEqual([]);
  expect(entry.snapshot.board.model3d).toBeUndefined();
  await page.reload();
  await button(page, 'Play the process').click();
  await expect(timeline(page)).toHaveAttribute('max', '2');
  await expect.poll(() => center(page)).toEqual([0, 0]);
  const floor = page.locator('.drawing-layer [data-shape=line]');
  const atRest = await floor.boundingBox();
  await timeline(page).fill('0.5');
  await expect.poll(() => center(page)).toEqual([90, 40]);
  await timeline(page).fill('1');
  await expect.poll(() => center(page)).toEqual([180, 160]);
  expect(await floor.boundingBox()).toEqual(atRest);
  const ballBox = (await ball(page).boundingBox())!;
  // Playwright's boundingBox includes stroke width. The contact constraint
  // uses the two geometric paths in screen coordinates.
  const lowerEdge = await ball(page).evaluate((el: SVGGElement) => {
    const box = el.getBBox();
    return new DOMPoint(box.x, box.y + box.height).matrixTransform(el.getScreenCTM()!).y;
  });
  const surface = await floor.evaluate(
    (el: SVGGElement) => new DOMPoint(0, el.getBBox().y).matrixTransform(el.getScreenCTM()!).y,
  );
  expect(lowerEdge).toBeCloseTo(surface, 4);
  expect(ballBox.y + ballBox.height).toBeLessThan(
    (await page.locator('.process-player').boundingBox())!.y,
  );
  await page.screenshot({ path: test.info().outputPath('animated.png') });
  await button(page, 'Play').click();
  await expect(button(page, 'Replay')).toBeVisible();
  await expect.poll(() => center(page)).toEqual([360, 0]);
  await button(page, 'Close player').click();
  await expect(ball(page)).toHaveCount(0);
  expect((await saved(page)).revision).toBe(entry.revision);
  expect(
    (
      await page.request.patch('/v1/boards/' + entry.id, {
        data: { visibility: 'link', revision: entry.revision },
      })
    ).ok(),
  ).toBe(true);
  const guest = await browser.newContext();
  try {
    const reader = await guest.newPage();
    await reader.goto('/canvas?board=' + entry.id);
    await button(reader, 'Play the process').click();
    await timeline(reader).fill('1.5');
    await expect.poll(() => center(reader)).toEqual([270, 40]);
    await expect(reader.getByLabel('3D model viewport')).toHaveCount(0);
  } finally {
    await guest.close();
  }
});

test('retiming a drawing in Chat requires review and keeps its saved path', async ({ page }) => {
  await signUp(page);
  await page.goto('/canvas');
  await ask(page, 'Animate a 2D bouncing ball');
  await expect(page.getByRole('log')).toContainText('Your animation is ready.');
  const frames = async () =>
    (await saved(page)).snapshot.board?.drawings?.find((d: { motion?: unknown }) => d.motion)
      ?.motion.keyframes;
  await expect.poll(async () => (await frames())?.at(-1).time).toBe(2);
  const before = await frames();
  await ask(page, 'Make the animation slower');
  await button(page, 'Review on canvas').click();
  const apply = button(page, 'Apply reviewed changes');
  await expect(apply).toBeVisible();
  expect(await frames()).toEqual(before);
  await apply.click();
  await expect
    .poll(frames)
    .toEqual(before.map((frame: { time: number }) => ({ ...frame, time: frame.time * 2 })));
  await page.reload();
  await button(page, 'Play the process').click();
  await expect(timeline(page)).toHaveAttribute('max', '4');
  await timeline(page).fill('2');
  await expect.poll(() => center(page)).toEqual([180, 160]);
});
