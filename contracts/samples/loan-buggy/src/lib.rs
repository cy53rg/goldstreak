#![no_std]
//! A common mistake: charges interest on the first balance for the whole loan ("flat rate"),
//! so the borrower pays too much.
use soroban_sdk::{contract, contractimpl, Env, Vec};

#[contract]
pub struct Work;

#[contractimpl]
impl Work {
    pub fn plan(e: Env, loan: i128, rate: u32, months: u32) -> Vec<i128> {
        let n = i128::from(months);
        let owed = loan + loan * i128::from(rate) * n / 1_000_000;
        let payment = (owed + n - 1) / n;
        let mut plan = Vec::new(&e);
        for _ in 1..months {
            plan.push_back(payment);
        }
        plan.push_back(owed - payment * (n - 1));
        plan
    }
}
