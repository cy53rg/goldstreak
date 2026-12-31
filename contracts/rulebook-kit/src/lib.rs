#![no_std]
//! Shared helper for rulebooks: turns one seed into as many test numbers as a case needs.
use soroban_sdk::{Bytes, BytesN, Env};

/// Number `k` of case `i`. The same seed always gives the same cases, so anyone can replay them.
pub fn number(e: &Env, seed: &BytesN<32>, i: u32, k: u32) -> u64 {
    let mut b = Bytes::from_array(e, &seed.to_array());
    b.extend_from_array(&i.to_be_bytes());
    b.extend_from_array(&k.to_be_bytes());
    let h = e.crypto().sha256(&b).to_array();
    u64::from_be_bytes([h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7]])
}

/// A number from `low` to `high`, both included.
pub fn between(e: &Env, seed: &BytesN<32>, i: u32, k: u32, low: u64, high: u64) -> u64 {
    low + number(e, seed, i, k) % (high - low + 1)
}
