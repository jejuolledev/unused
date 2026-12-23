import {Error, Pass, Shop, Offer, Terms, ContractEvent} from './types.js';
import {Result, Spec, AssembledTransaction, Client as ContractClient, ClientOptions as ContractClientOptions, MethodOptions, ExternalExecutableRef} from '@stellar/stellar-sdk/contract';
import {Address, xdr} from '@stellar/stellar-sdk';

export interface Client {
  /**
   * Pay for a pass. The visits marked `paid_at_sale` go to the shop now, the
   * rest stays here. `holding` is how many passes the member saw they had, so
   * a double tap, a reload or a second tab cannot pay twice.
   */
  buy(args: { member: string | Address; offer_id: bigint; holding: number }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  pass(args: { pass_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<Pass, Error>>>;
  /**
   * Quit. The member can do this on any day, for any reason.
   */
  quit(args: { pass_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  shop(args: { shop: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Result<Shop, Error>>>;
  offer(args: { offer_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<Offer, Error>>>;
  token(options?: MethodOptions): Promise<AssembledTransaction<string>>;
  /**
   * What the member gets back if they quit right now.
   */
  unused(args: { pass_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  /**
   * Use one visit. Only the member can do this, so a shop cannot invent
   * visits. `visit_no` must be the next visit, so a double tap or a retried
   * transaction cannot use two.
   */
  check_in(args: { pass_id: bigint; visit_no: number }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * Put a pass on sale. Terms never change after this; make a new offer instead.
   */
  add_offer(args: { shop: string | Address; terms: Terms }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  offers_of(args: { shop: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Array<bigint>>>;
  open_shop(args: { shop: string | Address; name: string }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * Passes the member can still use. Finished passes drop off this list.
   */
  passes_of(args: { member: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Array<bigint>>>;
  /**
   * Return the held money when the shop has closed, has gone quiet, or the
   * pass has run out. The quiet time starts no earlier than the day the owner
   * got the pass, so nobody can end a pass that was only just sold. Anyone may call this. The money goes to the member
   * whoever calls it, so a member who lost track still gets paid.
   */
  send_home(args: { pass_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<bigint, Error>>>;
  /**
   * Close for good. All the money still held for its members becomes
   * returnable at once.
   */
  close_shop(args: { shop: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * The shop says it is still in business. A member check-in counts as well,
   * so a busy shop never needs to call this.
   */
  still_open(args: { shop: string | Address }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * Stop selling a pass. Members who already bought it keep it on the same
   * terms, and it no longer counts towards the shop's limit.
   */
  stop_offer(args: { shop: string | Address; offer_id: bigint }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * All the money this contract owes to members. Compare it with the
   * contract's token balance: the balance is never lower.
   */
  total_held(options?: MethodOptions): Promise<AssembledTransaction<bigint>>;
  /**
   * Passes a shop sold, oldest first, at most 50 at a time.
   */
  passes_sold(args: { shop: string | Address; start: number; limit: number }, options?: MethodOptions): Promise<AssembledTransaction<Array<bigint>>>;
  /**
   * Buy someone's remaining visits while the shop is open. The buyer states
   * the price and the number of used visits they saw; if either changed since, nothing happens.
   */
  buy_from_member(args: { buyer: string | Address; pass_id: bigint; price: bigint; used: number }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
  /**
   * Offer the rest of a pass for sale. `None` takes it off the market.
   */
  set_asking_price(args: { pass_id: bigint; price: bigint | null }, options?: MethodOptions): Promise<AssembledTransaction<Result<null, Error>>>;
}

export class Client extends ContractClient {
  constructor(public readonly options: ContractClientOptions) {
    super(
      new Spec(["AAAAAAAAAMtQYXkgZm9yIGEgcGFzcy4gVGhlIHZpc2l0cyBtYXJrZWQgYHBhaWRfYXRfc2FsZWAgZ28gdG8gdGhlIHNob3Agbm93LCB0aGUKcmVzdCBzdGF5cyBoZXJlLiBgaG9sZGluZ2AgaXMgaG93IG1hbnkgcGFzc2VzIHRoZSBtZW1iZXIgc2F3IHRoZXkgaGFkLCBzbwphIGRvdWJsZSB0YXAsIGEgcmVsb2FkIG9yIGEgc2Vjb25kIHRhYiBjYW5ub3QgcGF5IHR3aWNlLgAAAAADYnV5AAAAAAMAAAAAAAAABm1lbWJlcgAAAAAAEwAAAAAAAAAIb2ZmZXJfaWQAAAAGAAAAAAAAAAdob2xkaW5nAAAAAAQAAAABAAAD6QAAAAYAAAfQAAAABUVycm9yAAAA", "AAAAAAAAAAAAAAAEcGFzcwAAAAEAAAAAAAAAB3Bhc3NfaWQAAAAABgAAAAEAAAPpAAAH0AAAAARQYXNzAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAADhRdWl0LiBUaGUgbWVtYmVyIGNhbiBkbyB0aGlzIG9uIGFueSBkYXksIGZvciBhbnkgcmVhc29uLgAAAARxdWl0AAAAAQAAAAAAAAAHcGFzc19pZAAAAAAGAAAAAQAAA+kAAAALAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAAAAAAAAEc2hvcAAAAAEAAAAAAAAABHNob3AAAAATAAAAAQAAA+kAAAfQAAAABFNob3AAAAfQAAAABUVycm9yAAAA", "AAAAAAAAAAAAAAAFb2ZmZXIAAAAAAAABAAAAAAAAAAhvZmZlcl9pZAAAAAYAAAABAAAD6QAAB9AAAAAFT2ZmZXIAAAAAAAfQAAAABUVycm9yAAAA", "AAAAAAAAAAAAAAAFdG9rZW4AAAAAAAAAAAAAAQAAABM=", "AAAAAAAAADFXaGF0IHRoZSBtZW1iZXIgZ2V0cyBiYWNrIGlmIHRoZXkgcXVpdCByaWdodCBub3cuAAAAAAAABnVudXNlZAAAAAAAAQAAAAAAAAAHcGFzc19pZAAAAAAGAAAAAQAAA+kAAAALAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAAKdVc2Ugb25lIHZpc2l0LiBPbmx5IHRoZSBtZW1iZXIgY2FuIGRvIHRoaXMsIHNvIGEgc2hvcCBjYW5ub3QgaW52ZW50CnZpc2l0cy4gYHZpc2l0X25vYCBtdXN0IGJlIHRoZSBuZXh0IHZpc2l0LCBzbyBhIGRvdWJsZSB0YXAgb3IgYSByZXRyaWVkCnRyYW5zYWN0aW9uIGNhbm5vdCB1c2UgdHdvLgAAAAAIY2hlY2tfaW4AAAACAAAAAAAAAAdwYXNzX2lkAAAAAAYAAAAAAAAACHZpc2l0X25vAAAABAAAAAEAAAPpAAAAAgAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAAExQdXQgYSBwYXNzIG9uIHNhbGUuIFRlcm1zIG5ldmVyIGNoYW5nZSBhZnRlciB0aGlzOyBtYWtlIGEgbmV3IG9mZmVyIGluc3RlYWQuAAAACWFkZF9vZmZlcgAAAAAAAAIAAAAAAAAABHNob3AAAAATAAAAAAAAAAV0ZXJtcwAAAAAAB9AAAAAFVGVybXMAAAAAAAABAAAD6QAAAAYAAAfQAAAABUVycm9yAAAA", "AAAAAAAAAAAAAAAJb2ZmZXJzX29mAAAAAAAAAQAAAAAAAAAEc2hvcAAAABMAAAABAAAD6gAAAAY=", "AAAAAAAAAAAAAAAJb3Blbl9zaG9wAAAAAAAAAgAAAAAAAAAEc2hvcAAAABMAAAAAAAAABG5hbWUAAAAQAAAAAQAAA+kAAAACAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAAERQYXNzZXMgdGhlIG1lbWJlciBjYW4gc3RpbGwgdXNlLiBGaW5pc2hlZCBwYXNzZXMgZHJvcCBvZmYgdGhpcyBsaXN0LgAAAAlwYXNzZXNfb2YAAAAAAAABAAAAAAAAAAZtZW1iZXIAAAAAABMAAAABAAAD6gAAAAY=", "AAAAAAAAAUFSZXR1cm4gdGhlIGhlbGQgbW9uZXkgd2hlbiB0aGUgc2hvcCBoYXMgY2xvc2VkLCBoYXMgZ29uZSBxdWlldCwgb3IgdGhlCnBhc3MgaGFzIHJ1biBvdXQuIFRoZSBxdWlldCB0aW1lIHN0YXJ0cyBubyBlYXJsaWVyIHRoYW4gdGhlIGRheSB0aGUgb3duZXIKZ290IHRoZSBwYXNzLCBzbyBub2JvZHkgY2FuIGVuZCBhIHBhc3MgdGhhdCB3YXMgb25seSBqdXN0IHNvbGQuIEFueW9uZSBtYXkgY2FsbCB0aGlzLiBUaGUgbW9uZXkgZ29lcyB0byB0aGUgbWVtYmVyCndob2V2ZXIgY2FsbHMgaXQsIHNvIGEgbWVtYmVyIHdobyBsb3N0IHRyYWNrIHN0aWxsIGdldHMgcGFpZC4AAAAAAAAJc2VuZF9ob21lAAAAAAAAAQAAAAAAAAAHcGFzc19pZAAAAAAGAAAAAQAAA+kAAAALAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAAFRDbG9zZSBmb3IgZ29vZC4gQWxsIHRoZSBtb25leSBzdGlsbCBoZWxkIGZvciBpdHMgbWVtYmVycyBiZWNvbWVzCnJldHVybmFibGUgYXQgb25jZS4AAAAKY2xvc2Vfc2hvcAAAAAAAAQAAAAAAAAAEc2hvcAAAABMAAAABAAAD6QAAAAIAAAfQAAAABUVycm9yAAAA", "AAAAAAAAAHFUaGUgc2hvcCBzYXlzIGl0IGlzIHN0aWxsIGluIGJ1c2luZXNzLiBBIG1lbWJlciBjaGVjay1pbiBjb3VudHMgYXMgd2VsbCwKc28gYSBidXN5IHNob3AgbmV2ZXIgbmVlZHMgdG8gY2FsbCB0aGlzLgAAAAAAAApzdGlsbF9vcGVuAAAAAAABAAAAAAAAAARzaG9wAAAAEwAAAAEAAAPpAAAAAgAAB9AAAAAFRXJyb3IAAAA=", "AAAAAAAAAH9TdG9wIHNlbGxpbmcgYSBwYXNzLiBNZW1iZXJzIHdobyBhbHJlYWR5IGJvdWdodCBpdCBrZWVwIGl0IG9uIHRoZSBzYW1lCnRlcm1zLCBhbmQgaXQgbm8gbG9uZ2VyIGNvdW50cyB0b3dhcmRzIHRoZSBzaG9wJ3MgbGltaXQuAAAAAApzdG9wX29mZmVyAAAAAAACAAAAAAAAAARzaG9wAAAAEwAAAAAAAAAIb2ZmZXJfaWQAAAAGAAAAAQAAA+kAAAACAAAH0AAAAAVFcnJvcgAAAA==", "AAAAAAAAAHZBbGwgdGhlIG1vbmV5IHRoaXMgY29udHJhY3Qgb3dlcyB0byBtZW1iZXJzLiBDb21wYXJlIGl0IHdpdGggdGhlCmNvbnRyYWN0J3MgdG9rZW4gYmFsYW5jZTogdGhlIGJhbGFuY2UgaXMgbmV2ZXIgbG93ZXIuAAAAAAAKdG90YWxfaGVsZAAAAAAAAAAAAAEAAAAL", "AAAAAAAAADdQYXNzZXMgYSBzaG9wIHNvbGQsIG9sZGVzdCBmaXJzdCwgYXQgbW9zdCA1MCBhdCBhIHRpbWUuAAAAAAtwYXNzZXNfc29sZAAAAAADAAAAAAAAAARzaG9wAAAAEwAAAAAAAAAFc3RhcnQAAAAAAAAEAAAAAAAAAAVsaW1pdAAAAAAAAAQAAAABAAAD6gAAAAY=", "AAAAAAAAADxgdG9rZW5gIGlzIHRoZSBvbmx5IGN1cnJlbmN5IHRoaXMgZGVwbG95bWVudCB3aWxsIGV2ZXIgaG9sZC4AAAANX19jb25zdHJ1Y3RvcgAAAAAAAAEAAAAAAAAABXRva2VuAAAAAAAAEwAAAAA=", "AAAAAAAAAKNCdXkgc29tZW9uZSdzIHJlbWFpbmluZyB2aXNpdHMgd2hpbGUgdGhlIHNob3AgaXMgb3Blbi4gVGhlIGJ1eWVyIHN0YXRlcwp0aGUgcHJpY2UgYW5kIHRoZSBudW1iZXIgb2YgdXNlZCB2aXNpdHMgdGhleSBzYXc7IGlmIGVpdGhlciBjaGFuZ2VkIHNpbmNlLCBub3RoaW5nIGhhcHBlbnMuAAAAAA9idXlfZnJvbV9tZW1iZXIAAAAABAAAAAAAAAAFYnV5ZXIAAAAAAAATAAAAAAAAAAdwYXNzX2lkAAAAAAYAAAAAAAAABXByaWNlAAAAAAAACwAAAAAAAAAEdXNlZAAAAAQAAAABAAAD6QAAAAIAAAfQAAAABUVycm9yAAAA", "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", "AAAABQAAAAAAAAAAAAAACFNob3BTaHV0AAAAAQAAAAlzaG9wX3NodXQAAAAAAAABAAAAAAAAAARzaG9wAAAAEwAAAAEAAAAC", "AAAABQAAAAAAAAAAAAAACUNoZWNrZWRJbgAAAAAAAAEAAAAKY2hlY2tlZF9pbgAAAAAABQAAAAAAAAAEc2hvcAAAABMAAAABAAAAAAAAAAZtZW1iZXIAAAAAABMAAAABAAAAAAAAAAdwYXNzX2lkAAAAAAYAAAAAAAAAAAAAAAh2aXNpdF9ubwAAAAQAAAAAAAAAAAAAAARwYWlkAAAACwAAAAAAAAAC", "AAAABQAAAAAAAAAAAAAACk9mZmVyQWRkZWQAAAAAAAEAAAALb2ZmZXJfYWRkZWQAAAAAAgAAAAAAAAAEc2hvcAAAABMAAAABAAAAAAAAAAhvZmZlcl9pZAAAAAYAAAAAAAAAAg==", "AAAABQAAAAAAAAAAAAAAClBhc3NCb3VnaHQAAAAAAAEAAAALcGFzc19ib3VnaHQAAAAABQAAAAAAAAAEc2hvcAAAABMAAAABAAAAAAAAAAZtZW1iZXIAAAAAABMAAAABAAAAAAAAAAdwYXNzX2lkAAAAAAYAAAAAAAAAAAAAAAVwcmljZQAAAAAAAAsAAAAAAAAAAAAAAARoZWxkAAAACwAAAAAAAAAC", "AAAABQAAAAAAAAAAAAAAClBhc3NSZXNvbGQAAAAAAAEAAAALcGFzc19yZXNvbGQAAAAABAAAAAAAAAAGc2VsbGVyAAAAAAATAAAAAQAAAAAAAAAFYnV5ZXIAAAAAAAATAAAAAQAAAAAAAAAHcGFzc19pZAAAAAAGAAAAAAAAAAAAAAAFcHJpY2UAAAAAAAALAAAAAAAAAAI=", "AAAABQAAAAAAAAAAAAAAClNob3BPcGVuZWQAAAAAAAEAAAALc2hvcF9vcGVuZWQAAAAAAgAAAAAAAAAEc2hvcAAAABMAAAABAAAAAAAAAARuYW1lAAAAEAAAAAAAAAAC", "AAAABQAAAAAAAAAAAAAADU1vbmV5UmV0dXJuZWQAAAAAAAABAAAADm1vbmV5X3JldHVybmVkAAAAAAADAAAAAAAAAAZtZW1iZXIAAAAAABMAAAABAAAAAAAAAAdwYXNzX2lkAAAAAAYAAAAAAAAAAAAAAAZhbW91bnQAAAAAAAsAAAAAAAAAAg==", "AAAABQAAAAAAAAAAAAAADkFza2luZ1ByaWNlU2V0AAAAAAABAAAAEGFza2luZ19wcmljZV9zZXQAAAADAAAAAAAAAAZtZW1iZXIAAAAAABMAAAABAAAAAAAAAAdwYXNzX2lkAAAAAAYAAAAAAAAAAAAAAAVwcmljZQAAAAAAA+gAAAALAAAAAAAAAAI=", "AAAABQAAAAAAAAAAAAAADk9mZmVyV2l0aGRyYXduAAAAAAABAAAAD29mZmVyX3dpdGhkcmF3bgAAAAACAAAAAAAAAARzaG9wAAAAEwAAAAEAAAAAAAAACG9mZmVyX2lkAAAABgAAAAAAAAAC"]),
      options
    );
  }

   static deploy<T = Client>(args: { token: string | Address }, options: MethodOptions & Omit<ContractClientOptions, 'contractId'> & { salt?: Uint8Array; address?: string; } & ({ wasmHash: Uint8Array | string; format?: "hex" | "base64"; externalRef?: never; } | { externalRef: ExternalExecutableRef; wasmHash?: never; format?: never; })): Promise<AssembledTransaction<T>> {
    return ContractClient.deploy(args, options);
  }
  public readonly fromJson = {
    buy : this.txFromJson<Result<bigint, Error>>,  pass : this.txFromJson<Result<Pass, Error>>,  quit : this.txFromJson<Result<bigint, Error>>,  shop : this.txFromJson<Result<Shop, Error>>,  offer : this.txFromJson<Result<Offer, Error>>,  token : this.txFromJson<string>,  unused : this.txFromJson<Result<bigint, Error>>,  check_in : this.txFromJson<Result<null, Error>>,  add_offer : this.txFromJson<Result<bigint, Error>>,  offers_of : this.txFromJson<Array<bigint>>,  open_shop : this.txFromJson<Result<null, Error>>,  passes_of : this.txFromJson<Array<bigint>>,  send_home : this.txFromJson<Result<bigint, Error>>,  close_shop : this.txFromJson<Result<null, Error>>,  still_open : this.txFromJson<Result<null, Error>>,  stop_offer : this.txFromJson<Result<null, Error>>,  total_held : this.txFromJson<bigint>,  passes_sold : this.txFromJson<Array<bigint>>,  buy_from_member : this.txFromJson<Result<null, Error>>,  set_asking_price : this.txFromJson<Result<null, Error>>
  };

  /** @deprecated Use fromJson instead. */
  public readonly fromJSON = this.fromJson;

  /**
   * Parse a raw contract event (topics + data) into a typed {@link ContractEvent}.
   */
  parseEvent(topics: xdr.ScVal[] | string[], data: xdr.ScVal | string): ContractEvent | undefined {
    return this.spec.parseEvent(topics, data) as ContractEvent | undefined;
  }
  /**
   * Build a topics filter row for the "ShopShut" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  shopShutEventFilter(topicValues?: { shop?: string | Address }): string[] {
    return this.spec.eventTopicFilter("ShopShut", topicValues);
  }
  /**
   * Build a topics filter row for the "CheckedIn" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  checkedInEventFilter(topicValues?: { shop?: string | Address; member?: string | Address }): string[] {
    return this.spec.eventTopicFilter("CheckedIn", topicValues);
  }
  /**
   * Build a topics filter row for the "OfferAdded" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  offerAddedEventFilter(topicValues?: { shop?: string | Address }): string[] {
    return this.spec.eventTopicFilter("OfferAdded", topicValues);
  }
  /**
   * Build a topics filter row for the "PassBought" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  passBoughtEventFilter(topicValues?: { shop?: string | Address; member?: string | Address }): string[] {
    return this.spec.eventTopicFilter("PassBought", topicValues);
  }
  /**
   * Build a topics filter row for the "PassResold" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  passResoldEventFilter(topicValues?: { seller?: string | Address; buyer?: string | Address }): string[] {
    return this.spec.eventTopicFilter("PassResold", topicValues);
  }
  /**
   * Build a topics filter row for the "ShopOpened" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  shopOpenedEventFilter(topicValues?: { shop?: string | Address }): string[] {
    return this.spec.eventTopicFilter("ShopOpened", topicValues);
  }
  /**
   * Build a topics filter row for the "MoneyReturned" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  moneyReturnedEventFilter(topicValues?: { member?: string | Address }): string[] {
    return this.spec.eventTopicFilter("MoneyReturned", topicValues);
  }
  /**
   * Build a topics filter row for the "AskingPriceSet" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  askingPriceSetEventFilter(topicValues?: { member?: string | Address }): string[] {
    return this.spec.eventTopicFilter("AskingPriceSet", topicValues);
  }
  /**
   * Build a topics filter row for the "OfferWithdrawn" event, for use in `Api.EventFilter.topics` when calling `server.getEvents`. Omitted fields match any value.
   */
  offerWithdrawnEventFilter(topicValues?: { shop?: string | Address }): string[] {
    return this.spec.eventTopicFilter("OfferWithdrawn", topicValues);
  }
}