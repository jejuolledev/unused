extern crate std;

use crate::{Error, PassState, Terms, Unused, UnusedClient};
use proptest::prelude::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    Address, Env, IntoVal, String,
};

const DAY: u64 = 24 * 60 * 60;
const T0: u64 = 1_800_000_000;
const PER_VISIT: i128 = 10_0000000;

struct World {
    e: Env,
    app: UnusedClient<'static>,
    token: TokenClient<'static>,
    shop: Address,
    ann: Address,
    bea: Address,
}

fn terms(e: &Env) -> Terms {
    Terms {
        title: String::from_str(e, "20 classes"),
        visits: 20,
        per_visit: PER_VISIT,
        paid_at_sale: 4,
        valid_secs: 180 * DAY,
        quiet_secs: 14 * DAY,
    }
}

fn world() -> World {
    let e = Env::default();
    e.mock_all_auths();
    e.ledger().set_timestamp(T0);
    let sac = e.register_stellar_asset_contract_v2(Address::generate(&e));
    let id = e.register(Unused, (sac.address(),));
    let app = UnusedClient::new(&e, &id);
    let token = TokenClient::new(&e, &sac.address());
    let mint = StellarAssetClient::new(&e, &sac.address());
    let (shop, ann, bea) = (
        Address::generate(&e),
        Address::generate(&e),
        Address::generate(&e),
    );
    mint.mint(&ann, &(1000 * 10_000_000));
    mint.mint(&bea, &(1000 * 10_000_000));
    app.open_shop(&shop, &String::from_str(&e, "Riverside Pilates"));
    World {
        e,
        app,
        token,
        shop,
        ann,
        bea,
    }
}

impl World {
    fn holding(&self, who: &Address) -> u32 {
        self.app.passes_of(who).len()
    }
    fn buy(&self, who: &Address, offer: u64) -> u64 {
        self.app.buy(who, &offer, &self.holding(who))
    }
    fn sell(&self) -> u64 {
        let offer = self.app.add_offer(&self.shop, &terms(&self.e));
        self.buy(&self.ann, offer)
    }
    fn later(&self, secs: u64) {
        self.e
            .ledger()
            .set_timestamp(self.e.ledger().timestamp() + secs);
    }
    /// The contract always has at least what it owes.
    fn solvent(&self) {
        assert_eq!(self.token.balance(&self.app.address), self.app.total_held());
    }
}

// ---- the normal life of a pass ----------------------------------------------

#[test]
fn sale_pays_the_shop_only_the_agreed_first_visits() {
    let w = world();
    let id = w.sell();
    assert_eq!(w.token.balance(&w.shop), 4 * PER_VISIT);
    assert_eq!(w.app.unused(&id), 16 * PER_VISIT);
    assert_eq!(w.token.balance(&w.ann), 1000 * 10_000_000 - 20 * PER_VISIT);
    w.solvent();
}

#[test]
fn first_visits_are_not_charged_twice() {
    let w = world();
    let id = w.sell();
    for n in 1..=4 {
        w.app.check_in(&id, &n);
    }
    assert_eq!(w.token.balance(&w.shop), 4 * PER_VISIT);
    w.app.check_in(&id, &5);
    assert_eq!(w.token.balance(&w.shop), 5 * PER_VISIT);
    w.solvent();
}

#[test]
fn a_fully_used_pass_pays_the_shop_in_full() {
    let w = world();
    let id = w.sell();
    for n in 1..=20 {
        w.app.check_in(&id, &n);
    }
    assert_eq!(w.token.balance(&w.shop), 20 * PER_VISIT);
    assert_eq!(w.app.total_held(), 0);
    assert_eq!(w.app.pass(&id).state, PassState::UsedUp);
    assert_eq!(w.app.passes_of(&w.ann).len(), 0);
    assert_eq!(w.app.try_check_in(&id, &21), Err(Ok(Error::PassFinished)));
    assert_eq!(w.app.try_quit(&id), Err(Ok(Error::PassFinished)));
}

#[test]
fn quitting_returns_everything_the_shop_has_not_been_paid() {
    let w = world();
    let id = w.sell();
    for n in 1..=7 {
        w.app.check_in(&id, &n);
    }
    let before = w.token.balance(&w.ann);
    assert_eq!(w.app.quit(&id), 13 * PER_VISIT);
    assert_eq!(w.token.balance(&w.ann), before + 13 * PER_VISIT);
    assert_eq!(w.app.try_quit(&id), Err(Ok(Error::PassFinished)));
    w.solvent();
}

// ---- the shop disappears ----------------------------------------------------

#[test]
fn a_quiet_shop_lets_anyone_send_the_money_home() {
    let w = world();
    let id = w.sell();
    w.app.check_in(&id, &1);
    w.later(14 * DAY - 1);
    assert_eq!(w.app.try_send_home(&id), Err(Ok(Error::ShopStillOpen)));
    w.later(1);
    let before = w.token.balance(&w.ann);
    w.e.set_auths(&[]); // nobody signs anything
    assert_eq!(w.app.send_home(&id), 16 * PER_VISIT);
    assert_eq!(w.token.balance(&w.ann), before + 16 * PER_VISIT);
}

#[test]
fn a_check_in_or_still_open_resets_the_quiet_clock() {
    let w = world();
    let id = w.sell();
    w.later(13 * DAY);
    w.app.check_in(&id, &1);
    w.later(13 * DAY);
    assert_eq!(w.app.try_send_home(&id), Err(Ok(Error::ShopStillOpen)));
    w.app.still_open(&w.shop);
    w.later(13 * DAY);
    assert_eq!(w.app.try_send_home(&id), Err(Ok(Error::ShopStillOpen)));
}

#[test]
fn a_quiet_shop_cannot_sell_until_it_says_it_is_open() {
    let w = world();
    let offer = w.app.add_offer(&w.shop, &terms(&w.e));
    w.later(14 * DAY);
    assert_eq!(
        w.app.try_buy(&w.ann, &offer, &w.holding(&w.ann)),
        Err(Ok(Error::ShopQuiet))
    );
    w.app.still_open(&w.shop);
    w.buy(&w.ann, offer);
}

#[test]
fn closing_makes_everything_returnable_at_once() {
    let w = world();
    let id = w.sell();
    w.app.close_shop(&w.shop);
    assert_eq!(w.app.try_check_in(&id, &1), Err(Ok(Error::ShopClosed)));
    assert_eq!(w.app.try_still_open(&w.shop), Err(Ok(Error::ShopClosed)));
    assert_eq!(
        w.app.try_add_offer(&w.shop, &terms(&w.e)),
        Err(Ok(Error::ShopClosed))
    );
    assert_eq!(
        w.app
            .try_buy(&w.bea, &w.app.pass(&id).offer_id, &w.holding(&w.bea)),
        Err(Ok(Error::ShopClosed))
    );
    assert_eq!(w.app.send_home(&id), 16 * PER_VISIT);
    w.solvent();
}

#[test]
fn an_expired_pass_goes_back_to_the_member_not_the_shop() {
    let w = world();
    let id = w.sell();
    w.later(180 * DAY);
    w.app.still_open(&w.shop);
    assert_eq!(w.app.try_check_in(&id, &1), Err(Ok(Error::PassExpired)));
    let shop_before = w.token.balance(&w.shop);
    assert_eq!(w.app.send_home(&id), 16 * PER_VISIT);
    assert_eq!(w.token.balance(&w.shop), shop_before);
}

#[test]
fn nobody_can_end_a_pass_that_was_only_just_sold() {
    let w = world();
    let offer = w.app.add_offer(&w.shop, &terms(&w.e));
    w.later(14 * DAY - 1); // the shop has been silent for almost the whole limit
    let id = w.buy(&w.ann, offer);
    w.later(1);
    assert_eq!(w.app.try_send_home(&id), Err(Ok(Error::ShopStillOpen)));
    w.later(14 * DAY - 2);
    assert_eq!(w.app.try_send_home(&id), Err(Ok(Error::ShopStillOpen)));
    w.later(1);
    assert_eq!(w.app.send_home(&id), 16 * PER_VISIT);
}

#[test]
fn a_member_can_still_check_in_after_the_limit_and_that_restarts_the_clock() {
    let w = world();
    let id = w.sell();
    w.later(20 * DAY);
    w.app.check_in(&id, &1);
    assert_eq!(w.app.try_send_home(&id), Err(Ok(Error::ShopStillOpen)));
}

#[test]
fn a_shop_can_withdraw_a_pass_without_touching_the_ones_it_sold() {
    let w = world();
    let offer = w.app.add_offer(&w.shop, &terms(&w.e));
    let id = w.buy(&w.ann, offer);
    // Nobody but the shop that listed it.
    w.app.open_shop(&w.bea, &String::from_str(&w.e, "Other"));
    assert_eq!(
        w.app.try_stop_offer(&w.bea, &offer),
        Err(Ok(Error::NoSuchOffer))
    );
    w.app.stop_offer(&w.shop, &offer);
    assert_eq!(w.app.offers_of(&w.shop).len(), 0);
    assert_eq!(
        w.app.try_buy(&w.bea, &offer, &w.holding(&w.bea)),
        Err(Ok(Error::OfferStopped))
    );
    assert_eq!(
        w.app.try_stop_offer(&w.shop, &offer),
        Err(Ok(Error::OfferStopped))
    );
    // Ann's pass still works, can be resold and still pays back.
    w.app.check_in(&id, &1);
    w.app.set_asking_price(&id, &Some(170 * 10_000_000));
    w.app.buy_from_member(&w.bea, &id, &(170 * 10_000_000), &1);
    assert_eq!(w.app.quit(&id), 16 * PER_VISIT);
    w.solvent();
}

#[test]
fn a_closed_shop_cannot_open_again() {
    let w = world();
    w.app.close_shop(&w.shop);
    assert_eq!(
        w.app
            .try_open_shop(&w.shop, &String::from_str(&w.e, "back")),
        Err(Ok(Error::ShopExists))
    );
    assert_eq!(w.app.try_close_shop(&w.shop), Err(Ok(Error::ShopClosed)));
}

// ---- who may do what --------------------------------------------------------

#[test]
fn a_shop_cannot_check_a_member_in() {
    let w = world();
    let id = w.sell();
    w.e.mock_auths(&[MockAuth {
        address: &w.shop,
        invoke: &MockAuthInvoke {
            contract: &w.app.address,
            fn_name: "check_in",
            args: (id, 1u32).into_val(&w.e),
            sub_invokes: &[],
        },
    }]);
    assert!(w.app.try_check_in(&id, &1).is_err());
    assert_eq!(w.app.pass(&id).used, 0);
}

#[test]
fn every_signed_action_fails_without_the_signature() {
    let w = world();
    let id = w.sell();
    let offer = w.app.pass(&id).offer_id;
    w.app.set_asking_price(&id, &Some(PER_VISIT));
    let name = String::from_str(&w.e, "x");
    let t = terms(&w.e);
    w.e.set_auths(&[]);
    assert!(w.app.try_open_shop(&w.bea, &name).is_err());
    assert!(w.app.try_add_offer(&w.shop, &t).is_err());
    assert!(w.app.try_stop_offer(&w.shop, &offer).is_err());
    assert!(w.app.try_still_open(&w.shop).is_err());
    assert!(w.app.try_close_shop(&w.shop).is_err());
    assert!(w.app.try_buy(&w.bea, &offer, &w.holding(&w.bea)).is_err());
    assert!(w.app.try_check_in(&id, &1).is_err());
    assert!(w.app.try_quit(&id).is_err());
    assert!(w.app.try_set_asking_price(&id, &None).is_err());
    assert!(w
        .app
        .try_buy_from_member(&w.bea, &id, &PER_VISIT, &0)
        .is_err());
    w.solvent();
}

#[test]
fn a_double_tap_uses_one_visit() {
    let w = world();
    let id = w.sell();
    w.app.check_in(&id, &1);
    assert_eq!(
        w.app.try_check_in(&id, &1),
        Err(Ok(Error::WrongVisitNumber))
    );
    assert_eq!(
        w.app.try_check_in(&id, &3),
        Err(Ok(Error::WrongVisitNumber))
    );
    assert_eq!(w.app.pass(&id).used, 1);
}

// ---- resale -----------------------------------------------------------------

#[test]
fn a_member_can_sell_what_is_left() {
    let w = world();
    let id = w.sell();
    for n in 1..=8 {
        w.app.check_in(&id, &n);
    }
    let price = 100_0000000;
    w.app.set_asking_price(&id, &Some(price));
    let ann = w.token.balance(&w.ann);
    w.app.buy_from_member(&w.bea, &id, &price, &8);
    assert_eq!(w.token.balance(&w.ann), ann + price);
    assert_eq!(w.app.passes_of(&w.ann).len(), 0);
    assert_eq!(w.app.passes_of(&w.bea).get(0), Some(id));
    assert_eq!(w.app.pass(&id).asking_price, None);
    assert_eq!(w.app.quit(&id), 12 * PER_VISIT);
    assert_eq!(
        w.token.balance(&w.bea),
        1000 * 10_000_000 - price + 12 * PER_VISIT
    );
}

#[test]
fn after_a_resale_the_money_goes_to_the_new_owner_and_the_clock_restarts() {
    let w = world();
    let id = w.sell();
    w.later(13 * DAY);
    w.app.set_asking_price(&id, &Some(170_0000000));
    w.app.buy_from_member(&w.bea, &id, &170_0000000, &0);
    w.later(13 * DAY);
    assert_eq!(w.app.try_send_home(&id), Err(Ok(Error::ShopStillOpen)));
    w.later(DAY);
    let (ann, bea) = (w.token.balance(&w.ann), w.token.balance(&w.bea));
    assert_eq!(w.app.send_home(&id), 16 * PER_VISIT);
    assert_eq!(w.token.balance(&w.ann), ann);
    assert_eq!(w.token.balance(&w.bea), bea + 16 * PER_VISIT);
}

#[test]
fn an_expired_pass_or_a_full_wallet_stops_a_resale() {
    let w = world();
    let id = w.sell();
    w.app.set_asking_price(&id, &Some(1));
    let small = w.app.add_offer(
        &w.shop,
        &Terms {
            visits: 1,
            paid_at_sale: 0,
            per_visit: 1,
            ..terms(&w.e)
        },
    );
    for _ in 0..32 {
        w.buy(&w.bea, small);
    }
    assert_eq!(
        w.app.try_buy_from_member(&w.bea, &id, &1, &0),
        Err(Ok(Error::TooManyPasses))
    );
    assert_eq!(w.app.passes_of(&w.ann).get(0), Some(id));
    w.later(180 * DAY);
    w.app.still_open(&w.shop);
    assert_eq!(
        w.app.try_buy_from_member(&w.bea, &id, &1, &0),
        Err(Ok(Error::PassExpired))
    );
}

#[test]
fn a_resale_stops_if_the_pass_changed_after_the_buyer_looked() {
    let w = world();
    let id = w.sell();
    assert_eq!(
        w.app.try_buy_from_member(&w.bea, &id, &PER_VISIT, &0),
        Err(Ok(Error::NotForSale))
    );
    assert_eq!(
        w.app.try_set_asking_price(&id, &Some(0)),
        Err(Ok(Error::BadPrice))
    );
    w.app.set_asking_price(&id, &Some(PER_VISIT));
    w.app.check_in(&id, &1); // the seller uses one just before the sale
    assert_eq!(
        w.app.try_buy_from_member(&w.bea, &id, &PER_VISIT, &0),
        Err(Ok(Error::PassChanged))
    );
    w.app.set_asking_price(&id, &Some(2 * PER_VISIT));
    assert_eq!(
        w.app.try_buy_from_member(&w.bea, &id, &PER_VISIT, &1),
        Err(Ok(Error::PassChanged))
    );
    assert_eq!(
        w.app.try_buy_from_member(&w.ann, &id, &(2 * PER_VISIT), &1),
        Err(Ok(Error::AlreadyYours))
    );
}

// ---- bad input --------------------------------------------------------------

#[test]
fn a_pass_for_a_shop_that_is_gone_cannot_be_resold() {
    let w = world();
    let id = w.sell();
    w.app.set_asking_price(&id, &Some(5 * 10_000_000));
    w.later(14 * DAY);
    assert_eq!(
        w.app
            .try_buy_from_member(&w.bea, &id, &(5 * 10_000_000), &0),
        Err(Ok(Error::ShopQuiet))
    );
    w.app.still_open(&w.shop);
    w.app.close_shop(&w.shop);
    assert_eq!(
        w.app
            .try_buy_from_member(&w.bea, &id, &(5 * 10_000_000), &0),
        Err(Ok(Error::ShopClosed))
    );
    assert_eq!(w.app.pass(&id).owner, w.ann);
}

#[test]
fn unfair_or_broken_terms_are_refused() {
    let w = world();
    let bad = |change: fn(&mut Terms)| {
        let mut t = terms(&w.e);
        change(&mut t);
        w.app.try_add_offer(&w.shop, &t).err() == Some(Ok(Error::BadTerms))
    };
    assert!(bad(|t| t.paid_at_sale = 7)); // 35 percent of 20
    assert!(bad(|t| t.paid_at_sale = u32::MAX));
    assert!(bad(|t| t.visits = 0));
    assert!(bad(|t| t.visits = 501));
    assert!(bad(|t| t.per_visit = 0));
    assert!(bad(|t| t.per_visit = -1));
    assert!(bad(|t| t.per_visit = i128::MAX));
    assert!(bad(|t| t.quiet_secs = 59));
    assert!(bad(|t| t.quiet_secs = 61 * DAY));
    assert!(bad(|t| t.valid_secs = 367 * DAY));
    assert!(bad(|t| t.valid_secs = t.quiet_secs));
    let mut most = terms(&w.e);
    most.paid_at_sale = 6; // exactly 30 percent
    w.app.add_offer(&w.shop, &most);
    let e = &w.e;
    assert_eq!(
        w.app.try_open_shop(&w.bea, &String::from_str(e, "")),
        Err(Ok(Error::BadName))
    );
    assert_eq!(
        w.app.try_open_shop(&w.shop, &String::from_str(e, "again")),
        Err(Ok(Error::ShopExists))
    );
    assert_eq!(
        w.app.try_buy(&w.ann, &99, &w.holding(&w.ann)),
        Err(Ok(Error::NoSuchOffer))
    );
    assert_eq!(w.app.try_check_in(&99, &1), Err(Ok(Error::NoSuchPass)));
    assert_eq!(w.app.try_still_open(&w.bea), Err(Ok(Error::NoSuchShop)));
}

#[test]
fn lists_are_bounded() {
    let w = world();
    let offer = w.app.add_offer(
        &w.shop,
        &Terms {
            visits: 1,
            paid_at_sale: 0,
            per_visit: 1,
            ..terms(&w.e)
        },
    );
    for _ in 0..32 {
        w.buy(&w.ann, offer);
    }
    assert_eq!(
        w.app.try_buy(&w.ann, &offer, &w.holding(&w.ann)),
        Err(Ok(Error::TooManyPasses))
    );
    w.app.quit(&1);
    w.buy(&w.ann, offer); // finishing one makes room
    assert_eq!(w.app.passes_sold(&w.shop, &0, &50).len(), 33);
    assert_eq!(w.app.passes_sold(&w.shop, &30, &50).len(), 3);
    for _ in 1..20 {
        w.app.add_offer(&w.shop, &terms(&w.e));
    }
    assert_eq!(
        w.app.try_add_offer(&w.shop, &terms(&w.e)),
        Err(Ok(Error::TooManyOffers))
    );
    w.solvent();
}

// ---- random play ------------------------------------------------------------

proptest! {
    #![proptest_config(ProptestConfig::with_cases(200))]

    /// Whatever people do, in whatever order: the contract holds exactly what it
    /// owes, no money appears or vanishes, and the shop never earns more than
    /// the visits used (or paid at the sale).
    #[test]
    fn money_adds_up_after_any_sequence(
        ops in prop::collection::vec((0u8..20, 0u64..5, 1u32..22, 0u64..20), 1..50)
    ) {
        let w = world();
        let plain = Terms { paid_at_sale: 0, ..terms(&w.e) };
        let most = Terms { paid_at_sale: 6, ..terms(&w.e) };
        let offers = [&terms(&w.e), &plain, &most].map(|t| w.app.add_offer(&w.shop, t));
        let supply = w.token.balance(&w.ann) + w.token.balance(&w.bea);
        for (op, pick, n, days) in ops {
            let who = if pick % 2 == 0 { &w.ann } else { &w.bea };
            let id = pick + 1;
            // Failures are fine here. Only the totals matter.
            match op {
                0 | 9..=11 => { let _ = w.app.try_buy(who, &offers[n as usize % 3], &w.holding(who)); }
                1 | 2 | 12..=15 => {
                    if let Ok(Ok(p)) = w.app.try_pass(&id) {
                        let _ = w.app.try_check_in(&id, &(p.used + 1));
                    }
                }
                3 => { let _ = w.app.try_check_in(&id, &n); }
                4 => { let _ = w.app.try_quit(&id); }
                5 => { let _ = w.app.try_send_home(&id); }
                6 => { let _ = w.app.try_set_asking_price(&id, &Some(i128::from(n))); }
                7 => {
                    if let Ok(Ok(p)) = w.app.try_pass(&id) {
                        let price = p.asking_price.unwrap_or(1);
                        let _ = w.app.try_buy_from_member(who, &id, &price, &p.used);
                    }
                }
                8 | 16 => { let _ = w.app.try_still_open(&w.shop); }
                17 if n == 1 => { let _ = w.app.try_close_shop(&w.shop); }
                _ => w.later(days * DAY),
            }
            w.solvent();
            let (mut owed, mut earned) = (0, 0);
            for id in w.app.passes_sold(&w.shop, &0, &50) {
                owed += w.app.unused(&id);
                let pass = w.app.pass(&id);
                let up_front = w.app.offer(&pass.offer_id).terms.paid_at_sale;
                earned += PER_VISIT * i128::from(pass.used.max(up_front));
            }
            prop_assert_eq!(owed, w.app.total_held());
            prop_assert_eq!(earned, w.token.balance(&w.shop));
            let everywhere = w.token.balance(&w.ann) + w.token.balance(&w.bea)
                + w.token.balance(&w.shop) + w.app.total_held();
            prop_assert_eq!(everywhere, supply);
        }
    }
}

/// A reload, a second tab or a lost answer makes people press twice. The second
/// purchase still says what the first one said, so it must not cost anything.
#[test]
fn the_same_purchase_sent_twice_is_paid_once() {
    let w = world();
    let offer = w.app.add_offer(&w.shop, &terms(&w.e));
    let before = w.token.balance(&w.ann);
    w.app.buy(&w.ann, &offer, &0);
    let once = w.token.balance(&w.ann);
    assert!(once < before);
    assert_eq!(
        w.app.try_buy(&w.ann, &offer, &0),
        Err(Ok(Error::PassesChanged))
    );
    assert_eq!(w.token.balance(&w.ann), once);
    assert_eq!(w.holding(&w.ann), 1);
    w.app.buy(&w.ann, &offer, &1); // a second pass is fine when it is meant
    assert_eq!(w.holding(&w.ann), 2);
    w.solvent();
}
