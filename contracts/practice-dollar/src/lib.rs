//! Practice dollars: a testnet-only token so anyone can try Unused without a
//! faucet captcha. Each address can take 500 a day. It has no value.
#![no_std]
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, Address, Env,
    MuxedAddress, String,
};
use stellar_tokens::fungible::{Base, FungibleToken};

const DECIMALS: u32 = 7;
const DAILY_AMOUNT: i128 = 500 * 10_i128.pow(DECIMALS);
const DAY: u64 = 24 * 60 * 60;

#[contracttype]
enum Key {
    LastTaken(Address),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    AlreadyTakenToday = 1,
}

#[contract]
pub struct PracticeDollar;

#[contractimpl]
impl PracticeDollar {
    pub fn __constructor(e: &Env) {
        Base::set_metadata(
            e,
            DECIMALS,
            String::from_str(e, "Practice Dollar (testnet)"),
            String::from_str(e, "PUSD"),
        );
    }

    /// Give `to` 500 practice dollars, once per day.
    pub fn take(e: &Env, to: Address) {
        let key = Key::LastTaken(to.clone());
        let now = e.ledger().timestamp();
        if let Some(last) = e.storage().temporary().get::<_, u64>(&key) {
            if now < last + DAY {
                panic_with_error!(e, Error::AlreadyTakenToday);
            }
        }
        e.storage().temporary().set(&key, &now);
        // One day at a one-second ledger, the fastest the network could close.
        e.storage()
            .temporary()
            .extend_ttl(&key, DAY as u32, DAY as u32);
        Base::mint(e, &to, DAILY_AMOUNT);
    }
}

#[contractimpl(contracttrait)]
impl FungibleToken for PracticeDollar {
    type ContractType = Base;
}

#[cfg(test)]
mod test {
    extern crate std;
    use super::*;
    use soroban_sdk::testutils::{Address as _, Ledger};

    #[test]
    fn gives_500_once_a_day() {
        let e = Env::default();
        e.ledger().set_timestamp(1_000_000);
        let id = e.register(PracticeDollar, ());
        let token = PracticeDollarClient::new(&e, &id);
        let a = Address::generate(&e);
        token.take(&a);
        assert_eq!(token.balance(&a), DAILY_AMOUNT);
        assert_eq!(token.try_take(&a), Err(Ok(Error::AlreadyTakenToday.into())));
        e.ledger().set_timestamp(1_000_000 + DAY);
        token.take(&a);
        assert_eq!(token.balance(&a), 2 * DAILY_AMOUNT);
    }
}
