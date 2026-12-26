import { test, expect, type Page } from '@playwright/test';
import { signUp } from './session';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const model = (page: Page) => page.getByRole('tab', { name: 'Model', exact: true });
async function saved(page: Page) {
  const [item] = await (await page.request.get('/v1/boards')).json();
  return item
    ? (await (await page.request.get('/v1/boards/' + item.id)).json()).snapshot.board?.model3d
    : undefined;
}

test('Chat previews rebounds, seeks contacts, and the saved model follows the same trajectory in Play', async ({
  page,
}) => {
  await signUp(page);
  await page.goto('/canvas');
  await page.getByRole('tab', { name: 'Chat', exact: true }).click();
  await page.getByLabel('Agent', { exact: true }).selectOption('demo');
  await page.getByLabel('What would you like to understand?').fill('Build a bounce test');
  await button(page, 'Generate diagram').click();
  const results = page.getByLabel('Physics results');
  await expect(results).toContainText('Impulse 32.385 N·s');
  expect(await saved(page)).toBeFalsy();
  await results.getByRole('button', { name: /Impact 1 of .*0.2327 s/ }).click();
  await expect(results).toContainText('Touching');
  await button(page, 'Next impact').click();
  await expect(results).toContainText('Impulse 19.431 N·s');
  await button(page, 'Previous impact').click();
  await expect(results).toContainText('Impulse 32.385 N·s');
  await page.getByLabel('Simulation time').fill('0.25');
  await expect(page.locator('.model-playback')).toContainText('-274.9 mm · 1355.4 mm/s');
  await expect(results).toContainText('No contact at this pose');
  await page.screenshot({ path: test.info().outputPath('bounce.png') });
  await button(page, 'Apply model').click();
  await expect.poll(async () => (await saved(page))?.restitution).toBe(0.6);
  await page.reload();
  await button(page, 'Play the process').click();
  for (let i = 0; i < 4; i++) await button(page, 'Next step').click();
  await expect(page.locator('.motion-readout')).toContainText('-274.9 mm');
  await expect(page.locator('.motion-readout')).toHaveText(/ · 1 impact$/);
  await button(page, 'Close player').click();
  await model(page).click();
  await page.getByText('Impact response · 0.6').click();
  await page.getByLabel('Restitution', { exact: true }).fill('0');
  await button(page, 'Update impacts').click();
  await button(page, 'Landing pad').click();
  await page.getByLabel('Simulation time').fill('0.5');
  await expect(results).toContainText('Contact load [0, -86.982, 0] N');
  await expect(results).toContainText('Reaction [0, 98.75, 0] N');
  await expect(results).toContainText('Impulse -20.241 N·s');
  await expect.poll(async () => (await saved(page))?.restitution).toBe(0);
  await page.reload();
  await model(page).click();
  await page.getByLabel('Simulation time').fill('0.5');
  await expect(page.locator('.model-playback')).toContainText('-300.0 mm · 0.0 mm/s');
  await page.getByText('Impact response · 0').click();
  await button(page, 'Disable impacts').click();
  await expect(results).toContainText('Detection only');
  await expect(page.locator('.model-playback')).toContainText('-450.0 mm');
  await page
    .getByRole('tabpanel', { name: 'Model' })
    .getByRole('button', { name: 'Undo', exact: true })
    .click();
  await expect(results).toContainText('Restitution 0');
  await expect(page.locator('.model-playback')).toContainText('-300.0 mm');
});

test('a restitution-only proposal requires review and keeps zero distinct from disabled', async ({
  page,
}) => {
  await signUp(page);
  await page.goto('/canvas');
  await model(page).click();
  const input = page.getByLabel('Ask for a 3D model');
  await input.fill('Build a drop test');
  await input.press('Enter');
  await button(page, 'Apply model').click();
  await expect.poll(async () => (await saved(page))?.parts.length).toBe(2);
  await input.fill('Set restitution to 0');
  await input.press('Enter');
  await expect(button(page, 'Apply model')).toBeVisible();
  await expect(page.getByText('1 model change', { exact: true })).toBeVisible();
  expect((await saved(page)).restitution).toBeUndefined();
  await button(page, 'Discard preview').click();
  await expect(page.getByLabel('Physics results')).toContainText('Detection only');
  await page.getByText('Impact response · off').click();
  await button(page, 'Enable impacts').click();
  await expect.poll(async () => (await saved(page))?.restitution).toBe(0.6);
});
