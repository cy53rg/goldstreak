//! These tests run the compiled files that go on the network, not a stand-in for them.
extern crate std;
use super::*;
use soroban_sdk::testutils::{Address as _, Ledger};
use soroban_sdk::token::{StellarAssetClient, TokenClient};
use soroban_sdk::{String, Symbol};

mod attacks;
mod flow;
mod rulebooks;

const ESCROW: &str = "CADQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQOBYHA4DQP5KR";
const START: u64 = 1_000;
const DEADLINE: u64 = 10_000;
const WINDOW: u64 = 600;
const PRICE: i128 = 500;

fn file(name: &str) -> std::vec::Vec<u8> {
    let path = std::format!("../../target/wasm32v1-none/release/{}.wasm", name.replace('-', "_"));
    std::fs::read(&path).unwrap_or_else(|_| panic!("{path} is missing: run `npm run contracts:test`"))
}

struct World {
    e: Env,
    escrow: EscrowClient<'static>,
    token: Address,
    sponsor: Address,
    builder: Address,
    /// secrets[n] is the seal of secrets[n - 1]. The last one is never revealed: it is the first seal.
    secrets: std::vec::Vec<BytesN<32>>,
}

impl World {
    fn new() -> Self {
        let e = Env::default();
        e.mock_all_auths();
        e.ledger().set_timestamp(START);
        let (sponsor, builder) = (Address::generate(&e), Address::generate(&e));
        let token = e.register_stellar_asset_contract_v2(Address::generate(&e)).address();
        StellarAssetClient::new(&e, &token).mint(&sponsor, &(PRICE * 10));
        let at = Address::from_str(&e, ESCROW);
        e.register_at(&at, file("escrow").as_slice(), ());
        let escrow = EscrowClient::new(&e, &at);
        let mut secrets = std::vec![BytesN::from_array(&e, &[7; 32])];
        for n in 0..3 {
            let seal = e.crypto().sha256(&secrets[n].clone().into()).into();
            secrets.push(seal);
        }
        World { e, escrow, token, sponsor, builder, secrets }
    }

    fn code(&self, name: &str) -> Bytes {
        Bytes::from_slice(&self.e, &file(name))
    }

    fn terms(&self, rulebook: &str) -> Terms {
        Terms {
            title: String::from_str(&self.e, "A job"),
            sponsor: self.sponsor.clone(),
            builder: self.builder.clone(),
            token: self.token.clone(),
            amount: PRICE,
            rulebook: self.e.deployer().upload_contract_wasm(self.code(rulebook)),
            cases: 30,
            tries: 3,
            deadline: DEADLINE,
            window: WINDOW,
        }
    }

    fn open(&self, rulebook: &str) -> u32 {
        self.escrow.open(&self.terms(rulebook), &self.secrets[3])
    }

    /// The secret for this try, counted from 1.
    fn reveal(&self, id: u32, attempt: usize) {
        self.escrow.reveal(&id, &self.secrets[3 - attempt]);
    }

    fn run_all(&self, id: u32) -> Stage {
        for _ in 0..3 {
            let stage = self.escrow.run(&id, &10);
            if stage != Stage::Testing {
                return stage;
            }
        }
        Stage::Testing
    }

    fn balance(&self, who: &Address) -> i128 {
        TokenClient::new(&self.e, &self.token).balance(who)
    }

    fn at(&self, time: u64) {
        self.e.ledger().set_timestamp(time);
    }
}
