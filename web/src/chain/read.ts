import type { AssembledTransaction, Result } from "@stellar/stellar-sdk/contract";
import { PassState, type Offer, type Pass, type Shop } from "../generated/unused/types";
import { CONTRACTS } from "./config";
import { readable, Refusal } from "./problems";
import { clients, refuseEarly } from "./wallets";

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
  quietAt: number;
  shopClosed: boolean;
}

export interface OfferView {
  id: bigint;
  offer: Offer;
  shop: Shop;
  price: bigint;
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
    quietAt: Number(shop.last_seen + offer.terms.quiet_secs),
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
  return { id, offer, shop, price: offer.terms.per_visit * BigInt(offer.terms.visits) };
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

export const readDollars = (address: string) => plain(dollar.balance({ account: address }));

/** What the contract owes members, and what it really has. */
export async function readBooks(): Promise<{ owed: bigint; balance: bigint }> {
  const [owed, balance] = await Promise.all([
    plain(unused.total_held()),
    readDollars(CONTRACTS.unused),
  ]);
  return { owed, balance };
}
