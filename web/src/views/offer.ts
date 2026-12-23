import { passCard } from "../card";
import { dollars } from "../chain/money";
import { heldFor, readDollars, readOffer, type OfferView } from "../chain/read";
import { Refusal } from "../chain/problems";
import { takeDollars, type Wallet } from "../chain/wallets";
import { during, h, notice, type Screen } from "../dom";
import { withAccount } from "./account";

export const days = (seconds: bigint | number) => {
  const n = Math.round(Number(seconds) / 86_400);
  if (n >= 1) return n === 1 ? "1 day" : `${n} days`;
  const m = Math.round(Number(seconds) / 60);
  return m === 1 ? "1 minute" : `${m} minutes`;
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

  function buyButton(wallet: Wallet) {
    const buy = h("button", { type: "button", class: "primary big", onclick: async () => {
      const hash = await during(buy, say, "Paying. Approve the passkey when it asks.", async () => {
        await withEnough(wallet, o.price);
        return wallet.send(({ unused }) => unused.buy({ member: wallet.address, offer_id: o.id }));
      });
      if (hash) location.hash = "#/passes";
    } }, `Buy for ${dollars(o.price)}`);
    act.replaceChildren(buy, say.el);
  }
  const silent = Date.now() / 1000 >= o.quietAt;
  if (o.shop.closed || silent) {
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
        h("div", {}, h("dt", {}, "You pay today"), h("dd", {}, dollars(o.price))),
        h("div", {}, h("dt", {}, "The shop gets today"), h("dd", {}, dollars(now))),
        h("div", {}, h("dt", {}, "The shop gets when you check in"), h("dd", {}, `${dollars(terms.per_visit)} a visit`)),
        h("div", {}, h("dt", {}, "Use it within"), h("dd", {}, days(terms.valid_secs))),
        h("div", {}, h("dt", {}, "If the shop goes silent for"), h("dd", {}, `${days(terms.quiet_secs)}, anyone can return your money to you`)),
      ),
      now > 0n
        ? h("p", { class: "upfront" },
          h("strong", {}, `${dollars(now)} goes to the shop today and won’t come back as money.`),
          ` The other ${dollars(heldFor(o.offer, 0))} is yours to take back until visit ${terms.paid_at_sale + 1}. After that it goes down by ${dollars(terms.per_visit)} a visit.`)
        : h("p", {}, `You can stop on any day and take back what the shop hasn’t been paid. Right after you buy, that is all ${dollars(o.price)}.`),
      act),
    passCard({
      shopName: o.shop.name, title: terms.title, visits: terms.visits, used: 0,
      paidAtSale: terms.paid_at_sale, unusedMoney: heldFor(o.offer, 0), status: "active",
    }));
}
