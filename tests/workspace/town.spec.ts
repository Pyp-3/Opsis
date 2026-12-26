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
