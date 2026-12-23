# Security notes

Nobody has audited this code. It runs on testnet with money that has no value.

## Who can change state

There is no admin, upgrade or pause function in either contract.

### `unused`

| Function | Who must sign | What it can move |
|---|---|---|
| `open_shop` | the shop | nothing |
| `add_offer` | the shop | nothing |
| `stop_offer` | the shop that listed it | nothing. New sales stop, and sold passes are unaffected |
| `still_open` | the shop | nothing. Restarts the silence clock |
| `close_shop` | the shop | nothing. Makes all held money returnable |
| `buy` | the member | the member's payment. At most 30% goes to the shop at once. Refused unless the buyer states how many passes they hold |
| `check_in` | the pass owner | the price of one visit, to the shop. Nothing for a visit that was paid at the sale |
| `quit` | the pass owner | the money still held for the pass, to the owner |
| `send_home` | **nobody** | the money still held, to the owner only, and only once the shop has closed or gone silent or the pass has run out |
| `set_asking_price` | the pass owner | nothing |
| `buy_from_member` | the buyer | the asking price, from buyer to seller |

`__constructor` runs once at deployment and fixes the token.

### `practice-dollar`

| Function | Who must sign | What it can move |
|---|---|---|
| `take` | **nobody** | mints 500 to the named account, once a day for each account |
| `transfer`, `approve` | the holder | the holder's balance |
| `transfer_from` | the approved spender | up to the approved amount |

## What always holds

- `total_held` never exceeds the contract's token balance. A test runs random sequences of sales, check-ins, resales, refunds, closures and waiting, and checks it after each one.
- Contract state is saved before any token transfer.
- All money leaves through `pay_out`, except the shop's share on the day of a sale.
- Terms can't change once a pass is on sale.
- Silence is counted from the shop's last sign of life or from the day the current owner got the pass, whichever is later. Without that, a stranger could end a pass one day after it was sold by a shop that had been quiet for a while.

## Known limits

- **A shop can fake being open.** `still_open` only proves that someone holds the shop's key. The silence clock belongs to the whole shop, so one member's check-in restarts it for everyone, even a visit that was paid for at the sale. A shop can also buy its own pass and check in. A member who suspects the shop can `quit` at any time.
- **A shop can keep its first-day share and shut.** It can sell a pass, take up to 30% and close the same day. The member gets back only the rest. The app shows that amount in a red box before anyone pays.
- **Shop names aren't checked.** Anyone can open a shop under a name that belongs to someone else. The sale page shows the shop's account and tells people to use only the code the shop gave them.
- **A shop on holiday can lose its passes.** If it forgets to press "We are still open", anyone can return its members' money. The members get what was held. They lose the visits already paid for at the sale, up to 30% of the pass.
- **Network time decides.** Silence and expiry use the ledger clock.
- **Lists are capped.** A shop has at most 20 offers and a person at most 32 active passes, so no list grows without bound.
- **Old entries can be archived.** Stellar archives entries that nobody touches for a long time. They can be restored for a fee and are not lost. The web app has no button for that yet.
- **The token is trusted.** The contract accepts one token, fixed at deployment. A token that takes a cut of each transfer would break the books.
- **Money sent straight to the contract stays there.** Only `buy` records whose money it is, so a plain transfer to the contract's address can't be taken out.
- **A real stablecoin can refuse a payout.** If the member's account has no trustline or is frozen by the issuer, the return fails until that is fixed.
- **Passkey accounts have no recovery yet.** If someone clears the browser's data, returned money goes to an account they may not be able to open.
- **The browser holds a fee key.** It sits in local storage and only pays testnet network fees. Passes and dollars answer to the passkey.
