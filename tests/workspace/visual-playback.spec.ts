import { test, expect, type Page } from '@playwright/test';
import { signUp } from './session';

async function ask(page: Page, prompt: string) {
  await page.getByRole('tab', { name: 'Chat', exact: true }).click();
  await page.getByLabel('Agent', { exact: true }).selectOption('demo');
  await page.getByLabel('What would you like to understand?').fill(prompt);
  await page.getByRole('button', { name: 'Generate diagram', exact: true }).click();
}
async function saved(page: Page) {
  const [entry] = await (await page.request.get('/v1/boards')).json();
  return await (await page.request.get('/v1/boards/' + entry.id)).json();
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const frame = (page: Page) =>
  page.getByLabel('3D model viewport').evaluate((c: HTMLCanvasElement) => c.toDataURL());

test('Chat previews a real mechanism, then Canvas and a guest play the saved motion without a graph', async ({
  page,
  browser,
}) => {
  await signUp(page);
  await page.goto('/canvas');
  const prompt = 'Build a steel hinged bracket, simulate at 1 s and show mass';
  await ask(page, prompt);
  const review = page.getByRole('region', { name: 'Review 3D proposal' });
  await expect(review).toContainText(/Mass · [0-9.]+ kg/);
  await expect(page.getByLabel('Simulation time')).toHaveValue('1');
  expect((await saved(page)).snapshot.board?.model3d).toBeFalsy();
  await page.screenshot({ path: test.info().outputPath('chat-model.png') });
  await button(page, 'Discard preview').click();
  await ask(page, prompt);
  await button(page, 'Apply model').click();
  await expect.poll(async () => (await saved(page)).snapshot.board?.model3d?.parts.length).toBe(2);
  const entry = await saved(page);
  expect(entry.snapshot.board.nodes).toEqual([]);
  await page.reload();
  await expect(page.getByLabel('3D model viewport')).toBeVisible();
  await button(page, 'Play the process').click();
  const timeline = page.getByRole('slider', { name: 'Process timeline' });
  await expect(timeline).toHaveAttribute('aria-valuetext', /^Step 1 of 7:/);
  await button(page, 'Next step').click();
  await expect(timeline).toHaveAttribute('aria-valuetext', /Bracket plate/);
  await button(page, 'Next step').click();
  await expect(page.locator('.player-caption')).toContainText('0.00 s');
  await expect(page.locator('.motion-readout')).toContainText('0.0°');
  const rest = await frame(page);
  await button(page, 'Next step').click();
  await button(page, 'Next step').click();
  await expect(page.locator('.player-caption')).toContainText('1.00 s');
  await expect(page.locator('.motion-readout')).toContainText('90.0°');
  await expect.poll(async () => (await frame(page)) !== rest).toBe(true);
  await page.screenshot({ path: test.info().outputPath('canvas-motion.png') });
  await button(page, 'Play').click();
  await expect(page.locator('.player-caption')).toContainText('Simulation complete');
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
    await button(reader, 'Next step').click();
    await expect(reader.getByLabel('3D model viewport')).toBeVisible();
    await expect(reader.locator('.player-caption')).toContainText('Bracket plate');
  } finally {
    await guest.close();
  }
});

test('a standalone plan plays its labels and shapes and coexists with a 3D scene', async ({
  page,
}) => {
  await signUp(page);
  await page.goto('/canvas');
  const mark = { ink: 'sky', strokeWidth: 2, line: 'solid', x: 10, y: 10, groupId: 'door' };
  const drawings = [
    { ...mark, id: 'box', shape: 'rect', width: 140, height: 90 },
    { ...mark, id: 'label', shape: 'text', text: 'Door', x: 20, y: 40, fontSize: 14 },
    {
      ...mark,
      id: 'bench',
      groupId: 'bench',
      shape: 'text',
      text: 'Bench',
      x: 200,
      y: 40,
      fontSize: 14,
    },
  ];
  await page.route(
    '**/v1/boards/generate',
    async (route) => {
      await route.fulfill({
        json: {
          title: 'Workshop',
          description: 'A floor plan',
          nodes: [],
          edges: [],
          drawings,
          turn: { reply: 'Two areas.' },
        },
      });
    },
    { times: 1 },
  );
  await ask(page, 'Draw a workshop');
  await expect(page.getByRole('log')).toContainText('The drawing is ready on Canvas.');
  await page.getByRole('tab', { name: /Canvas/ }).click();
  await expect(page.locator('[data-drawing]')).toHaveCount(3);
  await expect(page.locator('.save-status')).toHaveText('Saved');
  await page.reload();
  await button(page, 'Play the process').click();
  await button(page, 'Next step').click();
  await expect(page.locator('[data-drawing][data-playback=current]')).toHaveCount(2);
  await expect(page.locator('[data-drawing-label][data-playback=current]')).toHaveCount(2);
  await expect(page.locator('[data-drawing][data-playback=future]')).toHaveCount(1);
  await button(page, 'Next step').click();
  await expect(page.locator('.player-caption')).toContainText('Bench');
  await button(page, 'Close player').click();
  await ask(page, 'Build a steel hinged bracket');
  await button(page, 'Apply model').click();
  await button(page, 'Show 3D').click();
  await expect(page.getByLabel('3D model viewport')).toBeVisible();
  await button(page, 'Show 2D').click();
  await expect(page.locator('[data-drawing]')).toHaveCount(3);
  await button(page, 'Play the process').click();
  await expect(page.getByRole('slider', { name: 'Process timeline' })).toBeVisible();
  await page.keyboard.press('End');
  await expect(page.getByLabel('3D model viewport')).toBeVisible();
  await page.keyboard.press('Home');
  await expect(page.getByLabel('3D model viewport')).toHaveCount(0);
});
