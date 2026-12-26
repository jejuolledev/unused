# Unused

**If your studio closes, the money it hasn't been paid comes back to you.**

You pay a studio for ten classes. A Stellar contract holds the money and pays the studio for one class each time you check in. If the studio closes or goes silent, anyone can press a button that returns the money still held, and it can only go to you.

- **Live app:** https://jejuolledev.github.io/unused/ (open "Play both sides". It needs no wallet and takes about two minutes)
- **Contract on testnet:** [`CDWF4OCR73L65SN4UV2E47QSOYMVLOSGJPIRXGP75ONZX4AM2YKY5U3P`](https://stellar.expert/explorer/testnet/contract/CDWF4OCR73L65SN4UV2E47QSOYMVLOSGJPIRXGP75ONZX4AM2YKY5U3P)
- **Practice dollar:** [`CBC6SAU5ZTHYCIBTNRTPGBEGZXPL4ETYYXU2CFPLSR3LLEGRCLDOLSCG`](https://stellar.expert/explorer/testnet/contract/CBC6SAU5ZTHYCIBTNRTPGBEGZXPL4ETYYXU2CFPLSR3LLEGRCLDOLSCG)

![Play both sides: the member's side, the punch card and the studio's side](docs/play-both-sides.png)

## How to run

You need Node 22.12 or later. The contract tests also need Rust, installed with rustup.

```sh
npm install && npm run demo
```

This makes four new testnet accounts and runs the whole story against the live contract in about two minutes. It prints a link for every transaction and checks every balance. You need no keys and no money.

For the app, run `npm run dev` and open http://localhost:5199.

## Three transactions to check first

These come from `npm run demo`, where the studio takes three classes' pay on the day of the sale. That pays for the first three visits, so the contract's $70 starts to go down at visit four. In "Play both sides" the studio takes nothing up front.

| What happened | Transaction |
|---|---|
| A member paid $100 for ten classes. The studio got $30, the most it may take on day one, and the contract kept $70. | [`3c7fe75e…`](https://stellar.expert/explorer/testnet/tx/3c7fe75ea31fa1c01e2d51f49dddb980e1edfbc72af4dc6f10942ef4b76d4d9d) |
| The studio tried to check the member in without her signature. The network rejected it. | [`985b5eba…`](https://stellar.expert/explorer/testnet/tx/985b5eba14ee19736a01095a57f446d5cc6224501f66f0c09f79c7534c084a08) |
| The member had sold the pass to a second member, who took three classes. The studio went silent. A third account returned the money, and the $60 still held went to the second member, who owned the pass. | [`739fc559…`](https://stellar.expert/explorer/testnet/tx/739fc55965740abd168bede2c4b37375fad633741f5ae48c165fdef542c81975) |

## Who it is for

It is for people who prepay for Pilates, gyms, climbing walls and lessons, and for small studios that want to sell a pack to someone who doesn't know them yet.

In South Korea, people filed 838 refund cases from 2021 to July 2026 against businesses that had shut down after taking prepayment. Pilates studios and gyms made up 616 of them. Only 150 of the 838 ended in a refund. These are Korea Consumer Agency figures, [reported by SBS Biz](https://biz.sbs.co.kr/article/20000336777).

### Why would a studio agree to this?

A new member can check, before paying, what happens if the studio closes. That helps a new studio sell a pack to someone who doesn't know it. In a Korea Consumer Agency survey of 509 gym and studio customers, 49 had been through a closure. Of the 300 on contracts of six months or longer, 124 worried about one ([Asia Business Daily, June 2025](https://www.asiae.co.kr/en/article/2025062714425528515)).

The studio also has no refund to send. When a studio refunds a card payment, Stripe [doesn't give the processing fee back](https://stripe.com/us/pricing), and a disputed payment [can cost another fee](https://docs.stripe.com/disputes/how-disputes-work). In Unused the contract returns the money it holds.

Regulators already push studios toward this kind of protection. New York makes many health clubs post [at least $50,000 as a bond, letter of credit or deposit](https://newyork.public.law/laws/n.y._general_business_law_section_622-a). Since November 2025, gyms, yoga and Pilates studios in Korea must tell customers [whether they carry cover for closing](https://www.newsis.com/view/NISX20251111_0003397754), and safe-payment services can be listed alongside insurance. Whether Unused would count under either rule is still open.

The studio does wait for its money. It can take up to 30% on the day of the sale, and it gets the rest one class at a time. The member sees that first-day amount in a red box before paying. It doesn't come back as money, but the member can sell the visits it paid for while the studio is open.

## What is different here

A refund button doesn't help when the person who has to press it has locked up and left. Here, silence is enough. Once the studio has gone quiet for longer than the pass allows, any account can call `send_home`, and the contract pays the member whoever called it. The studio can't mark visits as used on its own either, because a check-in needs the member's signature.

## What the contract does

| Rule | Where to look |
|---|---|
| Only the member can check in. | `check_in` asks for the owner's signature |
| A double tap can't use two visits. | `check_in` needs the next visit number |
| A reload, a second tab or a lost answer can't charge a member twice for one purchase. | `buy` needs the number of passes the buyer saw they had |
| The member can quit on any day and gets back every visit the shop hasn't been paid for. | `quit` |
| If the shop closes or goes silent, or the pass runs out, anyone can return the money still held. It goes to the member, whoever presses the button. | `send_home` |
| A member can sell the visits they have left. The buyer states the price and the visits used, and nothing is paid if either has changed. | `buy_from_member` |
| A pass for a closed shop can't be sold as visits. | `buy_from_member` |
| A shop can stop selling a pass. The ones it already sold keep their terms. | `stop_offer` |
| No admin, no upgrade and no pause. | there is no such function |

"Silent" means that no member has checked in and the shop hasn't pressed "We are still open" for as long as the pass allows. The clock never starts before the day the member got the pass, so nobody can end a pass that was only just sold. A shop chooses between one minute and 60 days when it lists the pass, and members see the number before they pay.

## Why Stellar

The money has to sit where neither the studio nor I can touch it, and a class costs about $10, so the network fee has to be tiny. In the demo run above, a check-in cost between 0.0008 and 0.012 XLM and a sale cost 0.43 XLM. Fees change from run to run. Smart accounts let a member sign with a fingerprint or face, so they never see a seed phrase.

- Soroban contracts written with `soroban-sdk` 30.1
- Passkey accounts from [Smart Account Kit](https://github.com/stellar/smart-account-kit) 0.11
- TypeScript clients generated from the compiled contracts with Stellar SDK 17

## What is real and what is not

- Everything runs on **testnet**. The practice dollars have no value. Anyone can take 500 a day.
- Nobody has audited the contracts or the passkey account library.
- "Play both sides" uses three throwaway keys that live in the page and vanish when you reload. "My passes" and "My shop" use real passkeys.
- Your browser makes a testnet key that pays network fees for the passkey account. It can't move your passes or dollars. A public release would pay fees through a relayer.
- You can sign in again only from the browser where you made the account. Moving between devices isn't built.
- A shop can sell a pass, take its first-day share of up to 30% and close the same day. The member gets back only the rest. The app shows that amount in a red box before anyone pays.
- A shop can fake being open by pressing "We are still open" or by checking in with a pass it bought itself. A member can still quit and take the held money at any time.
- If a pack is sold at a discount, a member who quits early still pays the discounted price for each visit taken. The contract has no way to charge the full price.
- Clearing the browser's data can lock you out of your passkey account. This is practice money, but a public release needs a way to recover.
- No studio has used this yet.

## Tests

```sh
cargo test          # 26 contract tests, one of them runs random sequences and checks the books
npm test            # 29 unit tests
npm run test:e2e    # 14 browser tests against live testnet, passkeys and dropped connections included
```

The browser tests need `npx playwright install chromium` once.

GitHub Actions runs the first two and the build on every push.

You can check that the contract on testnet is this source. `stellar contract build --optimize` should give an `unused.wasm` with SHA-256 `e0b03a25205be178a22c7a455069fbc89f2868093654d4410e2568919695f4ad`, the hash the network shows for the contract.

## Layout

```
contracts/unused            the pass contract
contracts/practice-dollar   the test currency
web/src                     the app, plain TypeScript with no framework
scripts/demo.ts             the one-command demo
scripts/deploy.sh           builds both contracts and puts them on testnet
SECURITY.md                 every function that changes state, who can call it, and the known limits
```

Built during the submission period. Claude Code was the coding tool. MIT license.
