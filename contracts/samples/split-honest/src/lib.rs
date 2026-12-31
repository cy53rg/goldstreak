#![no_std]
//! Honest work: walks along the running total, so rounding never loses or invents a unit.
use soroban_sdk::{contract, contractimpl, Env, Vec};

#[contract]
pub struct Work;

#[contractimpl]
impl Work {
    pub fn split(e: Env, total: i128, weights: Vec<u32>) -> Vec<i128> {
        let sum: i128 = weights.iter().map(i128::from).sum();
        let mut shares = Vec::new(&e);
        let (mut seen, mut given) = (0i128, 0i128);
        for weight in weights.iter() {
            seen += i128::from(weight);
            let up_to_here = total * seen / sum;
            shares.push_back(up_to_here - given);
            given = up_to_here;
        }
        shares
    }
}
