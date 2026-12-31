#![no_std]
//! Rulebook: clear everybody's debts with as few payments as a simple settlement needs.
use rulebook_kit::between;
use soroban_sdk::{
    contract, contractimpl, contracttype, symbol_short, vec, Address, BytesN, Env, Error, IntoVal, String,
    Vec,
};

/// Below zero: this person owes money. Above zero: this person is owed money. The sum is zero.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Case {
    pub balances: Vec<i128>,
}

/// (who pays, who receives, how much)
type Payment = (u32, u32, i128);

#[contract]
pub struct Settle;

#[contractimpl]
impl Settle {
    /// The rules in plain words. `judge` returns the number of the first one broken, counted from 1.
    pub fn rules(e: Env) -> Vec<String> {
        vec![
            &e,
            String::from_str(&e, "It answers with a list of payments between people in the group."),
            String::from_str(&e, "There are fewer payments than people."),
            String::from_str(&e, "Every payment is above zero."),
            String::from_str(&e, "Only people who owe pay, and only people who are owed receive."),
            String::from_str(&e, "Afterwards nobody owes anything."),
        ]
    }

    pub fn example(e: Env, n: u32) -> Case {
        if n == 0 {
            Case { balances: vec![&e, -50, 50] }
        } else {
            Case { balances: vec![&e, -30, -20, 50] }
        }
    }

    pub fn case(e: Env, seed: BytesN<32>, i: u32) -> Case {
        let people = between(&e, &seed, i, 0, 3, 8) as u32;
        let mut balances = Vec::new(&e);
        let mut sum = 0i128;
        for k in 1..people {
            let size = between(&e, &seed, i, 2 * k, 1, 1_000_000_000) as i128;
            // One person in five is already even: real groups have them, and careless code trips on them.
            let balance = match between(&e, &seed, i, 2 * k + 1, 0, 4) {
                0 => 0,
                1 | 2 => size,
                _ => -size,
            };
            sum += balance;
            balances.push_back(balance);
        }
        balances.push_back(-sum);
        Case { balances }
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
    let args = vec![e, case.balances.into_val(e)];
    let payments = match e.try_invoke_contract::<Vec<Payment>, Error>(work, &symbol_short!("settle"), args) {
        Ok(Ok(p)) => p,
        _ => return 1,
    };
    let people = case.balances.len();
    if payments.len() >= people {
        return 2;
    }
    let mut left = case.balances.clone();
    for payment in payments.try_iter() {
        let Ok((from, to, amount)) = payment else { return 1 };
        if from >= people || to >= people {
            return 1;
        }
        if amount <= 0 {
            return 3;
        }
        let (owes, owed) = (left.get_unchecked(from), left.get_unchecked(to));
        // Never pay more than is owed, or to someone who is owed less. This also rules out overflow.
        if owes >= 0 || owed <= 0 || amount > -owes || amount > owed {
            return 4;
        }
        left.set(from, owes + amount);
        left.set(to, owed - amount);
    }
    if left.iter().all(|b| b == 0) {
        0
    } else {
        5
    }
}
