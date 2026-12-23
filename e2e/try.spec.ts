import { expect, test } from "@playwright/test";
import { overflow, shot } from "./helpers";

test("the sketch on the first page shows what a closed studio costs", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".card .money")).toContainText("$70");
  await page.getByRole("button", { name: "Take a class" }).click();
  await expect(page.locator(".card .money")).toContainText("$60");
  await page.getByLabel("The studio shuts for good").check();
  await expect(page.locator(".verdict")).toContainText("You could lose $60");
  await expect(page.locator(".verdict")).toContainText("You get $60 back");
  await shot(page, "home");
  for (const width of [320, 390, 768]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await overflow(page), `sideways scroll at ${width}px`).toBe(0);
  }
  await page.setViewportSize({ width: 390, height: 800 });
  await shot(page, "home-390");
});

test("play both sides, from the sale to a stranger sending the money home", async ({ page }) => {
  await page.goto("/#/try");
  await page.getByRole("button", { name: "Open the studio" }).click();
  await expect(page.locator(".board")).toBeVisible();
  await page.waitForTimeout(65_000); // someone reads for longer than the pass's one-minute limit
  await page.getByRole("button", { name: "Buy the pass for $100" }).click();
  await expect(page.locator(".card .money")).toContainText("$100");

  await page.getByRole("button", { name: "Check in for class 1" }).click();
  await expect(page.locator(".card .money")).toContainText("$90");
  await expect(page.locator(".studio .purse")).toContainText("$10");

  await page.getByRole("link", { name: "My passes" }).click();
  await page.getByRole("link", { name: "Play both sides" }).click();
  await expect(page.locator(".card .money")).toContainText("$90"); // looking elsewhere keeps the story

  await page.getByRole("button", { name: "Check in without the member" }).click();
  await expect(page.locator(".ledger")).toContainText("Stellar rejected it");
  await expect(page.locator(".card .money")).toContainText("$90");
  await shot(page, "try-refused");

  await page.getByRole("button", { name: "Lock up and disappear" }).click();
  await expect(page.locator(".clock")).toBeVisible();
  await shot(page, "try-silent");
  await page.getByRole("button", { name: "Return the money, as a stranger" }).click({ timeout: 90_000 });
  await expect(page.locator(".result")).toContainText("got $90 back");
  await expect(page.locator(".member .purse")).toContainText("$490");
  await expect(page.locator(".studio .purse")).toContainText("$10");
  await shot(page, "try-end");
  await page.setViewportSize({ width: 360, height: 800 });
  expect(await overflow(page)).toBe(0);
  await shot(page, "try-end-360");
});
