//! Source guards (grep-based):
//! - AC-O-06: no `HashMap`/`HashSet` and no floating point in the crate's source (state,
//!   serialization and matching are integer/BTree only — deterministic on every platform).
//! - AC-O-07: no public function takes two owners or two graphs (cross-owner operations are not
//!   expressible).
#![allow(clippy::unwrap_used, clippy::expect_used)]

use std::path::PathBuf;

fn sources() -> Vec<(String, String)> {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut out: Vec<(String, String)> = std::fs::read_dir(&dir)
        .unwrap()
        .map(|e| e.unwrap().path())
        .filter(|p| p.extension().is_some_and(|x| x == "rs"))
        .map(|p| {
            (
                p.display().to_string(),
                std::fs::read_to_string(&p).unwrap(),
            )
        })
        .collect();
    out.sort();
    assert!(out.len() >= 8, "expected the crate's modules");
    out
}

/// Words in code, ignoring `//` comments (doc text may mention the forbidden names).
fn code_words(text: &str) -> Vec<String> {
    text.lines()
        .map(|l| l.split("//").next().unwrap_or(""))
        .flat_map(|l| l.split(|c: char| !c.is_alphanumeric() && c != '_'))
        .filter(|w| !w.is_empty())
        .map(str::to_owned)
        .collect()
}

#[test]
fn ac_o_06_no_hash_collections_or_floats() {
    for (path, text) in sources() {
        for word in code_words(&text) {
            assert!(
                !matches!(word.as_str(), "HashMap" | "HashSet" | "f32" | "f64"),
                "{path}: `{word}` is not allowed (AC-O-06)"
            );
        }
        // Float literals like `0.1` in code.
        for line in text.lines().map(|l| l.split("//").next().unwrap_or("")) {
            let bytes = line.as_bytes();
            for i in 1..bytes.len().saturating_sub(1) {
                let float_lit = bytes[i] == b'.'
                    && bytes[i - 1].is_ascii_digit()
                    && bytes[i + 1].is_ascii_digit()
                    && !line.contains('"');
                assert!(!float_lit, "{path}: float literal in `{line}`");
            }
        }
    }
}

#[test]
fn ac_o_07_no_public_fn_takes_two_owners_or_graphs() {
    for (path, text) in sources() {
        // Join signatures that span lines: from `pub fn` up to the opening brace / semicolon.
        let mut rest = text.as_str();
        while let Some(start) = rest.find("pub fn ") {
            let sig_end = rest[start..]
                .find(['{', ';'])
                .map_or(rest.len(), |e| start + e);
            let sig = &rest[start..sig_end];
            let params = sig.split_once('(').map_or("", |(_, p)| p);
            let count = |ty: &str| code_words(params).iter().filter(|w| *w == ty).count();
            let owners = count("OwnerId") + count("UserId");
            let graphs = count("Graph");
            // `&self` of Graph counts as one graph.
            let graphs =
                graphs + usize::from(params.contains("self") && path.ends_with("graph.rs"));
            assert!(owners <= 1, "{path}: `{sig}` takes two owners");
            assert!(graphs <= 1, "{path}: `{sig}` takes two graphs");
            rest = &rest[sig_end..];
        }
    }
}
