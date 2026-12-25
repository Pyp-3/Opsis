import { expect, test, type Page } from '@playwright/test';
import { openEmailExample } from './board-fixtures';
import { accessibilityScan, signUp } from './session';

async function interruptedEdit(page: Page) {
  await signUp(page);
  await openEmailExample(page);
  const [board] = await (await page.request.get('/v1/boards')).json();
  const url = '/v1/boards/' + board.id;
  const read = async () => (await page.request.get(url)).json();
  const saved = await read();
  await page.route('**' + url, (route) =>
    route.request().method() === 'PUT' ? route.abort('failed') : route.continue(),
  );
  await page.locator('[data-id="sender"]').click();
  await page.getByLabel('Personal notes').fill('Unsaved field notes');
  await page.getByLabel('Source title').focus();
  await expect(page.locator('.save-status')).toContainText('Could not save');
  await page.unroute('**' + url);
  return { read, saved, url };
}

test('recovery compares local notes before autosave and resumes the original on request', async ({
  page,
}) => {
  const { read, saved } = await interruptedEdit(page);
  await page.reload();
  await page.getByText('Concept sender', { exact: true }).click();
  await expect(page.getByRole('region', { name: 'Comparison results' })).toContainText(
    'Unsaved field notes',
  );
  await expect(page.getByRole('heading', { name: 'Saved', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await accessibilityScan(page)).violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect((await read()).revision).toBe(saved.revision);
  await page.getByRole('button', { name: 'Resume editing' }).click();
  await expect
    .poll(async () => (await read()).snapshot.board.nodes[0].notes)
    .toBe('Unsaved field notes');
  await expect(page.locator('.save-status')).toHaveText('Saved');
  await page.reload();
  await expect(page.locator('[data-id="sender"]')).toBeAttached();
  await expect(page.getByText('Review unsaved changes')).toHaveCount(0);
});

test('concurrent saved edits and local recovery survive in separate boards', async ({ page }) => {
  const { read, saved, url } = await interruptedEdit(page);
  saved.snapshot.board.nodes[0].notes = 'Changed elsewhere';
  expect(
    (
      await page.request.put(url, { data: { revision: saved.revision, snapshot: saved.snapshot } })
    ).ok(),
  ).toBe(true);
  await page.reload();
  await page.getByText('Concept sender', { exact: true }).click();
  await expect(page.locator('.comparison-values')).toContainText('Changed elsewhere');
  await expect(page.locator('.comparison-values')).toContainText('Unsaved field notes');
  await expect(page.getByRole('button', { name: 'Resume editing' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Recover as separate copy' }).click();
  await expect(page.locator('.save-status')).toHaveText('Saved');
  const list = await (await page.request.get('/v1/boards')).json();
  expect(list).toHaveLength(2);
  expect((await read()).snapshot.board.nodes[0].notes).toBe('Changed elsewhere');
  await page.reload();
  await page.locator('[data-id="sender"]').click();
  await expect(page.getByLabel('Personal notes')).toHaveValue('Unsaved field notes');
});

test('a failed comparison keeps local edits until an explicit discard after retry', async ({
  page,
}) => {
  const { read, saved, url } = await interruptedEdit(page);
  await page.route('**' + url, (route) => route.abort('failed'));
  await page.reload();
  await expect(page.getByRole('status')).toContainText('last snapshot');
  await expect(page.getByRole('button', { name: 'Use saved version' })).toHaveCount(0);
  await page.unroute('**' + url);
  await page.getByRole('button', { name: 'Check again' }).click();
  await page.getByRole('button', { name: 'Use saved version' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Use saved version' }).click();
  await page.getByRole('button', { name: 'Discard local edits' }).click();
  await expect(page.locator('[data-id="sender"]')).toBeAttached();
  await page.reload();
  await page.locator('[data-id="sender"]').click();
  await expect(page.getByLabel('Personal notes')).toHaveValue('');
  expect((await read()).revision).toBe(saved.revision);
});
