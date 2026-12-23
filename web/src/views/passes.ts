import { passCard } from "../card";
import { dollars, parseDollars } from "../chain/money";
import { readPassesOf, type PassView } from "../chain/read";
import type { Wallet } from "../chain/wallets";
import { confirm, during, h, notice, uid, type Screen } from "../dom";
import { appLink, txLink } from "../links";
import { purse, withAccount } from "./account";

export function passes(): Screen {
  const body = h("div", { class: "stackwide" }, h("p", { class: "quiet" }, "Looking for your account."));
  const render = () => withAccount(body, "Your passes live in your own account",
    (wallet) => body.replaceChildren(signedIn(wallet)));
  void render();

  function signedIn(wallet: Wallet) {
    const list = h("div", { class: "stackwide" }, h("p", { class: "quiet" }, "Reading your passes from Stellar."));
    const load = async () => {
      try {
        const mine = await readPassesOf(wallet.address);
        list.replaceChildren(...(mine.length
          ? mine.reverse().map((p) => onePass(wallet, p, load))
          : [h("p", { class: "empty" },
              "You have no passes yet. Open the link or scan the code your shop gives you. To see how a pass works first, ",
              h("a", { href: "#/try" }, "play both sides"), ".")]));
      } catch (cause) {
        list.replaceChildren(
          h("p", { class: "notice", "data-kind": "fail" }, (cause as Error).message),
          h("button", { type: "button", onclick: load }, "Try again"));
      }
    };
    void load();
    return h("div", { class: "stackwide" }, purse(wallet, render), list);
  }

  return { title: "My passes", el: h("div", {}, h("h1", {}, "My passes"), body) };
}

function onePass(wallet: Wallet, p: PassView, reload: () => Promise<void>): HTMLElement {
  const say = notice();
  const next = p.used + 1;
  const gone = p.shopClosed || Date.now() / 1000 > p.quietAt;
  const over = Date.now() / 1000 > p.expiresAt;

  const checkIn = h("button", { type: "button", class: "primary big", disabled: gone || over, onclick: async () => {
    const paid = next > p.paidAtSale ? `${dollars(p.perVisit)} goes to ${p.shopName}.` : `${p.shopName} was already paid for this one.`;
    if (!(await confirm(`Use visit ${next} of ${p.visits}?`, paid, "Check in"))) return;
    const hash = await during(checkIn, say, "Checking you in.", () =>
      wallet.send(({ unused }) => unused.check_in({ pass_id: p.id, visit_no: next })));
    if (hash) {
      await showAtCounter(p, next, hash);
      await reload();
    }
  } }, `Check in for visit ${next}`);

  const quit = h("button", { type: "button", onclick: async () => {
    const back = dollars(p.unusedMoney);
    if (!(await confirm(`Take back ${back}?`, `This ends the pass. ${p.visits - p.used} unused visits go away and ${back} comes to your account.`, `Take back ${back}`, "Keep the pass"))) return;
    if (await during(quit, say, "Taking your money back.", () =>
      wallet.send(({ unused }) => unused.quit({ pass_id: p.id })))) await reload();
  } }, `Take back ${dollars(p.unusedMoney)}`);

  return h("section", { class: "mine" },
    passCard(p),
    h("div", { class: "stack" },
      gone && h("p", {}, p.shopClosed
        ? `${p.shopName} has closed. You can take your money back now.`
        : `Nobody has heard from ${p.shopName} lately. You can take your money back now.`),
      over && h("p", {}, "This pass has run out. The visits are gone but the money is still yours."),
      checkIn, quit,
      !gone && !over && resale(wallet, p, reload),
      say.el));
}

function resale(wallet: Wallet, p: PassView, reload: () => Promise<void>): HTMLElement {
  const say = notice();
  const link = appLink(`/pass/${p.id}`);
  if (p.askingPrice !== null) {
    const stop = h("button", { type: "button", onclick: async () => {
      if (await during(stop, say, "Taking it off the market.", () =>
        wallet.send(({ unused }) => unused.set_asking_price({ pass_id: p.id, price: null })))) await reload();
    } }, "Stop selling");
    return h("div", { class: "panel" },
      h("p", {}, `For sale at ${dollars(p.askingPrice)}. Send this link to the buyer:`),
      h("p", { class: "copy" }, h("a", { href: link }, link)), stop, say.el);
  }
  const id = uid("price");
  const price = h("input", { id, inputmode: "decimal", required: true, pattern: "\\d{1,7}(\\.\\d{1,2})?",
    title: "A price like 45 or 45.50", placeholder: "45.50" });
  const sell = h("button", {}, "Put it up for sale");
  return h("details", {},
    h("summary", {}, "Sell the visits you have left"),
    h("form", { onsubmit: async (event: Event) => {
      event.preventDefault();
      const amount = parseDollars(price.value);
      if (amount === null) return say.fail(new Error("Enter a price above $0."));
      if (await during(sell, say, "Putting it up for sale.", () =>
        wallet.send(({ unused }) => unused.set_asking_price({ pass_id: p.id, price: amount })))) await reload();
    } },
      h("label", { for: id }, `Price in dollars. The contract is holding ${dollars(p.unusedMoney)} for these visits`),
      price, sell, say.el));
}

/** The screen a member turns towards the person at the desk. */
function showAtCounter(p: PassView, visit: number, hash: string): Promise<void> {
  const id = uid("counter");
  const dialog = h("dialog", { class: "counter", "aria-labelledby": id },
    h("h1", { id }, `Visit ${visit} of ${p.visits}`),
    h("p", {}, `${p.shopName}, ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`),
    h("p", {}, "Show this at the desk. It is on the shop’s screen too."),
    h("div", { class: "row" },
      h("button", { type: "button", class: "primary", autofocus: true, onclick: () => dialog.close() }, "Done"),
      txLink(hash)));
  document.body.append(dialog);
  dialog.showModal();
  return new Promise((settle) => dialog.addEventListener("close", () => {
    dialog.remove();
    settle();
  }));
}
