//! Read the RocksDB tables that Tonverk saves projects in, without opening the
//! database. Only blocks that can hold the requested prefix are decompressed.
//!
//! `project::pools`, `project::patterns`, `project::usage` and `writer` read
//! their records through [`visit`].

type Result<T> = std::result::Result<T, &'static str>;
const INVALID: &str = "Invalid or unsupported Tonverk table.";
const MAX_BLOCK: usize = 8 * 1024 * 1024;

pub(crate) fn visit(
    file: &[u8],
    prefix: &[u8],
    mut accept: impl FnMut(&str, &[u8]) -> Result<()>,
) -> Result<()> {
    let mut footer = file.last_chunk::<53>().ok_or(INVALID)?.as_slice();
    if !footer.ends_with(&[
        5, 0, 0, 0, 0xf7, 0xcf, 0xf4, 0x85, 0xb7, 0x41, 0xe2, 0x88,
    ]) {
        return Err(INVALID);
    }
    take(&mut footer, 1)?;
    // Skip the metadata handle.
    varint(&mut footer)?;
    varint(&mut footer)?;
    let index = block(file, &mut footer)?;
    let mut handles = records(&index)?;
    while !handles.is_empty() {
        // Tonverk writes an independent handle at every index restart.
        if varint(&mut handles)? != 0 {
            return Err(INVALID);
        }
        let length = varint(&mut handles)?;
        let limit = take(&mut handles, length)?;
        if limit < prefix {
            varint(&mut handles)?;
            varint(&mut handles)?;
            continue;
        }
        let data = block(file, &mut handles)?;
        let mut rows = records(&data)?;
        let mut key = Vec::new();
        while !rows.is_empty() {
            let shared = varint(&mut rows)?;
            let suffix = varint(&mut rows)?;
            let size = varint(&mut rows)?;
            if shared > key.len() {
                return Err(INVALID);
            }
            key.truncate(shared);
            key.extend_from_slice(take(&mut rows, suffix)?);
            let value = take(&mut rows, size)?;
            let split = key.len().checked_sub(8).ok_or(INVALID)?;
            let (name, trailer) = key.split_at(split);
            if let Some(relative) = name.strip_prefix(prefix) {
                if trailer[0] != 1 {
                    return Err("Unsupported sample record type.");
                }
                accept(
                    std::str::from_utf8(relative).map_err(|_| INVALID)?,
                    value,
                )?;
            }
        }
        if !limit.starts_with(prefix) {
            break;
        }
    }
    Ok(())
}

fn records(block: &[u8]) -> Result<&[u8]> {
    let count =
        u32::from_le_bytes(*block.last_chunk().ok_or(INVALID)?) as usize;
    // The restart offsets and the count are all little-endian u32s.
    let length = block.len().checked_sub((count + 1) * 4).ok_or(INVALID)?;
    Ok(&block[..length])
}

fn block(file: &[u8], handle: &mut &[u8]) -> Result<Vec<u8>> {
    let offset = varint(handle)?;
    let size = varint(handle)?;
    let mut rest = file.get(offset..).ok_or(INVALID)?;
    let data = take(&mut rest, size)?;
    match rest.first() {
        Some(0) if size <= MAX_BLOCK => Ok(data.to_vec()),
        Some(1) => decompress(data),
        _ => Err(INVALID),
    }
}

fn take<'a>(input: &mut &'a [u8], length: usize) -> Result<&'a [u8]> {
    input.split_off(..length).ok_or(INVALID)
}

pub(crate) fn varint(input: &mut &[u8]) -> Result<usize> {
    let mut value = 0;
    for shift in (0..32).step_by(7) {
        let byte = take(input, 1)?[0];
        value |= usize::from(byte & 127) << shift;
        if byte < 128 {
            return Ok(value);
        }
    }
    Err(INVALID)
}

fn little(input: &mut &[u8], width: usize) -> Result<usize> {
    let mut bytes = [0; 4];
    bytes[..width].copy_from_slice(take(input, width)?);
    Ok(u32::from_le_bytes(bytes) as usize)
}

// Raw Snappy blocks start with the decoded length. Copies can overlap their
// source.
fn decompress(mut input: &[u8]) -> Result<Vec<u8>> {
    let size = varint(&mut input)?;
    if size > MAX_BLOCK {
        return Err(INVALID);
    }
    let mut out = Vec::with_capacity(size);
    while !input.is_empty() {
        let tag = usize::from(take(&mut input, 1)?[0]);
        let code = tag >> 2;
        let (length, distance) = match tag & 3 {
            0 => {
                let length = if code < 60 {
                    code
                } else {
                    little(&mut input, code - 59)?
                } + 1;
                if length > size - out.len() {
                    return Err(INVALID);
                }
                out.extend_from_slice(take(&mut input, length)?);
                continue;
            }
            1 => (4 + (code & 7), ((tag & 224) << 3) | little(&mut input, 1)?),
            2 => (code + 1, little(&mut input, 2)?),
            _ => (code + 1, little(&mut input, 4)?),
        };
        if distance == 0 || distance > out.len() || length > size - out.len() {
            return Err(INVALID);
        }
        for _ in 0..length {
            out.push(out[out.len() - distance]);
        }
    }
    if out.len() != size {
        return Err(INVALID);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copies_overlapping_snappy_runs() {
        assert_eq!(decompress(&[6, 0, b'x', 5, 1]).unwrap(), b"xxxxxx");
    }

    #[test]
    fn rejects_copy_before_start() {
        assert!(decompress(&[4, 1, 1]).is_err());
    }
}
