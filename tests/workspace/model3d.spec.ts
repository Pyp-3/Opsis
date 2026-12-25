import { test, expect, type Page } from '@playwright/test';
import { signUp } from './session';

async function start(page: Page) {
  await signUp(page);
  await page.goto('/canvas');
  await page.getByRole('tab', { name: 'Model', exact: true }).click();
}
async function read(page: Page) {
  const [item] = await (await page.request.get('/v1/boards')).json();
  return item
    ? (await (await page.request.get('/v1/boards/' + item.id)).json()).snapshot.board?.model3d
    : null;
}
test('builds a solid, picks its surface, changes dimensions and restores the model after reload', async ({
  page,
}) => {
  await start(page);
  const panel = page.getByRole('tabpanel', { name: 'Model' });
  await panel.getByRole('button', { name: 'Add box' }).click();
  await panel.getByLabel('size X').fill('240');
  await panel.getByLabel('size X').press('Enter');
  await expect.poll(async () => (await read(page))?.parts[0].size[0]).toBe(240);
  await panel.getByRole('button', { name: 'Undo' }).click();
  await expect(panel.getByLabel('size X')).toHaveValue('100');
  await panel.getByRole('button', { name: 'Redo' }).click();
  await expect(panel.getByLabel('size X')).toHaveValue('240');
  const viewport = panel.getByLabel('3D model viewport');
  await viewport.click({ position: { x: 8, y: 8 } });
  await expect(panel.getByLabel('size X')).toHaveCount(0);
  await viewport.click();
  await expect(panel.getByLabel('size X')).toHaveValue('240');
  await expect(page.locator('.save-status')).toHaveText('Saved');
  await page.reload();
  await page.getByRole('tab', { name: 'Model', exact: true }).click();
  await expect(panel.getByLabel('size X')).toHaveValue('240');
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
