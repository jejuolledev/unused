/**
 * The whole life of a pass on Stellar testnet, with accounts made for this run.
 *
 *   npm run demo
 *
 * It needs no keys and no setup. It exits with 1 if any number is not what it
 * should be, so it doubles as an end-to-end test against the live contract.
 */
import { CONTRACTS, contractUrl, txUrl } from "../web/src/chain/config";
import { dollars } from "../web/src/chain/money";
import { Refusal } from "../web/src/chain/problems";
import { readBooks, readDollars, readOffersOf, readPass, readPassesOf } from "../web/src/chain/read";
import { ThrowawayWallet } from "../web/src/chain/wallets";

const ONE = 10_000_000n;
const PER_VISIT = 10n * ONE;
const QUIET_SECS = 60n;

let failures = 0;

function say(text: string) {
  console.log(`\n${text}`);
}

function proof(what: string, hash: string) {
  console.log(`  ${what}\n    ${txUrl(hash)}`);
}

function expect(what: string, got: unknown, want: unknown) {
  const ok = got === want;
  if (!ok) failures++;
  const show = (v: unknown) => (typeof v === "bigint" ? dollars(v) : String(v));
  console.log(`  ${ok ? "ok  " : "FAIL"} ${what}: ${show(got)}${ok ? "" : ` (expected ${show(want)})`}`);
}

async function expectRefusal(what: string, code: string, act: () => Promise<unknown>) {
  try {
    await act();
    expect(what, "went through", "refused");
  } catch (cause) {
    if (!(cause instanceof Refusal)) throw cause;
    expect(what, cause.code, code);
  }
}

const wait = (seconds: number) => new Promise((next) => setTimeout(next, seconds * 1000));

console.log("Unused on Stellar testnet");
console.log(`  contract ${contractUrl(CONTRACTS.unused)}`);
console.log(`  dollars  ${contractUrl(CONTRACTS.practiceDollar)}`);

say("1. Four new accounts: a studio, two members and a stranger");
const [studio, ann, bea, stranger] = await Promise.all(
  Array.from({ length: 4 }, () => ThrowawayWallet.create()),
);
for (const [name, who] of [["Ann", ann], ["Bea", bea]] as const) {
  proof(`${name} took practice dollars`, await who.send(({ dollar }) => dollar.take({ to: who.address })));
}
const startAnn = await readDollars(ann.address);
expect("Ann has practice dollars", startAnn, 500n * ONE);

say("2. The studio opens and lists a pass: 10 classes, $10 each, 3 paid on the day of the sale");
proof("shop opened", await studio.send(({ unused }) =>
  unused.open_shop({ shop: studio.address, name: "Riverside Pilates" })));
proof("pass listed", await studio.send(({ unused }) =>
  unused.add_offer({
    shop: studio.address,
    terms: {
      title: "10 classes",
      visits: 10,
      per_visit: PER_VISIT,
      paid_at_sale: 3,
      valid_secs: 86_400n,
      quiet_secs: QUIET_SECS,
    },
  })));
const [{ id: offerId }] = await readOffersOf(studio.address);

say("3. Ann pays $100. The studio gets $30 now. The contract holds $70 for her");
proof("pass bought", await ann.send(({ unused }) =>
  unused.buy({ member: ann.address, offer_id: offerId, holding: 0 })));
const [{ id: passId }] = await readPassesOf(ann.address);
expect("studio has", await readDollars(studio.address), 30n * ONE);
expect("held for Ann", (await readPass(passId)).unusedMoney, 70n * ONE);

say("4. Ann takes one class. It was paid for at the sale, so no money moves");
proof("visit 1", await ann.send(({ unused }) => unused.check_in({ pass_id: passId, visit_no: 1 })));
expect("studio has", await readDollars(studio.address), 30n * ONE);
await expectRefusal("tapping visit 1 again", "WrongVisitNumber", () =>
  ann.send(({ unused }) => unused.check_in({ pass_id: passId, visit_no: 1 })));

say("5. The studio tries to check Ann in without her");
const forged = await studio.sendUnauthorized(({ unused }) =>
  unused.check_in({ pass_id: passId, visit_no: 2 }));
proof("sent anyway, and thrown out by the network", forged.hash);
expect("refused", forged.refused, true);
expect("held for Ann", (await readPass(passId)).unusedMoney, 70n * ONE);

say("6. Ann moves away. Stopping would give her $70, so she sells her 9 classes to Bea for $80");
proof("asking $80", await ann.send(({ unused }) => unused.set_asking_price({ pass_id: passId, price: 80n * ONE })));
proof("resold", await bea.send(({ unused }) =>
  unused.buy_from_member({ buyer: bea.address, pass_id: passId, price: 80n * ONE, used: 1 })));
expect("Ann paid in total", startAnn - (await readDollars(ann.address)), 20n * ONE);
expect("owner is Bea", (await readPass(passId)).owner, bea.address);

say("7. Bea takes three classes. Two were paid for at the sale. The third pays the studio $10");
for (const visit_no of [2, 3, 4]) {
  proof(`visit ${visit_no}`, await bea.send(({ unused }) =>
    unused.check_in({ pass_id: passId, visit_no })));
}
expect("studio has", await readDollars(studio.address), 40n * ONE);
expect("held for Bea", (await readPass(passId)).unusedMoney, 60n * ONE);

say("8. The studio stops answering");
await expectRefusal("returning the money too early", "ShopStillOpen", () =>
  stranger.send(({ unused }) => unused.send_home({ pass_id: passId })));
const { quietAt } = await readPass(passId);
const seconds = Math.max(0, quietAt - Math.floor(Date.now() / 1000)) + 8;
console.log(`  waiting ${seconds} seconds for the ${QUIET_SECS} second limit on this pass`);
await wait(seconds);

say("9. A stranger presses the button. The money can only go to Bea");
const beforeBea = await readDollars(bea.address);
proof("returned", await stranger.send(({ unused }) => unused.send_home({ pass_id: passId })));
expect("Bea got back", (await readDollars(bea.address)) - beforeBea, 60n * ONE);
expect("the stranger got", await readDollars(stranger.address), 0n);
expect("the studio kept the pay for four classes", await readDollars(studio.address), 40n * ONE);

const books = await readBooks();
expect("contract holds at least what it owes", books.balance >= books.owed, true);

console.log(failures ? `\n${failures} check(s) failed.` : "\nEvery check passed.");
process.exit(failures ? 1 : 0);
