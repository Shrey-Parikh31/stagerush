import { expect, freeSeats, pay, seat, signIn, test } from './shop';

// The whole trip a normal customer makes. It runs on a computer and on a phone.
test('from the home page to a ticket', async ({ page }) => {
  await page.goto('/');
  await page.locator('.show', { hasText: 'The Lake Letters' }).click();
  await expect(page.getByRole('heading', { name: 'The Lake Letters', level: 1 })).toBeFocused();
  await expect(page.getByText('Lakeline Theater, Chicago').first()).toBeVisible();
  await page.getByRole('link', { name: 'Select seats' }).click();
  const [a, b] = freeSeats('lake-letters', 2, 'floor');
  await seat(page, a).click();
  await seat(page, b).click();
  await page.getByRole('button', { name: 'Continue, $110' }).click();

  // Signing in carries straight on to paying, with the same seats.
  await signIn(page);
  await expect(page.getByRole('heading', { name: 'Checkout' })).toBeVisible();
  await expect(page.locator('.panel .lines li')).toHaveCount(2);
  await page.getByLabel(/Demo Gold card/).check();
  await expect(page.locator('.total')).toContainText('$105');
  await page.getByLabel('Promo code').fill('comet10');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('COMET10 is applied.')).toBeVisible();
  await expect(page.locator('.total')).toContainText('$94');
  await pay(page).click();

  await expect(page.getByRole('heading', { name: 'Booking confirmed' })).toBeVisible();
  await expect(page.locator('.ticket')).toHaveCount(2);
  await page.getByRole('link', { name: 'All my tickets' }).click();
  await expect(page.locator('.orders li')).toHaveCount(1);
  await page.locator('.orders a').click();
  await expect(page.locator('.ticket')).toHaveCount(2);
});
