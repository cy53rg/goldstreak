//! Reads the import list of a compiled contract.
//!
//! That list is everything a contract can ask the network to do. Submitted work may only calculate:
//! numbers, lists, maps, bytes, hashing, comparing and raising an error. With no storage, clock,
//! randomness, upgrades or calls to other contracts, the same question always gets the same answer,
//! so the code that passed is the code the sponsor keeps.
use crate::types::Error;
use soroban_sdk::Bytes;

/// The import list sits at the start of the file. Work whose list does not fit here is refused.
const HEAD: usize = 4096;

pub fn only_calculates(code: &Bytes) -> Result<(), Error> {
    let mut buffer = [0u8; HEAD];
    let len = (code.len() as usize).min(HEAD);
    code.slice(0..len as u32).copy_into_slice(&mut buffer[..len]);
    let mut r = Reader { bytes: &buffer[..len], at: 8 }; // skip the file marker and version

    while r.at < code.len() as usize {
        let section = r.byte()?;
        let size = r.number()?;
        match section {
            0 | 1 => r.at = r.at.checked_add(size).ok_or(Error::BadCode)?,
            2 => return imports(&mut r),
            _ => return Ok(()), // sections come in order, so this file imports nothing
        }
    }
    Ok(())
}

fn imports(r: &mut Reader) -> Result<(), Error> {
    for _ in 0..r.number()? {
        let module = r.text()?;
        let function = r.text()?;
        if r.byte()? != 0 {
            return Err(Error::ReachesOutside); // only functions, never shared memory or globals
        }
        r.number()?;
        match (module, function) {
            // integers, vectors, maps, bytes and hashing
            (b"i" | b"v" | b"m" | b"b" | b"c", _) => {}
            // compare two values, raise an error, the void value
            (b"x", b"0" | b"5" | b"_") => {}
            _ => return Err(Error::ReachesOutside),
        }
    }
    Ok(())
}

struct Reader<'a> {
    bytes: &'a [u8],
    at: usize,
}

impl<'a> Reader<'a> {
    fn byte(&mut self) -> Result<u8, Error> {
        let b = *self.bytes.get(self.at).ok_or(Error::BadCode)?;
        self.at += 1;
        Ok(b)
    }

    /// WebAssembly stores lengths as LEB128: seven bits per byte, lowest first.
    fn number(&mut self) -> Result<usize, Error> {
        let mut n = 0usize;
        for shift in (0..=28).step_by(7) {
            let b = self.byte()?;
            n |= ((b & 127) as usize) << shift;
            if b < 128 {
                return Ok(n);
            }
        }
        Err(Error::BadCode)
    }

    fn text(&mut self) -> Result<&'a [u8], Error> {
        let len = self.number()?;
        let end = self.at.checked_add(len).ok_or(Error::BadCode)?;
        let t = self.bytes.get(self.at..end).ok_or(Error::BadCode)?;
        self.at = end;
        Ok(t)
    }
}
