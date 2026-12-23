import { expect, test } from "vitest";
import { describePass, heldFor } from "../web/src/chain/read";
import { PassState, type Offer, type Pass, type Shop } from "../web/src/generated/unused/types";

const offer: Offer = {
  on_sale: true, shop: "GSHOP",
  terms: { title: "10 classes", visits: 10, per_visit: 100n, paid_at_sale: 2, valid_secs: 900n, quiet_secs: 60n },
};
const shop: Shop = { name: "Riverside", closed: false, last_seen: 1000n, offers_made: 1, passes_sold: 1 } as unknown as Shop;
const pass = (used: number, state = PassState.Active): Pass =>
  ({ owner: "GMEMBER", offer_id: 1n, used, state, expires_at: 1900n, owned_since: 900n, asking_price: undefined }) as unknown as Pass;

test("visits paid for at the sale are not counted as held, whether or not they were taken", () => {
  expect(heldFor(offer, 0)).toBe(800n);
  expect(heldFor(offer, 2)).toBe(800n);
  expect(heldFor(offer, 3)).toBe(700n);
  expect(heldFor(offer, 10)).toBe(0n);
});

test("an active pass shows money as unused, a returned one as sent back", () => {
  const live = describePass(1n, pass(4), offer, shop);
  expect([live.status, live.unusedMoney, live.returnedMoney]).toEqual(["active", 600n, 0n]);
  const back = describePass(1n, pass(4, PassState.Returned), offer, shop);
  expect([back.status, back.unusedMoney, back.returnedMoney]).toEqual(["returned", 0n, 600n]);
});

test("the shop counts as silent from its last sign of life plus the pass's own wait", () => {
  expect(describePass(1n, pass(0), offer, shop).quietAt).toBe(1060);
  const resold = { ...pass(0), owned_since: 1500n } as Pass;
  expect(describePass(1n, resold, offer, shop).quietAt).toBe(1560); // or from the day this owner got it
});
