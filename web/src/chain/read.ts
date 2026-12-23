import { Address, nativeToScVal, scValToNative } from "@stellar/stellar-sdk";
import type { AssembledTransaction, Result } from "@stellar/stellar-sdk/contract";
import { PassState, type Offer, type Pass, type Shop } from "../generated/unused/types";
import { CONTRACTS } from "./config";
import { readable, Refusal } from "./problems";
import { clients, refuseEarly, server } from "./wallets";

const { unused, dollar } = clients();

export type Status = "active" | "used-up" | "returned";

/** Everything a screen needs to know about one pass. */
export interface PassView {
  id: bigint;
  owner: string;
  offerId: bigint;
  title: string;
  shopName: string;
  shopAddress: string;
  visits: number;
  used: number;
  paidAtSale: number;
  perVisit: bigint;
  /** What goes back to the member if they stop now. */
  unusedMoney: bigint;
  /** What did go back, once the pass was ended early. */
  returnedMoney: bigint;
  askingPrice: bigint | null;
  status: Status;
  expiresAt: number;
  /** From this moment anyone may return the money. */
  /** When resale stops. The contract looks only at the shop here, not at when the owner got the pass. */
  shopQuietAt: number;
  quietAt: number;
  shopClosed: boolean;
}

export interface OfferView {
  id: bigint;
  offer: Offer;
  shop: Shop;
  price: bigint;
  /** From this moment the contract refuses to sell it. */
  quietAt: number;
}

type Fallible<T> = Promise<AssembledTransaction<Result<T, { message: string }>>>;

async function value<T>(call: Fallible<T>): Promise<T> {
  try {
    const tx = await call;
    refuseEarly(tx);
    return tx.result.unwrap();
  } catch (cause) {
    throw readable(cause);
  }
}

async function plain<T>(call: Promise<AssembledTransaction<T>>): Promise<T> {
  try {
    return (await call).result;
  } catch (cause) {
    throw readable(cause);
  }
}

const STATUS: Record<PassState, Status> = {
  [PassState.Active]: "active",
  [PassState.UsedUp]: "used-up",
  [PassState.Returned]: "returned",
};

/** The same sum the contract does: the visits paid at the sale are the first ones used. */
export function heldFor(offer: Offer, used: number): bigint {
  const { visits, per_visit, paid_at_sale } = offer.terms;
  return per_visit * BigInt(visits - Math.max(used, paid_at_sale));
}

export function describePass(id: bigint, pass: Pass, offer: Offer, shop: Shop): PassView {
  const status = STATUS[pass.state];
  const held = heldFor(offer, pass.used);
  return {
    id,
    owner: pass.owner,
    offerId: pass.offer_id,
    title: offer.terms.title,
    shopName: shop.name,
    shopAddress: offer.shop,
    visits: offer.terms.visits,
    used: pass.used,
    paidAtSale: offer.terms.paid_at_sale,
    perVisit: offer.terms.per_visit,
    unusedMoney: status === "active" ? held : 0n,
    returnedMoney: status === "returned" ? held : 0n,
    askingPrice: pass.asking_price ?? null,
    status,
    expiresAt: Number(pass.expires_at),
    shopQuietAt: Number(shop.last_seen) + Number(offer.terms.quiet_secs),
    quietAt: Math.max(Number(shop.last_seen), Number(pass.owned_since)) + Number(offer.terms.quiet_secs),
    shopClosed: shop.closed,
  };
}

export async function readShop(address: string): Promise<Shop | null> {
  try {
    return await value(unused.shop({ shop: address }));
  } catch (cause) {
    if (cause instanceof Refusal && cause.code === "NoSuchShop") return null;
    throw cause;
  }
}

export async function readOffer(id: bigint): Promise<OfferView> {
  const offer = await value(unused.offer({ offer_id: id }));
  const shop = await value(unused.shop({ shop: offer.shop }));
  return {
    id, offer, shop,
    price: offer.terms.per_visit * BigInt(offer.terms.visits),
    quietAt: Number(shop.last_seen + offer.terms.quiet_secs),
  };
}

export async function readPass(id: bigint): Promise<PassView> {
  const pass = await value(unused.pass({ pass_id: id }));
  const { offer, shop } = await readOffer(pass.offer_id);
  return describePass(id, pass, offer, shop);
}

export async function readPassesOf(member: string): Promise<PassView[]> {
  const ids = await plain(unused.passes_of({ member }));
  return Promise.all(ids.map(readPass));
}

export async function readOffersOf(shop: string): Promise<OfferView[]> {
  const ids = await plain(unused.offers_of({ shop }));
  return Promise.all(ids.map(readOffer));
}

/** The latest passes a shop sold, newest first. */
export async function readSold(shop: string, sold: number, limit = 20): Promise<PassView[]> {
  const start = Math.max(0, sold - limit);
  const ids = await plain(unused.passes_sold({ shop, start, limit }));
  return (await Promise.all(ids.map(readPass))).reverse();
}

export interface Visit {
  passId: bigint;
  visit: number;
  at: Date;
  hash: string;
}

/** Testnet closes a ledger about every five seconds, so this is close to half a day. */
const RECENT_LEDGERS = 8_000;

/** The contract's own events of one kind about one account, newest first. */
async function recent(kind: string, about: string, more: string[] = []) {
  try {
    const { sequence } = await server.getLatestLedger();
    const topics = [[
      nativeToScVal(kind, { type: "symbol" }).toXdr("base64"),
      new Address(about).toScVal().toXdr("base64"),
      ...more,
    ]];
    const { events } = await server.getEvents({
      startLedger: Math.max(1, sequence - RECENT_LEDGERS),
      filters: [{ type: "contract", contractIds: [CONTRACTS.unused], topics }],
      limit: 1000,
    });
    return events.reverse();
  } catch (cause) {
    throw readable(cause);
  }
}

/** Check-ins at a shop over the last half day. */
export async function readVisits(shop: string): Promise<Visit[]> {
  return (await recent("checked_in", shop, ["*"])).map((event) => {
    const data = scValToNative(event.value) as { pass_id: bigint; visit_no: number };
    return { passId: data.pass_id, visit: data.visit_no, at: new Date(event.ledgerClosedAt), hash: event.txHash };
  });
}

export interface Refund {
  passId: bigint;
  amount: bigint;
  hash: string;
}

/** Money that came back to a member over the last half day, whoever sent it. */
export async function readRefunds(member: string): Promise<Refund[]> {
  return (await recent("money_returned", member)).map((event) => {
    const data = scValToNative(event.value) as { pass_id: bigint; amount: bigint };
    return { passId: data.pass_id, amount: data.amount, hash: event.txHash };
  });
}

export const readDollars = (address: string) => plain(dollar.balance({ account: address }));

/** What the contract owes members, and what it really has. */
export async function readBooks(): Promise<{ owed: bigint; balance: bigint }> {
  const [owed, balance] = await Promise.all([
    plain(unused.total_held()),
    readDollars(CONTRACTS.unused),
  ]);
  return { owed, balance };
}
