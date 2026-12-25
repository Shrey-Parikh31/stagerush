import { expect, freeSeats, holdSeats, pay, seat, signedIn, signIn, sql, test } from './shop';

// One show has a line, so these take turns.
test.describe.configure({ mode: 'serial' });
const show = 'paper-comets', seatsPage = `/events/${show}/seats`;
const opens = (when: string, room = 20) => {
  sql(`DELETE FROM line_places WHERE event_id = '${show}'`);
  sql(`UPDATE events SET on_sale_at = now() + interval '${when}', room = ${room} WHERE id = '${show}'`);
};
const buy = async (page: Parameters<typeof pay>[0], many: number) => {
  for (const id of freeSeats(show, many)) await seat(page, id).click();
  await holdSeats(page);
  await pay(page).click();
  await expect(page.getByRole('heading', { name: 'Booking confirmed' })).toBeVisible();
};

test('join early, get a turn, buy four', async ({ page }) => {
  opens('1 hour');
  await page.clock.install();
  await page.goto(`/events/${show}`);
  await page.getByRole('link', { name: 'Join the waiting line' }).click();
  await page.getByRole('button', { name: 'Sign in to join' }).click();
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'You have joined the line' })).toBeVisible();
  await page.getByRole('link', { name: 'StageRush home' }).click();
  await expect(page.locator('#bar')).toContainText('You are in line for Paper Comets');
  sql(`UPDATE events SET on_sale_at = now() WHERE id = '${show}'`);
  await page.clock.fastForward(20_000); // this long before opening, pages ask every 20 seconds
  await expect(page.locator('#bar')).toContainText('It is your turn for Paper Comets');
  await page.getByRole('link', { name: 'Choose seats' }).click();
  await expect(page.getByText('Your turn', { exact: true })).toBeVisible();
  await buy(page, 4);
  await page.goto(seatsPage);
  await expect(page.getByRole('heading', { name: 'You have all 4 of your tickets' })).toBeVisible();
});

test('the next person is let in without doing anything', async ({ page, browser }) => {
  opens('-1 minute', 1);
  const second = await (await browser.newContext()).newPage(), third = await (await browser.newContext()).newPage();
  await Promise.all([page, second, third].map((p) => signedIn(p)));
  await page.goto(seatsPage);
  await page.getByRole('button', { name: 'Join the line' }).click();
  await expect(page.getByRole('heading', { name: 'Choose your seats' })).toBeVisible();
  await second.goto(seatsPage);
  await second.getByRole('button', { name: 'Join the line' }).click();
  await expect(second.getByRole('heading', { name: 'You are next' })).toBeVisible();
  await third.goto(seatsPage);
  await third.getByRole('button', { name: 'Join the line' }).click();
  await expect(third.getByText('person ahead of you at most')).toBeVisible();
  await buy(page, 1);
  await expect(second.getByRole('heading', { name: 'Choose your seats' })).toBeVisible();
  await expect(third.getByRole('heading', { name: 'You are next' })).toBeVisible();
  await Promise.all([second.context().close(), third.context().close()]);
});

test('a turn that runs out can start again at the back', async ({ page }) => {
  opens('-1 minute');
  await signedIn(page);
  await page.goto(seatsPage);
  await page.getByRole('button', { name: 'Join the line' }).click();
  await expect(page.getByRole('heading', { name: 'Choose your seats' })).toBeVisible();
  sql(`UPDATE line_places SET turn_until = clock_timestamp() - interval '1 second' WHERE event_id = '${show}'`);
  await expect(page.getByRole('heading', { name: 'Your turn has ended' })).toBeVisible();
  await page.getByRole('button', { name: 'Join again' }).click();
  await expect(page.getByRole('heading', { name: 'Choose your seats' })).toBeVisible();
});

test('a tab in the background keeps its place', async ({ page }) => {
  opens('1 hour');
  await page.clock.install();
  await signedIn(page);
  await page.goto(seatsPage);
  await page.getByRole('button', { name: 'Join the line' }).click();
  await expect(page.getByRole('heading', { name: 'You have joined the line' })).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
  });
  for (let i = 0; i < 2; i++) {
    const asked = page.waitForResponse('**/line/check', { timeout: 5000 });
    await page.clock.fastForward(20_000);
    await asked;
  }
});

test('the page opens the sale on its own', async ({ page }) => {
  opens('6 seconds');
  await signedIn(page);
  await page.goto(seatsPage);
  await page.getByRole('button', { name: 'Join the line' }).click();
  await expect(page.getByRole('heading', { name: 'You have joined the line' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Choose your seats' })).toBeVisible({ timeout: 20_000 }); // 6 seconds, then up to 10
});

test('the server decides whose turn it is, not the page', async ({ page }) => {
  opens('1 hour');
  await signedIn(page);
  const [id] = freeSeats(show, 1);
  const r = await page.request.post(`/api/events/${show}/holds`, { data: { seat_ids: [id] } });
  expect(r.status()).toBe(403);
});
