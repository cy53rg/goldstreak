#![no_std]
//! Goldstreak: money that is released when code passes hidden tests. Nobody approves the payment.
//!
//! 1. The sponsor locks money, a public rulebook and a sealed secret (`open`).
//! 2. The builder seals the exact code (`submit`). Only now can the secret come out (`reveal`).
//! 3. The secret and the code together make the hidden cases. The builder runs them (`run`).
//! 4. The transaction that passes the last case also pays the builder.
//!
//! The order is the point. The cases do not exist until the code is sealed, so the builder cannot
//! write to them. The secret was sealed before the code existed, so the sponsor cannot aim them.
mod events;
mod inspect;
mod types;

use events::{Opened, Paid, Refunded, Revealed, Sealed, Tested};
use inspect::only_calculates;
use soroban_sdk::{
    contract, contractimpl, symbol_short, token, vec, Address, Bytes, BytesN, Env, IntoVal, Vec,
};
use types::{Attempt, Error, Job, Key, Stage, Terms};

const DAY: u64 = 86_400;
const LEDGERS_PER_DAY: u32 = 17_280;
/// Jobs stay readable long after the longest job could end.
const KEEP: u32 = 150 * LEDGERS_PER_DAY;
const REFRESH: u32 = 120 * LEDGERS_PER_DAY;

#[contract]
pub struct Escrow;

#[contractimpl]
impl Escrow {
    /// Locks the money. `seal` is SHA-256 of the sponsor's first secret, and each secret is itself the
    /// seal of the next one, so a single promise covers a fresh set of cases for every try.
    pub fn open(e: Env, terms: Terms, seal: BytesN<32>) -> Result<u32, Error> {
        terms.sponsor.require_auth();
        let now = e.ledger().timestamp();
        let fair = terms.amount > 0
            && (1..=200).contains(&terms.cases)
            && (1..=20).contains(&terms.tries)
            && (1..=80).contains(&terms.title.len())
            && terms.deadline > now
            && terms.deadline <= now + 90 * DAY
            && (60..=14 * DAY).contains(&terms.window);
        if !fair {
            return Err(Error::BadTerms);
        }
        let id: u32 = e.storage().instance().get(&Key::Count).unwrap_or(0);
        e.storage().instance().set(&Key::Count, &(id + 1));
        token::Client::new(&e, &terms.token).transfer(
            &terms.sponsor,
            e.current_contract_address(),
            &terms.amount,
        );
        Opened { id, sponsor: terms.sponsor.clone(), builder: terms.builder.clone(), amount: terms.amount }
            .publish(&e);
        save(&e, id, &Job { terms, stage: Stage::Open, seal, attempts: Vec::new(&e) });
        Ok(id)
    }

    /// Seals the exact code. The network checks that it is valid, the escrow checks that it can only
    /// calculate, and the escrow makes its own clean copy, so nobody can prepare, change or swap it.
    pub fn submit(e: Env, id: u32, code: Bytes) -> Result<Address, Error> {
        let mut job = at_stage(&e, id, Stage::Open)?;
        job.terms.builder.require_auth();
        let now = e.ledger().timestamp();
        if now > job.terms.deadline {
            return Err(Error::TooLate);
        }
        if job.attempts.len() >= job.terms.tries {
            return Err(Error::NoTriesLeft);
        }
        only_calculates(&code)?;
        let code = e.deployer().upload_contract_wasm(code);
        let salt = mix(&e, &job.seal, &code, id, job.attempts.len());
        let work = e.deployer().with_current_contract(salt).deploy_v2(code.clone(), ());
        job.attempts.push_back(Attempt {
            code: code.clone(),
            work: work.clone(),
            sealed_at: now,
            seed: None,
            opened_at: 0,
            drawn: false,
            passed: 0,
            broke: 0,
        });
        job.stage = Stage::Sealed;
        save(&e, id, &job);
        Sealed { id, code, work: work.clone() }.publish(&e);
        Ok(work)
    }

    /// Opens the sponsor's secret. Anyone may deliver it, because only the right one fits the seal.
    pub fn reveal(e: Env, id: u32, secret: BytesN<32>) -> Result<(), Error> {
        let mut job = at_stage(&e, id, Stage::Sealed)?;
        let fits: BytesN<32> = e.crypto().sha256(&secret.clone().into()).into();
        if fits != job.seal {
            return Err(Error::WrongSecret);
        }
        let attempt = last(&job);
        let seed = mix(&e, &secret, &attempt.code, id, job.attempts.len());
        job.seal = secret;
        start_testing(&e, id, job, attempt, seed, false);
        Ok(())
    }

    /// If the sponsor stays silent past the window, the network draws the cases, so silence cannot
    /// block the payment. This is weaker than a sealed secret: see "Limits" in the README.
    pub fn draw(e: Env, id: u32) -> Result<(), Error> {
        let job = at_stage(&e, id, Stage::Sealed)?;
        let attempt = last(&job);
        if e.ledger().timestamp() <= attempt.sealed_at + job.terms.window {
            return Err(Error::TooEarly);
        }
        let seed: BytesN<32> = e.prng().gen();
        start_testing(&e, id, job, attempt, seed, true);
        Ok(())
    }

    /// Runs the next `count` hidden cases. The run that passes the last one also pays.
    ///
    /// Only the builder may call this, because only the builder is hurt by a false failure. The
    /// rulebook is copied fresh from its fingerprint each time, so nobody can touch it first.
    pub fn run(e: Env, id: u32, count: u32) -> Result<Stage, Error> {
        let mut job = at_stage(&e, id, Stage::Testing)?;
        job.terms.builder.require_auth();
        if count == 0 {
            return Err(Error::BadTerms);
        }
        let before = job.clone();
        let mut attempt = last(&job);
        let seed = attempt.seed.clone().ok_or(Error::WrongStage)?;
        let salt = mix(&e, &seed, &job.terms.rulebook, id, attempt.passed);
        let rulebook = e.deployer().with_current_contract(salt).deploy_v2(job.terms.rulebook.clone(), ());

        for _ in 0..count.min(job.terms.cases - attempt.passed) {
            let case = vec![&e, attempt.work.into_val(&e), seed.into_val(&e), attempt.passed.into_val(&e)];
            attempt.broke = match e.try_invoke_contract::<u32, soroban_sdk::Error>(
                &rulebook,
                &symbol_short!("judge"),
                case,
            ) {
                Ok(Ok(rule)) => rule,
                _ => u32::MAX, // the rulebook itself broke down
            };
            if attempt.broke != 0 {
                break;
            }
            attempt.passed += 1;
        }
        // The rulebook is a stranger's code. If the job moved while it ran, stop here.
        if load(&e, id)? != before {
            return Err(Error::JobChanged);
        }
        job.stage = if attempt.broke != 0 {
            Stage::Open
        } else if attempt.passed == job.terms.cases {
            Stage::Paid
        } else {
            Stage::Testing
        };
        Tested { id, passed: attempt.passed, broke: attempt.broke }.publish(&e);
        set_last(&mut job, attempt);
        save(&e, id, &job);
        if job.stage == Stage::Paid {
            let Terms { builder, amount, token, .. } = job.terms;
            token::Client::new(&e, &token).transfer(&e.current_contract_address(), &builder, &amount);
            Paid { id, builder, amount }.publish(&e);
        }
        Ok(job.stage)
    }

    /// A builder who sees the cases and walks away cannot freeze the money.
    pub fn expire(e: Env, id: u32) -> Result<(), Error> {
        let mut job = at_stage(&e, id, Stage::Testing)?;
        if e.ledger().timestamp() <= last(&job).opened_at + job.terms.window {
            return Err(Error::TooEarly);
        }
        job.stage = Stage::Open;
        save(&e, id, &job);
        Ok(())
    }

    /// Money back to the sponsor: when time or tries have run out and no code is waiting for a verdict.
    pub fn refund(e: Env, id: u32) -> Result<(), Error> {
        let mut job = at_stage(&e, id, Stage::Open)?;
        let out_of_time = e.ledger().timestamp() > job.terms.deadline;
        let out_of_tries = job.attempts.len() >= job.terms.tries;
        if !out_of_time && !out_of_tries {
            return Err(Error::TooEarly);
        }
        job.stage = Stage::Refunded;
        save(&e, id, &job);
        let Terms { sponsor, amount, token, .. } = job.terms;
        token::Client::new(&e, &token).transfer(&e.current_contract_address(), &sponsor, &amount);
        Refunded { id, amount }.publish(&e);
        Ok(())
    }

    pub fn job(e: Env, id: u32) -> Result<Job, Error> {
        load(&e, id)
    }

    pub fn count(e: Env) -> u32 {
        e.storage().instance().get(&Key::Count).unwrap_or(0)
    }
}

fn start_testing(e: &Env, id: u32, mut job: Job, mut attempt: Attempt, seed: BytesN<32>, drawn: bool) {
    attempt.seed = Some(seed.clone());
    attempt.opened_at = e.ledger().timestamp();
    attempt.drawn = drawn;
    set_last(&mut job, attempt);
    job.stage = Stage::Testing;
    save(e, id, &job);
    Revealed { id, seed, drawn }.publish(e);
}

/// Sealed and Testing jobs always have an attempt.
fn last(job: &Job) -> Attempt {
    job.attempts.last_unchecked()
}

fn set_last(job: &mut Job, attempt: Attempt) {
    job.attempts.set(job.attempts.len() - 1, attempt);
}

fn load(e: &Env, id: u32) -> Result<Job, Error> {
    e.storage().persistent().get(&Key::Job(id)).ok_or(Error::NoJob)
}

fn at_stage(e: &Env, id: u32, stage: Stage) -> Result<Job, Error> {
    let job = load(e, id)?;
    if job.stage == stage {
        Ok(job)
    } else {
        Err(Error::WrongStage)
    }
}

fn save(e: &Env, id: u32, job: &Job) {
    let key = Key::Job(id);
    e.storage().persistent().set(&key, job);
    e.storage().persistent().extend_ttl(&key, REFRESH, KEEP);
    e.storage().instance().extend_ttl(REFRESH, KEEP);
}

/// One fingerprint from everything that makes a try unique, so no two tries share cases or addresses.
fn mix(e: &Env, a: &BytesN<32>, b: &BytesN<32>, id: u32, n: u32) -> BytesN<32> {
    let mut all = Bytes::from_array(e, &a.to_array());
    all.extend_from_array(&b.to_array());
    all.extend_from_array(&id.to_be_bytes());
    all.extend_from_array(&n.to_be_bytes());
    e.crypto().sha256(&all).into()
}

#[cfg(test)]
mod test;
