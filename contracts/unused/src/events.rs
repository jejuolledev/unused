use soroban_sdk::{contractevent, Address, String};

#[contractevent]
pub struct ShopOpened {
    #[topic]
    pub shop: Address,
    pub name: String,
}

#[contractevent]
pub struct ShopShut {
    #[topic]
    pub shop: Address,
}

#[contractevent]
pub struct OfferAdded {
    #[topic]
    pub shop: Address,
    pub offer_id: u64,
}

#[contractevent]
pub struct OfferWithdrawn {
    #[topic]
    pub shop: Address,
    pub offer_id: u64,
}

#[contractevent]
pub struct PassBought {
    #[topic]
    pub shop: Address,
    #[topic]
    pub member: Address,
    pub pass_id: u64,
    pub price: i128,
    pub held: i128,
}

#[contractevent]
pub struct CheckedIn {
    #[topic]
    pub shop: Address,
    #[topic]
    pub member: Address,
    pub pass_id: u64,
    pub visit_no: u32,
    pub paid: i128,
}

#[contractevent]
pub struct MoneyReturned {
    #[topic]
    pub member: Address,
    pub pass_id: u64,
    pub amount: i128,
}

#[contractevent]
pub struct AskingPriceSet {
    #[topic]
    pub member: Address,
    pub pass_id: u64,
    pub price: Option<i128>,
}

#[contractevent]
pub struct PassResold {
    #[topic]
    pub seller: Address,
    #[topic]
    pub buyer: Address,
    pub pass_id: u64,
    pub price: i128,
}
