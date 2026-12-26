import { expect, test, type Page } from '@playwright/test';
import { signUp } from './session';
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const view = (page: Page) => page.getByLabel('3D model viewport');

async function open(page: Page) {
  await signUp(page);
  await page.goto('/canvas');
  await page.getByRole('tab', { name: 'Model', exact: true }).click();
}
async function ink(page: Page) {
  return view(page).evaluate((c: HTMLCanvasElement) => {
    const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let pixels = 0,
      left = c.width,
      right = 0,
      selectedLeft = c.width,
      selectedRight = 0;
    for (let i = 3; i < data.length; i += 4)
      if (data[i]) {
        pixels++;
        const x = ((i - 3) / 4) % c.width;
        // The amber selection outline belongs to the sphere. The box can still be visible.
        if (data[i - 3] === 255 && data[i - 2] === 226 && data[i - 1] === 144) {
          selectedLeft = Math.min(selectedLeft, x);
          selectedRight = Math.max(selectedRight, x);
        }
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
    return {
      selection:
        selectedLeft <= selectedRight ? (selectedLeft + selectedRight) / (2 * c.width) : null,
      fraction: pixels / (c.width * c.height),
      center: (left + right) / (2 * c.width),
    };
  });
}
test('focus, keyboard orbit and cursor zoom inspect parts without changing the board', async ({
  page,
}) => {
  await open(page);
  await button(page, 'Add box').click();
  await button(page, 'Add sphere').click();
  await button(page, 'Front').click();
  await expect(page.locator('.save-status')).toHaveText('Saved');
  const board = async () => (await (await page.request.get('/v1/boards')).json())[0];
  const original = await board();
  const viewport = view(page);
  const rect = (await viewport.boundingBox())!;
  // Leave room on both sides for the zoom so neither outer edge is clipped.
  await button(page, 'Zoom model out').click();
  await button(page, 'Zoom model out').click();
  await page.mouse.move(rect.x + rect.width * 0.77, rect.y + rect.height / 2);
  await page.mouse.wheel(0, -200);
  await expect.poll(async () => (await ink(page)).center).toBeLessThan(0.46);
  await expect
    .poll(async () => (await ink(page)).center)
    .toBeCloseTo(0.77 - 0.27 * Math.exp(0.3), 2);
  await button(page, 'Frame selected part').click();
  await expect.poll(async () => (await ink(page)).selection).toBeGreaterThan(0.45);
  await expect.poll(async () => (await ink(page)).selection).toBeCloseTo(0.5, 2);
  await viewport.press('Home');
  const fitted = (await ink(page)).fraction;
  await viewport.press('ArrowRight');
  await expect.poll(async () => (await ink(page)).fraction).not.toBe(fitted);
  await button(page, 'Iso').click();
  await page.screenshot({ path: test.info().outputPath('studio.png') });
  expect((await board()).revision).toBe(original.revision);
});
test('a phone can pinch to inspect the scene without selecting a face', async ({ page }) => {
  await open(page);
  await button(page, 'Add box').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await button(page, 'Hide sidebar').click();
  await button(page, 'Front').click();
  const box = (await view(page).boundingBox())!;
  const before = (await ink(page)).fraction;
  const protocol = await page.context().newCDPSession(page);
  const touches = (distance: number) =>
    [-1, 1].map((side, i) => ({
      x: box.x + box.width / 2 + side * distance,
      y: box.y + box.height / 2,
      id: i + 1,
    }));
  for (const [type, touchPoints] of [
    ['touchStart', touches(30)],
    ['touchMove', touches(53)],
    ['touchEnd', []],
  ] as const) {
    await protocol.send('Input.dispatchTouchEvent', { type, touchPoints: [...touchPoints] });
  }
  await expect.poll(async () => (await ink(page)).fraction).toBeGreaterThan(before * 1.5);
  await expect(page.getByLabel('size X')).toBeVisible();
  await button(page, 'Fit model').click();
  await page.screenshot({ path: test.info().outputPath('phone.png') });
  await expect(button(page, 'Top')).toBeInViewport();
});
