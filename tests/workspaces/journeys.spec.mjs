import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { fixtures } from './fixtures.mjs';
const origin = process.env.WORKSPACE_BROWSER_ORIGIN ?? 'http://127.0.0.1:5191';
test('public entry, seven client areas, mobile tenant submission and staff delivery use the same origin', async ({
  browser,
}) => {
  const f = await fixtures(),
    contexts = [];
  async function pageFor(user, width = 1280) {
    const c = await browser.newContext({ viewport: { width, height: 900 } });
    contexts.push(c);
    if (user)
      await c.addCookies([
        { name: 'pi_workspace', value: user.token, url: origin, httpOnly: true, sameSite: 'Lax' },
      ]);
    return c.newPage();
  }
  try {
    const pub = await pageFor(null, 390);
    await pub.goto(origin);
    await pub.getByRole('link', { name: 'Tenant Portal', exact: true }).click();
    await expect(pub.getByRole('heading', { name: 'Sign in to ProInspect' })).toBeVisible();
    const tenant = await pageFor(f.tenant, 390);
    await tenant.goto(origin + '/tenant');
    await tenant.getByRole('link', { name: 'New request' }).click();
    await tenant.getByLabel('Request subtype').selectOption('Plumbing');
    await tenant.getByLabel('Affected area').fill('Laundry');
    await tenant.getByLabel('Subject (required)').fill('Leaking laundry tap');
    await tenant.getByLabel('Description (required)').fill('Please inspect the tap.');
    await tenant.getByRole('button', { name: 'Submit request' }).click();
    await expect(tenant.getByRole('heading', { name: 'Leaking laundry tap' })).toBeVisible();
    const id = new URL(tenant.url()).pathname.split('/').pop();
    const staff = await pageFor(f.staff);
    await staff.goto(origin + '/admin');
    await staff.getByRole('link', { name: 'Leaking laundry tap' }).click();
    await staff.getByRole('button', { name: 'Share request with property clients' }).click();
    const client = await pageFor(f.client, 390);
    await client.goto(origin + '/client');
    for (const name of [
      'Overview',
      'Properties',
      'Services & inspections',
      'Requests',
      'Tenancies',
      'Reports & documents',
      'Approvals & payments',
    ]) {
      await client
        .getByRole('navigation', { name: 'Client Portal' })
        .getByRole('link', { name, exact: true })
        .click();
      await expect(client.locator('h1')).toBeVisible();
      expect(
        await client.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2),
      ).toBe(true);
    }
    await client.goto(origin + '/client/requests/' + id);
    await expect(client.getByRole('heading', { name: 'Leaking laundry tap' })).toBeVisible();
    await expect(client.getByText('Please inspect the tap.', { exact: true })).toHaveCount(0);
    const result = await new AxeBuilder({ page: client })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
    await client.goto(origin + '/client/services');
    await client.getByRole('link', { name: 'Request a service' }).click();
    await client
      .getByRole('combobox', { name: 'Service', exact: true })
      .selectOption('routine-inspection');
    await client.getByLabel('Subject', { exact: true }).fill('Routine inspection');
    await client
      .getByLabel('Describe the work or assistance you need')
      .fill('Coordinate access with management.');
    await client.getByRole('button', { name: 'Request a service' }).click();
    await expect(
      client.getByRole('heading', { name: 'Routine inspection', exact: true }),
    ).toBeVisible();
    await client.goto(origin + '/onboarding/residential');
    await client.getByRole('button', { name: 'Create draft' }).click();
    await client.getByLabel('Relationship *', { exact: true }).selectOption('owner');
    await client.getByRole('button', { name: 'Continue' }).click();
    await client.getByLabel('Engagement *', { exact: true }).selectOption('register');
    await client.getByRole('button', { name: 'Continue' }).click();
    await client.getByLabel('Customer name *', { exact: true }).fill('Customer name');
    await client.getByRole('button', { name: 'Save and exit' }).click();
    await client.getByRole('link', { name: 'Continue application' }).click();
    await expect(client.getByLabel('Customer name *', { exact: true })).toHaveValue(
      'Customer name',
    );
    await client.getByRole('button', { name: 'Sign out' }).click();
    await client.goto(origin + '/client');
    await expect(client.getByRole('heading', { name: 'Sign in to ProInspect' })).toBeVisible();
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
    await f.db.end();
  }
});
