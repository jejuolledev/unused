use soroban_sdk::{contracttype, Address, String};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Shop {
    pub name: String,
    /// Last check-in by any member, or last `still_open` by the shop.
    pub last_seen: u64,
    pub closed: bool,
    pub passes_sold: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Terms {
    pub title: String,
    pub visits: u32,
    pub per_visit: i128,
    /// How many visits the shop is paid for on the day of the sale.
    pub paid_at_sale: u32,
    pub valid_secs: u64,
    /// With no sign of life for this long, anyone may send the money home.
    pub quiet_secs: u64,
}

impl Terms {
    pub fn price(&self) -> i128 {
        self.per_visit * i128::from(self.visits)
    }
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Offer {
    pub shop: Address,
    pub terms: Terms,
    /// False once the shop has withdrawn it. Passes already sold keep their terms.
    pub on_sale: bool,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum PassState {
    Active = 0,
    UsedUp = 1,
    Returned = 2,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Pass {
    pub owner: Address,
    pub offer_id: u64,
    pub used: u32,
    pub expires_at: u64,
    /// When the owner got it. A shop's earlier silence never counts against a
    /// pass somebody has only just paid for.
    pub owned_since: u64,
    pub state: PassState,
    pub asking_price: Option<i128>,
}

impl Pass {
    /// Money still in the contract for this pass. The visits paid at the sale
    /// are the first ones used, so they are not charged twice.
    pub fn held(&self, terms: &Terms) -> i128 {
        let settled = self.used.max(terms.paid_at_sale);
        terms.per_visit * i128::from(terms.visits - settled)
    }
}
