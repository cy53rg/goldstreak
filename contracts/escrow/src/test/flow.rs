use super::*;

#[test]
fn passing_the_last_case_pays_the_builder_with_no_approval() {
    let w = World::new();
    let id = w.open("rulebook-split");
    w.escrow.submit(&id, &w.code("split-honest"));
    w.reveal(id, 1);
    assert_eq!(w.escrow.run(&id, &10), Stage::Testing);
    assert_eq!(w.escrow.run(&id, &10), Stage::Testing);
    assert_eq!(w.balance(&w.builder), 0);
    assert_eq!(w.escrow.run(&id, &10), Stage::Paid);
    assert_eq!(w.balance(&w.builder), PRICE);
    assert_eq!(w.balance(&w.escrow.address), 0);
    assert_eq!(w.escrow.try_run(&id, &10), Err(Ok(Error::WrongStage)));
}

#[test]
fn a_bug_is_refused_and_the_fixed_code_gets_fresh_cases() {
    let w = World::new();
    let id = w.open("rulebook-split");
    w.escrow.submit(&id, &w.code("split-buggy"));
    w.reveal(id, 1);
    assert_eq!(w.run_all(id), Stage::Open);
    let first = w.escrow.job(&id).attempts.get_unchecked(0);
    assert_eq!(first.broke, 3);

    w.escrow.submit(&id, &w.code("split-honest"));
    assert_eq!(w.escrow.try_reveal(&id, &w.secrets[2]), Err(Ok(Error::WrongSecret)), "old secret");
    w.reveal(id, 2);
    assert_ne!(w.escrow.job(&id).attempts.get_unchecked(1).seed, first.seed);
    assert_eq!(w.run_all(id), Stage::Paid);
    assert_eq!(w.escrow.job(&id).attempts.len(), 2);
}

#[test]
fn a_silent_sponsor_cannot_block_the_payment() {
    let w = World::new();
    let id = w.open("rulebook-split");
    w.escrow.submit(&id, &w.code("split-honest"));
    assert_eq!(w.escrow.try_draw(&id), Err(Ok(Error::TooEarly)));
    w.at(DEADLINE + 1);
    assert_eq!(w.escrow.try_refund(&id), Err(Ok(Error::WrongStage)), "code is waiting");
    w.escrow.draw(&id);
    assert!(w.escrow.job(&id).attempts.get_unchecked(0).drawn);
    assert_eq!(w.run_all(id), Stage::Paid);
}

#[test]
fn a_missing_builder_cannot_freeze_the_money() {
    let w = World::new();
    let id = w.open("rulebook-split");
    w.escrow.submit(&id, &w.code("split-buggy"));
    w.reveal(id, 1);
    assert_eq!(w.escrow.try_expire(&id), Err(Ok(Error::TooEarly)));
    w.at(DEADLINE + 1);
    w.escrow.expire(&id);
    w.escrow.refund(&id);
    assert_eq!(w.balance(&w.sponsor), PRICE * 10);
}

#[test]
fn money_goes_back_only_when_time_or_tries_run_out() {
    let w = World::new();
    let id = w.open("rulebook-split");
    assert_eq!(w.escrow.try_refund(&id), Err(Ok(Error::TooEarly)));
    for attempt in 1..=3 {
        w.escrow.submit(&id, &w.code("split-cheat"));
        w.reveal(id, attempt);
        assert_eq!(w.run_all(id), Stage::Open);
    }
    w.escrow.refund(&id); // out of tries, long before the deadline
    assert_eq!(w.escrow.try_refund(&id), Err(Ok(Error::WrongStage)));

    let id = w.open("rulebook-split");
    w.at(DEADLINE + 1);
    assert_eq!(w.escrow.try_submit(&id, &w.code("split-honest")), Err(Ok(Error::TooLate)));
    w.escrow.refund(&id);
    assert_eq!(w.balance(&w.sponsor), PRICE * 10);
}

#[test]
fn unfair_or_empty_terms_are_refused() {
    let w = World::new();
    let good = w.terms("rulebook-split");
    let seal = &w.secrets[3];
    for bad in [
        Terms { amount: 0, ..good.clone() },
        Terms { cases: 0, ..good.clone() },
        Terms { tries: 0, ..good.clone() },
        Terms { tries: 21, ..good.clone() },
        Terms { window: 0, ..good.clone() },
        Terms { deadline: START, ..good.clone() },
        Terms { deadline: START + 91 * DAY, ..good.clone() },
        Terms { title: String::from_str(&w.e, ""), ..good },
    ] {
        assert_eq!(w.escrow.try_open(&bad, seal), Err(Ok(Error::BadTerms)));
    }
    assert_eq!(w.escrow.count(), 0);
}
