import { expect, test, type Page } from "@playwright/test";
import { person } from "./helpers";
import { readDollars, readPassesOf } from "../web/src/chain/read";

test.setTimeout(300_000);
const RPC = "https://soroban-testnet.stellar.org/**";
const GO = { name: /^Buy for/ };

/** What the network says, not what the screen says. */
async function truth(page: Page) {
  const address = await page.evaluate(async () => {
    const found = await indexedDB.databases();
    for (const { name } of found) {
      const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open(name!); r.onsuccess = () => ok(r.result); });
      for (const store of db.objectStoreNames) {
        const rows = await new Promise<{ contractId?: string }[]>((ok) => { const r = db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => ok(r.result); });
        const row = rows.find((x) => x.contractId);
        if (row) return row.contractId!;
      }
    }
    throw new Error("no account in this browser");
  });
  const [dollars, passes] = await Promise.all([readDollars(address), readPassesOf(address)]);
  return { dollars: Number(dollars / 10_000_000n), passes: passes.length };
}

async function ann(page: Page) {
  await page.goto("/#/passes");
  await page.getByLabel("Your name").fill("Ann");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByRole("button", { name: "Add 500 practice dollars" }).click();
  await expect(page.locator(".purseline")).toContainText("$500");
  await page.getByRole("link", { name: "Buy a practice pass" }).click();
  await expect(page.getByRole("button", GO)).toBeVisible();
}

const sending = (page: Page) =>
  page.waitForResponse((r) => r.request().postDataJSON()?.method === "sendTransaction");

test("reloading in the middle of a purchase cannot buy a second pass", async ({ browser }) => {
  const page = await person(browser, { width: 900, height: 800 });
  await ann(page);
  const sent = sending(page);
  await page.getByRole("button", GO).click();
  await sent;
  await page.reload();
  // Fast enough to beat the ledger, or slow enough to be told. Never charged twice.
  const buy = page.getByRole("button", GO);
  const told = page.getByText("You already have this pass");
  await expect(buy.or(told).first()).toBeVisible();
  if (await buy.isVisible()) await buy.click();
  await expect(told).toBeVisible();
  expect(await truth(page)).toEqual({ dollars: 400, passes: 1 });
});

test("a sale page left open in another tab, or left and come back to, charges once", async ({ browser }) => {
  const page = await person(browser, { width: 900, height: 800 });
  await ann(page);
  const other = await page.context().newPage();
  await other.goto(page.url());
  await expect(other.getByRole("button", GO)).toBeVisible();

  const sent = sending(page);
  await page.getByRole("button", GO).click();
  await sent;
  await page.getByRole("link", { name: "My shop" }).click();
  await page.goBack();
  const again = page.getByRole("button", GO);
  const told = page.getByText("You already have this pass");
  await expect(again.or(told).first()).toBeVisible();
  if (await again.isVisible()) await again.click();
  await expect(told).toBeVisible();
  expect(await truth(page)).toEqual({ dollars: 400, passes: 1 });

  await other.bringToFront();
  await other.getByRole("button", GO).click();
  await expect(other.getByText("You weren’t charged this time")).toBeVisible();
  await expect(other.getByText("You already have this pass")).toBeVisible();
  expect(await truth(page)).toEqual({ dollars: 400, passes: 1 });
});

test("a refund is announced even when nothing can be read afterwards", async ({ browser }) => {
  const page = await person(browser, { width: 900, height: 800 });
  await ann(page);
  await page.getByRole("button", GO).click();
  await expect(page.locator(".mine")).toHaveCount(1);
  let down = false;
  await page.route(RPC, async (route) => {
    if (down) return route.abort("internetdisconnected");
    const response = await route.fetch();
    if (route.request().postDataJSON()?.method === "getTransaction" && (await response.json()).result?.status === "SUCCESS") down = true;
    return route.fulfill({ response });
  });
  await page.getByRole("button", { name: "Take back $100" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Take back $100" }).click();
  await expect(page.locator(".returned")).toContainText("$100 came back");
  expect(await truth(page)).toEqual({ dollars: 500, passes: 0 });
  down = false;
  await page.unroute(RPC);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.locator(".purseline")).toContainText("$500");
});

test("an account whose answer got lost is found, not made again", async ({ browser }) => {
  const page = await person(browser, { width: 900, height: 800 });
  let cut = false;
  await page.route(RPC, async (route) => {
    if (!cut && route.request().postDataJSON()?.method === "sendTransaction") {
      cut = true;
      await route.fetch();
      return route.abort("internetdisconnected");
    }
    return route.continue();
  });
  await page.goto("/#/passes");
  await page.getByLabel("Your name").fill("Ann");
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByRole("button", { name: "Add 500 practice dollars" }).click();
  await expect(page.locator(".purseline")).toContainText("$500"); // it can sign, too
  expect(cut).toBe(true);
  await page.reload();
  await expect(page.locator(".purseline")).toContainText("$500");
});

test("play both sides: after a lost connection, looking again uses no class", async ({ page }) => {
  let down = false;
  let armed = false;
  await page.route(RPC, async (route) => {
    if (down) return route.abort("internetdisconnected");
    const response = await route.fetch();
    if (armed && route.request().postDataJSON()?.method === "getTransaction" && (await response.json()).result?.status === "SUCCESS") {
      armed = false;
      down = true;
      setTimeout(() => { down = false; }, 9000);
    }
    return route.fulfill({ response });
  });
  await page.goto("/#/try");
  await page.getByRole("button", { name: "Open the studio" }).click();
  await page.getByRole("button", { name: "Buy the pass for $100" }).click();
  await expect(page.getByRole("button", { name: "Check in for class 1" })).toBeEnabled();
  armed = true;
  await page.getByRole("button", { name: "Check in for class 1" }).click();
  const look = page.getByRole("button", { name: "Check again" });
  const second = page.getByRole("button", { name: "Check in for class 2" });
  await expect(look.or(second).first()).toBeVisible();
  if (await look.isVisible()) await look.click();
  await expect(second).toBeEnabled();
  await expect(page.locator(".card .count")).toContainText("9 of 10");
  await expect(page.locator(".studio .purse")).toContainText("$10");
});

test("reloading while an account opens keeps that account", async ({ browser }) => {
  const page = await person(browser, { width: 900, height: 800 });
  await page.goto("/#/passes");
  await page.getByLabel("Your name").fill("Ann");
  const sent = sending(page);
  await page.getByRole("button", { name: "Create an account" }).click();
  await sent;
  await page.reload();
  await page.getByRole("button", { name: "Add 500 practice dollars" }).click();
  await expect(page.locator(".purseline")).toContainText("$500 for Ann");
});

test("an account that opened while the line was down is used, not doubled", async ({ browser }) => {
  const page = await person(browser, { width: 900, height: 800 });
  let down = false;
  await page.route(RPC, async (route) => {
    if (down) return route.abort("internetdisconnected");
    const response = await route.fetch();
    if (route.request().postDataJSON()?.method === "getTransaction" && (await response.json()).result?.status === "SUCCESS") down = true;
    return route.fulfill({ response });
  });
  await page.goto("/#/passes");
  await page.getByLabel("Your name").fill("Ann");
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page.locator(".signin .notice")).toHaveAttribute("data-kind", "fail", { timeout: 120_000 });
  const made = await page.evaluate(() => JSON.parse(localStorage.getItem("unused.opening")!).contractId as string);
  down = false;
  await page.unroute(RPC);
  await page.getByRole("button", { name: "Create an account" }).click();
  await expect(page.locator(".purseline")).toContainText(made.slice(-4));
});

test("a resale that can't be paid for says why", async ({ browser }) => {
  const seller = await person(browser, { width: 900, height: 800 });
  await ann(seller);
  await seller.getByRole("button", GO).click();
  await seller.getByText("Sell the visits you have left", { exact: true }).click();
  await seller.getByLabel("Price in dollars").fill("600");
  await seller.getByRole("button", { name: "Put it up for sale" }).click();
  const link = await seller.locator(".mine .copy a").getAttribute("href");
  const buyer = await person(browser, { width: 900, height: 800 });
  await buyer.goto(link!);
  await buyer.getByLabel("Your name").fill("Bea");
  await buyer.getByRole("button", { name: "Create an account" }).click();
  await buyer.getByRole("button", { name: /^Buy 10 visits/ }).click();
  const why = buyer.locator(".notice[data-kind=fail]");
  await expect(why).toBeVisible();
  await expect(why).not.toBeEmpty();
  expect(await truth(buyer)).toMatchObject({ passes: 0 });
});
