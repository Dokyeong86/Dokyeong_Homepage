//! Identity resolution (AP-003 §5): evidence-recording pair scoring with a conservative
//! auto-merge rule. Pure functions over [`EntityView`]s; candidate pair generation (blocking) is
//! out of scope — the caller supplies the pair.
//!
//! All arithmetic is integer (basis points), so results are identical on every platform and
//! nothing floating-point reaches state or serialization (AC-O-06).

use std::collections::BTreeSet;

use serde::{Deserialize, Serialize};

use crate::{Confidence, EntityView, PropertyKey, PropertyValue};

/// A scored feature.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Feature {
    /// Normalized email sets intersect.
    EmailExact,
    /// A non-public email domain is shared.
    EmailDomain,
    /// Jaro-Winkler similarity of normalized names.
    NameSimilarity,
    /// Same `(provider, source_id)`.
    SameSourceId,
}

/// One feature's score and weight.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct FeatureScore {
    /// Feature.
    pub feature: Feature,
    /// Score.
    pub score: Confidence,
    /// Weight used.
    pub weight: u16,
}

/// Evidence attached to a merge edge and shown in the UI (VISION §3).
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct MatchEvidence {
    /// Every feature, in [`Feature`] order.
    pub features: Vec<FeatureScore>,
    /// `Σ(score × weight) / Σ(weight)`, rounded down.
    pub total: Confidence,
    /// Policy version.
    pub policy_version: u16,
}

/// Feature weights.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Weights {
    /// [`Feature::EmailExact`].
    pub email_exact: u16,
    /// [`Feature::SameSourceId`].
    pub same_source_id: u16,
    /// [`Feature::EmailDomain`].
    pub email_domain: u16,
    /// [`Feature::NameSimilarity`].
    pub name_similarity: u16,
}

/// Matching policy (configuration). Defaults are the Proposed values of AP-003 §5.2.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MatchPolicy {
    /// Version recorded in evidence and in `MergeActor::Auto`.
    pub version: u16,
    /// Weights.
    pub weights: Weights,
    /// Auto-merge threshold (with a strong identifier, same kind, not rejected).
    pub auto_threshold: Confidence,
    /// Suggestion threshold.
    pub suggest_threshold: Confidence,
    /// Public mail domains: a shared domain from this list scores 0.
    pub public_domains: BTreeSet<String>,
}

impl Default for MatchPolicy {
    fn default() -> Self {
        Self {
            version: 1,
            weights: Weights {
                email_exact: 6,
                same_source_id: 6,
                email_domain: 1,
                name_similarity: 3,
            },
            auto_threshold: Confidence::new(9_000).unwrap_or(Confidence::CERTAIN),
            suggest_threshold: Confidence::new(6_000).unwrap_or(Confidence::CERTAIN),
            // Configurable list; extend per market (Proposed defaults).
            public_domains: [
                "gmail.com",
                "googlemail.com",
                "outlook.com",
                "hotmail.com",
                "live.com",
                "yahoo.com",
                "icloud.com",
                "me.com",
                "proton.me",
                "protonmail.com",
                "naver.com",
                "daum.net",
                "hanmail.net",
                "kakao.com",
                "nate.com",
            ]
            .into_iter()
            .map(str::to_owned)
            .collect(),
        }
    }
}

/// Result of scoring a pair.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MatchOutcome {
    /// Merge automatically (`MergeActor::Auto`).
    AutoMerge(MatchEvidence),
    /// Ask the user.
    Suggest(MatchEvidence),
    /// Do nothing.
    NoMatch,
}

const FULL: u16 = 10_000;

fn binary(hit: bool) -> Confidence {
    if hit {
        Confidence::CERTAIN
    } else {
        Confidence::ZERO
    }
}

/// Scores the pair `(a, b)` under `policy` (AP-003 §5.2).
///
/// - `AutoMerge` only if `total ≥ auto_threshold` **and** a strong identifier matched
///   (`EmailExact` or `SameSourceId`) **and** both kinds are known and equal **and** the pair is
///   not rejected. Name similarity alone never auto-merges, whatever the weights (AC-O-08).
/// - `Suggest` if `total ≥ suggest_threshold` and auto conditions are not met.
/// - `NoMatch` otherwise, and always for the same entity or a user-rejected pair (the user
///   already answered — no suggestion either).
#[must_use]
pub fn score(a: &EntityView<'_>, b: &EntityView<'_>, policy: &MatchPolicy) -> MatchOutcome {
    if a.id() == b.id() || a.is_merge_rejected_with(b) {
        return MatchOutcome::NoMatch;
    }

    let emails_a = a.emails();
    let emails_b = b.emails();
    let email_exact = emails_a.iter().any(|e| emails_b.contains(e));
    let domains = |emails: &BTreeSet<&crate::EmailAddress>| -> BTreeSet<String> {
        emails
            .iter()
            .map(|e| e.domain().to_owned())
            .filter(|d| !policy.public_domains.contains(d))
            .collect()
    };
    let email_domain = !domains(&emails_a).is_disjoint(&domains(&emails_b));
    let sources_a = a.source_ids();
    let same_source = sources_a.iter().any(|s| b.source_ids().contains(s));
    let name = |v: &EntityView<'_>| match v.property(PropertyKey::Name).map(|p| p.value) {
        Some(PropertyValue::Text(t)) => Some(normalize_name(t.as_str())),
        _ => None,
    };
    let name_score = match (name(a), name(b)) {
        (Some(x), Some(y)) if !x.is_empty() && !y.is_empty() => jaro_winkler_bp(&x, &y),
        _ => 0,
    };

    let w = policy.weights;
    let features = vec![
        FeatureScore {
            feature: Feature::EmailExact,
            score: binary(email_exact),
            weight: w.email_exact,
        },
        FeatureScore {
            feature: Feature::EmailDomain,
            score: binary(email_domain),
            weight: w.email_domain,
        },
        FeatureScore {
            feature: Feature::NameSimilarity,
            score: Confidence::new(name_score).unwrap_or(Confidence::ZERO),
            weight: w.name_similarity,
        },
        FeatureScore {
            feature: Feature::SameSourceId,
            score: binary(same_source),
            weight: w.same_source_id,
        },
    ];
    let weight_sum: u64 = features.iter().map(|f| u64::from(f.weight)).sum();
    let weighted: u64 = features
        .iter()
        .map(|f| u64::from(f.score.basis_points()) * u64::from(f.weight))
        .sum();
    let total = weighted.checked_div(weight_sum).unwrap_or(0);
    let total = Confidence::new(u16::try_from(total).unwrap_or(FULL)).unwrap_or(Confidence::ZERO);
    let evidence = MatchEvidence {
        features,
        total,
        policy_version: policy.version,
    };

    let strong = email_exact || same_source;
    let same_kind = a.kind().is_some() && a.kind() == b.kind();
    if total >= policy.auto_threshold && strong && same_kind {
        MatchOutcome::AutoMerge(evidence)
    } else if total >= policy.suggest_threshold {
        MatchOutcome::Suggest(evidence)
    } else {
        MatchOutcome::NoMatch
    }
}

/// Name normalization for comparison (AP-003 §5.3): lower-case, whitespace runs → one space,
/// trim, drop `. , ' -`. Hangul is compared as-is (syllables). Input is assumed NFC.
#[must_use]
pub fn normalize_name(input: &str) -> String {
    let lowered = input.to_lowercase();
    let mut out = String::with_capacity(lowered.len());
    let mut pending_space = false;
    for c in lowered.chars() {
        if matches!(c, '.' | ',' | '\'' | '-') {
            continue;
        }
        if c.is_whitespace() {
            pending_space = !out.is_empty();
            continue;
        }
        if pending_space {
            out.push(' ');
            pending_space = false;
        }
        out.push(c);
    }
    out
}

/// Jaro-Winkler similarity in basis points (0..=10000, rounded down), by `char`.
/// Prefix scale 0.1, at most 4 prefix characters, boost applied when Jaro > 0.7 (Winkler 1990).
/// Exact rational arithmetic — no floating point.
#[must_use]
pub fn jaro_winkler_bp(a: &str, b: &str) -> u16 {
    let s1: Vec<char> = a.chars().collect();
    let s2: Vec<char> = b.chars().collect();
    let (l1, l2) = (s1.len(), s2.len());
    if l1 == 0 && l2 == 0 {
        return FULL;
    }
    if l1 == 0 || l2 == 0 {
        return 0;
    }
    let window = (l1.max(l2) / 2).saturating_sub(1);
    let mut matched2 = vec![false; l2];
    let mut m1 = Vec::with_capacity(l1);
    for (i, &c) in s1.iter().enumerate() {
        let lo = i.saturating_sub(window);
        let hi = (i + window + 1).min(l2);
        for j in lo..hi {
            if !matched2[j] && s2[j] == c {
                matched2[j] = true;
                m1.push(c);
                break;
            }
        }
    }
    let m = m1.len();
    if m == 0 {
        return 0;
    }
    let m2 = s2
        .iter()
        .zip(&matched2)
        .filter(|(_, hit)| **hit)
        .map(|(c, _)| *c);
    let half_transpositions = m1.iter().zip(m2).filter(|(x, y)| *x != y).count();

    // jaro = (m/l1 + m/l2 + (m - t)/m) / 3, t = half_transpositions / 2
    //      = (2·m²·l2 + 2·m²·l1 + (2m - half)·l1·l2) / (6·l1·l2·m)
    let (m, l1u, l2u, half) = (
        m as u128,
        l1 as u128,
        l2 as u128,
        half_transpositions as u128,
    );
    let num = 2 * m * m * l2u + 2 * m * m * l1u + (2 * m - half) * l1u * l2u;
    let den = 6 * l1u * l2u * m;

    // Winkler boost when jaro > 0.7: jw = jaro + p·0.1·(1 - jaro)
    //                                  = (10·num + p·(den - num)) / (10·den)
    let prefix = s1
        .iter()
        .zip(&s2)
        .take(4)
        .take_while(|(x, y)| x == y)
        .count() as u128;
    let (num, den) = if 10 * num > 7 * den {
        (10 * num + prefix * (den - num), 10 * den)
    } else {
        (num, den)
    };
    u16::try_from(num * u128::from(FULL) / den).unwrap_or(FULL)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn jaro_winkler_reference_vectors() {
        // Winkler (1990) / common references: MARTHA–MARHTA 0.961, DWAYNE–DUANE 0.840,
        // DIXON–DICKSONX 0.813.
        assert_eq!(jaro_winkler_bp("martha", "marhta"), 9611);
        assert_eq!(jaro_winkler_bp("dwayne", "duane"), 8400);
        assert_eq!(jaro_winkler_bp("dixon", "dicksonx"), 8133);
        assert_eq!(jaro_winkler_bp("abc", "abc"), 10_000);
        assert_eq!(jaro_winkler_bp("abc", "xyz"), 0);
        assert_eq!(jaro_winkler_bp("", ""), 10_000);
        assert_eq!(jaro_winkler_bp("a", ""), 0);
        // Hangul by char (syllable).
        assert_eq!(jaro_winkler_bp("김도경", "김도경"), 10_000);
        assert!(jaro_winkler_bp("김도경", "김도겸") > 8_000);
        // Symmetric.
        assert_eq!(
            jaro_winkler_bp("dwayne", "duane"),
            jaro_winkler_bp("duane", "dwayne")
        );
    }

    #[test]
    fn name_normalization() {
        assert_eq!(normalize_name("  Ada   LOVELACE "), "ada lovelace");
        assert_eq!(normalize_name("O'Brien-Smith, Jr."), "obriensmith jr");
        assert_eq!(normalize_name("김\t도경"), "김 도경");
        assert_eq!(normalize_name(" . "), "");
    }
}
