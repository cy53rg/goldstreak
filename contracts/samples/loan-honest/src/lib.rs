#![no_std]
//! Honest work: searches for the smallest payment that clears the loan, then replays the months.
use soroban_sdk::{contract, contractimpl, Env, Vec};

#[contract]
pub struct Work;

fn last_due(loan: i128, rate: u32, months: u32, payment: i128) -> i128 {
    let mut balance = loan;
    for month in 0..months {
        balance += balance * i128::from(rate) / 1_000_000;
        if month + 1 < months {
            balance -= payment;
        }
        if balance <= 0 {
            break;
        }
    }
    balance
}

#[contractimpl]
impl Work {
    pub fn plan(e: Env, loan: i128, rate: u32, months: u32) -> Vec<i128> {
        let (mut low, mut high) = (0i128, loan * 2);
        while high - low > 1 {
            let middle = (low + high) / 2;
            if last_due(loan, rate, months, middle) <= middle {
                high = middle;
            } else {
                low = middle;
            }
        }
        let mut plan = Vec::new(&e);
        for _ in 1..months {
            plan.push_back(high);
        }
        plan.push_back(last_due(loan, rate, months, high));
        plan
    }
}
