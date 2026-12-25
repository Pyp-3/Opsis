import { test, expect, type Page } from '@playwright/test';
import { signUp, accessibilityScan } from './session';
import { openEmailExample } from './board-fixtures';

const favorites = (page: Page) => page.getByRole('region', { name: 'Favorite boards' });
const star = (page: Page) =>
  page.getByRole('button', { name: 'Favorite An email’s journey', exact: true });
const settings = async (page: Page) =>
  (await (await page.request.get('/v1/account/settings')).json()).values['favorite-boards'];

test('favorite boards follow the account across browsers and filter the library without editing boards', async ({
  page,
  browser,
}) => {
  const account = await signUp(page);
  await openEmailExample(page);
  const [email] = await (await page.request.get('/v1/boards')).json();
  await page.goto('/');
  await page.getByRole('button', { name: 'Open example: DNS lookups' }).click();
  await expect(page.locator('.save-status')).toHaveText('Saved');
  await page.goto('/boards');
  await expect(star(page)).toHaveAttribute('aria-pressed', 'false');
  await star(page).click();
  await expect(star(page)).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Favorites only' }).click();
  await expect(page.locator('.board-card-open')).toHaveCount(1);
  await expect(page.locator('.board-card-open')).toContainText(email.title);
  expect(await settings(page)).toEqual([email.id]);
  expect((await (await page.request.get('/v1/boards/' + email.id)).json()).revision).toBe(
    email.revision,
  );
  await page.getByRole('link', { name: 'Home', exact: true }).click();
  await favorites(page)
    .getByRole('button', { name: /An email/ })
    .click();
  await expect(page.getByLabel('Board name')).toHaveValue(email.title);
  const other = await browser.newContext();
  try {
    const second = await other.newPage();
    expect(
      (
        await second.request.post('/v1/auth/login', {
          data: { email: account.email, password: account.password },
        })
      ).ok(),
    ).toBe(true);
    await second.goto('/');
    await expect(favorites(second)).toContainText(email.title);
    await second.goto('/boards');
    await star(second).click();
    await expect(star(second)).toHaveAttribute('aria-pressed', 'false');
  } finally {
    await other.close();
  }
  await page.goto('/boards');
  await expect(star(page)).toHaveAttribute('aria-pressed', 'false');
  expect(await settings(page)).toEqual([]);
});

test('a public favorite stays private to the reader and disappears when sharing stops', async ({
  page,
  browser,
}) => {
  await signUp(page, 'Favorite author');
  await openEmailExample(page);
  await page.getByRole('button', { name: 'Canvas colours' }).click();
  await page.getByRole('radio', { name: /Public/ }).click();
  await expect(page.getByRole('button', { name: /Copy link/ })).toBeVisible();
  const context = await browser.newContext();
  try {
    const reader = await context.newPage();
    await signUp(reader, 'Reader');
    await reader.goto('/boards');
    await reader.getByRole('tab', { name: 'Public boards' }).click();
    await reader.getByLabel('Search public boards').fill('Favorite author');
    await star(reader).click();
    await expect(star(reader)).toHaveAttribute('aria-pressed', 'true');
    expect(await settings(page)).toBeUndefined();
    await reader.goto('/');
    await expect(favorites(reader)).toContainText('An email’s journey');
    await page.getByRole('radio', { name: /Private/ }).click();
    await expect(page.getByRole('radio', { name: /Private/ })).toBeEnabled();
    await expect(page.getByRole('radio', { name: /Private/ })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    const [id] = await settings(reader);
    expect((await reader.request.get('/v1/boards/' + id)).status()).toBe(404);
    const listed = reader.waitForResponse('**/v1/boards/public');
    await reader.reload();
    expect(await (await listed).json()).not.toContainEqual(expect.objectContaining({ id }));
    await expect(favorites(reader)).toHaveCount(0);
    await expect(
      reader.getByRole('button', { name: 'An email’s journey by Favorite author', exact: true }),
    ).toHaveCount(0);
  } finally {
    await context.close();
  }
});

test('failed favorite saves stay unselected and malformed lists are rejected', async ({ page }) => {
  await signUp(page);
  await openEmailExample(page);
  const [email] = await (await page.request.get('/v1/boards')).json();
  await page.goto('/boards');
  for (const value of [[email.id, email.id], ['bad']]) {
    expect(
      (
        await page.request.put('/v1/account/settings/favorite-boards', { data: { value } })
      ).status(),
    ).toBe(400);
  }
  await page.route('**/v1/account/settings/favorite-boards', (route) =>
    route.fulfill({ status: 503 }),
  );
  await star(page).click();
  await expect(page.getByRole('alert')).toContainText('Could not save your favorites');
  await expect(star(page)).toHaveAttribute('aria-pressed', 'false');
  await page.unroute('**/v1/account/settings/favorite-boards');
  await star(page).click();
  await expect(star(page)).toHaveAttribute('aria-pressed', 'true');
  await page.setViewportSize({ width: 390, height: 844 });
  expect((await accessibilityScan(page)).violations).toEqual([]);
});
