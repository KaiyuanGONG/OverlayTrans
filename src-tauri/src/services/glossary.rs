//! Per-game lightweight glossary matching & prompt appendix formatting.
//!
//! Only entries whose `source` text matches the current source line are injected
//! into the prompt — unmatched lines incur zero extra tokens.

use std::collections::{hash_map::DefaultHasher, HashSet};
use std::hash::{Hash, Hasher};

use crate::models::config::GlossaryEntry;

const MAX_MATCHED_GLOSSARY_TERMS: usize = 24;

/// Check whether `haystack_lower` contains `needle_lower` with word boundaries for
/// short ASCII acronyms/abbreviations (length <= 4, e.g. `USP`, `SR`), or
/// case-insensitive substring containment for multi-character names/phrases.
fn matches_entry(haystack_lower: &str, needle_lower: &str) -> bool {
    if needle_lower.is_empty() {
        return false;
    }
    let is_short_ascii = needle_lower.len() <= 4
        && needle_lower.is_ascii()
        && needle_lower
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_');
    if !is_short_ascii {
        return haystack_lower.contains(needle_lower);
    }

    let hay_bytes = haystack_lower.as_bytes();
    let needle_bytes = needle_lower.as_bytes();
    let mut start = 0;
    while let Some(pos) = haystack_lower[start..].find(needle_lower) {
        let abs = start + pos;
        let left_ok =
            abs == 0 || !hay_bytes[abs - 1].is_ascii_alphanumeric() && hay_bytes[abs - 1] != b'_';
        let end = abs + needle_bytes.len();
        let right_ok = end == hay_bytes.len()
            || !hay_bytes[end].is_ascii_alphanumeric() && hay_bytes[end] != b'_';
        if left_ok && right_ok {
            return true;
        }
        start = abs + 1;
    }
    false
}

/// Match active glossary entries against the current source text.
/// Longer terms are prioritized first; matches are deduplicated case-insensitively
/// and capped at `MAX_MATCHED_GLOSSARY_TERMS`.
pub fn match_entries<'a>(
    source_text: &str,
    enabled: bool,
    entries: &'a [GlossaryEntry],
) -> Vec<&'a GlossaryEntry> {
    if !enabled || entries.is_empty() || source_text.trim().is_empty() {
        return Vec::new();
    }

    let source_lower = source_text.to_lowercase();
    let mut candidates: Vec<(&'a GlossaryEntry, String)> = entries
        .iter()
        .filter_map(|entry| {
            let src = entry.source.trim();
            let tgt = entry.target.trim();
            if src.is_empty() || tgt.is_empty() {
                None
            } else {
                Some((entry, src.to_lowercase()))
            }
        })
        .collect();

    candidates.sort_by_key(|b| std::cmp::Reverse(b.1.len()));

    let mut seen = HashSet::new();
    let mut matched = Vec::new();
    for (entry, src_lower) in candidates {
        if matched.len() >= MAX_MATCHED_GLOSSARY_TERMS {
            break;
        }
        if !seen.contains(&src_lower) && matches_entry(&source_lower, &src_lower) {
            seen.insert(src_lower);
            matched.push(entry);
        }
    }
    matched
}

/// Format matched glossary entries into a compact system-prompt appendix, or
/// return `None` when nothing matched (0 extra prompt tokens).
pub fn format_prompt_appendix(matched: &[&GlossaryEntry]) -> Option<String> {
    if matched.is_empty() {
        return None;
    }
    let pairs: Vec<String> = matched
        .iter()
        .map(|entry| {
            match entry
                .note
                .as_deref()
                .map(str::trim)
                .filter(|n| !n.is_empty())
            {
                Some(note) => format!(
                    "{} -> {} ({note})",
                    entry.source.trim(),
                    entry.target.trim()
                ),
                None => format!("{} -> {}", entry.source.trim(), entry.target.trim()),
            }
        })
        .collect();
    Some(format!(
        "Glossary (use these exact translations when the source term appears): {}",
        pairs.join("; ")
    ))
}

/// Compute a deterministic cache digest covering active matched terms so changing
/// a glossary entry invalidates affected cached translations without busting
/// unrelated lines.
pub fn cache_digest(matched: &[&GlossaryEntry]) -> String {
    if matched.is_empty() {
        return String::new();
    }
    let mut hasher = DefaultHasher::new();
    for entry in matched {
        entry.source.trim().hash(&mut hasher);
        0u8.hash(&mut hasher);
        entry.target.trim().hash(&mut hasher);
        0u8.hash(&mut hasher);
        entry.note.as_deref().unwrap_or("").trim().hash(&mut hasher);
    }
    format!("{:016x}", hasher.finish())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(source: &str, target: &str) -> GlossaryEntry {
        GlossaryEntry {
            source: source.to_string(),
            target: target.to_string(),
            note: None,
        }
    }

    #[test]
    fn disabled_or_unmatched_glossary_adds_zero_tokens() {
        let entries = vec![entry("Anton Rayne", "安东·雷恩")];
        assert!(match_entries("Anton Rayne spoke.", false, &entries).is_empty());

        let matched = match_entries("Completely unrelated dialogue.", true, &entries);
        assert!(matched.is_empty());
        assert_eq!(format_prompt_appendix(&matched), None);
        assert!(cache_digest(&matched).is_empty());
    }

    #[test]
    fn matches_case_insensitively_and_protects_short_acronyms() {
        let entries = vec![
            entry("Anton Rayne", "安东·雷恩"),
            entry("USP", "统一党"),
            entry("SR", "索德兰伦"),
        ];
        // "street" must NOT trigger "SR"
        let miss = match_entries("Walk down the street carefully.", true, &entries);
        assert!(miss.is_empty());

        let hit = match_entries("anton rayne met the usp over 200 SR.", true, &entries);
        let sources: Vec<&str> = hit.iter().map(|e| e.source.as_str()).collect();
        assert_eq!(sources, vec!["Anton Rayne", "USP", "SR"]);
        let appendix = format_prompt_appendix(&hit).unwrap();
        assert!(appendix.contains("Anton Rayne -> 安东·雷恩"));
        assert!(appendix.contains("USP -> 统一党"));
    }

    #[test]
    fn cache_digest_changes_when_target_or_note_changes() {
        let e1 = vec![entry("Sordland", "索德兰")];
        let e2 = vec![entry("Sordland", "索德兰共和国")];
        let mut e3_entry = entry("Sordland", "索德兰");
        e3_entry.note = Some("country".to_string());
        let e3 = vec![e3_entry];
        let m1 = match_entries("Welcome to Sordland.", true, &e1);
        let m2 = match_entries("Welcome to Sordland.", true, &e2);
        let m3 = match_entries("Welcome to Sordland.", true, &e3);
        assert_ne!(cache_digest(&m1), cache_digest(&m2));
        assert_ne!(cache_digest(&m1), cache_digest(&m3));
    }
}
