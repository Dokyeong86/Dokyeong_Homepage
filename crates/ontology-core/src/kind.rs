//! Entity and relation kinds (AP-003 §2.2): closed enums, forward compatible through
//! `#[non_exhaustive]` and `Opaque` events.

use serde::{Deserialize, Serialize};

/// Kind of an entity.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum EntityKind {
    /// `schema:Person`.
    Person,
    /// `schema:Organization`.
    Organization,
    /// `schema:Project` (pending vocabulary — 확인 필요).
    Project,
    /// `schema:Event`.
    Event,
    /// `schema:DigitalDocument`.
    Document,
    /// No settled schema.org type (candidate `schema:Action` — 확인 필요).
    Task,
    /// `schema:Message`.
    Message,
    /// Candidate `schema:DefinedTerm` (확인 필요).
    Topic,
}

impl EntityKind {
    /// Every kind, in declaration order.
    pub const ALL: [Self; 8] = [
        Self::Person,
        Self::Organization,
        Self::Project,
        Self::Event,
        Self::Document,
        Self::Task,
        Self::Message,
        Self::Topic,
    ];

    /// Wire name (same as the serde name), e.g. `"person"`.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Person => "person",
            Self::Organization => "organization",
            Self::Project => "project",
            Self::Event => "event",
            Self::Document => "document",
            Self::Task => "task",
            Self::Message => "message",
            Self::Topic => "topic",
        }
    }

    /// schema.org alignment (AP-003 §2.2). `None` where the mapping is still 확인 필요.
    #[must_use]
    pub const fn schema_org(self) -> Option<&'static str> {
        match self {
            Self::Person => Some("schema:Person"),
            Self::Organization => Some("schema:Organization"),
            Self::Project => Some("schema:Project"),
            Self::Event => Some("schema:Event"),
            Self::Document => Some("schema:DigitalDocument"),
            Self::Message => Some("schema:Message"),
            Self::Task | Self::Topic => None,
        }
    }
}

/// Kind of a relation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
#[non_exhaustive]
pub enum RelationKind {
    /// Person → Event.
    Attends,
    /// Person → Document·Message.
    Authored,
    /// Message·Document → any.
    Mentions,
    /// Task·Document → Project.
    BelongsTo,
    /// Person → Organization·Project.
    MemberOf,
    /// Any → any.
    RelatedTo,
}

impl RelationKind {
    /// Every kind, in declaration order.
    pub const ALL: [Self; 6] = [
        Self::Attends,
        Self::Authored,
        Self::Mentions,
        Self::BelongsTo,
        Self::MemberOf,
        Self::RelatedTo,
    ];

    /// Wire name (same as the serde name), e.g. `"belongs_to"`.
    #[must_use]
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Attends => "attends",
            Self::Authored => "authored",
            Self::Mentions => "mentions",
            Self::BelongsTo => "belongs_to",
            Self::MemberOf => "member_of",
            Self::RelatedTo => "related_to",
        }
    }

    /// Domain → range rule (AP-003 §2.2), checked in the command layer only (§3.4).
    #[must_use]
    pub const fn allows(self, src: EntityKind, dst: EntityKind) -> bool {
        use EntityKind as K;
        match self {
            Self::Attends => matches!((src, dst), (K::Person, K::Event)),
            Self::Authored => matches!((src, dst), (K::Person, K::Document | K::Message)),
            Self::Mentions => matches!(src, K::Message | K::Document),
            Self::BelongsTo => matches!((src, dst), (K::Task | K::Document, K::Project)),
            Self::MemberOf => matches!((src, dst), (K::Person, K::Organization | K::Project)),
            Self::RelatedTo => true,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn domain_and_range() {
        use EntityKind as K;
        assert!(RelationKind::Attends.allows(K::Person, K::Event));
        assert!(!RelationKind::Attends.allows(K::Event, K::Person));
        assert!(RelationKind::Authored.allows(K::Person, K::Message));
        assert!(!RelationKind::Authored.allows(K::Person, K::Task));
        assert!(RelationKind::Mentions.allows(K::Document, K::Topic));
        assert!(!RelationKind::Mentions.allows(K::Person, K::Topic));
        assert!(RelationKind::BelongsTo.allows(K::Task, K::Project));
        assert!(!RelationKind::BelongsTo.allows(K::Task, K::Organization));
        assert!(RelationKind::MemberOf.allows(K::Person, K::Project));
        for a in K::ALL {
            for b in K::ALL {
                assert!(RelationKind::RelatedTo.allows(a, b));
            }
        }
    }

    #[test]
    fn as_str_matches_serde() {
        for k in EntityKind::ALL {
            assert_eq!(
                serde_json::to_string(&k).expect("ser"),
                format!("\"{}\"", k.as_str())
            );
        }
        for k in RelationKind::ALL {
            assert_eq!(
                serde_json::to_string(&k).expect("ser"),
                format!("\"{}\"", k.as_str())
            );
        }
    }

    #[test]
    fn serde_names() {
        let s = serde_json::to_string(&RelationKind::BelongsTo).expect("ser");
        assert_eq!(s, "\"belongs_to\"");
        let s = serde_json::to_string(&EntityKind::Organization).expect("ser");
        assert_eq!(s, "\"organization\"");
    }
}
