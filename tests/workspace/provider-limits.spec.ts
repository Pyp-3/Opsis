import { test, expect, type Route } from '@playwright/test';
import { accessibilityScan, signUp } from './session';

// The host checks its real CLI logins, so the browser suite serves fixed reports instead.
const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
const claude = (session: number) => ({
  provider: 'claude',
  limits: {
    provider: 'claude',
    status: session >= 80 ? 'warning' : 'allowed',
    windows: [
      {
        id: 'session',
        label: 'Session (5 hours)',
        models: null,
        usedPercent: session,
        resetsAt: at(134),
        windowMinutes: 300,
      },
      {
        id: 'week',
        label: 'Week · all models',
        models: null,
        usedPercent: 41,
        resetsAt: at(4 * 1440),
        windowMinutes: 10080,
      },
      {
        id: 'week:sonnet',
        label: 'Week · Sonnet',
        models: 'sonnet',
        usedPercent: 100,
        resetsAt: at(2 * 1440),
        windowMinutes: 10080,
      },
    ],
    plan: 'max',
    observedAt: at(-3),
    source: 'check',
  },
  problem: null,
  checking: false,
});
const codex = {
  provider: 'codex',
  limits: null,
  problem: 'The CLI is not installed here, or its version is not supported.',
  checking: false,
};

test('the composer shows the host’s provider limits for the chosen model', async ({ page }) => {
  let session = 12;
  const refreshes: unknown[] = [];
  const serve = (route: Route) => route.fulfill({ json: { providers: [claude(session), codex] } });
  await page.route('**/v1/providers/limits', serve);
  await page.route('**/v1/providers/limits/refresh', async (route) => {
    refreshes.push(route.request().postDataJSON());
    session = 85;
    await serve(route);
  });

  await signUp(page, 'Limit watcher');
  await page.goto('/');
  await page.getByRole('button', { name: 'Open example: An email’s journey' }).click();
  await page.getByRole('tab', { name: 'Chat', exact: true }).click();
  await page.getByLabel('Agent', { exact: true }).selectOption('claude');

  // Haiku counts against the shared windows only.
  const pill = page.getByRole('button', { name: /^Claude limits:/ });
  await expect(pill).toHaveAccessibleName('Claude limits: 5h 12% · Week 41%');
  await pill.click();
  const panel = page.getByRole('region', { name: 'Claude limits' });
  await expect(panel).toContainText('max plan');
  await expect(panel).toContainText('Session (5 hours)12% used');
  await expect(panel.locator('li.is-other-model')).toContainText('not counted for this model');
  await expect(panel).toContainText('Checked 3 min ago');
  expect((await accessibilityScan(page)).violations).toEqual([]);

  // A check asks the host for that provider only, and the meter follows the new report.
  await panel.getByRole('button', { name: 'Check now' }).click();
  await expect(pill).toHaveAccessibleName('Claude limits: 5h 85% · Week 41%');
  await expect(pill).toHaveClass(/is-warning/);
  expect(refreshes).toEqual([{ providers: ['claude'] }]);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();

  // The model picker marks a model whose own window is used up.
  await page.getByRole('button', { name: /^Model settings:/ }).click();
  const model = page.getByLabel('Model', { exact: true });
  await expect(model.locator('option[value="claude-sonnet-5-5"]')).toHaveText(
    'Sonnet 5.5 · limit reached',
  );
  await expect(model.locator('option[value="claude-opus-5-5"]')).toHaveText('Opus 5.5');
  await model.selectOption('claude-sonnet-5-5');
  await expect(pill).toHaveAccessibleName(/^Claude limits: Limit reached · resets in 2d/);
  await expect(pill).toHaveClass(/is-limited/);
  await pill.click();
  await expect(panel.getByRole('status')).toContainText('used up');

  // A provider whose CLI is missing says so instead of showing numbers.
  await page.getByLabel('Agent', { exact: true }).selectOption('codex');
  const codexPill = page.getByRole('button', { name: /^Codex limits:/ });
  await expect(codexPill).toHaveAccessibleName('Codex limits: Limits unavailable');
  await codexPill.click();
  await expect(page.getByRole('region', { name: 'Codex limits' })).toContainText('not installed');
});

test('the limits panel fits a phone screen', async ({ page }) => {
  await page.route('**/v1/providers/limits', (route) =>
    route.fulfill({ json: { providers: [claude(12), codex] } }),
  );
  await page.setViewportSize({ width: 390, height: 780 });
  await signUp(page, 'Phone limits');
  await page.goto('/');
  await page.getByRole('button', { name: 'Open example: An email’s journey' }).click();
  await page.getByRole('tab', { name: 'Chat', exact: true }).click();
  await page.getByLabel('Agent', { exact: true }).selectOption('claude');
  await page.getByRole('button', { name: /^Claude limits:/ }).click();
  const panel = page.getByRole('region', { name: 'Claude limits' });
  await expect(panel).toBeVisible();
  const box = (await panel.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(390);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  // On a smaller phone the pill wraps to the left of the last row. The
  // panel used to align its right edge with the pill and open off-screen.
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 360, height: 732 });
  await page.getByRole('button', { name: /^Claude limits:/ }).click();
  const narrow = (await panel.boundingBox())!;
  expect(narrow.x).toBeGreaterThanOrEqual(0);
  expect(narrow.x + narrow.width).toBeLessThanOrEqual(360);
  expect(narrow.y).toBeGreaterThanOrEqual(0);
  await expect(panel.getByRole('button', { name: 'Check now' })).toBeInViewport();
});

test('model metadata needs a signed-in member and respects host checks being off', async ({
  page,
}) => {
  const models = (data: object) => page.request.post('/v1/providers/models', { data });
  const query = { provider: 'codex', connection: 'cli' };
  expect((await models(query)).status()).toBe(401);
  await signUp(page, 'Catalogue reader');
  expect((await models({ ...query, executablePath: '/untrusted' })).status()).toBe(400);
  expect((await models({ ...query, connection: 'api' })).status()).toBe(400);
  expect(await (await models(query)).json()).toMatchObject({
    problem: 'off',
    models: [],
    plan: null,
  });
});

test('Chat uses reported models, respects quota and keeps explicit choices through refresh and reload', async ({
  page,
}) => {
  let removed = false;
  const next = { id: 'claude-new', label: 'New release', efforts: ['medium', 'high'] };
  const full = { id: 'claude-sonnet-next', label: 'Sonnet Next', efforts: ['low', 'medium'] };
  await page.route('**/v1/providers/models', (route) => {
    const query = route.request().postDataJSON();
    if (query.provider !== 'claude') return route.continue();
    expect(query).toEqual({ provider: 'claude', connection: 'cli' });
    return route.fulfill({
      json: {
        models: removed ? [full] : [full, next],
        plan: 'Pro',
        checkedAt: at(0),
        partial: false,
        problem: null,
      },
    });
  });
  await page.route('**/v1/providers/limits', (route) => {
    const entry = claude(18);
    return route.fulfill({
      json: { providers: [{ ...entry, limits: { ...entry.limits, plan: null } }, codex] },
    });
  });
  await signUp(page, 'Model reader');
  await page.goto('/');
  await page.getByRole('button', { name: 'Open example: An email’s journey' }).click();
  await page.getByRole('tab', { name: 'Chat', exact: true }).click();
  await page.getByLabel('Agent', { exact: true }).selectOption('claude');
  const pill = page.getByRole('button', { name: /^Claude limits:/ });
  await pill.click();
  const panel = page.getByRole('region', { name: 'Claude limits' });
  await expect(panel).toContainText('Pro plan');
  await expect(panel).toContainText('82% remaining');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /^Model settings:/ }).click();
  const model = page.getByLabel('Model', { exact: true });
  await expect(model.locator('option')).toHaveText([
    'Sonnet Next · limit reached',
    'New release',
    'Custom model ID…',
  ]);
  await expect(page.getByLabel('Custom model ID')).toHaveValue('haiku');
  await page.getByLabel('Show task-based suggestions').check();
  await page.getByLabel('Task', { exact: true }).selectOption('branches');
  await expect(page.getByText('Suggested:', { exact: false })).toContainText('claude-new');
  const saved = page.waitForResponse('**/v1/account/settings/model-preferences');
  await page.getByRole('button', { name: 'Apply suggested model and effort' }).click();
  expect((await saved).ok()).toBe(true);
  await expect(model).toHaveValue(next.id);
  const effort = page.getByLabel('Reasoning effort');
  await expect(effort.locator('option')).toHaveText(['Medium', 'High']);
  await expect(effort).toHaveValue('medium');
  removed = true;
  await page.getByRole('button', { name: 'Refresh models' }).click();
  await expect(page.getByLabel('Custom model ID')).toHaveValue(next.id);
  await expect(page.getByText(/Your selection is unchanged/)).toBeVisible();
  await expect(page.getByText(/No suggestion while/)).toBeVisible();
  removed = false;
  await page.goto('/settings');
  await page.reload();
  await expect(model).toHaveValue(next.id);
  await expect(effort).toHaveValue('medium');
});

test('switching connections replaces token limits and keeps unavailable subscription data unknown', async ({
  page,
}) => {
  await page.route('**/v1/providers/models', (route) => {
    const query = route.request().postDataJSON();
    if (query.provider !== 'kimi') return route.continue();
    const api = query.connection === 'api';
    return route.fulfill({
      json: {
        models: api
          ? [{ id: 'kimi-new', label: 'Kimi New', contextTokens: 128000, outputTokens: 4000 }]
          : [],
        plan: null,
        checkedAt: at(0),
        partial: false,
        problem: api ? null : 'unsupported',
      },
    });
  });
  await signUp(page, 'API reader');
  await page.goto('/settings');
  const panel = page.getByRole('region', { name: 'Agents and models' });
  await panel.getByLabel('Agent', { exact: true }).selectOption('kimi');
  const model = panel.getByLabel('Model', { exact: true });
  await model.selectOption('kimi-new');
  await expect(panel).toContainText(/128.?000 context tokens · 4.?000 output tokens/);
  await expect(panel).toContainText('Subscription and usage limits are not reported');
  await panel.getByRole('combobox', { name: 'Connection', exact: true }).selectOption('cli');
  await expect(panel).toContainText('No model list for this connection');
  await expect(panel).not.toContainText('context tokens');
  await expect(panel.getByLabel('Custom model ID')).toHaveValue('kimi-new');
  await expect(panel.getByLabel('Reasoning effort')).toBeDisabled();
});
