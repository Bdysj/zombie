//! Small byte format for snapshots: little endian, fixed order, no padding.

use crate::fx::V2;

pub trait Codec: Sized {
    fn enc(&self, out: &mut Vec<u8>);
    fn dec(b: &mut &[u8]) -> Option<Self>;
}

macro_rules! ints {
    ($($t:ty),*) => {$(
        impl Codec for $t {
            fn enc(&self, out: &mut Vec<u8>) {
                out.extend_from_slice(&self.to_le_bytes());
            }
            fn dec(b: &mut &[u8]) -> Option<$t> {
                let (head, rest) = b.split_at_checked(std::mem::size_of::<$t>())?;
                *b = rest;
                Some(<$t>::from_le_bytes(head.try_into().ok()?))
            }
        }
    )*};
}
ints!(u8, u16, u32, u64, i32, i64);

impl Codec for bool {
    fn enc(&self, out: &mut Vec<u8>) {
        out.push(*self as u8);
    }
    fn dec(b: &mut &[u8]) -> Option<bool> {
        match u8::dec(b)? {
            0 => Some(false),
            1 => Some(true),
            _ => None,
        }
    }
}

impl<T: Codec> Codec for Vec<T> {
    fn enc(&self, out: &mut Vec<u8>) {
        (self.len() as u32).enc(out);
        self.iter().for_each(|v| v.enc(out));
    }
    fn dec(b: &mut &[u8]) -> Option<Vec<T>> {
        let n = u32::dec(b)?;
        (0..n).map(|_| T::dec(b)).collect()
    }
}

impl<T: Codec> Codec for Option<T> {
    fn enc(&self, out: &mut Vec<u8>) {
        self.is_some().enc(out);
        if let Some(v) = self {
            v.enc(out);
        }
    }
    fn dec(b: &mut &[u8]) -> Option<Option<T>> {
        Some(if bool::dec(b)? { Some(T::dec(b)?) } else { None })
    }
}

impl<T: Codec, const N: usize> Codec for [T; N] {
    fn enc(&self, out: &mut Vec<u8>) {
        self.iter().for_each(|v| v.enc(out));
    }
    fn dec(b: &mut &[u8]) -> Option<[T; N]> {
        let v: Option<Vec<T>> = (0..N).map(|_| T::dec(b)).collect();
        v?.try_into().ok()
    }
}

impl<A: Codec, B: Codec> Codec for (A, B) {
    fn enc(&self, out: &mut Vec<u8>) {
        self.0.enc(out);
        self.1.enc(out);
    }
    fn dec(b: &mut &[u8]) -> Option<(A, B)> {
        Some((A::dec(b)?, B::dec(b)?))
    }
}

/// Lists the fields once; a missing field is a compile error because `dec` builds the struct.
#[macro_export]
macro_rules! codec_struct {
    ($t:ty { $($f:ident),* $(,)? }) => {
        impl $crate::codec::Codec for $t {
            fn enc(&self, out: &mut Vec<u8>) {
                $( self.$f.enc(out); )*
            }
            fn dec(b: &mut &[u8]) -> Option<Self> {
                $( let $f = $crate::codec::Codec::dec(b)?; )*
                Some(Self { $($f),* })
            }
        }
    };
}

/// For enums without fields.
#[macro_export]
macro_rules! codec_enum {
    ($t:ident { $($v:ident),* $(,)? }) => {
        impl $crate::codec::Codec for $t {
            fn enc(&self, out: &mut Vec<u8>) {
                out.push(*self as u8);
            }
            fn dec(b: &mut &[u8]) -> Option<Self> {
                let n = u8::dec(b)?;
                $( if n == $t::$v as u8 { return Some($t::$v); } )*
                None
            }
        }
    };
}

codec_struct!(V2 { x, y });

impl Codec for crate::rng::Rng {
    fn enc(&self, out: &mut Vec<u8>) {
        self.0.enc(out);
    }
    fn dec(b: &mut &[u8]) -> Option<Self> {
        Some(crate::rng::Rng(u64::dec(b)?))
    }
}

/// FNV-1a, used to compare states between machines.
pub fn hash(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0xcbf2_9ce4_8422_2325, |h, b| (h ^ *b as u64).wrapping_mul(0x0000_0100_0000_01b3))
}
