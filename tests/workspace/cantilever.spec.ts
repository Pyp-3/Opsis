import { expect, test } from '@playwright/test';
import { signUp } from './session';

test('previews a loaded cantilever, changes stiffness and restores the saved elastic support', async ({
  page,
}) => {
  await signUp(page);
  await page.goto('/canvas');
  const model = page.getByRole('tab', { name: 'Model', exact: true });
  await model.click();
  const panel = page.getByRole('tabpanel', { name: 'Model' });
  const button = (name: string) => panel.getByRole('button', { name, exact: true });
  const results = panel.getByLabel('Physics results');
  const modulus = panel.getByLabel('Young’s modulus · GPa');
  async function editSupport() {
    if (!(await modulus.isVisible()))
      await panel.getByText('Elastic deformation', { exact: true }).click();
  }
  async function savedPart() {
    const [entry] = await (await page.request.get('/v1/boards')).json();
    if (!entry) return;
    const board = await (await page.request.get('/v1/boards/' + entry.id)).json();
    return board.snapshot.board?.model3d?.parts[0];
  }

  await panel.getByLabel('Ask for a 3D model').fill('Build a cantilever');
  await button('Preview model').click();
  // 200 × 20 × 10 mm aluminium with 10 N at the free end and its own weight.
  const flexible = 'Tip [0, -0.060273, 0] mm';
  const stiffer = 'Tip [0, -0.041589, 0] mm';
  await expect(results).toContainText(flexible);
  await expect(results).toContainText('Peak stress 3.1589 MPa');
  await expect(results).toContainText('Axial strain 0');
  expect(await savedPart()).toBeUndefined();

  const view = panel.getByLabel('Deformation view');
  await expect(view).toHaveValue('100');
  const rendered = () =>
    panel.getByLabel('3D model viewport').evaluate((el: HTMLCanvasElement) => el.toDataURL());
  const bent = await rendered();
  await view.selectOption('0');
  await expect(view).toHaveValue('0');
  await expect.poll(async () => (await rendered()) !== bent).toBe(true);
  const rest = await rendered();
  await view.selectOption('100');
  await expect.poll(async () => (await rendered()) !== rest).toBe(true);
  await expect(results).toContainText(flexible);

  await button('Apply model').click();
  await button('Cantilever').click();
  await editSupport();
  await expect(modulus).toHaveValue('69');
  await modulus.fill('100');
  await button('Apply elasticity').click();
  await expect(results).toContainText(stiffer);
  await expect(results).toContainText('Peak stress 3.1589 MPa');
  await button('Undo').click();
  await expect(results).toContainText(flexible);
  await button('Redo').click();
  await expect(results).toContainText(stiffer);
  await expect
    .poll(async () => (await savedPart())?.elasticity)
    .toEqual({ axis: 'X', fixed: 'negative', modulus: 100 });

  await page.reload();
  await model.click();
  await expect(results).toContainText(stiffer);
  await editSupport();
  await expect(modulus).toHaveValue('100');
  await button('Remove elasticity').click();
  await expect(results).not.toContainText('Peak stress');
  await expect
    .poll(async () => {
      const part = await savedPart();
      return part && !part.elasticity && part.name === 'Cantilever';
    })
    .toBe(true);
});
