import { Error as Codes } from "../generated/unused/types";

/** What went wrong, and what the person can do about it. */
const PLAIN: Record<string, string> = {
  ShopExists: "This account already has a shop.",
  NoSuchShop: "There is no shop at this address.",
  ShopClosed: "This shop has closed. The money it hasn’t been paid can go back to its members.",
  ShopQuiet: "Nobody has heard from this shop lately, so its passes are not for sale.",
  ShopStillOpen: "This shop is still active, so only the member can take the money back.",
  NoSuchOffer: "There is no pass on sale at this link. Ask the shop for its code.",
  TooManyOffers: "A shop can list 20 passes at most.",
  BadName: "Use a name between 1 and 64 characters.",
  BadTerms: "Those terms are outside what the contract allows.",
  NoSuchPass: "There is no pass with this number.",
  PassFinished: "This pass is finished. Its money has already gone out.",
  PassExpired: "This pass has run out. The money still held can go back to the member.",
  WrongVisitNumber: "This visit was already used. Nothing was charged twice.",
  TooManyPasses: "One person can hold 32 passes at most.",
  BadPrice: "Ask for more than $0.",
  NotForSale: "This pass is no longer for sale.",
  PassChanged: "The price or the visits changed since you looked. Nothing was paid.",
  AlreadyYours: "You already own this pass.",
};

/** A refusal the contract explained, as opposed to a network fault. */
export class Refusal extends globalThis.Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = "Refusal";
  }
}

export function refusal(code: string): Refusal {
  return new Refusal(code, PLAIN[code] ?? `The contract refused this (${code}).`);
}

/** Turn anything thrown on the way to the network into something readable. */
export function readable(cause: unknown): globalThis.Error {
  if (cause instanceof Refusal) return cause;
  const text = cause instanceof globalThis.Error ? `${cause.name}: ${cause.message}` : String(cause);

  if (/NotAllowedError|timed out or was not allowed|cancell?ed/i.test(text)) {
    return new Refusal("PasskeyCancelled", "The passkey prompt was closed. Nothing was sent.");
  }
  // The practice dollar reports a low balance as error 100.
  if (/Error\(Contract, #100\)|InsufficientBalance/.test(text)) {
    return new Refusal("NoMoney", "Not enough practice dollars in this account.");
  }
  const number = /Error\(Contract, #(\d+)\)/.exec(text)?.[1];
  const name = number && (Codes as Record<string, { message: string }>)[number]?.message;
  if (name) return refusal(name);
  if (/fetch|network|ECONN|ENOTFOUND|429|50\d/i.test(text)) {
    return new globalThis.Error("Stellar testnet did not answer. Wait a few seconds and try again.");
  }
  return new globalThis.Error(`Something went wrong: ${text.slice(0, 200)}`);
}
