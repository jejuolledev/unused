import {Address} from '@stellar/stellar-sdk';

    /**
 * Struct: Pass
 */
export interface Pass {
  asking_price: bigint | null;
  expires_at: bigint;
  offer_id: bigint;
  /**
   * When the owner got it. A shop's earlier silence never counts against a
   * pass somebody has only just paid for.
   */
  owned_since: bigint;
  owner: string;
  state: PassState;
  used: number;
}

/**
 * Struct: Shop
 */
export interface Shop {
  closed: boolean;
  /**
   * Last check-in by any member, or last `still_open` by the shop.
   */
  last_seen: bigint;
  name: string;
  passes_sold: number;
}

/**
 * Struct: Offer
 */
export interface Offer {
  /**
   * False once the shop has withdrawn it. Passes already sold keep their terms.
   */
  on_sale: boolean;
  shop: string;
  terms: Terms;
}

/**
 * Struct: Terms
 */
export interface Terms {
  /**
   * How many visits the shop is paid for on the day of the sale.
   */
  paid_at_sale: number;
  per_visit: bigint;
  /**
   * With no sign of life for this long, anyone may send the money home.
   */
  quiet_secs: bigint;
  title: string;
  valid_secs: bigint;
  visits: number;
}

/**
 * Enum: PassState
 */
export enum PassState {
  /**
   * Enum Case: Active
   */
  Active = 0,
  /**
   * Enum Case: UsedUp
   */
  UsedUp = 1,
  /**
   * Enum Case: Returned
   */
  Returned = 2
}

/**
 * Error Enum: Error
 */
export const Error = {
  1 : { message: "ShopExists" },
  2 : { message: "NoSuchShop" },
  3 : { message: "ShopClosed" },
  /**
   * Nobody has checked in and the shop has not said it is open for too long.
   */
  4 : { message: "ShopQuiet" },
  5 : { message: "ShopStillOpen" },
  6 : { message: "NoSuchOffer" },
  7 : { message: "TooManyOffers" },
  8 : { message: "BadName" },
  9 : { message: "BadTerms" },
  10 : { message: "NoSuchPass" },
  /**
   * The pass is used up or its money was already returned.
   */
  11 : { message: "PassFinished" },
  12 : { message: "PassExpired" },
  13 : { message: "WrongVisitNumber" },
  14 : { message: "TooManyPasses" },
  15 : { message: "BadPrice" },
  16 : { message: "NotForSale" },
  /**
   * The price or the number of used visits is not what the buyer saw.
   */
  17 : { message: "PassChanged" },
  18 : { message: "AlreadyYours" },
  /**
   * The shop took this pass off sale.
   */
  19 : { message: "OfferStopped" },
  /**
   * The buyer holds a different number of passes than they said, most likely
   * because an earlier try at buying went through.
   */
  20 : { message: "PassesChanged" }
}

/**
 * Event: ShopShut
 */
export interface ShopShutEvent {
  name: "ShopShut";
  data: {
    shop: string;
  };
}

/**
 * Event: CheckedIn
 */
export interface CheckedInEvent {
  name: "CheckedIn";
  data: {
    shop: string;
    member: string;
    pass_id?: bigint;
    visit_no?: number;
    paid?: bigint;
  };
}

/**
 * Event: OfferAdded
 */
export interface OfferAddedEvent {
  name: "OfferAdded";
  data: {
    shop: string;
    offer_id?: bigint;
  };
}

/**
 * Event: PassBought
 */
export interface PassBoughtEvent {
  name: "PassBought";
  data: {
    shop: string;
    member: string;
    pass_id?: bigint;
    price?: bigint;
    held?: bigint;
  };
}

/**
 * Event: PassResold
 */
export interface PassResoldEvent {
  name: "PassResold";
  data: {
    seller: string;
    buyer: string;
    pass_id?: bigint;
    price?: bigint;
  };
}

/**
 * Event: ShopOpened
 */
export interface ShopOpenedEvent {
  name: "ShopOpened";
  data: {
    shop: string;
    name?: string;
  };
}

/**
 * Event: MoneyReturned
 */
export interface MoneyReturnedEvent {
  name: "MoneyReturned";
  data: {
    member: string;
    pass_id?: bigint;
    amount?: bigint;
  };
}

/**
 * Event: AskingPriceSet
 */
export interface AskingPriceSetEvent {
  name: "AskingPriceSet";
  data: {
    member: string;
    pass_id?: bigint;
    price?: bigint | null;
  };
}

/**
 * Event: OfferWithdrawn
 */
export interface OfferWithdrawnEvent {
  name: "OfferWithdrawn";
  data: {
    shop: string;
    offer_id?: bigint;
  };
}
    export type ContractEvent = ShopShutEvent | CheckedInEvent | OfferAddedEvent | PassBoughtEvent | PassResoldEvent | ShopOpenedEvent | MoneyReturnedEvent | AskingPriceSetEvent | OfferWithdrawnEvent;
    