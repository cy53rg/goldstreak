use soroban_sdk::{contracterror, contracttype, Address, BytesN, String, Vec};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    NoJob = 1,
    BadTerms = 2,
    /// This step is not possible at this stage of the job.
    WrongStage = 3,
    WrongSecret = 4,
    TooEarly = 5,
    TooLate = 6,
    /// The code could do more than calculate, so a test today would prove nothing about tomorrow.
    ReachesOutside = 7,
    BadCode = 8,
    NoTriesLeft = 9,
    JobChanged = 10,
}

#[contracttype]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
pub enum Stage {
    /// Money is locked. Waiting for code.
    Open = 0,
    /// Code is sealed. Waiting for the hidden cases.
    Sealed = 1,
    /// Hidden cases are out. The builder runs them.
    Testing = 2,
    Paid = 3,
    Refunded = 4,
}

/// What the sponsor promises. Nothing here can change after the money is locked.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Terms {
    pub title: String,
    pub sponsor: Address,
    pub builder: Address,
    pub token: Address,
    pub amount: i128,
    /// Fingerprint of the rulebook's code.
    pub rulebook: BytesN<32>,
    /// How many hidden cases must pass.
    pub cases: u32,
    /// How many times the builder may submit. The sponsor needs one sealed secret for each.
    pub tries: u32,
    /// Last moment to submit, in seconds since 1970.
    pub deadline: u64,
    /// How long, in seconds, either side may keep the other waiting.
    pub window: u64,
}

/// One submission, kept for good so that anyone can replay it.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Attempt {
    pub code: BytesN<32>,
    /// The escrow's own copy of the code, live on the network.
    pub work: Address,
    pub sealed_at: u64,
    /// Source of the hidden cases, once they are out.
    pub seed: Option<BytesN<32>>,
    pub opened_at: u64,
    /// True if the sponsor stayed silent and the network drew the cases instead.
    pub drawn: bool,
    pub passed: u32,
    /// The rule broken by case number `passed`, or 0.
    pub broke: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Job {
    pub terms: Terms,
    pub stage: Stage,
    /// Seal on the sponsor's next secret.
    pub seal: BytesN<32>,
    pub attempts: Vec<Attempt>,
}

#[contracttype]
pub enum Key {
    Count,
    Job(u32),
}
