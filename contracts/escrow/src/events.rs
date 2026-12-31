use soroban_sdk::{contractevent, Address, BytesN};

#[contractevent]
pub struct Opened {
    #[topic]
    pub id: u32,
    pub sponsor: Address,
    pub builder: Address,
    pub amount: i128,
}

#[contractevent]
pub struct Sealed {
    #[topic]
    pub id: u32,
    pub code: BytesN<32>,
    pub work: Address,
}

#[contractevent]
pub struct Revealed {
    #[topic]
    pub id: u32,
    pub seed: BytesN<32>,
    pub drawn: bool,
}

#[contractevent]
pub struct Tested {
    #[topic]
    pub id: u32,
    pub passed: u32,
    pub broke: u32,
}

#[contractevent]
pub struct Paid {
    #[topic]
    pub id: u32,
    pub builder: Address,
    pub amount: i128,
}

#[contractevent]
pub struct Refunded {
    #[topic]
    pub id: u32,
    pub amount: i128,
}
