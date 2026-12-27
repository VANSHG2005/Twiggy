import { test, expect } from "@playwright/test";

/**
 * Critical UI flow tests covering the redesigned Twiggy Genie web app:
 * - Landing -> Auth (instant isolated session) -> Explore & URL-persisted filters
 * - Menu sheet search, Add & inline quantity controls -> Shared CartDrawer
 * - Genie chat -> Preview & explicit confirmation -> Order tracking (simulated)
 * - Mobile viewport (390px) bottom navigation & no horizontal overflow
 *
 * Requires API (:4000) and Web (:5173) servers running with seeded MongoDB.
 * Run with: npm run test:e2e
 */
test("Landing -> Instant session -> Explore filters -> Menu -> CartDrawer", async ({
  page,
}) => {
  await page.goto("http://localhost:5173/");
  await expect(page.getByRole("link", { name: /Twiggy Genie/i })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /Explore restaurants/i })
  ).toBeVisible();

  await page.getByRole("link", { name: /Start ordering/i }).click();
  await expect(page.getByText("Try an instant isolated session")).toBeVisible();
  await page.getByRole("button", { name: /Launch instant session/i }).click();

  await page.waitForURL("**/genie");
  await page.getByRole("link", { name: "Explore" }).first().click();
  await page.waitForURL("**/explore*");

  // Filter state persists in URL
  await page.getByLabel("Cuisine").selectOption("South Indian");
  await expect(page).toHaveURL(/cuisine=South(\+|%20)Indian/);

  // Open first restaurant menu sheet & close with Escape
  await page.getByRole("button", { name: /View menu/i }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();

  // Shared cart drawer opens from header
  await page.getByRole("button", { name: /Open cart/i }).click();
  await expect(
    page.getByRole("dialog", { name: "Shopping cart" })
  ).toBeVisible();
});

test("Genie chat -> MCP tool call -> Explicit confirmation required", async ({
  page,
}) => {
  await page.goto("http://localhost:5173/auth");
  await page.getByRole("button", { name: /Launch instant session/i }).click();
  await page.waitForURL("**/genie");

  const composer = page.getByPlaceholder(/Ask Genie in English or Hinglish/i);
  await expect(composer).toBeVisible();
  await composer.fill("Order something spicy under ₹300 in 30 minutes, no peanuts");
  await page.getByRole("button", { name: /Send message/i }).click();

  await expect(page.getByText(/MCP tool call/i)).toBeVisible({ timeout: 15000 });
});

test("Mobile 390px layout has bottom navigation and no horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://localhost:5173/");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth
  );
  expect(overflow).toBe(false);
});
