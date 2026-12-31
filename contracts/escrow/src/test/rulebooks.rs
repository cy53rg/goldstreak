use super::*;

/// Judges 300 hidden cases straight from the rulebook and counts the ones that pass.
fn score(rulebook: &str, work: &str) -> u32 {
    let w = World::new();
    w.e.cost_estimate().budget().reset_unlimited();
    let rulebook = w.e.register(file(rulebook).as_slice(), ());
    let work = w.e.register(file(work).as_slice(), ());
    let seed = BytesN::from_array(&w.e, &[42; 32]);
    (0..300u32)
        .filter(|i| {
            let args = vec![&w.e, work.into_val(&w.e), seed.into_val(&w.e), i.into_val(&w.e)];
            w.e.invoke_contract::<u32>(&rulebook, &symbol_short!("judge"), args) == 0
        })
        .count() as u32
}

#[test]
fn honest_work_passes_every_case() {
    for kind in ["split", "settle", "loan"] {
        assert_eq!(score(&std::format!("rulebook-{kind}"), &std::format!("{kind}-honest")), 300, "{kind}");
    }
}

#[test]
fn bugs_and_cheats_fail_most_cases() {
    for kind in ["split", "settle", "loan"] {
        for fault in ["cheat", "buggy"] {
            let passed = score(&std::format!("rulebook-{kind}"), &std::format!("{kind}-{fault}"));
            std::println!("{kind}-{fault}: {passed} of 300");
            assert!(passed < 150, "{kind}-{fault} passed {passed} of 300");
        }
    }
}

#[test]
fn work_for_the_wrong_job_fails_cleanly() {
    assert_eq!(score("rulebook-loan", "split-honest"), 0);
}
