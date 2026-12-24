import { bankWill, expect, freeSeats, holdSeats, pay, pick, seat, signedIn, sql, test } from './shop';

const show = 'gravel-sunday';
const orderOf = (page: { url(): string }) => page.url().split('/').pop()!;
const charges = (order: string) => sql(`SELECT count(*) FROM bank_charges WHERE key = '${order}'`);
const holdOf = orderOf;
const endHold = (hold: string) => sql(`UPDATE seats SET held_until = clock_timestamp() - interval '1 second' WHERE hold_id = '${hold}'`);

test('a wrong promo code, then the bank says no, then yes', async ({ page }) => {
  await signedIn(page);
  await pick(page, show, 1);
  await holdSeats(page);
  await page.getByLabel('Promo code').fill('FREE');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('That promo code does not exist.')).toBeVisible();
  await bankWill(page, 'Declines it');
  await pay(page).click();
  await expect(page.getByText('The bank said no and took nothing.')).toBeVisible();
  await page.getByText('Approves it').click();
  await pay(page).click();
  await expect(page.getByRole('heading', { name: 'Booking confirmed' })).toBeVisible();
});

test('the bank takes the money but its answer is lost', async ({ page }) => {
  await signedIn(page);
  await pick(page, show, 2);
  await holdSeats(page);
  await bankWill(page, 'Goes silent');
  await pay(page).click();
  await expect(page.getByRole('heading', { name: 'Confirming your payment' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Booking confirmed' })).toBeVisible({ timeout: 35_000 });
  await expect(page.locator('.ticket')).toHaveCount(2);
  expect(charges(orderOf(page))).toBe('1');
});

test.describe('with a broken connection', () => {
  test.use({ allowed: [/Failed to load resource/] });

  test('our own reply to Pay is lost, and paying again does not charge twice', async ({ page }) => {
    await signedIn(page);
    await pick(page, show, 1);
    await holdSeats(page);
    await page.route('**/pay', async (r) => { await r.fetch(); await r.abort(); }, { times: 1 });
    await pay(page).click();
    await expect(page.getByText('You cannot be charged twice for these seats.')).toBeVisible();
    await pay(page).click();
    await expect(page.getByRole('heading', { name: 'Booking confirmed' })).toBeVisible();
    expect(charges(orderOf(page))).toBe('1');
  });

  test('the site cannot be reached, then comes back', async ({ page }) => {
    await page.route('**/api/**', (r) => r.abort());
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'We cannot reach StageRush' })).toBeVisible();
    await page.unroute('**/api/**');
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'Paper Comets', level: 1 })).toBeVisible();
  });

  test('signing out without a connection does not pretend to work', async ({ page }) => {
    await signedIn(page);
    await page.route('**/sign-out', (r) => r.abort());
    await page.getByText('My account').click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await expect(page.getByText('You are still signed in')).toBeVisible();
    await expect(page.getByText('My account')).toBeVisible();
  });
});

test('Pay never charges a price the button does not show', async ({ page }) => {
  await signedIn(page);
  await pick(page, show, 1, 'floor');
  await holdSeats(page);
  await page.getByLabel(/Demo Gold card/).check();
  await expect(pay(page)).toHaveText('Pay $60');
  await page.route('**/quote?gold=false*', async (r) => { await new Promise((done) => setTimeout(done, 1500)); await r.continue(); });
  await page.getByLabel(/Demo card ending 4242/).check();
  await expect(pay(page)).toBeDisabled({ timeout: 1000 });
  await expect(pay(page)).toHaveText('Pay $65');
  await pay(page).click();
  await expect(page.getByText('You paid $65')).toBeVisible();
});

test('a printed ticket has no menus on it', async ({ page }) => {
  await signedIn(page);
  await pick(page, show, 1);
  await holdSeats(page);
  await pay(page).click();
  await expect(page.locator('.ticket')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('.ticket')).toBeVisible();
  for (const part of ['header', 'footer', '.no-print']) await expect(page.locator(part)).toBeHidden();
  await page.screenshot({ path: 'test-results/print.png', fullPage: true });
});

test('tapping Pay twice buys once', async ({ page }) => {
  await signedIn(page);
  await pick(page, show, 1);
  await holdSeats(page);
  await pay(page).dblclick();
  await expect(page.getByRole('heading', { name: 'Booking confirmed' })).toBeVisible();
  expect(charges(orderOf(page))).toBe('1');
});

test('the hold runs out while looking at checkout', async ({ page }) => {
  await signedIn(page);
  await pick(page, show, 1);
  await page.clock.install();
  await holdSeats(page);
  endHold(holdOf(page));
  await page.clock.fastForward('02:05');
  await expect(page.getByRole('heading', { name: 'These seats are no longer held for you' })).toBeVisible();
  await page.getByRole('link', { name: 'Choose seats again' }).click();
  await expect(page.getByRole('heading', { name: 'Choose your seats' })).toBeVisible();
});

test('the hold ran out just before Pay was tapped', async ({ page }) => {
  await signedIn(page);
  await pick(page, show, 1);
  await holdSeats(page);
  endHold(holdOf(page));
  await pay(page).click();
  await expect(page.getByText('You were not charged.')).toBeVisible();
});

test('two people want the same seat', async ({ page, browser }) => {
  const other = await (await browser.newContext()).newPage();
  await Promise.all([signedIn(page), signedIn(other)]);
  const [id] = freeSeats(show, 1);
  await Promise.all([page, other].map((p) => p.goto(`/events/${show}/seats`)));
  await seat(other, id).click();
  await seat(page, id).click();
  // The slower one has not heard the news yet: their seat list is frozen as it was.
  await page.route(`**/api/events/${show}`, (r) => r.abort());
  await holdSeats(other);
  await page.unroute(`**/api/events/${show}`);
  await page.getByRole('button', { name: /^Continue/ }).click();
  await expect(page.locator('.panel .error')).toHaveText(/Someone got there first\. The closest free seats are|just taken/);
  await expect(seat(page, id)).toHaveClass(/held/);
  await expect(page.locator('.plan .mine')).toHaveCount(0);
  await other.context().close();
});

test('giving seats back', async ({ page }) => {
  await signedIn(page);
  const [id] = await pick(page, show, 1);
  await holdSeats(page);
  await page.getByRole('link', { name: 'Change seats' }).click();
  await expect(seat(page, id)).toHaveClass(/mine/);
  await page.getByRole('button', { name: 'Release my held seats' }).click();
  await expect(page.locator('.plan .mine')).toHaveCount(0);
  await expect(seat(page, id)).toHaveClass(/free/);
  await seat(page, id).click();
  await holdSeats(page);
  await page.getByRole('button', { name: 'Cancel and release seats' }).click();
  await expect(page.getByRole('heading', { name: 'Choose your seats' })).toBeVisible();
  await expect(seat(page, id)).toHaveClass(/free/);
});

test('no more than six seats', async ({ page }) => {
  const ids = await pick(page, 'midnight-freeway', 6);
  const [extra] = freeSeats('midnight-freeway', 1);
  await seat(page, extra).click();
  await expect(page.getByText('You can choose up to 6 for this show.')).toBeVisible();
  await expect(page.locator('.plan .mine')).toHaveCount(6);
  await seat(page, ids[0]).click();
  await seat(page, extra).click();
  await expect(seat(page, extra)).toHaveClass(/mine/);
});

test('a wheelchair space says what it is', async ({ page }) => {
  await page.goto('/events/midnight-freeway/seats');
  await page.getByRole('button', { name: /wheelchair space.*available/ }).first().click();
  await expect(page.getByText('This is a wheelchair space. Please choose it only if you need it.')).toBeVisible();
});

test('a show with nothing left', async ({ page }) => {
  sql(`WITH f AS (INSERT INTO fans (id, phone) VALUES (gen_random_uuid(), '+12129999999') RETURNING id), h AS (INSERT INTO holds (id, fan_id) SELECT gen_random_uuid(), id FROM f RETURNING id) UPDATE seats SET status = 'held', hold_id = h.id, held_until = now() + interval '1 hour' FROM h WHERE event_id = 'map-maker'`);
  await page.goto('/events/map-maker');
  await expect(page.getByRole('button', { name: 'Sold out' })).toBeDisabled();
  await page.goto('/events/map-maker/seats');
  await expect(page.getByRole('heading', { name: 'No seats left' })).toBeVisible();
});

test('a show that has started is no longer offered', async ({ page }) => {
  const shows = await (await page.request.get('/api/events')).json();
  shows.find((s: { id: string }) => s.id === 'lake-letters').starts_at = new Date(Date.now() - 1000).toISOString();
  await page.route('**/api/events', (r) => r.fulfill({ json: shows }));
  await page.goto('/?q=lake');
  await expect(page.getByRole('heading', { name: 'Nothing matches yet' })).toBeVisible();
  await page.goto('/events/lake-letters');
  await expect(page.getByText('This show has already started')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sale closed' })).toBeDisabled();
});
