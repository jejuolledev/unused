import { expect, test } from "vitest";
import { refusal } from "../web/src/chain/problems";
import { takeDollars, type Wallet } from "../web/src/chain/wallets";

const wallet = (send: Wallet["send"]): Wallet => ({ address: "GMEMBER", send });

test("taking practice dollars twice in a day is not reported as a shop problem", async () => {
  // Both contracts use error 1, and the shared reader knows only the pass contract's names.
  const twice = wallet(async () => { throw refusal("ShopExists"); });
  await expect(takeDollars(twice)).rejects.toThrow("already took its 500");
});

test("other problems pass through untouched", async () => {
  const offline = wallet(async () => { throw new Error("Stellar testnet did not answer."); });
  await expect(takeDollars(offline)).rejects.toThrow("did not answer");
});
