# Unused

**If your studio closes, the money it hasn't been paid comes back to you.**

You pay a studio for ten classes. A Stellar contract holds the money and pays the studio for one class each time you check in. If the studio closes or goes silent, anyone can press a button that returns the money still held, and it can only go to you.

- **Live app:** ADD_LIVE_URL (open "Play both sides". It needs no wallet and takes about two minutes)
- **Contract on testnet:** [`CDZ6OB6ZUOMPVVZ5LU4M46BYCEMY27OSKA3X6ZFOY5DJUPK4XTXUYYX3`](https://stellar.expert/explorer/testnet/contract/CDZ6OB6ZUOMPVVZ5LU4M46BYCEMY27OSKA3X6ZFOY5DJUPK4XTXUYYX3)
- **Practice dollar:** [`CBYXFJEU75X3C7ENCK27MIX36BQR5MZTOGNIQRXV4UH2RNH7WDIN7ARZ`](https://stellar.expert/explorer/testnet/contract/CBYXFJEU75X3C7ENCK27MIX36BQR5MZTOGNIQRXV4UH2RNH7WDIN7ARZ)

![Play both sides: the member's side, the punch card and the studio's side](docs/play-both-sides.png)

## How to run

You need Node 22.12 or later.

```sh
npm install && npm run demo
```

This makes four new testnet accounts and runs the whole story against the live contract in about two minutes. It prints a link for every transaction and checks every balance. You need no keys and no money.

For the app, run `npm run dev` and open http://localhost:5199.

## Three transactions to check first

| What happened | Transaction |
|---|---|
| A member paid $100 for ten classes. The studio got $30, the most it may take on day one, and the contract kept $70. | [`784fdb56…`](https://stellar.expert/explorer/testnet/tx/784fdb564a70e2822481dd474c620a6343df6a7c252bce2ee792c0d6bfbe50f4) |
| The studio tried to check the member in without her signature. The network rejected it. | [`7a441875…`](https://stellar.expert/explorer/testnet/tx/7a441875e3d3fa01fdcf3494c9afef6021c81935c91ddf96fdb3f71c4a10884f) |
| The studio went silent. A third account returned the money, and the $60 still held went to the member. | [`c0c3db53…`](https://stellar.expert/explorer/testnet/tx/c0c3db53462a3a8e245f1cb40274533011c4f5f5224e80581ba425f74dedcccb) |

## Who it is for

It is for people who prepay for Pilates, gyms, climbing walls and lessons, and for small studios that want to sell a pack to someone who doesn't know them yet.

In South Korea, people filed 838 refund cases from 2021 to July 2026 against businesses that had shut down after taking prepayment. Pilates studios and gyms made up 616 of them. Only 150 of the 838 ended in a refund. These are Korea Consumer Agency figures, [reported by SBS Biz](https://biz.sbs.co.kr/article/20000336777).

### Why would a studio agree to this?

A new member can check, before paying, what happens if the studio closes. Many people have that worry: the Korea Consumer Agency surveyed 300 people with a gym or studio contract of six months or longer, and 124 of them worried it would shut down ([Asia Business Daily, June 2025](https://www.asiae.co.kr/en/article/2025062714425528515)).

The studio also has no refund to send. When a studio refunds a card payment, Stripe [doesn't give the processing fee back](https://stripe.com/us/pricing), and a disputed payment [can cost another fee](https://docs.stripe.com/disputes/how-disputes-work). In Unused the contract returns the money it holds.

Regulators already push studios toward this kind of protection. New York makes many health clubs post [at least $50,000 as a bond, letter of credit or deposit](https://newyork.public.law/laws/n.y._general_business_law_section_622-a). Since November 2025, gyms, yoga and Pilates studios in Korea must tell customers [whether they carry cover for closing](https://www.newsis.com/view/NISX20251111_0003397754). I haven't checked whether Unused would satisfy either rule.

The studio does wait for its money. It can take up to 30% on the day of the sale, and it gets the rest one class at a time.

The contract refuses a first-day share above 30%. The member sees the amount in a red box before paying. It doesn't come back as money, but the member can sell the visits it paid for while the studio is open.

## What is different here

A refund button doesn't help when the person who has to press it has locked up and left. Here, silence is enough. Once the studio has gone quiet for longer than the pass allows, any account can call `send_home`, and the contract pays the member whoever called it. The studio can't mark visits as used on its own either, because a check-in needs the member's signature.

## What the contract does

| Rule | Where to look |
|---|---|
| Only the member can check in. | `check_in` asks for the owner's signature |
| A double tap can't use two visits. | `check_in` needs the next visit number |
| The member can quit on any day and gets back every visit the shop hasn't been paid for. | `quit` |
| If the shop closes or goes silent, or the pass runs out, anyone can return the money still held. It goes to the member, whoever presses the button. | `send_home` |
| A member can sell the visits they have left. The buyer states the price and the visits used, and nothing is paid if either has changed. | `buy_from_member` |
| A pass for a closed shop can't be sold as visits. | `buy_from_member` |
| No admin, no upgrade and no pause. | there is no such function |

"Silent" means that no member has checked in and the shop hasn't pressed "We are still open" for as long as the pass allows. The clock never starts before the day the member got the pass, so nobody can end a pass that was only just sold. A shop chooses between one minute and 60 days when it lists the pass, and members see the number before they pay.

## Why Stellar

The money has to sit where neither the studio nor I can touch it, and a class costs about $10, so the network fee has to be tiny. Smart accounts let a member sign with a fingerprint or face, so they never see a seed phrase.

- Soroban contracts written with `soroban-sdk` 30.1
- Passkey accounts from [Smart Account Kit](https://github.com/stellar/smart-account-kit) 0.11
- TypeScript clients generated from the compiled contracts with Stellar SDK 17

## What is real and what is not

- Everything runs on **testnet**. The practice dollars have no value. Anyone can take 500 a day.
- Nobody has audited the contracts or the passkey account library.
- "Play both sides" uses three throwaway keys that live in the page and vanish when you leave. "My passes" and "My shop" use real passkeys.
- Your browser makes a testnet key that pays network fees for the passkey account. It can't move your passes or dollars. A public release would pay fees through a relayer.
- You can sign in again only from the browser where you made the account. Moving between devices isn't built.
- A shop that keeps pressing "We are still open" after it has shut will never count as silent. A member can still quit and take the money at any time.
- If a pack is sold at a discount, a member who quits early still pays the discounted price for each visit taken. The contract has no way to charge the full price.
- Clearing the browser's data can lock you out of your passkey account. This is practice money, but a public release needs a way to recover.
- No studio has used this yet.

## Tests

```sh
cargo test          # 24 contract tests, one of them runs random sequences and checks the books
npm test            # 12 unit tests
npm run test:e2e    # 3 browser tests against live testnet, passkeys included
```

The browser tests need `npx playwright install chromium` once.

GitHub Actions runs the first two and the build on every push.

You can check that the contract on testnet is this source. `stellar contract build --optimize` should give an `unused.wasm` with SHA-256 `91d2d4bc15bb675a062ca9422e66678a7f659719dc1a33dcd376135f6cd6cf7a`, the hash the network shows for the contract.

## Layout

```
contracts/unused            the pass contract
contracts/practice-dollar   the test currency
web/src                     the app, plain TypeScript with no framework
scripts/demo.ts             the one-command demo
scripts/deploy.sh           builds both contracts and puts them on testnet
SECURITY.md                 every function that changes state, who can call it, and the known limits
```

Built during the submission period. I planned and checked it, and wrote the code with Claude Code. MIT license.
