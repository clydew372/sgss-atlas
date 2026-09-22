//! NDS ROM image plumbing for the SGSS extraction pipeline.
//!
//! Phase 0 scaffold. This crate currently exposes only the fixed header fields
//! that identify a ROM, which is the minimum needed to prove the pipeline has
//! a real, testable entry point. Table and archive parsing is Phase 1 work.

use thiserror::Error;

/// Bytes of the ROM inspected by [`RomHeader::parse`].
pub const HEADER_PREFIX_LEN: usize = 0x20;

/// Byte range holding the game title, ASCII and NUL padded.
const TITLE_RANGE: core::ops::Range<usize> = 0x00..0x0C;

/// Byte range holding the four-character game code.
const GAME_CODE_RANGE: core::ops::Range<usize> = 0x0C..0x10;

/// Reasons a byte sequence cannot be read as an NDS header.
#[derive(Debug, Error, PartialEq, Eq)]
pub enum RomHeaderError {
    /// The image is shorter than the fixed header prefix.
    #[error("ROM image is {actual} bytes; the header prefix needs {HEADER_PREFIX_LEN}")]
    TooShort {
        /// Length of the image that was supplied.
        actual: usize,
    },
    /// The game code field is blank, which no retail or hacked image has.
    #[error("ROM header carries no game code")]
    MissingGameCode,
}

/// The identifying fields at the start of an NDS ROM header.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RomHeader {
    /// Game title as stored in the header, without NUL padding.
    pub title: String,
    /// Four-character game code, for example `IPKE`.
    pub game_code: String,
}

/// Decode a NUL-padded ASCII field.
fn ascii_field(bytes: &[u8]) -> String {
    let text = String::from_utf8_lossy(bytes);
    text.trim_end_matches('\0').trim_end().to_owned()
}

impl RomHeader {
    /// Read the identifying header fields from the start of a ROM image.
    ///
    /// # Errors
    /// Returns [`RomHeaderError::TooShort`] when `image` is shorter than
    /// [`HEADER_PREFIX_LEN`], and [`RomHeaderError::MissingGameCode`] when the
    /// game code field is blank.
    pub fn parse(image: &[u8]) -> Result<Self, RomHeaderError> {
        let prefix = image
            .get(..HEADER_PREFIX_LEN)
            .ok_or(RomHeaderError::TooShort {
                actual: image.len(),
            })?;

        let title = prefix
            .get(TITLE_RANGE)
            .map_or_else(String::new, ascii_field);
        let game_code = prefix
            .get(GAME_CODE_RANGE)
            .map_or_else(String::new, ascii_field);

        if game_code.is_empty() {
            return Err(RomHeaderError::MissingGameCode);
        }

        Ok(Self { title, game_code })
    }
}

#[cfg(test)]
mod tests {
    use super::{HEADER_PREFIX_LEN, RomHeader, RomHeaderError};

    /// Build a header prefix with `title` and `game_code` in place.
    fn header_bytes(title: &str, game_code: &str) -> Vec<u8> {
        let mut bytes = vec![0_u8; HEADER_PREFIX_LEN];
        for (slot, byte) in bytes.iter_mut().zip(title.bytes()) {
            *slot = byte;
        }
        for (slot, byte) in bytes.iter_mut().skip(0x0C).zip(game_code.bytes()) {
            *slot = byte;
        }
        bytes
    }

    #[test]
    fn reads_title_and_game_code() {
        let parsed = RomHeader::parse(&header_bytes("SACRED GOLD", "IPKE"));

        assert_eq!(
            parsed,
            Ok(RomHeader {
                title: "SACRED GOLD".to_owned(),
                game_code: "IPKE".to_owned(),
            })
        );
    }

    #[test]
    fn short_image_is_rejected_with_its_length() {
        assert_eq!(
            RomHeader::parse(&[0_u8; 8]),
            Err(RomHeaderError::TooShort { actual: 8 })
        );
    }

    #[test]
    fn blank_game_code_is_rejected() {
        assert_eq!(
            RomHeader::parse(&header_bytes("SACRED GOLD", "")),
            Err(RomHeaderError::MissingGameCode)
        );
    }
}
