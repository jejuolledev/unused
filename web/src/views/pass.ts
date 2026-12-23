import { count } from "../words";
import { passCard } from "../card";
import { dollars, price as toPay } from "../chain/money";
import { readPass, type PassView } from "../chain/read";
import { ThrowawayWallet, type Wallet } from "../chain/wallets";
import { during, h, notice, type Screen } from "../dom";
import { short, txLink } from "../links";
import { currentWallet, withAccount } from "./account";
import { withEnough } from "./offer";

/** Anyone can look at a pass, buy one that is for sale, or return stranded money. */
export function pass(id: bigint): Screen {
  const body = h("div", {}, h("p", { class: "quiet" }, "Reading this pass from Stellar."));
  const result = h("div", {});

  async function load() {
    try {
      const p = await readPass(id);
      body.replaceChildren(h("div", { class: "offer" }, h("div", {}, h("h1", {}, `Pass ${id}`), detail(p), result), passCard({ ...p, seenByOthers: true })));
    } catch (cause) {
      if (result.hasChildNodes()) return; // the money is back; a failed second look must not hide that
      body.replaceChildren(h("h1", {}, "This pass can’t be shown"), h("p", {}, (cause as Error).message), h("p", {}, h("a", { href: "#/" }, "Go to the start")));
    }
  }
  void load();

  function detail(p: PassView): HTMLElement {
    const now = Date.now() / 1000;
    const why = p.shopClosed ? `${p.shopName} has closed.`
      : now > p.expiresAt ? "This pass has run out."
      : now > p.quietAt ? `${p.shopName} has gone silent.` : null;
    if (p.status !== "active") return h("p", {}, "This pass is finished.");
    if (why) return h("div", { class: "stack" }, h("p", {}, `${why} ${dollars(p.unusedMoney)} belongs to the member, ${short(p.owner)}. You can return it to them. You need no account and it costs you nothing.`), rescue(p));
    if (p.askingPrice !== null && now > p.shopQuietAt) return h("p", {}, `This pass is for sale, but nobody has heard from ${p.shopName} lately, so the contract won’t let anyone buy it until the shop shows it is open.`);
    if (p.askingPrice !== null) return forSale(p, p.askingPrice);
    const owner = h("p", {}, `It belongs to ${short(p.owner)} and is not for sale.`);
    void currentWallet().then((me) => {
      if (me?.address === p.owner) owner.replaceChildren("This is your pass. ", h("a", { href: "#/passes" }, "Open My passes"), " to use it.");
    }, () => undefined);
    return h("div", {},
      owner,
      h("p", { class: "quiet" }, `If nobody checks in at ${p.shopName} and the shop doesn’t say it is open, anyone can return the money from this page after ${new Date(Math.min(p.quietAt, p.expiresAt) * 1000).toLocaleString()}.`));
  }

  function rescue(p: PassView) {
    const say = notice();
    const send = h("button", { type: "button", class: "primary big", onclick: async () => {
      const hash = await during(send, say, "Returning the money. About 15 seconds.", async () => {
        const stranger = await ThrowawayWallet.create();
        return stranger.send(({ unused }) => unused.send_home({ pass_id: p.id }));
      });
      if (hash) {
        result.replaceChildren(h("p", { class: "notice", "data-kind": "done" },
          `${dollars(p.unusedMoney)} is back with the member. `, txLink(hash)));
        await load();
      }
    } }, `Return ${dollars(p.unusedMoney)} to the member`);
    return h("div", {}, send, say.el);
  }

  function forSale(p: PassView, price: bigint) {
    const say = notice();
    const left = p.visits - p.used;
    const act = h("div", {});
    const ready = (wallet: Wallet) => {
      if (wallet.address === p.owner) {
        act.replaceChildren(h("p", {}, "This is your pass. Send this page to the person who wants it."));
        return;
      }
      const buy = h("button", { type: "button", class: "primary big", onclick: async () => {
        let moved = false;
        const hash = await during(buy, say, "Paying the member. Confirm with your fingerprint or face when asked.", async () => {
          await withEnough(wallet, price);
          return wallet.send(({ unused }) =>
            unused.buy_from_member({ buyer: wallet.address, pass_id: p.id, price, used: p.used }));
        }, (code) => { moved = ["NotForSale", "PassChanged", "AlreadyYours", "PassFinished"].includes(code ?? ""); });
        if (moved) await load(); // it may already be theirs
        if (hash && buy.isConnected) location.hash = "#/passes";
      } }, `Buy ${count(left, "visit")} for ${toPay(price)}`);
      act.replaceChildren(buy, say.el);
    };
    void withAccount(act, "Make an account to hold the pass", ready);
    return h("div", {},
      h("dl", { class: "terms" },
        h("div", {}, h("dt", {}, "Visits left"), h("dd", {}, `${left} of ${p.visits}`)),
        h("div", {}, h("dt", {}, "Price"), h("dd", {}, toPay(price))),
        h("div", {}, h("dt", {}, "You get back if you stop later"), h("dd", {}, dollars(p.unusedMoney))),
        h("div", {}, h("dt", {}, "Use them before"), h("dd", {}, new Date(p.expiresAt * 1000).toLocaleDateString()))),
      price > p.unusedMoney && h("p", {}, `At the desk ${left === 1 ? "this visit costs" : "these visits cost"} ${dollars(p.perVisit * BigInt(left))}. The shop was already paid for part of that, so that part can’t come back as money.`),
      act);
  }

  return { title: `Pass ${id}`, el: body };
}
