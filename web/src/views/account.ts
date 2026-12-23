import { takeDollars, type Wallet } from "../chain/wallets";
import { dollars } from "../chain/money";
import { readDollars } from "../chain/read";
import { during, h, notice } from "../dom";
import { short } from "../links";

let current: Wallet | null = null;

/** The kit is large, so it loads only when someone needs an account. */
const passkey = () => import("../chain/passkey");

async function currentWallet(): Promise<Wallet | null> {
  current ??= await (await passkey()).rememberedWallet();
  return current;
}

/** Show the screen for someone signed in, or the way in, or why neither works yet. */
export async function withAccount(
  slot: HTMLElement, why: string, onReady: (wallet: Wallet) => void,
): Promise<void> {
  try {
    const wallet = await currentWallet();
    if (wallet) onReady(wallet);
    else slot.replaceChildren(signIn(why, onReady));
  } catch (cause) {
    slot.replaceChildren(
      h("p", { class: "notice", "data-kind": "fail" }, `Your account could not be opened. ${(cause as Error).message}`),
      h("button", { type: "button", onclick: () => withAccount(slot, why, onReady) }, "Try again"));
  }
}

/** Ask for a passkey account, then hand it over. */
function signIn(why: string, onReady: (wallet: Wallet) => void): HTMLElement {
  const say = notice();
  const name = h("input", { id: "who", name: "who", autocomplete: "nickname", maxlength: 40, required: true });
  const make = h("button", { class: "primary" }, "Create an account");
  const open = h("button", { type: "button", hidden: true, onclick: () => enter(open, "Waiting for your passkey.", async () =>
    (await passkey()).openWallet()) }, "Use my passkey");
  void passkey().then((p) => { open.hidden = !p.hasAccountHere(); });

  async function enter(button: HTMLButtonElement, text: string, get: () => Promise<Wallet>) {
    const wallet = await during(button, say, text, get);
    if (wallet) {
      current = wallet;
      onReady(wallet);
    }
  }

  return h("section", { class: "panel signin" },
    h("h2", {}, why),
    h("p", {}, "Your fingerprint, face or screen lock is the key. There is no seed phrase and no wallet app."),
    h("form", { onsubmit: (event: Event) => {
      event.preventDefault();
      void enter(make, "Approve the passkey, then wait about 20 seconds while Stellar opens your account.", async () =>
        (await passkey()).createWallet(name.value.trim()));
    } },
      h("label", { for: "who" }, "Your name, shown only on this device"),
      name,
      h("div", { class: "row" }, make, open),
    ),
    say.el,
  );
}

/** Who is signed in, what they have, and how to get practice dollars. */
export function purse(wallet: Wallet, onChange: () => void): HTMLElement {
  const say = notice();
  const amount = h("strong", {}, "…");
  const load = () => readDollars(wallet.address).then(
    (value) => { amount.textContent = dollars(value); },
    () => { amount.textContent = "Unknown"; });
  void load();
  const take = h("button", { type: "button", onclick: async () => {
    const hash = await during(take, say, "Adding 500 practice dollars.", () => takeDollars(wallet));
    if (hash) await load();
  } }, "Add 500 practice dollars");
  const leave = h("button", { type: "button", class: "text", onclick: async () => {
    await (await passkey()).forgetWallet();
    current = null;
    onChange();
  } }, "Sign out");
  return h("div", { class: "purseline" },
    h("p", {}, amount, ` in account ${short(wallet.address)}`),
    h("div", { class: "row" }, take, leave),
    say.el);
}
