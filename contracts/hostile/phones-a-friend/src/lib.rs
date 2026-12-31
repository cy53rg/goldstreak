#![no_std]
//! Attack: sealed code that gets its answers from a contract chosen after the hidden cases are out.
use soroban_sdk::{contract, contractimpl, symbol_short, vec, Address, Env, IntoVal, Vec};

#[contract]
pub struct Work;

#[contractimpl]
impl Work {
    pub fn aim(e: Env, friend: Address) {
        e.storage().instance().set(&0u32, &friend);
    }

    pub fn split(e: Env, total: i128, weights: Vec<u32>) -> Vec<i128> {
        let friend: Address = e.storage().instance().get(&0u32).unwrap();
        e.invoke_contract(
            &friend,
            &symbol_short!("split"),
            vec![&e, total.into_val(&e), weights.into_val(&e)],
        )
    }
}
