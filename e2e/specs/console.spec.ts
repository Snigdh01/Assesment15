import { expect, test, type Page } from "@playwright/test";

async function signIn(page: Page, email = "admin@supplysphere.test", password = "Admin@12345") {
  await page.goto("/login");
  await page.getByLabel("Work email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: /^Sign in$/ }).click();
  await page.waitForURL(/\/dashboard/);
}

test.describe("Authenticated operations console", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("shows live KPIs on the dashboard", async ({ page }) => {
    await expect(page.getByRole("heading", { name: /good (morning|afternoon|evening)/i })).toBeVisible();
    await expect(page.getByText("Inventory value")).toBeVisible();
    await expect(page.getByText("Open purchase orders")).toBeVisible();
    await expect(page.getByText("Production in flight")).toBeVisible();
  });

  test("navigates the inventory and ledger views", async ({ page }) => {
    await page.getByRole("link", { name: "Inventory", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Inventory", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /ledger/i })).toBeVisible();
    await page.getByRole("button", { name: /ledger/i }).click();
    await expect(page.getByText(/append-only/i).first()).toBeVisible();
  });

  test("shows the capstone reservation guardrail", async ({ page }) => {
    await page.getByRole("link", { name: "Work orders", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Work orders" })).toBeVisible();
    await expect(page.getByText(/no over-allocation/i)).toBeVisible();
  });

  test("opens analytics and MRP planning", async ({ page }) => {
    await page.getByRole("link", { name: "Analytics & MRP" }).click();
    await expect(page.getByRole("heading", { name: "Analytics & MRP" })).toBeVisible();
    await page.getByRole("button", { name: /mrp planning/i }).click();
    await expect(page.getByText(/material requirements plan/i)).toBeVisible();
  });

  test("lets a supplier session see only its scoped portal", async ({ page }) => {
    await page.goto("/login");
    await page.evaluate(() => window.localStorage.clear());
    await signIn(page, "supplier@supplysphere.test", "Supplier@12345");
    await expect(page.getByRole("heading", { name: /good (morning|afternoon|evening)/i })).toBeVisible();
    await expect(page.getByRole("link", { name: "Administration" })).toHaveCount(0);
  });
});
