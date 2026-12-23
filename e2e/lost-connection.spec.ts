import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";

test.setTimeout(300_000);
const RPC = "https://soroban-testnet.stellar.org/**";
type Moment = "never" | "answer to the send" | "first look at the result" | "everything after success";

/** Cut the connection at one exact moment, against the real testnet. */
async function cable(page: Page) {
  const state = { cut: "never" as Moment, down: false };
  await page.route(RPC, async (route) => {
    const method = route.request().postDataJSON()?.method;
    if (state.down) return route.abort("internetdisconnected");
    if (state.cut === "answer to the send" && method === "sendTransaction") {
      state.cut = "never";
      await route.fetch(); // the node does take it
      return route.abort("internetdisconnected");
    }
    if (state.cut === "first look at the result" && method === "getTransaction") {
      state.cut = "never";
      return route.abort("internetdisconnected");
    }
    if (state.cut === "everything after success" && method === "getTransaction") {
      const response = await route.fetch();
      if ((await response.json()).result?.status === "SUCCESS") {
        state.cut = "never";
        state.down = true;
      }
      return route.fulfill({ response });
    }
    return route.continue();
  });
  return state;
}

for (const cut of ["answer to the send", "first look at the result"] as const) {
  test(`a passkey purchase is paid once when the connection drops at the ${cut}`, async ({ browser }) => {
    const page = await person(browser, { width: 900, height: 800 });
    const line = await cable(page);
    await page.goto("/#/passes");
    await page.getByLabel("Your name").fill("Ann");
    await page.getByRole("button", { name: "Create an account" }).click();
    await page.getByRole("button", { name: "Add 500 practice dollars" }).click();
    await expect(page.locator(".purseline")).toContainText("$500");
    await page.getByRole("link", { name: "Buy a practice pass" }).click();
    line.cut = cut;
    await page.getByRole("button", { name: "Buy for $100" }).click();
    await expect(page.getByRole("heading", { name: "My passes" })).toBeVisible();
    expect(line.cut).toBe("never"); // it did drop
    await expect(page.locator(".mine")).toHaveCount(1);
    await expect(page.locator(".purseline")).toContainText("$400");
    await page.goBack(); // someone unsure whether it worked goes back to the sale page
    await expect(page.getByText("You already have this pass")).toBeVisible();
  });
}

test("play both sides: a step that worked is never done twice or shown wrong", async ({ page }) => {
  const line = await cable(page);
  await page.goto("/#/try");
  await page.getByRole("button", { name: "Open the studio" }).click();
  const buy = page.getByRole("button", { name: "Buy the pass for $100" });
  await expect(buy).toBeVisible();
  line.cut = "everything after success";
  await buy.click();
  await expect(page.locator(".notice")).toContainText("That went through");
  await expect(page.locator(".ledger")).toContainText("You paid $100");
  line.down = false;
  await page.getByRole("button", { name: "Check again" }).click();
  await expect(page.locator(".card .money")).toContainText("$100");
  await expect(page.locator(".member .purse")).toContainText("$400");

  line.cut = "everything after success";
  await page.getByRole("button", { name: "Check in for class 1" }).click();
  await expect(page.locator(".notice")).toContainText("That went through");
  line.down = false;
  await page.getByRole("button", { name: "Check again" }).click();
  await page.getByRole("button", { name: /Stop and take back/ }).click();
  await expect(page.locator(".result")).toContainText("took 1 class and got $90 back");
  await expect(page.locator(".ledger")).toContainText("You stopped. $90 came back");
});

test("the shop still sees why a pass could not be taken off sale", async ({ browser }) => {
  const page = await person(browser, { width: 1100, height: 800 });
  await page.goto("/#/shop");
  await page.getByLabel("Your name").fill("Studio");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Shop name").fill("Harbor Climbing");
  await page.getByRole("button", { name: "Open the shop" }).click();
  await page.getByRole("button", { name: "Put it on sale" }).click();
  await expect(page.locator(".sale")).toHaveCount(1);
  await page.route(RPC, (route) =>
    route.request().postDataJSON()?.method === "sendTransaction" ? route.abort("internetdisconnected") : route.fallback());
  const stop = page.locator(".sale").getByRole("button", { name: "Stop selling" });
  await stop.click();
  await page.getByRole("dialog").getByRole("button", { name: "Stop selling" }).click();
  await page.waitForTimeout(8000); // longer than one refresh of the page
  await expect(page.locator(".sale .notice")).toContainText("Taking it off sale");
  // It never reached the network, and once its deadline passes that is certain.
  await expect(page.locator(".sale .notice")).toContainText("didn’t take this transaction, so nothing changed", { timeout: 120_000 });
  await page.waitForTimeout(8000);
  await expect(page.locator(".sale .notice")).toContainText("didn’t take this transaction, so nothing changed");
  await expect(stop).toBeEnabled();
});
