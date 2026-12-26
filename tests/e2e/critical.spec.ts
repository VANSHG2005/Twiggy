import { test, expect } from "@playwright/test";

/**
 * Critical UI flow smoke test:
 * Requires API (:4000) and Web (:5173) servers running with seeded MongoDB.
 * Run with: npm run test:e2e
 */
test("Landing -> Instant demo session -> Genie chat -> Preview & order flow", async ({
  page,
}) => {
  await page.goto("http://localhost:5173/");
  await expect(page.getByText("Twiggy Genie")).toBeVisible();
  await page.getByRole("link", { name: /Start ordering/i }).click();

  await expect(page.getByText("Try an instant isolated session")).toBeVisible();
  await page.getByRole("button", { name: /Launch instant session/i }).click();

  await page.waitForURL("**/genie");
  await expect(
    page.getByPlaceholder(/Ask Genie in English or Hinglish/i)
  ).toBeVisible();

  await page
    .getByPlaceholder(/Ask Genie in English or Hinglish/i)
    .fill("Order something spicy under ₹300 in 30 minutes, no peanuts");
  await page.getByRole("button", { name: /Send message/i }).click();

  await expect(page.getByText(/MCP tool call/i)).toBeVisible({ timeout: 15000 });
});
