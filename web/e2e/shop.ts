// What every test needs: a new fan each time, and a way to make time pass.
import { expect, test as base, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';

/** Every test also fails if the page logs an error, such as a blocked file or a crash. */
export const test = base.extend<{ quiet: void; allowed: RegExp[] }>({
  allowed: [[/status of (401|402|403|404|409|410|422)/], { option: true }],
  quiet: [async ({ page, allowed }, use) => {
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error' && !allowed.some((a) => a.test(m.text()))) errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));
    await use();
    expect(errors).toEqual([]);
  }, { auto: true }],
});
export { expect };

/** Runs in the test database only. Two minutes of waiting becomes one line. */
export const sql = (text: string) =>
  execFileSync('docker', ['exec', 'stagerush-postgres-1', 'psql', '-U', 'stagerush', '-d', 'stagerush_e2e', '-tAc', text], { encoding: 'utf8' }).trim();

let next = Math.floor(Math.random() * 9_000_000);
export const newPhone = () => `212${String(2_000_000 + (next++ % 7_999_999)).padStart(7, '0')}`;

export async function signIn(page: Page, phone = newPhone()) {
  await page.getByLabel('Mobile number').fill(phone);
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByRole('button', { name: 'Use this code' }).click();
  await expect(page.getByText('My account')).toBeVisible();
  return phone;
}
export async function signedIn(page: Page) {
  await page.goto('/sign-in');
  return signIn(page);
}
/** Seats nobody else is using, so tests can run side by side. Each test takes the next ones. */
export function freeSeats(show: string, many: number, area = '%') {
  const ids = sql(`SELECT pg_advisory_xact_lock(1); INSERT INTO test_seats SELECT id FROM seats WHERE event_id = '${show}' AND area LIKE '${area}' AND access = 'none' AND status = 'free' AND id NOT IN (SELECT id FROM test_seats) ORDER BY random() LIMIT ${many} RETURNING id`);
  const list = ids.split('\n').filter((l) => /^\d+$/.test(l)).map(Number);
  expect(list).toHaveLength(many);
  return list;
}
export const seat = (page: Page, id: number) => page.locator(`[data-seat="${id}"]`);
export async function pick(page: Page, show: string, many: number, area?: string) {
  await page.goto(`/events/${show}/seats`);
  const ids = freeSeats(show, many, area);
  for (const id of ids) await seat(page, id).click();
  await expect(page.locator('.plan .mine')).toHaveCount(many);
  return ids;
}
export const holdSeats = async (page: Page) => {
  await page.getByRole('button', { name: /^Continue/ }).click();
  await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible();
};
export const pay = (page: Page) => page.getByRole('button', { name: /^Pay \$/ });
export const bankWill = async (page: Page, what: string) => {
  await page.getByText('Demo options').click();
  await page.getByText(what).click();
};
