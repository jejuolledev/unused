import { passCard } from "../card";
import { dollars, parseDollars, price as toPay } from "../chain/money";
import { readPassesOf, readRefunds, type PassView } from "../chain/read";
import type { Wallet } from "../chain/wallets";
import { confirm, during, h, notice, uid, type Screen } from "../dom";
import { PRACTICE_OFFER } from "../chain/config";
import { appLink, txLink } from "../links";
import { purse, withAccount } from "./account";

export function passes(): Screen {
  const body = h("div", { class: "stackwide" }, h("p", { class: "quiet" }, "Looking for your account."));
  const render = () => withAccount(body, "Your passes live in your own account",
    (wallet) => body.replaceChildren(signedIn(wallet)));
  void render();

  function signedIn(wallet: Wallet) {
    const list = h("div", { class: "stackwide" }, h("p", { class: "quiet" }, "Reading your passes from Stellar."));
    const returned = h("div", { class: "returned" });
    const known = new Map<string, HTMLElement>();
    /** Say what came back as soon as the network has it, whether or not the rest can be read. */
    const cameBack: CameBack = (amount, passId, hash) => {
      if (known.has(hash)) return;
      known.set(hash, h("p", {}, h("strong", {}, `${dollars(amount)} came back`), ` from pass ${passId}. `, txLink(hash)));
      returned.replaceChildren(...[...known.values()].reverse());
    };
    const load = async () => {
      dispatchEvent(new Event("money"));
      try {
        const [mine, back] = await Promise.all([readPassesOf(wallet.address), readRefunds(wallet.address).catch(() => [])]);
        for (const r of back.reverse()) cameBack(r.amount, r.passId, r.hash);
        list.replaceChildren(...(mine.length
          ? mine.reverse().map((p) => onePass(wallet, p, load, cameBack))
          : [h("div", { class: "empty stack" },
              h("p", {}, "You have no passes yet. Open the link or scan the code your shop gives you."),
              h("p", {}, "No shop yet? Try one with practice dollars."),
              h("a", { class: "button primary", href: `#/offer/${PRACTICE_OFFER}` }, "Buy a practice pass"))]));
      } catch (cause) {
        list.replaceChildren(
          h("p", { class: "notice", "data-kind": "fail" }, (cause as Error).message),
          h("button", { type: "button", onclick: load }, "Try again"));
      }
    };
    void load();
    return h("div", { class: "stackwide" }, purse(wallet, render), returned, list);
  }

  return { title: "My passes", el: h("div", {}, h("h1", {}, "My passes"), body) };
}

type CameBack = (amount: bigint, passId: bigint, hash: string) => void;

function onePass(wallet: Wallet, p: PassView, reload: () => Promise<void>, cameBack: CameBack): HTMLElement {
  const say = notice();
  const next = p.used + 1;
  const gone = p.shopClosed || Date.now() / 1000 > p.quietAt;
  const over = Date.now() / 1000 > p.expiresAt;

  const checkIn = h("button", { type: "button", class: "primary big", disabled: p.shopClosed || over, onclick: async () => {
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
    if (!(await confirm(`Take back ${back}?`, `This ends the pass. ${p.visits - p.used === 1 ? "The last visit goes" : `The ${p.visits - p.used} visits left go`} away and ${back} comes to your account.${p.used < p.paidAtSale ? ` The shop was already paid for ${p.visits - p.used === 1 ? "it" : `${p.paidAtSale - p.used} of them`}, and that part doesn’t come back.` : ""}`, `Take back ${back}`, "Keep the pass"))) return;
    const hash = await during(quit, say, "Taking your money back.", () =>
      wallet.send(({ unused }) => unused.quit({ pass_id: p.id })));
    if (hash) {
      cameBack(p.unusedMoney, p.id, hash);
      await reload();
    }
  } }, `Take back ${dollars(p.unusedMoney)}`);

  return h("section", { class: "mine" },
    passCard(p),
    h("div", { class: "stack" },
      gone && h("p", {}, p.shopClosed
        ? `${p.shopName} has closed. You can take your money back now.`
        : `Nobody has heard from ${p.shopName} lately. You can take your money back now. If the shop is open, you can still check in.`),
      over && h("p", {}, "This pass has run out. The visits are gone but the money is still yours."),
      checkIn, quit,
      // Selling only beats stopping while the shop holds money for visits not taken yet.
      // One already up for sale can always be taken down, even while nobody can buy it.
      (p.askingPrice !== null || (!p.shopClosed && !over && Date.now() / 1000 <= p.shopQuietAt && p.used < p.paidAtSale)) && resale(wallet, p, reload),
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
      h("p", {}, `For sale at ${toPay(p.askingPrice)}. Send this link to the buyer:`),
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
      if (amount <= p.unusedMoney) return say.fail(new Error(`Ask for more than ${dollars(p.unusedMoney)}. You get that much by taking your money back.`));
      if (await during(sell, say, "Putting it up for sale.", () =>
        wallet.send(({ unused }) => unused.set_asking_price({ pass_id: p.id, price: amount })))) await reload();
    } },
      h("label", { for: id }, `Price in dollars. ${p.visits - p.used === 1 ? "This visit costs" : "These visits cost"} ${dollars(p.perVisit * BigInt(p.visits - p.used))} at the desk, and you would get ${dollars(p.unusedMoney)} by stopping`),
      price, sell, say.el));
}

/** The screen a member turns towards the person at the desk. */
function showAtCounter(p: PassView, visit: number, hash: string): Promise<void> {
  const id = uid("counter");
  const dialog = h("dialog", { class: "counter", "aria-labelledby": id },
    h("h1", { id }, `Visit ${visit} of ${p.visits}`),
    h("p", {}, `${p.shopName}, ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`),
    h("p", { class: "passno" }, `Pass ${p.id}`),
    h("p", {}, "Show this at the desk. The shop’s screen lists the same pass number."),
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
