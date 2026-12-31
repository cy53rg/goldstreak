#![no_std]
//! Rulebook: share an amount by weight without losing or inventing a single unit.
use rulebook_kit::between;
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, vec, Address, BytesN, Env, Error, IntoVal, String,
    Vec,
};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Case {
    pub total: i128,
    pub weights: Vec<u32>,
}

#[contract]
pub struct Split;

#[contractimpl]
impl Split {
    /// The rules in plain words. `judge` returns the number of the first one broken, counted from 1.
    pub fn rules(e: Env) -> Vec<String> {
        vec![
            &e,
            String::from_str(&e, "It answers with one share per person."),
            String::from_str(&e, "No share is below zero."),
            String::from_str(&e, "Each share is within one unit of the exact fair share."),
            String::from_str(&e, "The shares add up to exactly the total."),
        ]
    }

    /// Two published examples that a builder can try before starting.
    pub fn example(e: Env, n: u32) -> Case {
        if n == 0 {
            Case { total: 100, weights: vec![&e, 1, 1, 1] }
        } else {
            Case { total: 10, weights: vec![&e, 1, 1] }
        }
    }

    pub fn case(e: Env, seed: BytesN<32>, i: u32) -> Case {
        let people = between(&e, &seed, i, 0, 2, 7) as u32;
        let mut weights = Vec::new(&e);
        for k in 0..people {
            weights.push_back(between(&e, &seed, i, k + 2, 1, 10_000) as u32);
        }
        Case { total: between(&e, &seed, i, 1, 1, 1_000_000_000_000) as i128, weights }
    }

    pub fn judge_example(e: Env, work: Address, n: u32) -> u32 {
        let case = Self::example(e.clone(), n);
        judge(&e, &work, &case)
    }

    /// 0 means the case passed.
    pub fn judge(e: Env, work: Address, seed: BytesN<32>, i: u32) -> u32 {
        let case = Self::case(e.clone(), seed, i);
        judge(&e, &work, &case)
    }
}

fn judge(e: &Env, work: &Address, case: &Case) -> u32 {
    let args = vec![e, case.total.into_val(e), case.weights.into_val(e)];
    let shares = match e.try_invoke_contract::<Vec<i128>, Error>(work, &symbol_short!("split"), args) {
        Ok(Ok(s)) if s.len() == case.weights.len() => s,
        _ => return 1,
    };
    let sum_weights: i128 = case.weights.iter().map(i128::from).sum();
    let mut paid = 0i128;
    for (share, weight) in shares.iter().zip(case.weights.iter()) {
        if share < 0 {
            return 2;
        }
        // Compare without dividing, so the rulebook itself never rounds.
        if share > case.total || (share * sum_weights - case.total * i128::from(weight)).abs() >= sum_weights
        {
            return 3;
        }
        paid += share;
    }
    if paid == case.total {
        0
    } else {
        4
    }
}
