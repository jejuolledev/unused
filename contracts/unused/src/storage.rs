use crate::{Error, Offer, Pass, PassState, Shop};
use soroban_sdk::{contracttype, Address, Env, IntoVal, Val, Vec};

const MAX_OFFERS_PER_SHOP: u32 = 20;
const MAX_ACTIVE_PASSES: u32 = 32;

#[contracttype]
enum Key {
    // instance
    Token,
    Held,
    Offers,
    Passes,
    // persistent
    Shop(Address),
    Offer(u64),
    Pass(u64),
    ShopOffers(Address),
    ShopPass(Address, u32),
    OwnerPasses(Address),
}

/// Write an entry and keep it alive as long as the network allows. An entry that
/// outlives that is archived, not deleted, and comes back when next touched.
fn put<V: IntoVal<Env, Val>>(e: &Env, key: &Key, value: &V) {
    let ttl = e.storage().max_ttl();
    e.storage().persistent().set(key, value);
    e.storage().persistent().extend_ttl(key, ttl, ttl);
    e.storage().instance().extend_ttl(ttl / 2, ttl);
}

pub fn set_token(e: &Env, token: &Address) {
    e.storage().instance().set(&Key::Token, token);
}

pub fn token(e: &Env) -> Address {
    e.storage().instance().get(&Key::Token).unwrap()
}

pub fn held(e: &Env) -> i128 {
    e.storage().instance().get(&Key::Held).unwrap_or(0)
}

pub fn change_held(e: &Env, by: i128) {
    e.storage().instance().set(&Key::Held, &(held(e) + by));
}

fn next_id(e: &Env, counter: Key) -> u64 {
    let id: u64 = e.storage().instance().get(&counter).unwrap_or(0) + 1;
    e.storage().instance().set(&counter, &id);
    id
}

pub fn next_offer_id(e: &Env) -> u64 {
    next_id(e, Key::Offers)
}

pub fn next_pass_id(e: &Env) -> u64 {
    next_id(e, Key::Passes)
}

pub fn shop(e: &Env, shop: &Address) -> Result<Shop, Error> {
    e.storage()
        .persistent()
        .get(&Key::Shop(shop.clone()))
        .ok_or(Error::NoSuchShop)
}

pub fn set_shop(e: &Env, shop: &Address, value: &Shop) {
    put(e, &Key::Shop(shop.clone()), value);
}

pub fn offer(e: &Env, id: u64) -> Result<Offer, Error> {
    e.storage()
        .persistent()
        .get(&Key::Offer(id))
        .ok_or(Error::NoSuchOffer)
}

pub fn set_offer(e: &Env, id: u64, value: &Offer) {
    put(e, &Key::Offer(id), value);
}

/// A pass can run for a year, so each sale renews the life of its terms.
pub fn keep_offer(e: &Env, id: u64) {
    let ttl = e.storage().max_ttl();
    e.storage()
        .persistent()
        .extend_ttl(&Key::Offer(id), ttl / 2, ttl);
}

pub fn pass(e: &Env, id: u64) -> Result<Pass, Error> {
    e.storage()
        .persistent()
        .get(&Key::Pass(id))
        .ok_or(Error::NoSuchPass)
}

pub fn active_pass(e: &Env, id: u64) -> Result<Pass, Error> {
    let p = pass(e, id)?;
    if p.state != PassState::Active {
        return Err(Error::PassFinished);
    }
    Ok(p)
}

pub fn set_pass(e: &Env, id: u64, value: &Pass) {
    put(e, &Key::Pass(id), value);
}

fn ids(e: &Env, key: &Key) -> Vec<u64> {
    e.storage().persistent().get(key).unwrap_or(Vec::new(e))
}

pub fn shop_offers(e: &Env, shop: &Address) -> Vec<u64> {
    ids(e, &Key::ShopOffers(shop.clone()))
}

pub fn add_shop_offer(e: &Env, shop: &Address, id: u64) -> Result<(), Error> {
    let mut list = shop_offers(e, shop);
    if list.len() >= MAX_OFFERS_PER_SHOP {
        return Err(Error::TooManyOffers);
    }
    list.push_back(id);
    put(e, &Key::ShopOffers(shop.clone()), &list);
    Ok(())
}

pub fn remove_shop_offer(e: &Env, shop: &Address, id: u64) {
    let mut list = shop_offers(e, shop);
    if let Some(i) = list.first_index_of(id) {
        list.remove(i);
        put(e, &Key::ShopOffers(shop.clone()), &list);
    }
}

pub fn add_shop_pass(e: &Env, shop: &Address, index: u32, id: u64) {
    put(e, &Key::ShopPass(shop.clone(), index), &id);
}

pub fn shop_passes(e: &Env, shop: &Address, start: u32, limit: u32) -> Vec<u64> {
    let mut out = Vec::new(e);
    for i in start..start.saturating_add(limit) {
        match e
            .storage()
            .persistent()
            .get(&Key::ShopPass(shop.clone(), i))
        {
            Some(id) => out.push_back(id),
            None => break,
        }
    }
    out
}

pub fn owner_passes(e: &Env, owner: &Address) -> Vec<u64> {
    ids(e, &Key::OwnerPasses(owner.clone()))
}

pub fn add_owner_pass(e: &Env, owner: &Address, id: u64) -> Result<(), Error> {
    let mut list = owner_passes(e, owner);
    if list.len() >= MAX_ACTIVE_PASSES {
        return Err(Error::TooManyPasses);
    }
    list.push_back(id);
    put(e, &Key::OwnerPasses(owner.clone()), &list);
    Ok(())
}

pub fn remove_owner_pass(e: &Env, owner: &Address, id: u64) {
    let mut list = owner_passes(e, owner);
    if let Some(i) = list.first_index_of(id) {
        list.remove(i);
        put(e, &Key::OwnerPasses(owner.clone()), &list);
    }
}
