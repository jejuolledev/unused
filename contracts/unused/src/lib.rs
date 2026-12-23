//! Unused: prepaid passes where the part you have not used stays yours.
//!
//! A shop sells a pass for N visits. The money sits in this contract. Each time
//! the member checks in, the price of one visit goes to the shop. Whatever is
//! still here can only ever go back to the member. There is no admin and no upgrade function.
#![no_std]

mod errors;
mod events;
mod storage;
#[cfg(test)]
mod test;
mod types;

pub use errors::Error;
pub use types::{Offer, Pass, PassState, Shop, Terms};

use events::*;
use soroban_sdk::{contract, contractimpl, token::TokenClient, Address, Env, String, Vec};
use storage as store;

const MAX_NAME_BYTES: u32 = 64;
const MAX_VISITS: u32 = 500;
/// A shop may take at most this share of a pass on the day it is sold.
const MAX_PAID_AT_SALE_PERCENT: u32 = 30;
const MIN_QUIET_SECS: u64 = 60;
const MAX_QUIET_SECS: u64 = 60 * 24 * 60 * 60;
const MAX_VALID_SECS: u64 = 366 * 24 * 60 * 60;

#[contract]
pub struct Unused;

#[contractimpl]
impl Unused {
    /// `token` is the only currency this deployment will ever hold.
    pub fn __constructor(e: Env, token: Address) {
        store::set_token(&e, &token);
    }

    // ---- shop -------------------------------------------------------------

    pub fn open_shop(e: Env, shop: Address, name: String) -> Result<(), Error> {
        shop.require_auth();
        check_name(&name)?;
        if store::shop(&e, &shop).is_ok() {
            return Err(Error::ShopExists);
        }
        let now = e.ledger().timestamp();
        store::set_shop(
            &e,
            &shop,
            &Shop {
                name: name.clone(),
                last_seen: now,
                closed: false,
                passes_sold: 0,
            },
        );
        ShopOpened { shop, name }.publish(&e);
        Ok(())
    }

    /// Put a pass on sale. Terms never change after this; make a new offer instead.
    pub fn add_offer(e: Env, shop: Address, terms: Terms) -> Result<u64, Error> {
        shop.require_auth();
        if store::shop(&e, &shop)?.closed {
            return Err(Error::ShopClosed);
        }
        check_terms(&terms)?;
        let id = store::next_offer_id(&e);
        store::set_offer(
            &e,
            id,
            &Offer {
                shop: shop.clone(),
                terms,
                on_sale: true,
            },
        );
        store::add_shop_offer(&e, &shop, id)?;
        OfferAdded { shop, offer_id: id }.publish(&e);
        Ok(id)
    }

    /// Stop selling a pass. Members who already bought it keep it on the same
    /// terms, and it no longer counts towards the shop's limit.
    pub fn stop_offer(e: Env, shop: Address, offer_id: u64) -> Result<(), Error> {
        shop.require_auth();
        let mut offer = store::offer(&e, offer_id)?;
        if offer.shop != shop {
            return Err(Error::NoSuchOffer);
        }
        if !offer.on_sale {
            return Err(Error::OfferStopped);
        }
        offer.on_sale = false;
        store::set_offer(&e, offer_id, &offer);
        store::remove_shop_offer(&e, &shop, offer_id);
        OfferWithdrawn { shop, offer_id }.publish(&e);
        Ok(())
    }

    /// The shop says it is still in business. A member check-in counts as well,
    /// so a busy shop never needs to call this.
    pub fn still_open(e: Env, shop: Address) -> Result<(), Error> {
        shop.require_auth();
        let mut s = store::shop(&e, &shop)?;
        if s.closed {
            return Err(Error::ShopClosed);
        }
        s.last_seen = e.ledger().timestamp();
        store::set_shop(&e, &shop, &s);
        Ok(())
    }

    /// Close for good. All the money still held for its members becomes
    /// returnable at once.
    pub fn close_shop(e: Env, shop: Address) -> Result<(), Error> {
        shop.require_auth();
        let mut s = store::shop(&e, &shop)?;
        if s.closed {
            return Err(Error::ShopClosed);
        }
        s.closed = true;
        store::set_shop(&e, &shop, &s);
        ShopShut { shop }.publish(&e);
        Ok(())
    }

    // ---- member -----------------------------------------------------------

    /// Pay for a pass. The visits marked `paid_at_sale` go to the shop now, the
    /// rest stays here. `holding` is how many passes the member saw they had, so
    /// a double tap, a reload or a second tab cannot pay twice.
    pub fn buy(e: Env, member: Address, offer_id: u64, holding: u32) -> Result<u64, Error> {
        member.require_auth();
        let offer = store::offer(&e, offer_id)?;
        if !offer.on_sale {
            return Err(Error::OfferStopped);
        }
        let mut shop = store::shop(&e, &offer.shop)?;
        if shop.closed {
            return Err(Error::ShopClosed);
        }
        if is_quiet(&e, shop.last_seen, &offer.terms) {
            return Err(Error::ShopQuiet);
        }
        if holding != store::owner_passes(&e, &member).len() {
            return Err(Error::PassesChanged);
        }
        let now = e.ledger().timestamp();
        let id = store::next_pass_id(&e);
        let pass = Pass {
            owner: member.clone(),
            offer_id,
            used: 0,
            expires_at: now + offer.terms.valid_secs,
            owned_since: now,
            state: PassState::Active,
            asking_price: None,
        };
        let held = pass.held(&offer.terms);
        store::add_owner_pass(&e, &member, id)?;
        store::set_pass(&e, id, &pass);
        store::keep_offer(&e, offer_id);
        store::add_shop_pass(&e, &offer.shop, shop.passes_sold, id);
        shop.passes_sold += 1;
        store::set_shop(&e, &offer.shop, &shop);
        store::change_held(&e, held);

        let price = offer.terms.price();
        let token = TokenClient::new(&e, &store::token(&e));
        let here = e.current_contract_address();
        token.transfer(&member, &here, &price);
        if price > held {
            token.transfer(&here, &offer.shop, &(price - held));
        }
        PassBought {
            member,
            shop: offer.shop,
            pass_id: id,
            price,
            held,
        }
        .publish(&e);
        Ok(id)
    }

    /// Use one visit. Only the member can do this, so a shop cannot invent
    /// visits. `visit_no` must be the next visit, so a double tap or a retried
    /// transaction cannot use two.
    pub fn check_in(e: Env, pass_id: u64, visit_no: u32) -> Result<(), Error> {
        let mut pass = store::active_pass(&e, pass_id)?;
        pass.owner.require_auth();
        let offer = store::offer(&e, pass.offer_id)?;
        let mut shop = store::shop(&e, &offer.shop)?;
        if shop.closed {
            return Err(Error::ShopClosed);
        }
        if e.ledger().timestamp() >= pass.expires_at {
            return Err(Error::PassExpired);
        }
        if visit_no != pass.used + 1 {
            return Err(Error::WrongVisitNumber);
        }
        let before = pass.held(&offer.terms);
        pass.used = visit_no;
        let paid = before - pass.held(&offer.terms);
        if pass.used == offer.terms.visits {
            pass.state = PassState::UsedUp;
            pass.asking_price = None;
            store::remove_owner_pass(&e, &pass.owner, pass_id);
        }
        store::set_pass(&e, pass_id, &pass);
        shop.last_seen = e.ledger().timestamp();
        store::set_shop(&e, &offer.shop, &shop);
        pay_out(&e, &offer.shop, paid);
        CheckedIn {
            shop: offer.shop,
            member: pass.owner,
            pass_id,
            visit_no,
            paid,
        }
        .publish(&e);
        Ok(())
    }

    /// Quit. The member can do this on any day, for any reason.
    pub fn quit(e: Env, pass_id: u64) -> Result<i128, Error> {
        let pass = store::active_pass(&e, pass_id)?;
        pass.owner.require_auth();
        give_back(&e, pass_id, pass)
    }

    /// Return the held money when the shop has closed, has gone quiet, or the
    /// pass has run out. The quiet time starts no earlier than the day the owner
    /// got the pass, so nobody can end a pass that was only just sold. Anyone may call this. The money goes to the member
    /// whoever calls it, so a member who lost track still gets paid.
    pub fn send_home(e: Env, pass_id: u64) -> Result<i128, Error> {
        let pass = store::active_pass(&e, pass_id)?;
        let offer = store::offer(&e, pass.offer_id)?;
        let shop = store::shop(&e, &offer.shop)?;
        let expired = e.ledger().timestamp() >= pass.expires_at;
        let last_sign = shop.last_seen.max(pass.owned_since);
        if !(shop.closed || expired || is_quiet(&e, last_sign, &offer.terms)) {
            return Err(Error::ShopStillOpen);
        }
        give_back(&e, pass_id, pass)
    }

    // ---- resale -----------------------------------------------------------

    /// Offer the rest of a pass for sale. `None` takes it off the market.
    pub fn set_asking_price(e: Env, pass_id: u64, price: Option<i128>) -> Result<(), Error> {
        let mut pass = store::active_pass(&e, pass_id)?;
        pass.owner.require_auth();
        if price.is_some_and(|p| p <= 0) {
            return Err(Error::BadPrice);
        }
        pass.asking_price = price;
        store::set_pass(&e, pass_id, &pass);
        AskingPriceSet {
            member: pass.owner,
            pass_id,
            price,
        }
        .publish(&e);
        Ok(())
    }

    /// Buy someone's remaining visits while the shop is open. The buyer states
    /// the price and the number of used visits they saw; if either changed since, nothing happens.
    pub fn buy_from_member(
        e: Env,
        buyer: Address,
        pass_id: u64,
        price: i128,
        used: u32,
    ) -> Result<(), Error> {
        buyer.require_auth();
        let mut pass = store::active_pass(&e, pass_id)?;
        if pass.asking_price.is_none() {
            return Err(Error::NotForSale);
        }
        if pass.asking_price != Some(price) || pass.used != used {
            return Err(Error::PassChanged);
        }
        if buyer == pass.owner {
            return Err(Error::AlreadyYours);
        }
        // A pass for a shop that is gone is only a refund claim. Do not let
        // anyone sell it as visits.
        let offer = store::offer(&e, pass.offer_id)?;
        let shop = store::shop(&e, &offer.shop)?;
        if shop.closed {
            return Err(Error::ShopClosed);
        }
        if is_quiet(&e, shop.last_seen, &offer.terms) {
            return Err(Error::ShopQuiet);
        }
        if e.ledger().timestamp() >= pass.expires_at {
            return Err(Error::PassExpired);
        }
        let seller = pass.owner.clone();
        store::remove_owner_pass(&e, &seller, pass_id);
        store::add_owner_pass(&e, &buyer, pass_id)?;
        pass.owner = buyer.clone();
        pass.owned_since = e.ledger().timestamp();
        pass.asking_price = None;
        store::set_pass(&e, pass_id, &pass);
        TokenClient::new(&e, &store::token(&e)).transfer(&buyer, &seller, &price);
        PassResold {
            seller,
            buyer,
            pass_id,
            price,
        }
        .publish(&e);
        Ok(())
    }

    // ---- views ------------------------------------------------------------

    pub fn token(e: Env) -> Address {
        store::token(&e)
    }

    /// All the money this contract owes to members. Compare it with the
    /// contract's token balance: the balance is never lower.
    pub fn total_held(e: Env) -> i128 {
        store::held(&e)
    }

    pub fn shop(e: Env, shop: Address) -> Result<Shop, Error> {
        store::shop(&e, &shop)
    }

    pub fn offer(e: Env, offer_id: u64) -> Result<Offer, Error> {
        store::offer(&e, offer_id)
    }

    pub fn pass(e: Env, pass_id: u64) -> Result<Pass, Error> {
        store::pass(&e, pass_id)
    }

    /// What the member gets back if they quit right now.
    pub fn unused(e: Env, pass_id: u64) -> Result<i128, Error> {
        let pass = store::pass(&e, pass_id)?;
        if pass.state != PassState::Active {
            return Ok(0);
        }
        Ok(pass.held(&store::offer(&e, pass.offer_id)?.terms))
    }

    pub fn offers_of(e: Env, shop: Address) -> Vec<u64> {
        store::shop_offers(&e, &shop)
    }

    /// Passes the member can still use. Finished passes drop off this list.
    pub fn passes_of(e: Env, member: Address) -> Vec<u64> {
        store::owner_passes(&e, &member)
    }

    /// Passes a shop sold, oldest first, at most 50 at a time.
    pub fn passes_sold(e: Env, shop: Address, start: u32, limit: u32) -> Vec<u64> {
        store::shop_passes(&e, &shop, start, limit.min(50))
    }
}

fn check_name(name: &String) -> Result<(), Error> {
    if name.is_empty() || name.len() > MAX_NAME_BYTES {
        return Err(Error::BadName);
    }
    Ok(())
}

fn check_terms(t: &Terms) -> Result<(), Error> {
    check_name(&t.title)?;
    // The per-visit ceiling keeps every later multiplication far from overflow.
    let price_ok = t.per_visit > 0 && t.per_visit <= i128::from(u64::MAX);
    let visits_ok = (1..=MAX_VISITS).contains(&t.visits);
    let sale_ok =
        t.paid_at_sale.saturating_mul(100) <= t.visits.saturating_mul(MAX_PAID_AT_SALE_PERCENT);
    let quiet_ok = (MIN_QUIET_SECS..=MAX_QUIET_SECS).contains(&t.quiet_secs);
    let valid_ok = t.valid_secs > t.quiet_secs && t.valid_secs <= MAX_VALID_SECS;
    if price_ok && visits_ok && sale_ok && quiet_ok && valid_ok {
        Ok(())
    } else {
        Err(Error::BadTerms)
    }
}

fn is_quiet(e: &Env, last_sign: u64, terms: &Terms) -> bool {
    e.ledger().timestamp() >= last_sign + terms.quiet_secs
}

fn give_back(e: &Env, pass_id: u64, mut pass: Pass) -> Result<i128, Error> {
    let amount = pass.held(&store::offer(e, pass.offer_id)?.terms);
    pass.state = PassState::Returned;
    pass.asking_price = None;
    store::set_pass(e, pass_id, &pass);
    store::remove_owner_pass(e, &pass.owner, pass_id);
    pay_out(e, &pass.owner, amount);
    MoneyReturned {
        member: pass.owner,
        pass_id,
        amount,
    }
    .publish(e);
    Ok(amount)
}

/// Every payment after the day of the sale: update the books first, then
/// transfer. The shop's share on that day is paid in `buy`.
fn pay_out(e: &Env, to: &Address, amount: i128) {
    if amount > 0 {
        store::change_held(e, -amount);
        TokenClient::new(e, &store::token(e)).transfer(&e.current_contract_address(), to, &amount);
    }
}
