//! Every way we found to get paid for bad work, or to rob honest work. Each one must fail.
use super::*;

#[test]
fn memorising_the_public_examples_does_not_pay() {
    let w = World::new();
    for kind in ["split", "settle", "loan"] {
        let book = std::format!("rulebook-{kind}");
        let id = w.open(&book);
        let work = w.escrow.submit(&id, &w.code(&std::format!("{kind}-cheat")));
        let rulebook = w.e.register(file(&book).as_slice(), ());
        for n in 0..2u32 {
            let args = vec![&w.e, work.into_val(&w.e), n.into_val(&w.e)];
            let broke: u32 = w.e.invoke_contract(&rulebook, &Symbol::new(&w.e, "judge_example"), args);
            assert_eq!(broke, 0, "{kind} cheat should pass public example {n}");
        }
        w.reveal(id, 1);
        assert_eq!(w.run_all(id), Stage::Open);
    }
    assert_eq!(w.balance(&w.builder), 0);
}

#[test]
fn sealed_code_cannot_fetch_its_answers_later() {
    let w = World::new();
    let id = w.open("rulebook-split");
    // Code that uses storage, the clock or other contracts is refused the same way.
    for name in ["phones-a-friend", "rulebook-split", "escrow"] {
        assert_eq!(w.escrow.try_submit(&id, &w.code(name)), Err(Ok(Error::ReachesOutside)), "{name}");
    }
    assert_eq!(w.escrow.job(&id).attempts.len(), 0, "a refused file does not use up a try");
}

/// Each try uses up one of the sponsor's secrets. Without a limit, a builder could burn them all with
/// junk, wait out the window, and leave the sponsor unable to pose hidden cases at all.
#[test]
fn junk_tries_cannot_use_up_the_sponsors_secrets() {
    let w = World::new();
    let id = w.open("rulebook-split");
    for attempt in 1..=3 {
        w.escrow.submit(&id, &w.code("split-cheat"));
        w.reveal(id, attempt); // the sponsor still has a secret for every allowed try
        w.escrow.run(&id, &10);
    }
    assert_eq!(w.escrow.try_submit(&id, &w.code("split-honest")), Err(Ok(Error::NoTriesLeft)));
}

#[test]
fn the_sponsor_cannot_change_the_cases_after_seeing_the_code() {
    let w = World::new();
    let id = w.open("rulebook-split");
    w.escrow.submit(&id, &w.code("split-honest"));
    let other = BytesN::from_array(&w.e, &[9; 32]);
    assert_eq!(w.escrow.try_reveal(&id, &other), Err(Ok(Error::WrongSecret)));
}

#[test]
fn a_stranger_cannot_submit_or_run() {
    let w = World::new();
    let id = w.open("rulebook-split");
    w.escrow.submit(&id, &w.code("split-honest"));
    w.reveal(id, 1);
    let before = w.escrow.job(&id);
    w.e.set_auths(&[]);
    assert!(w.escrow.try_run(&id, &10).is_err());
    assert!(w.escrow.try_submit(&id, &w.code("split-honest")).is_err());
    assert_eq!(w.escrow.job(&id), before);
}

/// The rulebook is code from a stranger too. This one tries to refund the sponsor in the middle of a
/// run and still have the builder paid, out of a second job's money.
#[test]
fn a_rigged_rulebook_cannot_take_money_from_other_jobs() {
    let w = World::new();
    let terms = Terms { cases: 3, ..w.terms("rigged-rulebook") };
    let rigged = w.escrow.open(&terms, &w.secrets[3]);
    let honest = w.open("rulebook-split");
    assert_eq!(rigged, 0, "the attack aims at job 0");
    w.escrow.submit(&rigged, &w.code("split-honest"));
    w.reveal(rigged, 1);
    w.at(DEADLINE + 1); // from outside, expire and refund would both be allowed now
    let _ = w.escrow.try_run(&rigged, &3);
    let got = w.balance(&w.builder);
    assert!(got <= PRICE, "one job paid out {got}");
    assert_eq!(w.balance(&w.sponsor), PRICE * 8, "nothing was refunded during the run");
    assert!(w.balance(&w.escrow.address) >= PRICE, "the other job's money is still there");
    w.escrow.refund(&honest);
}

#[test]
fn broken_files_are_refused() {
    let w = World::new();
    let id = w.open("rulebook-split");
    let good = w.code("split-honest");
    for bad in [Bytes::new(&w.e), good.slice(0..4), good.slice(0..150), good.slice(8..good.len())] {
        assert!(w.escrow.try_submit(&id, &bad).is_err());
    }
}

#[test]
fn an_empty_run_cannot_jam_the_attempt() {
    let w = World::new();
    let id = w.open("rulebook-split");
    w.escrow.submit(&id, &w.code("split-honest"));
    w.reveal(id, 1);
    assert_eq!(w.escrow.try_run(&id, &0), Err(Ok(Error::BadTerms)));
    assert_eq!(w.run_all(id), Stage::Paid);
}
