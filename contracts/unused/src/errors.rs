use soroban_sdk::contracterror;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    ShopExists = 1,
    NoSuchShop = 2,
    ShopClosed = 3,
    /// Nobody has checked in and the shop has not said it is open for too long.
    ShopQuiet = 4,
    ShopStillOpen = 5,
    NoSuchOffer = 6,
    TooManyOffers = 7,
    BadName = 8,
    BadTerms = 9,
    NoSuchPass = 10,
    /// The pass is used up or its money was already returned.
    PassFinished = 11,
    PassExpired = 12,
    WrongVisitNumber = 13,
    TooManyPasses = 14,
    BadPrice = 15,
    NotForSale = 16,
    /// The price or the number of used visits is not what the buyer saw.
    PassChanged = 17,
    AlreadyYours = 18,
    /// The shop took this pass off sale.
    OfferStopped = 19,
    /// The buyer holds a different number of passes than they said, most likely
    /// because an earlier try at buying went through.
    PassesChanged = 20,
}
