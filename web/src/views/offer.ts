import { refusal } from "../chain/problems";
import { passCard } from "../card";
import { dollars, price as toPay } from "../chain/money";
import { heldFor, readDollars, readOffer, readPassesOf, type OfferView } from "../chain/read";
import { Refusal } from "../chain/problems";
import { takeDollars, type Wallet } from "../chain/wallets";
import { during, h, notice, type Screen } from "../dom";
import { short } from "../links";
import { count } from "../words";
import { withAccount } from "./account";

/** Rounds down, so nobody is told they have longer than they do. */
export const days = (seconds: bigint | number) => {
  const total = Number(seconds);
  const [size, unit] = total >= 86_400 ? [86_400, "day"] : total >= 3_600 ? [3_600, "hour"] : [60, "minute"];
  return count(Math.floor(total / size), unit);
};

const DAILY = 500_0000000n;

/** Practice dollars are free, so top up quietly when the price needs it. */
export async function withEnough(wallet: Wallet, price: bigint): Promise<void> {
  const has = await readDollars(wallet.address);
  if (has >= price) return;
  if (has + DAILY < price) {
    throw new Refusal("NoMoney", `This costs ${dollars(price)}. You have ${dollars(has)} and can take ${dollars(DAILY)} a day.`);
  }
  await takeDollars(wallet);
}

export function offer(id: bigint): Screen {
  const body = h("div", {}, h("p", { class: "quiet" }, "Reading this pass from Stellar."));
  readOffer(id).then(
    (o) => body.replaceChildren(sale(o)),
    (cause) => body.replaceChildren(h("h1", {}, "This pass can’t be shown"), h("p", {}, cause.message), h("p", {}, h("a", { href: "#/" }, "Go to the start"))));
  return { title: "Buy a pass", el: body };
}

function sale(o: OfferView): HTMLElement {
  const { terms } = o.offer;
  const say = notice();
  const act = h("div", {});
  const now = terms.per_visit * BigInt(terms.paid_at_sale);

  /** The contract is told how many passes the buyer sees here, so the same purchase can't be paid twice. */
  async function buyButton(wallet: Wallet) {
    act.replaceChildren(h("p", { class: "quiet" }, "Checking which passes you have."), say.el);
    const mine = await readPassesOf(wallet.address).catch((cause: Error) => cause);
    if (mine instanceof Error) {
      say.fail(mine);
      act.replaceChildren(say.el, h("button", { type: "button", onclick: () => { say.clear(); void buyButton(wallet); } }, "Try again"));
      return;
    }
    const again = mine.some((p) => p.offerId === o.id);
    const buy = h("button", { type: "button", class: again ? "" : "primary big", onclick: async () => {
      let changed = false;
      const hash = await during(buy, say, "Paying. Confirm with your fingerprint or face when asked.", async () => {
        // Say so before asking for more dollars, if an earlier purchase went through.
        if ((await readPassesOf(wallet.address)).length !== mine.length) throw refusal("PassesChanged");
        await withEnough(wallet, o.price);
        return wallet.send(({ unused }) => unused.buy({ member: wallet.address, offer_id: o.id, holding: mine.length }));
      }, (code) => { changed = code === "PassesChanged"; });
      if (hash && buy.isConnected) location.hash = "#/passes";
      if (changed) await buyButton(wallet);
    } }, `Buy ${again ? "another " : ""}for ${toPay(o.price)}`);
    act.replaceChildren(
      again ? h("p", { class: "notice" }, "You already have this pass. ", h("a", { href: "#/passes" }, "See it in My passes"), ".") : "",
      buy, h("p", { class: "quiet" }, "This is a testnet. If you are short, the app gives you 500 practice dollars first."), say.el);
  }
  const silent = Date.now() / 1000 >= o.quietAt;
  if (!o.offer.on_sale) {
    act.append(h("p", { class: "notice", "data-kind": "fail" }, "The shop has stopped selling this pass. Passes already sold still work."));
  } else if (o.shop.closed || silent) {
    act.append(h("p", { class: "notice", "data-kind": "fail" }, o.shop.closed
      ? "This shop has closed, so the pass is no longer for sale."
      : `Nobody has heard from ${o.shop.name} lately, so the contract won’t sell this pass. If you are at the shop, ask them to press “We are still open”.`));
  } else {
    void withAccount(act, "Make an account to hold the pass", buyButton);
  }

  return h("div", { class: "offer" },
    h("div", {},
      h("h1", {}, `${terms.title} at ${o.shop.name}`),
      h("dl", { class: "terms" },
        h("div", {}, h("dt", {}, "You pay today"), h("dd", {}, toPay(o.price))),
        h("div", {}, h("dt", {}, "The shop gets today"), h("dd", {}, toPay(now))),
        h("div", {}, h("dt", {}, "The shop gets when you check in"), h("dd", {}, `${toPay(terms.per_visit)} a visit`)),
        h("div", {}, h("dt", {}, "Use it within"), h("dd", {}, `${days(terms.valid_secs)}, then the money still held comes back to you`)),
        h("div", {}, h("dt", {}, "If the shop goes silent for"), h("dd", {}, `${days(terms.quiet_secs)}, anyone can return your money to you`)),
      ),
      now > 0n
        ? h("p", { class: "upfront" },
          h("strong", {}, `${toPay(now)} goes to the shop today and won’t come back as money.`),
          ` The other ${dollars(heldFor(o.offer, 0))} is yours to take back until visit ${terms.paid_at_sale + 1}. After that it goes down by ${dollars(terms.per_visit)} a visit.`)
        : h("p", {}, `You can stop on any day and take back what the shop hasn’t been paid. Right after you buy, that is all ${dollars(o.price)}.`),
      act,
      h("p", { class: "quiet" }, `Anyone can open a shop under any name. Buy only from the code or link the shop gave you. This shop’s account is ${short(o.offer.shop)}.`)),
    passCard({
      shopName: o.shop.name, title: terms.title, visits: terms.visits, used: 0,
      paidAtSale: terms.paid_at_sale, unusedMoney: heldFor(o.offer, 0), status: "active",
    }));
}
