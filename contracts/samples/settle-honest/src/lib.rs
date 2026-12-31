#![no_std]
//! Honest work: matches one person who owes with one who is owed until both lists are empty.
use soroban_sdk::{contract, contractimpl, Env, Vec};

#[contract]
pub struct Work;

#[contractimpl]
impl Work {
    pub fn settle(e: Env, balances: Vec<i128>) -> Vec<(u32, u32, i128)> {
        let mut left = balances.clone();
        let mut payments = Vec::new(&e);
        let (mut from, mut to) = (0u32, 0u32);
        loop {
            while from < left.len() && left.get_unchecked(from) >= 0 {
                from += 1;
            }
            while to < left.len() && left.get_unchecked(to) <= 0 {
                to += 1;
            }
            if from == left.len() || to == left.len() {
                return payments;
            }
            let amount = (-left.get_unchecked(from)).min(left.get_unchecked(to));
            left.set(from, left.get_unchecked(from) + amount);
            left.set(to, left.get_unchecked(to) - amount);
            payments.push_back((from, to, amount));
        }
    }
}
