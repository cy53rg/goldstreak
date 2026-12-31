#![no_std]
//! A common mistake: rounds every share down, then hands all the leftover units to the first person.
//! It passes both published examples, and the total is right, but the first person can get too much.
use soroban_sdk::{contract, contractimpl, Env, Vec};

#[contract]
pub struct Work;

#[contractimpl]
impl Work {
    pub fn split(e: Env, total: i128, weights: Vec<u32>) -> Vec<i128> {
        let sum: i128 = weights.iter().map(i128::from).sum();
        let mut shares = Vec::new(&e);
        let mut left = total;
        for weight in weights.iter() {
            let share = total * i128::from(weight) / sum;
            shares.push_back(share);
            left -= share;
        }
        shares.set(0, shares.get_unchecked(0) + left);
        shares
    }
}
