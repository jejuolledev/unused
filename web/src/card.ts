import { dollars } from "./chain/money";
import type { Status } from "./chain/read";
import { h } from "./dom";
import { count } from "./words";

export interface CardFacts {
  shopName: string;
  title: string;
  visits: number;
  used: number;
  paidAtSale: number;
  unusedMoney: bigint;
  returnedMoney?: bigint;
  status: Status;
  /** Set when the reader is not the member. */
  seenByOthers?: boolean;
}

/** Above this many visits a card of holes stops being readable. */
const MOST_HOLES = 60;

/**
 * The pass as a punch card. A hole is money the shop has. The card that is
 * left is money that still belongs to the member.
 */
export function passCard(facts: CardFacts, justPunched = 0): HTMLElement {
  const { visits, used, paidAtSale, status } = facts;
  const left = visits - used;
  const holes = h("ol", {
    class: "holes",
    style: `--across:${visits <= 12 ? 5 : 10}`,
    "aria-hidden": "true",
  });
  if (visits <= MOST_HOLES) {
    for (let n = 1; n <= visits; n++) {
      const state = n <= used ? "punched" : n <= paidAtSale ? "paid" : "open";
      holes.append(h("li", { class: `${state}${n === justPunched ? " just" : ""}` }, n <= used ? "" : n));
    }
  }
  const money = {
    active: [dollars(facts.unusedMoney), facts.seenByOthers ? "still belongs to the member" : "is still yours"],
    "used-up": ["All used", `${visits} of ${count(visits, "visit")} taken`],
    returned: [dollars(facts.returnedMoney ?? 0n), "went back to the member"],
  }[status];

  return h(
    "article",
    { class: "card", "data-status": status },
    h("header", {},
      h("h2", {}, facts.shopName),
      h("p", {}, facts.title),
    ),
    visits <= MOST_HOLES && holes,
    h("p", { class: "count" },
      status === "active" ? `${left} of ${count(visits, "visit")} left` : `${used} of ${count(visits, "visit")} taken`,
      status === "active" && used < paidAtSale &&
        `. The first ${paidAtSale === 1 ? "visit was" : `${paidAtSale} visits were`} paid for at the sale`,
    ),
    h("p", { class: "money" }, h("strong", {}, money[0]), " ", h("span", {}, money[1])),
  );
}
