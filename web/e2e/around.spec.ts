import { expect, freeSeats, holdSeats, newPhone, pay, pick, seat, signedIn, signIn, test } from './shop';

const show = 'salt-road';

test('search, cities and kinds of show', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Movies', exact: true }).click();
  await expect(page.locator('.show')).toHaveCount(4);
  await page.getByLabel('City').selectOption('Chicago');
  await expect(page.getByRole('heading', { name: 'Movies in Chicago' })).toBeVisible();
  await expect(page.locator('.show')).toHaveCount(1);
  await page.goBack();
  await expect(page.locator('.show')).toHaveCount(4);
  await page.goBack();
  await expect(page.locator('.feature')).toBeVisible();

  await page.getByRole('searchbox').pressSequentially('lantern');
  await expect(page.locator('.show')).toHaveCount(1);
  await page.getByRole('searchbox').fill('zzz');
  await expect(page.getByText('Nothing matches yet')).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: 'See everything' }).first().click();
  await expect(page.locator('.feature')).toBeVisible();
  await expect(page.getByRole('searchbox')).toHaveValue('');
});

test('search on another page offers shows', async ({ page }) => {
  await page.goto('/how-it-works');
  await page.getByRole('searchbox').fill('moon');
  await page.getByRole('list', { name: 'Matching shows' }).getByRole('link').click();
  await expect(page).toHaveURL(/moon-heist$/);
});

test('Back never lands on a page that is finished', async ({ page }) => {
  await page.goto('/');
  await page.locator('.show', { hasText: 'Salt Road' }).click();
  await page.getByRole('link', { name: 'Select seats' }).click();
  const [id] = freeSeats(show, 1);
  await seat(page, id).click();
  await page.getByRole('button', { name: /^Continue/ }).click();
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/salt-road\/seats$/);
  await expect(seat(page, id)).toHaveClass(/mine/);
  await page.goForward();
  await pay(page).click();
  await expect(page.getByRole('heading', { name: 'Booking confirmed' })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/salt-road\/seats$/);
  await expect(page.locator('.plan .mine')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/salt-road$/);
  await page.goBack();
  await expect(page.locator('.feature')).toBeVisible();
});

test('chosen seats survive a look around', async ({ page }) => {
  await pick(page, show, 2);
  await page.getByRole('link', { name: 'StageRush home' }).click();
  await page.locator('.show', { hasText: 'Salt Road' }).click();
  await page.getByRole('link', { name: 'Select seats' }).click();
  await expect(page.locator('.plan .mine')).toHaveCount(2);
});

test('held seats follow you around the site', async ({ page }) => {
  await signedIn(page);
  await pick(page, show, 1);
  await holdSeats(page);
  await page.getByRole('link', { name: 'StageRush home' }).click();
  await expect(page.locator('#bar')).toContainText('1 seat held for Salt Road');
  await page.reload();
  await page.getByRole('link', { name: 'Continue to payment' }).click();
  await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible();
  await expect(page.locator('#bar')).toHaveCount(0);
});

test('signing in, with mistakes', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Mobile number').pressSequentially('123');
  await page.getByRole('button', { name: 'Send code' }).click();
  await expect(page.getByRole('alert')).toContainText('Enter a 10-digit US mobile number');
  await page.getByLabel('Mobile number').fill('');
  await page.getByLabel('Mobile number').pressSequentially(newPhone());
  await expect(page.getByLabel('Mobile number')).toHaveValue(/^\(212\) \d{3}-\d{4}$/);
  await page.getByRole('button', { name: 'Send code' }).click();
  const right = (await page.locator('.demo b').textContent())!;
  await page.getByLabel('6-digit code').pressSequentially(right === '111111' ? '222222' : '111111');
  await expect(page.getByRole('alert')).toContainText('That code is not right.');
  await page.getByLabel('6-digit code').fill('');
  await page.getByLabel('6-digit code').pressSequentially(right); // no button needed
  await expect(page.getByText('My account')).toBeVisible();
  await page.goto('/sign-in?next=/tickets');
  await expect(page).toHaveURL(/\/tickets$/);
  await page.getByText('My account').click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.locator('#sign-in')).toBeVisible();
  await expect(page.locator('.feature')).toBeVisible();
});

test('a new number after a typing mistake', async ({ page }) => {
  await page.goto('/sign-in');
  await page.getByLabel('Mobile number').fill(newPhone());
  await page.getByRole('button', { name: 'Send code' }).click();
  await page.getByRole('button', { name: 'Change number' }).click();
  await signIn(page);
});

for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)'])
  test(`sign-in never sends anyone to ${bad}`, async ({ page }) => {
    await page.goto(`/sign-in?next=${encodeURIComponent(bad)}`);
    await signIn(page);
    await expect(page).toHaveURL('/');
  });

test('a sign-in that ended elsewhere asks again and carries on', async ({ page, context }) => {
  await signedIn(page);
  await pick(page, show, 1);
  await context.clearCookies();
  await page.getByRole('button', { name: /^Continue/ }).click();
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible();
});

test("nobody can open someone else's order or hold", async ({ page, browser }) => {
  await signedIn(page);
  await pick(page, show, 1);
  await holdSeats(page);
  const hold = page.url();
  await pay(page).click();
  await expect(page.getByRole('heading', { name: 'Booking confirmed' })).toBeVisible();
  const order = page.url();
  const other = await (await browser.newContext()).newPage();
  await other.goto(order);
  await expect(other.getByRole('heading', { name: 'Sign in to see this order' })).toBeVisible();
  await signedIn(other);
  for (const address of [order, hold]) {
    await other.goto(address);
    await expect(other.locator('.ticket, #pay')).toHaveCount(0);
    await expect(other.getByRole('heading', { level: 1 })).toHaveText(/could not find|no longer held/);
  }
  await other.context().close();
});

for (const address of ['/nothing-here', '/events/no-such-show', '/events/no-such-show/seats'])
  test(`a wrong address, ${address}`, async ({ page }) => {
    await page.goto(address);
    await expect(page.getByRole('heading', { name: 'We could not find that page' })).toBeVisible();
  });

test('choosing seats with only the keyboard', async ({ page }) => {
  await page.goto('/events/midnight-freeway/seats');
  await expect(page.locator('.plan .seat').first()).toBeVisible();
  const first = page.locator('.plan .seat[tabindex="0"]');
  await expect(first).toHaveCount(1);
  await first.focus();
  const from = await first.getAttribute('data-seat');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.plan .seat:focus')).not.toHaveAttribute('data-seat', from!);
  await page.keyboard.press('Space');
  await expect(page.locator('.plan .seat:focus')).toHaveAttribute('aria-pressed', 'true');
});

test('skip link, account menu and questions work from the keyboard', async ({ page }) => {
  await signedIn(page);
  await page.goto('/how-it-works');
  await page.locator('summary', { hasText: 'My account' }).press('Enter');
  await expect(page.getByRole('link', { name: 'My tickets' }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.menu')).toBeHidden();
  await page.getByText('What if I tap Pay twice?').press('Enter');
  await expect(page.getByText('You pay once.')).toBeVisible();
});

test('people who turn motion off get none', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.locator('.show').first().click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.goto('/events/midnight-freeway/seats');
  await page.locator('.plan .free').first().click();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
});

test('every page fits every screen', async ({ page }) => {
  await signedIn(page);
  await pick(page, 'midnight-freeway', 1);
  await holdSeats(page);
  const checkout = new URL(page.url()).pathname;
  for (const width of [320, 375, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    for (const address of ['/', '/?type=movie', '/?q=zzz', '/events/last-local', '/events/last-local/seats', '/events/midnight-freeway/seats', '/tickets', '/how-it-works', checkout]) {
      await page.goto(address);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), `${address} at ${width}`).toBeLessThanOrEqual(width);
    }
  }
});
