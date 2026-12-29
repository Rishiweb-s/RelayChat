import { expect, test } from '@playwright/test';

test.describe('RelayChat public routes & access guards', () => {
  test('renders landing page without horizontal overflow', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1,
    );
    expect(overflow).toBe(false);
  });

  test('gates /app behind sign-in prompt when unauthenticated', async ({ page }) => {
    await page.goto('/app');
    await expect(page.getByRole('heading', { name: /sign in to view your inbox/i })).toBeVisible();
  });

  test('navigates between login, register, and blueprint views', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('button', { name: /google/i })).toBeVisible();

    await page.goto('/blueprint');
    await expect(page.getByText(/PostgreSQL/i).first()).toBeVisible();
  });

  test('renders 404 page for unknown routes', async ({ page }) => {
    await page.goto('/definitely-not-a-real-route');
    await expect(page.getByText(/404|not found/i).first()).toBeVisible();
  });
});
