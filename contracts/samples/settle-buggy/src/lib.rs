#![no_std]
//! A common mistake: forgets that somebody in the group may already be even, and has them pay zero.
use soroban_sdk::{contract, contractimpl, Env, Vec};

#[contract]
pub struct Work;

#[contractimpl]
impl Work {
    pub fn settle(e: Env, balances: Vec<i128>) -> Vec<(u32, u32, i128)> {
        let mut left = balances.clone();
        let mut payments = Vec::new(&e);
        let mut to = 0u32;
        for from in 0..left.len() {
            if left.get_unchecked(from) > 0 {
                continue;
            }
            loop {
                while to < left.len() && left.get_unchecked(to) <= 0 {
                    to += 1;
                }
                if to == left.len() {
                    return payments;
                }
                let amount = (-left.get_unchecked(from)).min(left.get_unchecked(to));
                left.set(from, left.get_unchecked(from) + amount);
                left.set(to, left.get_unchecked(to) - amount);
                payments.push_back((from, to, amount));
                if left.get_unchecked(from) == 0 {
                    break;
                }
            }
        }
        payments
    }
}
