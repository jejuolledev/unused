import { expect, test } from "@playwright/test";
import { overflow, person, shot } from "./helpers";

test.setTimeout(480_000);

test("a shop and two members, each with a passkey on their own device", async ({ browser }) => {
  const shop = await person(browser, { width: 1180, height: 820 });
  await shop.goto("/#/shop");
  await shop.getByLabel("Your name").fill("Studio");
  await shop.getByRole("button", { name: "Create an account" }).click();
  await shop.getByLabel("Shop name").fill("Harbor Climbing");
  await shop.getByRole("button", { name: "Open the shop" }).click();
  await expect(shop.getByRole("heading", { name: "Harbor Climbing" })).toBeVisible();

  await expect(shop.getByLabel("Visits you are paid for on the day of the sale")).toBeVisible(); // a new shop starts at this form
  await shop.getByLabel("Visits you are paid for on the day of the sale").fill("9");
  await shop.getByRole("button", { name: "Put it on sale" }).click();
  await expect(shop.locator(".sale")).toHaveCount(0); // 9 of 10 up front is refused in the form
  await shop.getByLabel("Visits you are paid for on the day of the sale").fill("3");
  await shot(shop, "shop-new-pass");
  await shop.getByRole("button", { name: "Put it on sale" }).click();
  const link = await shop.locator(".sale .copy a").getAttribute("href");
  await expect(shop.getByText("On sale. Show members the code")).toBeVisible();

  const ann = await person(browser, { width: 390, height: 844 });
  await ann.goto(link!);
  await ann.getByLabel("Your name").fill("Ann");
  await shot(ann, "offer-390");
  await ann.getByRole("button", { name: "Create an account" }).click();
  await ann.getByRole("button", { name: "Buy for $100" }).click();
  await ann.getByRole("button", { name: "Check in for visit 1" }).click();
  await ann.getByRole("dialog").getByRole("button", { name: "Check in" }).click();
  await expect(ann.locator(".counter")).toContainText("Visit 1 of 10");
  await shot(ann, "counter-390");
  await ann.getByRole("button", { name: "Done" }).click();
  await expect(ann.getByRole("button", { name: "Check in for visit 2" })).toBeVisible();
  expect(await overflow(ann)).toBe(0);
  await shot(ann, "passes-390");
  await expect(shop.locator(".purseline")).toContainText("$30"); // the day-one share shows up without a reload
  await expect(shop.locator(".desk .fresh")).toContainText(/Pass \d+/); // the desk hears about it from the contract's event
  await shot(shop, "shop-desk");

  await ann.getByText("Sell the visits you have left", { exact: true }).click();
  await ann.getByLabel("Price in dollars").fill("65");
  await ann.getByRole("button", { name: "Put it up for sale" }).click();
  await expect(ann.getByText("Ask for more than $70")).toBeVisible(); // stopping pays more
  await ann.getByLabel("Price in dollars").fill("80");
  await ann.getByRole("button", { name: "Put it up for sale" }).click();
  const resale = await ann.locator(".mine .copy a").getAttribute("href");

  const bea = await person(browser, { width: 390, height: 844 });
  await bea.goto(resale!);
  await bea.getByLabel("Your name").fill("Bea");
  await bea.getByRole("button", { name: "Create an account" }).click();
  await expect(bea.getByRole("button", { name: "Buy 9 visits for $80" })).toBeVisible();
  await bea.context().setOffline(true);
  await bea.getByRole("button", { name: "Buy 9 visits for $80" }).click();
  await expect(bea.locator(".notice[data-kind=fail]")).toBeVisible(); // a failed purchase keeps its reason on the screen
  await bea.waitForTimeout(3000);
  await expect(bea.locator(".notice[data-kind=fail]")).not.toBeEmpty();
  await bea.context().setOffline(false);
  await bea.getByRole("button", { name: "Buy 9 visits for $80" }).click();
  await expect(bea.getByRole("heading", { name: "My passes" })).toBeVisible();
  await expect(bea.locator(".mine .money")).toContainText("$70");
  await expect(bea.locator(".purseline")).toContainText("$420"); // 500 - 80
  await bea.getByRole("button", { name: "Add 500 practice dollars" }).click();
  await expect(bea.getByText("already took its 500 for today")).toBeVisible();

  await shop.getByRole("button", { name: "Stop selling" }).click();
  await shop.getByRole("dialog").getByRole("button", { name: "Stop selling" }).click();
  await expect(shop.locator(".sale")).toHaveCount(0);
  await bea.goto(link!);
  await expect(bea.getByText("The shop has stopped selling this pass")).toBeVisible();
  await expect(bea.getByRole("button", { name: /^Buy/ })).toHaveCount(0);
  await shot(bea, "offer-stopped");
  await bea.goto("/#/passes");
  await expect(bea.getByRole("button", { name: "Check in for visit 2" })).toBeVisible(); // the one she holds still works

  await shop.getByRole("button", { name: "Close for good" }).click();
  await shop.getByRole("dialog").getByRole("button", { name: "Close the shop" }).click();
  await expect(shop.getByText("Closed for good")).toBeVisible();

  // Someone with no account at all opens the link and sends the money home.
  const passer = await browser.newPage();
  await passer.goto(resale!);
  await expect(passer.getByRole("button", { name: "Return $70 to the member" })).toBeVisible();
  await shot(passer, "pass-rescue");
  await passer.getByRole("button", { name: "Return $70 to the member" }).click();
  await expect(passer.getByText("$70 is back with the member")).toBeVisible();

  await bea.reload();
  await expect(bea.locator(".purseline")).toContainText("$490"); // 500 - 80 + 70
  await expect(bea.locator(".returned")).toContainText("$70 came back"); // and a record of where it came from
  await shot(bea, "bea-end");
});
