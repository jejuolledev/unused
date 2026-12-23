# Security notes

Nobody has audited this code. It runs on testnet with money that has no value.

## Who can change state

There is no admin, upgrade or pause function in either contract.

### `unused`

| Function | Who must sign | What it can move |
|---|---|---|
| `open_shop` | the shop | nothing |
| `add_offer` | the shop | nothing |
| `still_open` | the shop | nothing. Restarts the silence clock |
| `close_shop` | the shop | nothing. Makes every unused visit returnable |
| `buy` | the member | the member's payment. At most 30% goes to the shop at once |
| `check_in` | the pass owner | the price of one visit, to the shop |
| `quit` | the pass owner | the unused money, to the owner |
| `send_home` | **nobody** | the unused money, to the owner only, and only once the shop has closed or gone silent or the pass has run out |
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

- `total_held` never exceeds the contract's token balance. A test runs random sequences of actions and checks it after each one.
- Contract state is saved before any token transfer.
- All money leaves through `pay_out`, except the shop's share on the day of a sale.
- Terms can't change once a pass is on sale.

## Known limits

- **A shop can fake being open.** `still_open` only proves that someone holds the shop's key. A member who suspects the shop can `quit` at any time.
- **A shop on holiday can lose its passes.** If it forgets to press "We are still open", anyone can return its members' money. The members lose nothing.
- **Network time decides.** Silence and expiry use the ledger clock.
- **Lists are capped.** A shop has at most 20 offers and a person at most 32 active passes, so no list grows without bound.
- **Old entries can be archived.** Stellar archives entries that nobody touches for a long time. They can be restored for a fee and are not lost.
- **The token is trusted.** The contract accepts one token, fixed at deployment. A token that takes a cut of each transfer would break the books.
- **The browser holds a fee key.** It sits in local storage and only pays testnet network fees. Passes and dollars answer to the passkey.
