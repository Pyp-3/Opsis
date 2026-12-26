import { test, expect, type Page } from '@playwright/test';
import { signUp } from './session';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const model = (page: Page) => page.getByRole('tab', { name: 'Model', exact: true });
async function saved(page: Page) {
  const [item] = await (await page.request.get('/v1/boards')).json();
  return item ? await (await page.request.get('/v1/boards/' + item.id)).json() : null;
}

test('checks the falling assembly in Chat, seeks the first collision, and plays the saved motion for a reader', async ({
  page,
  browser,
}) => {
  await signUp(page);
  await page.goto('/canvas');
  await page.getByRole('tab', { name: 'Chat', exact: true }).click();
  await page.getByLabel('Agent', { exact: true }).selectOption('demo');
  await page.getByLabel('What would you like to understand?').fill('Build a drop test');
  await button(page, 'Generate diagram').click();
  const physics = page.getByLabel('Physics results');
  await expect(physics).toContainText('No contact at this pose');
  await expect(physics).toContainText('Reaction [0, 0, 0] N');
  await expect(page.locator('.model-playback')).toContainText('-55.4 mm');
  expect((await saved(page)).snapshot.board?.model3d).toBeFalsy();
  await button(page, 'Scan motion').click();
  const contact = physics.getByRole('button', {
    name: /First contact · 0\.232\d+ s · Steel cube \/ Landing pad/,
  });
  await contact.click();
  await expect(physics).toContainText('Touching · Steel cube');
  await page.getByLabel('Simulation time').fill('0.25');
  await expect(physics).toContainText('Overlap · Steel cube / Landing pad');
  await page.screenshot({ path: test.info().outputPath('physics.png') });
  await button(page, 'Apply model').click();
  await expect
    .poll(async () => (await saved(page)).snapshot.board?.model3d?.parts[0]?.joint?.responsive)
    .toBe(true);
  const entry = await saved(page);
  expect(entry.snapshot.board.nodes).toEqual([]);
  expect(entry.snapshot.board.edges).toEqual([]);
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
    await expect(reader.locator('.motion-readout')).toContainText('0.0 mm');
    await button(reader, 'Next step').click();
    await expect(reader.locator('.motion-readout')).toContainText('-346.3 mm');
    await button(reader, 'Next step').click();
    await expect(reader.locator('.motion-readout')).toContainText('-450.0 mm');
    await button(reader, 'Close player').click();
    await model(reader).click();
    await reader.getByText('Forces & gravity').click();
    await expect(reader.getByLabel('Force Y')).toBeDisabled();
    await expect(button(reader, 'Apply forces')).toBeDisabled();
  } finally {
    await guest.close();
  }
});

test('load editing changes the trajectory once, invalidates the old scan, and persists after undo and redo', async ({
  page,
}) => {
  await signUp(page);
  await page.goto('/canvas');
  await model(page).click();
  const panel = page.getByRole('tabpanel', { name: 'Model' });
  await page.getByLabel('Ask for a 3D model').fill('Build a drop test');
  await button(page, 'Preview model').click();
  await button(page, 'Apply model').click();
  await button(page, 'Scan motion').click();
  await expect(page.getByText(/First contact/)).toBeVisible();
  await page.getByText('Forces & gravity').click();
  await expect(page.getByLabel('Drive by load')).toBeChecked();
  await page.getByLabel('Scene gravity').fill('0');
  await page.getByLabel('Force Y').fill('-7.85');
  await page.getByLabel('Load offset X').fill('100');
  await button(page, 'Apply forces').click();
  const physics = page.getByLabel('Physics results');
  await expect(physics).toContainText('Moment [0, 0, 0.785] N·m');
  await expect(physics).not.toContainText('First contact');
  await page.getByLabel('Simulation time').fill('0.5');
  await expect(page.locator('.model-playback')).toContainText('-125.0 mm');
  await panel.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(physics).toContainText('Applied [0, -10, 0] N');
  await panel.getByRole('button', { name: 'Redo', exact: true }).click();
  await expect.poll(async () => (await saved(page))?.snapshot.board?.model3d?.gravity).toBe(0);
  await page.reload();
  await model(page).click();
  await expect(physics).toContainText('Applied [0, -7.85, 0] N');
  await page.getByLabel('Explode', { exact: true }).fill('100');
  await button(page, 'Scan motion').click();
  await expect(physics).toContainText('First contact · 0.7746 s');
  await page.getByText('Forces & gravity').click();
  await button(page, 'Clear force').click();
  await button(page, 'Scan motion').click();
  await expect(physics).toContainText('No contact over 1 s');
});

test('checks a stationary load and static interference on a narrow display', async ({ page }) => {
  await signUp(page);
  await page.goto('/canvas');
  await model(page).click();
  await button(page, 'Add box').click();
  await button(page, 'Add box').click();
  await page.getByLabel('position X').fill('100');
  await page.getByLabel('position X').press('Enter');
  await button(page, 'Physics').click();
  const results = page.getByLabel('Physics results');
  await expect(results).toContainText('Touching');
  await expect(button(page, 'Scan motion')).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Material', exact: true }).selectOption('steel');
  await page.getByText('Forces & gravity').click();
  await page.getByLabel('Force Y').fill('-10');
  await page.getByLabel('Load offset X').fill('50');
  await button(page, 'Apply forces').click();
  await expect(results).toContainText('Moment [0, 0, 0.5] N·m');
  await page.getByLabel('position X').fill('99');
  await page.getByLabel('position X').press('Enter');
  await expect(results).toContainText('Overlap');
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, 'Hide sidebar').click();
  const viewport = page.getByLabel('3D model viewport');
  await expect.poll(async () => (await viewport.boundingBox())?.height ?? 0).toBeGreaterThan(200);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath('phone-physics.png') });
});
