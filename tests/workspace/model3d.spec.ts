import { test, expect, type Page, type Route } from '@playwright/test';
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
  await page.getByRole('button', { name: 'Hide sidebar', exact: true }).click();
  await expect(viewport).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('model proposals are provisional until accepted, with conversational edits in one undo step', async ({
  page,
}) => {
  await start(page);
  const prompt = page.getByLabel('Ask for a 3D model');
  await prompt.fill('Build a table');
  await prompt.press('Enter');
  await expect(page.getByRole('button', { name: 'Leg 4' })).toBeVisible();
  expect(await read(page)).toBeFalsy();
  await page.getByRole('button', { name: 'Apply model' }).click();
  await expect.poll(async () => (await read(page))?.parts.length).toBe(5);
  await prompt.fill('Make it 900 mm tall');
  await prompt.press('Enter');
  await page.getByRole('button', { name: 'Discard preview' }).click();
  expect((await read(page)).parts[0].position[1]).toBe(735);
  await prompt.press('Enter');
  await page.getByRole('button', { name: 'Apply model' }).click();
  await expect.poll(async () => (await read(page))?.parts[0].position[1]).toBe(885);
  await page.getByRole('tabpanel', { name: 'Model' }).getByRole('button', { name: 'Undo' }).click();
  await expect.poll(async () => (await read(page))?.parts[0].position[1]).toBe(735);
});

test('moves a table assembly, measures its legs and saves material but not the exploded view', async ({
  page,
}) => {
  await start(page);
  await page.getByLabel('Ask for a 3D model').fill('Build a table');
  await page.getByRole('button', { name: 'Preview model' }).click();
  await page.getByRole('button', { name: 'Apply model' }).click();
  await page.getByRole('button', { name: 'Leg 1' }).click();
  await page.getByLabel('Measure from Leg 1').selectOption({ label: 'Leg 2' });
  await expect(page.getByText('Center distance · 550 mm')).toBeVisible();
  await page.getByRole('combobox', { name: 'Material', exact: true }).selectOption('steel');
  await page.getByLabel('ΔX').fill('50');
  await page.getByRole('button', { name: 'Move assembly' }).click();
  await page.getByLabel('Explode', { exact: true }).fill('75');
  await expect.poll(async () => (await read(page))?.parts[0].position[0]).toBe(50);
  await page.reload();
  await page.getByRole('tab', { name: 'Model', exact: true }).click();
  await expect(page.getByLabel('Explode', { exact: true })).toHaveValue('0');
  await page.getByRole('button', { name: 'Leg 1' }).click();
  await expect(page.getByLabel('position X')).toHaveValue('-525');
  await expect(page.getByRole('combobox', { name: 'Material', exact: true })).toHaveValue('steel');
});

test('edits an extrusion and keeps its parametric cut editable across reload', async ({ page }) => {
  await start(page);
  const panel = page.getByRole('tabpanel', { name: 'Model' });
  await panel.getByText('Add box').click();
  await panel.getByText('Add extrusion').click();
  await panel.getByLabel('XY profile').fill('0,0 1,0 1,1 0,1');
  await panel.getByText('Apply profile').click();
  await panel.getByLabel('position X').fill('40');
  await panel.getByLabel('position X').press('Enter');
  await panel.getByText('Linked dimension').click();
  await panel.getByLabel('Scale factor').fill('0.5');
  await panel.getByText('Link dimension', { exact: true }).click();
  await expect(panel.getByLabel('size X')).toHaveValue('50');
  await panel.getByText('Box 1', { exact: true }).first().click();
  await panel.getByText('Solid operation').click();
  await panel.getByText('Apply operation').click();
  await expect.poll(async () => (await read(page))?.parts[0].operation?.kind).toBe('subtract');
  await page.reload();
  await page.getByRole('tab', { name: 'Model', exact: true }).click();
  await expect(panel.getByText('Release tool')).toBeVisible();
  await panel.getByLabel('size X').fill('200');
  await panel.getByLabel('size X').press('Enter');
  await panel.getByRole('button', { name: 'Extrusion 2' }).click();
  await expect(panel.getByLabel('size X')).toHaveValue('100');
  await expect(panel.getByLabel('XY profile')).toHaveValue('0,0 1,0 1,1 0,1');
});

test('scrubs and plays a saved slider without changing its rest pose', async ({ page }) => {
  await start(page);
  const panel = page.getByRole('tabpanel', { name: 'Model' });
  await panel.getByText('Add box').click();
  await panel.getByText('Motion joint').click();
  await panel.getByRole('combobox', { name: 'Joint type' }).selectOption('slider');
  await panel.getByRole('button', { name: 'Set joint' }).click();
  const time = panel.getByLabel('Simulation time');
  await time.fill('1');
  await expect(panel.getByText(/1.00 s · Box 1 · 90.0 mm/)).toBeVisible();
  await panel.getByText('Play motion').click();
  await expect(time).not.toHaveValue('1');
  await panel.getByText('Pause motion').click();
  await expect.poll(async () => (await read(page))?.parts[0].joint?.kind).toBe('slider');
  expect((await read(page)).parts[0].position).toEqual([0, 50, 0]);
  await page.reload();
  await page.getByRole('tab', { name: 'Model', exact: true }).click();
  await expect(time).toHaveValue('0');
  await expect(panel.getByText('Play motion')).toBeVisible();
});

test('exports parts and geometry, reviews a closed STL and restores the imported mesh', async ({
  page,
}) => {
  await start(page);
  const panel = page.getByRole('tabpanel', { name: 'Model' });
  await panel.getByText('Add box').click();
  await panel.getByRole('combobox', { name: 'Material' }).selectOption('steel');
  await panel.getByText('Engineering & CAD').click();
  await expect(panel.getByText('Total mass · 7.85 kg')).toBeVisible();
  async function save(name: string) {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      panel.getByRole('button', { name, exact: true }).click(),
    ]);
    expect(file.suggestedFilename()).toMatch(
      new RegExp('\\.' + name.split(' ').at(-1)!.toLowerCase() + '$'),
    );
    return file.path();
  }
  await save('Parts CSV');
  await save('DXF');
  await save('GLB');
  const path = await save('STL');
  await panel.getByLabel('Import STL or DXF').setInputFiles(path);
  await expect(panel.getByText(/16 triangles · 100 × 100 × 100 mm/)).toBeVisible();
  await expect(panel.getByText('1 / 64')).toBeVisible();
  await panel.getByRole('button', { name: 'Add mesh' }).click();
  await expect.poll(async () => (await read(page))?.parts[1]?.mesh?.faces.length).toBe(16);
  await page.reload();
  await page.getByRole('tab', { name: 'Model', exact: true }).click();
  await expect(panel.getByText('2 / 64')).toBeVisible();
});

test('a signed-out reader can orbit a linked model but has no editing controls', async ({
  page,
  browser,
}) => {
  await start(page);
  await page.getByText('Add cylinder').click();
  await expect.poll(async () => (await read(page))?.parts[0].shape).toBe('cylinder');
  const [entry] = await (await page.request.get('/v1/boards')).json();
  const response = await page.request.patch('/v1/boards/' + entry.id, {
    data: { revision: entry.revision, visibility: 'link' },
  });
  expect(response.ok()).toBe(true);
  const guest = await browser.newPage();
  try {
    await guest.goto('/canvas?board=' + entry.id);
    await guest.getByRole('tab', { name: 'Model', exact: true }).click();
    await expect(guest.getByLabel('3D model viewport')).toBeVisible();
    await expect(guest.getByLabel('size X')).toBeDisabled();
    await expect(guest.getByText('Add box')).toHaveCount(0);
    await expect(guest.getByLabel('Ask for a 3D model')).toHaveCount(0);
    await guest.getByRole('button', { name: 'Side', exact: true }).click();
  } finally {
    await guest.close();
  }
});

test('a delayed model proposal cannot overwrite a newer edit or follow a reader to another tab', async ({
  page,
}) => {
  await start(page);
  const panel = page.getByRole('tabpanel', { name: 'Model' });
  await panel.getByRole('button', { name: 'Add box' }).click();
  const prompt = panel.getByLabel('Ask for a 3D model');
  await prompt.fill('Make it red');
  async function delay() {
    let ready!: (route: Route) => void;
    const next = new Promise<Route>((resolve) => {
      ready = resolve;
    });
    await page.route('**/v1/boards/generate', ready, { times: 1 });
    await prompt.press('Enter');
    const route = await next;
    return () =>
      route.fulfill({ json: { scene: { version: 1, parts: [] }, reply: 'Delayed proposal' } });
  }
  let requests = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/v1/boards/generate')) requests++;
  });
  const stopped = await delay();
  await expect(panel.getByRole('status').filter({ hasText: 'Preparing 3D preview' })).toBeVisible();
  await panel.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(prompt).toBeEnabled();
  await stopped();
  await expect(prompt).toHaveValue('Make it red');
  expect(requests).toBe(1);
  await expect(panel.getByRole('region', { name: 'Model preview' })).toHaveCount(0);
  const send = await delay();
  await panel.getByRole('button', { name: 'Add sphere' }).click();
  await send();
  await expect(panel.getByText(/model changed during review/)).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Apply model' })).toBeDisabled();
  await panel.getByRole('button', { name: 'Discard preview' }).click();
  const late = await delay();
  await page.getByRole('tab', { name: 'Info', exact: true }).click();
  await late();
  await page.getByRole('tab', { name: 'Model', exact: true }).click();
  await expect(panel.getByRole('button', { name: 'Sphere 2' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Apply model' })).toHaveCount(0);
  await expect.poll(async () => (await read(page))?.parts.length).toBe(2);
});

async function propose(page: Page, text: string) {
  const prompt = page.getByLabel('Ask for a 3D model');
  await prompt.fill(text);
  await prompt.press('Enter');
  const review = page.getByRole('region', { name: 'Model preview' });
  await expect(review).toBeVisible();
  return review;
}

test('reviews a hinged extrusion, its linked bore and a calculated mass before moving the assembly', async ({
  page,
}) => {
  await start(page);
  const panel = page.getByRole('tabpanel', { name: 'Model' });
  const review = await propose(page, 'Build a steel hinged bracket, simulate at 1 s and show mass');
  await expect(review.getByText('2 part changes')).toBeVisible();
  await expect(panel.getByText(/1.00 s · Bracket plate · 90.0 °/)).toBeVisible();
  await expect(review.getByLabel('Local model calculations')).toContainText(/Mass · 0\.53\d+ kg/);
  expect(await read(page)).toBeFalsy();
  await review.getByText('Apply model').click();
  await expect(panel.getByLabel('Simulation time')).toHaveValue('0');
  await propose(page, 'Move assembly 40 mm X');
  await review.getByText('Apply model').click();
  await expect
    .poll(async () =>
      (await read(page))?.parts.map((part: { position: number[] }) => part.position[0]),
    )
    .toEqual([40, 40]);
  await panel.getByRole('button', { name: 'Undo' }).click();
  await expect
    .poll(async () =>
      (await read(page))?.parts.map((part: { position: number[] }) => part.position[0]),
    )
    .toEqual([0, 0]);
  await propose(page, 'Set width to 160 mm');
  await review.getByText('Apply model').click();
  await expect.poll(async () => (await read(page))?.parts[0].size[0]).toBe(160);
  await page.reload();
  await page.getByRole('tab', { name: 'Model', exact: true }).click();
  await expect(panel.getByLabel('XY profile')).toHaveValue('0,0 120,0 120,60 100,80 20,80 0,60');
  await expect(panel.getByRole('combobox', { name: 'Operation', exact: true })).toHaveValue(
    'subtract',
  );
  await expect(panel.getByLabel('Joint type')).toHaveValue('hinge');
  await expect(panel.getByRole('combobox', { name: 'Material', exact: true })).toHaveValue('steel');
  await panel.getByRole('button', { name: 'Bore' }).click();
  await expect(panel.getByLabel('size X')).toHaveValue('40');
  await expect(panel.getByLabel('size X')).toBeDisabled();
});

test('calculates and exports on request without an edit, then stages an attached STL until accepted', async ({
  page,
}, testInfo) => {
  await start(page);
  const panel = page.getByRole('tabpanel', { name: 'Model' });
  const review = await propose(page, 'Add a steel box');
  await review.getByText('Apply model').click();
  await expect.poll(async () => (await read(page))?.parts[0].material).toBe('steel');
  const before = await read(page);
  await propose(page, 'Show mass and export STL, GLB, DXF and CSV');
  await expect(review.getByText('Mass · 7.85 kg')).toBeVisible();
  await expect(review.getByText('Volume · 1000 cm³')).toBeVisible();
  await expect(review.getByText('Apply model')).toHaveCount(0);
  let path = '';
  for (const format of ['CSV', 'DXF', 'GLB', 'STL']) {
    const [file] = await Promise.all([
      page.waitForEvent('download'),
      review.getByRole('button', { name: 'Save ' + format }).click(),
    ]);
    expect(file.suggestedFilename()).toMatch(new RegExp('\\.' + format.toLowerCase() + '$'));
    path = testInfo.outputPath(file.suggestedFilename());
    await file.saveAs(path);
  }
  await review.getByText('Done').click();
  expect(await read(page)).toEqual(before);
  await panel.getByLabel('Attach STL or DXF').setInputFiles(path);
  await expect(panel.getByText(/16 triangles · 100 × 100 × 100 mm/)).toBeVisible();
  await propose(page, 'Import as aluminum and measure this part');
  await expect(review.getByText('Mass · 2.7 kg')).toBeVisible();
  await review.getByText('Discard preview').click();
  expect(await read(page)).toEqual(before);
  await propose(page, 'Import as aluminum and measure this part');
  await review.getByText('Apply model').click();
  await expect.poll(async () => (await read(page))?.parts[1]?.mesh?.faces.length).toBe(16);
  await page.reload();
  await page.getByRole('tab', { name: 'Model', exact: true }).click();
  await panel.getByRole('button', { name: 'opsis-model.stl' }).click();
  await expect(panel.getByRole('combobox', { name: 'Material', exact: true })).toHaveValue(
    'aluminum',
  );
});

test('previews an exploded distance measurement on a phone without altering history or spread', async ({
  page,
}) => {
  await start(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Hide sidebar', exact: true }).click();
  const panel = page.getByRole('tabpanel', { name: 'Model' });
  await panel.getByText('Add box').click();
  await panel.getByText('Add cylinder').click();
  const review = await propose(page, 'Show distance and explode 80%');
  await expect(review.getByText('Center distance to Box 1 · 125 mm')).toBeVisible();
  await expect(review.getByText(/Choose a material/)).toBeVisible();
  await expect(panel.getByLabel('Explode', { exact: true })).toHaveValue('80');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await review.getByText('Done').click();
  await expect(panel.getByLabel('Explode', { exact: true })).toHaveValue('0');
  await panel.getByRole('button', { name: 'Undo' }).click();
  await expect(panel.getByText('1 / 64')).toBeVisible();
});
