# Unused

**The classes you haven't taken are still your money.**

You pay a studio for ten classes. A Stellar contract holds the money and pays the studio for one class each time you check in. If the studio closes or goes silent, the rest comes back to you.

- **Live app:** ADD_LIVE_URL (open "Play both sides". It needs no wallet and takes about two minutes)
- **Contract on testnet:** [`CDFUYB7RKKMW6M5LGSVVDISXMSN2L5D7CW4D5NNL36C5O26WF6I23KR6`](https://stellar.expert/explorer/testnet/contract/CDFUYB7RKKMW6M5LGSVVDISXMSN2L5D7CW4D5NNL36C5O26WF6I23KR6)
- **Practice dollar:** [`CBAIDDWJ4UQTFJVHWQUAJI5STPUB6XFICWKW2SGNUDS3KCFSN4QOG47N`](https://stellar.expert/explorer/testnet/contract/CBAIDDWJ4UQTFJVHWQUAJI5STPUB6XFICWKW2SGNUDS3KCFSN4QOG47N)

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
| A member paid $100 for ten classes. The studio got $10 and the contract kept $90. | [`a0922ef9…`](https://stellar.expert/explorer/testnet/tx/a0922ef9e43264ff014494dced232128b617bbec9de616608a48cec6bac4edfe) |
| The studio tried to use up a class without the member's signature. The network rejected it. | [`03eea380…`](https://stellar.expert/explorer/testnet/tx/03eea380a1575908f07bfde9c752aa4feb057460d7f0bb23cc824215e631fed7) |
| The studio went silent. A third account pressed "send home" and the member got the $80 that was left. | [`750557db…`](https://stellar.expert/explorer/testnet/tx/750557dbd0527cf8b85864d1c03b70ce3fc2fae7a8ca96cb9c814b1ded3fd3da) |

## Who it is for

It is for people who prepay for Pilates, gyms, climbing walls and lessons, and for small studios that want to sell a pack to someone who doesn't know them yet.

In South Korea, people filed 838 refund cases over five years against businesses that had shut down after taking prepayment. Pilates studios and gyms made up 616 of them. Only 150 of the 838 ended in a refund. These are Korea Consumer Agency figures, [reported by SBS Biz](https://biz.sbs.co.kr/article/20000336777).

The studio still gets something on day one. It can take up to 30% at the sale, and the contract refuses more.

## What the contract does

| Rule | Where to look |
|---|---|
| Only the member can check in. | `check_in` asks for the owner's signature |
| A double tap can't use two visits. | `check_in` needs the next visit number |
| The member can quit on any day and gets back every unpaid visit. | `quit` |
| If the shop closes or goes silent, or the pass runs out, anyone can return the money. It goes to the member, whoever presses the button. | `send_home` |
| A member can sell the visits they have left. The buyer states the price and the visits used, and nothing is paid if either has changed. | `buy_from_member` |
| A pass for a closed shop can't be sold as visits. | `buy_from_member` |
| No admin, no upgrade and no pause. | there is no such function |

"Silent" means that no member has checked in and the shop hasn't pressed "We are still open" for as long as the pass allows. A shop chooses between one minute and 60 days when it lists the pass, and members see the number before they pay.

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
- No studio has used this yet.

## Tests

```sh
cargo test          # 19 contract tests, one of them runs random sequences and checks the books
npm test            # 12 unit tests
npm run test:e2e    # 3 browser tests against live testnet, passkeys included
```

The browser tests need `npx playwright install chromium` once.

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
