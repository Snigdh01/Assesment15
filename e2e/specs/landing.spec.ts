import { expect, test } from "@playwright/test";

test.describe("SupplySphere public site", () => {
  test("renders the Apple-inspired landing page", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("manufacturing");
    await expect(page.getByRole("link", { name: /enter the console/i }).first()).toBeVisible();
    await expect(page.getByText(/procurement|production/i).first()).toBeVisible();
  });

  test("navigates from the landing page to sign in", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: /enter the console/i }).first().click();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole("heading", { name: /sign in to supplysphere/i })).toBeVisible();
  });
});
