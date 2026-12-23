import { passCard } from "../card";
import { dollars } from "../chain/money";
import { h, type Screen } from "../dom";
import { shopReason } from "./reason";

const VISITS = 10;
const PER_VISIT = 100_000_000n;

/** A pretend card, so the idea lands before anything touches the network. */
function sketch(): HTMLElement {
  let used = 3;
  let shut = false;
  const holder = h("div", { "aria-live": "polite" });
  const verdict = h("dl", { class: "verdict" });
  const take = h("button", { type: "button", class: "primary", onclick: () => {
    used += 1;
    draw(used);
  } }, "Take a class");
  const shutBox = h("input", { type: "checkbox", role: "switch", id: "shut", onchange: () => {
    shut = shutBox.checked;
    draw();
  } }) as HTMLInputElement;

  function draw(just = 0) {
    const left = PER_VISIT * BigInt(VISITS - used);
    holder.replaceChildren(passCard({
      shopName: "Riverside Pilates",
      title: "10 classes, $100",
      visits: VISITS,
      used,
      paidAtSale: 0,
      unusedMoney: left,
      returnedMoney: left,
      status: shut ? "returned" : used === VISITS ? "used-up" : "active",
    }, just));
    take.disabled = shut || used === VISITS;
    verdict.hidden = !shut;
    verdict.replaceChildren(
      h("div", {}, h("dt", {}, "Paid up front the usual way"), h("dd", {}, `You could lose ${dollars(left)}`)),
      h("div", { class: "good" }, h("dt", {}, "Paid with Unused"), h("dd", {}, `You get ${dollars(left)} back`)),
    );
  }
  draw();
  return h("div", { class: "sketch" }, holder,
    h("div", { class: "row" }, take,
      h("label", { class: "switch", for: "shut" }, shutBox, "The studio shuts for good")),
    verdict);
}

export function home(): Screen {
  return {
    title: "Unused: prepaid passes that pay you back if the studio closes",
    el: h("div", {},
      h("section", { class: "hero" },
        h("div", {},
          h("h1", {}, "If your studio closes, the money it hasn’t been paid comes back to you"),
          h("p", { class: "lead" },
            "You pay for ten classes, and a contract holds the money. Your studio gets paid for one class each time you check in. If it just stops answering, anyone can press the button that sends your money home."),
          h("div", { class: "row" },
            h("a", { class: "button primary", href: "#/try" }, "Play both sides on testnet"),
            h("a", { class: "button", href: "#/shop" }, "Set up a shop")),
          h("p", { class: "quiet" }, "Playing both sides needs no wallet and no sign-up. It takes about two minutes, with practice dollars."),
        ),
        sketch(),
      ),
      h("section", { class: "why" },
        h("div", {},
          h("h2", {}, "When a studio closes, a refund rarely follows"),
          h("p", {},
            "In South Korea, people filed 838 refund cases over prepaid deals with businesses that shut down, from 2021 to July 2026. Yearly cases rose from 37 in 2021 to 264 in 2024, then came to 204 in 2025. Pilates studios and gyms made up 616 of them. Only 150 of the 838 ended in a refund."),
          h("p", { class: "quiet" },
            "Korea Consumer Agency figures, reported by ",
            h("a", { href: "https://biz.sbs.co.kr/article/20000336777", rel: "noreferrer" }, "SBS Biz"), "."),
        ),
        h("div", {},
          h("h2", {}, "What the contract promises"),
          h("ul", {},
            h("li", {}, "Only you can check in. The shop can’t use up your visits for you."),
            h("li", {}, "You can stop on any day and take back every visit the shop hasn’t been paid for."),
            h("li", {}, "If the shop goes silent for longer than the pass allows, anyone can return your money. It can only go to you."),
            h("li", {}, "A shop can take up to 30% on the first day. You see the amount before you pay, and it doesn’t come back as money."),
            h("li", {}, "Nobody can change the rules or move the money, us included. The contract has no admin."),
          ),
        ),
        h("div", { class: "forshops" },
          h("div", {}, h("h2", {}, "Why a studio would sell this way"), shopReason()),
          h("p", {}, "On a $100 pack you can take up to $30 on the day, then $10 for each class after those are used. Since November 2025, gyms, yoga and Pilates studios in Korea must also tell customers ",
            h("a", { href: "https://www.newsis.com/view/NISX20251111_0003397754", rel: "noreferrer" }, "whether they carry cover for closing"), "."),
        ),
      ),
    ),
  };
}
