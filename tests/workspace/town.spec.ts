import { test, expect, type Page } from '@playwright/test';
import { signUp } from './session';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const tab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });
async function saved(page: Page) {
  const [item] = await (await page.request.get('/v1/boards')).json();
  return item ? await (await page.request.get('/v1/boards/' + item.id)).json() : null;
}
const pixels = (page: Page) =>
  page.getByLabel('3D model viewport').evaluate((el: HTMLCanvasElement) => {
    const data = el.getContext('2d')!.getImageData(0, 0, el.width, el.height).data;
    let count = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) count++;
    return count;
  });

test('a wireframe keeps picking, undo and the saved camera style', async ({ page }) => {
  await signUp(page);
  await page.goto('/canvas');
  await tab(page, 'Model').click();
  await button(page, 'Add box').click();
  await expect.poll(() => pixels(page)).toBeGreaterThan(1000);
  const filled = await pixels(page);
  await button(page, 'Wireframe').click();
  await expect.poll(() => pixels(page)).toBeLessThan(filled / 3);
  expect(await pixels(page)).toBeGreaterThan(100);
  const viewport = page.getByLabel('3D model viewport');
  await viewport.click({ position: { x: 8, y: 90 } });
  await expect(page.getByLabel('size X')).toHaveCount(0);
  await viewport.click();
  await expect(page.getByLabel('size X')).toHaveValue('100');
  await button(page, 'Undo').click();
  await expect(button(page, 'Wireframe')).toHaveAttribute('aria-pressed', 'false');
  await button(page, 'Redo').click();
  await expect.poll(async () => (await saved(page))?.snapshot.board?.model3d?.wireframe).toBe(true);
  await page.reload();
  await expect(button(page, 'Wireframe')).toHaveAttribute('aria-pressed', 'true');
  await button(page, 'Top').click();
  await expect.poll(() => pixels(page)).toBeGreaterThan(100);
});

async function ask(page: Page, prompt: string) {
  await tab(page, 'Chat').click();
  await page.getByLabel('Agent', { exact: true }).selectOption('demo');
  await page.getByLabel('What would you like to understand?').fill(prompt);
  await button(page, 'Generate diagram').click();
}
const stats = (page: Page) => page.getByRole('group', { name: 'Town simulation' });
const motion = (page: Page) =>
  page.locator('.town-motion').evaluate((el: HTMLCanvasElement) => el.toDataURL());
test('Chat previews a town with moving traffic and packets and plays it for a guest without any flowchart', async ({
  page,
  browser,
}) => {
  await signUp(page);
  await page.goto('/canvas');
  await ask(
    page,
    'Build a 12 by 8 miniature wireframe town with 48 cars and 6 packets per tick, capacity 1, one bridge. Simulate at 6 s.',
  );
  await expect(page.getByLabel('Simulation time')).toHaveValue('6');
  await expect(stats(page)).toContainText('48 cars');
  await expect(stats(page)).toContainText(/[1-9]\d* delivered/);
  await expect(button(page, 'Wireframe')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => pixels(page)).toBeGreaterThan(5000);
  expect((await saved(page)).snapshot.board?.model3d).toBeFalsy();
  await page.screenshot({ path: test.info().outputPath('town-review.png') });
  await button(page, 'Apply model').click();
  await expect
    .poll(async () => (await saved(page))?.snapshot.board?.model3d?.town?.crossings)
    .toBe('bridge');
  const entry = await saved(page);
  expect(entry.snapshot.board.nodes).toEqual([]);
  expect(entry.snapshot.board.edges).toEqual([]);
  expect(entry.snapshot.board.drawings ?? []).toEqual([]);
  expect(entry.snapshot.board.model3d.parts).toEqual([]);
  await page.reload();
  await expect(page.getByLabel('3D model viewport')).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('town-canvas.png') });
  await button(page, 'Play the process').click();
  await button(page, 'Next step').click();
  await expect(page.locator('.player-caption')).toContainText('12 × 8 town');
  await button(page, 'Next step').click();
  const before = await motion(page);
  await button(page, 'Play').click();
  await expect.poll(async () => (await motion(page)) !== before).toBeTruthy();
  await button(page, 'Pause').click();
  await button(page, 'Next step').click();
  await expect(page.locator('.player-caption')).toContainText('6.00 s');
  await expect(stats(page)).toContainText(/[1-9]\d* queued/);
  const counters = await stats(page).boundingBox();
  const caption = await page.locator('.player-caption').boundingBox();
  expect(counters!.y + counters!.height).toBeLessThan(caption!.y);
  await page.screenshot({ path: test.info().outputPath('town-play.png') });
  await button(page, 'Close player').click();
  expect((await saved(page)).revision).toBe(entry.revision);
  const shared = await page.request.patch('/v1/boards/' + entry.id, {
    data: { visibility: 'link', revision: entry.revision },
  });
  expect(shared.ok()).toBeTruthy();
  const guest = await browser.newContext();
  try {
    const reader = await guest.newPage();
    await reader.goto('/canvas?board=' + entry.id);
    await button(reader, 'Play the process').click();
    for (let i = 0; i < 3; i++) await button(reader, 'Next step').click();
    await expect(stats(reader)).toContainText(/[1-9]\d* delivered/);
    await button(reader, 'Close player').click();
    await tab(reader, 'Model').click();
    await expect(button(reader, 'Update town')).toHaveCount(0);
    await expect(reader.getByLabel('Columns', { exact: true })).toHaveValue('12');
  } finally {
    await guest.close();
  }
});

test('a static town scales to 4096 boxes, survives reload and responds to changing crossings', async ({
  page,
}) => {
  await signUp(page);
  await page.goto('/canvas');
  await tab(page, 'Model').click();
  await button(page, 'Add town').click();
  await expect(stats(page)).toHaveCount(0);
  await expect(page.getByLabel('Simulation time')).toHaveCount(0);
  const input = (name: string) => page.getByLabel(name, { exact: true });
  for (const name of ['Rows', 'Columns']) await input(name).fill('64');
  await input('Layout seed').fill('19');
  await button(page, 'Update town').click();
  await expect(page.getByText('4096 buildings', { exact: true })).toBeVisible();
  await expect.poll(() => pixels(page)).toBeGreaterThan(20000);
  await page.screenshot({ path: test.info().outputPath('large-town.png') });
  await button(page, 'Undo').click();
  await expect(input('Columns')).toHaveValue('10');
  await button(page, 'Redo').click();
  await expect.poll(async () => (await saved(page))?.snapshot.board?.model3d?.town?.rows).toBe(64);
  expect(JSON.stringify((await saved(page)).snapshot.board.model3d).length).toBeLessThan(400);
  await page.reload();
  await tab(page, 'Model').click();
  await expect(input('Layout seed')).toHaveValue('19');
  for (const name of ['Rows', 'Columns']) await input(name).fill('5');
  await input('Cars').fill('12');
  await input('Packets / tick').fill('4');
  await page.getByRole('combobox', { name: 'Crossings', exact: true }).selectOption('closed');
  await button(page, 'Update town').click();
  await expect(stats(page)).toContainText('12 stranded');
  await input('Simulation time').press('End');
  await expect(stats(page)).toContainText(/[1-9]\d* dropped/);
  await page.getByRole('combobox', { name: 'Crossings', exact: true }).selectOption('open');
  await button(page, 'Update town').click();
  await expect(stats(page)).toContainText('0 stranded');
  await expect(stats(page)).toContainText('0 dropped');
  await button(page, 'Play motion').click();
  await button(page, 'Pause motion').click();
  await button(page, 'Reset motion').click();
  await button(page, 'Top').click();
  await page.screenshot({ path: test.info().outputPath('top-town.png') });
  await button(page, 'Remove town').click();
  await expect(button(page, 'Add town')).toBeVisible();
  await button(page, 'Undo').click();
  await expect(input('Cars')).toHaveValue('12');
});
