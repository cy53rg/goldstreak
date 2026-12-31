#![no_std]
//! Rulebook: a loan repayment plan that ends at exactly zero.
//!
//! Each month: interest = balance x rate / 1,000,000, rounded down. Then the payment is taken off.
use rulebook_kit::between;
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, vec, Address, BytesN, Env, Error, IntoVal, String,
    Vec,
};

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Case {
    pub loan: i128,
    /// Monthly interest in millionths: 15,000 is 1.5% a month.
    pub rate: u32,
    pub months: u32,
}

#[contract]
pub struct Loan;

#[contractimpl]
impl Loan {
    /// The rules in plain words. `judge` returns the number of the first one broken, counted from 1.
    pub fn rules(e: Env) -> Vec<String> {
        vec![
            &e,
            String::from_str(&e, "It answers with one payment per month, all above zero."),
            String::from_str(&e, "Every payment is the same, except that the last may be smaller."),
            String::from_str(&e, "After the last payment the balance is exactly zero."),
            String::from_str(&e, "The monthly payment is the smallest one that clears the loan in time."),
        ]
    }

    pub fn example(_e: Env, n: u32) -> Case {
        if n == 0 {
            Case { loan: 1_200, rate: 0, months: 12 }
        } else {
            Case { loan: 1_000, rate: 10_000, months: 2 }
        }
    }

    pub fn case(e: Env, seed: BytesN<32>, i: u32) -> Case {
        Case {
            loan: between(&e, &seed, i, 0, 10_000, 100_000_000_000) as i128,
            rate: between(&e, &seed, i, 1, 0, 30_000) as u32,
            months: between(&e, &seed, i, 2, 2, 24) as u32,
        }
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

/// What is still owed, interest included, when the last payment is due.
fn last_due(case: &Case, payment: i128) -> i128 {
    let mut balance = case.loan;
    for month in 0..case.months {
        balance += balance * i128::from(case.rate) / 1_000_000;
        if month + 1 < case.months {
            balance -= payment;
        }
    }
    balance
}

fn judge(e: &Env, work: &Address, case: &Case) -> u32 {
    let args = vec![e, case.loan.into_val(e), case.rate.into_val(e), case.months.into_val(e)];
    let plan = match e.try_invoke_contract::<Vec<i128>, Error>(work, &symbol_short!("plan"), args) {
        Ok(Ok(p)) if p.len() == case.months => p,
        _ => return 1,
    };
    let payment = plan.get_unchecked(0);
    let last = plan.get_unchecked(case.months - 1);
    // A payment above the loan plus a month of interest can never be the smallest one.
    if plan.iter().any(|p| p <= 0) {
        return 1;
    }
    if plan.iter().take(case.months as usize - 1).any(|p| p != payment) || last > payment {
        return 2;
    }
    if payment > 2 * case.loan {
        return 4;
    }
    if last_due(case, payment) != last {
        return 3;
    }
    // One unit less each month must leave too much for the last payment.
    if last_due(case, payment - 1) < payment {
        4
    } else {
        0
    }
}
