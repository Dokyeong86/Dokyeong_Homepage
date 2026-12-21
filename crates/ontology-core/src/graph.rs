//! In-memory graph of one owner: the fold of an event set (AP-003 §3.4, §3.5, §4).
//!
//! The observable state is a function of the **set** of applied events — application order and
//! duplicates do not matter (P1·P3·P4). Every element is a state-based CRDT:
//!
//! | element | structure | rule |
//! |---|---|---|
//! | kind | all assertions | max `OrderKey` wins; >1 distinct kinds → diagnostic |
//! | property | `(entity, key, channel)` LWW register | read: UserInput > Provider (max key) > Derived |
//! | relation | OR-Set `adds` / `removed` | live = added, not removed |
//! | merge | OR-Set of edges | components of active edges; representative = min id |
//! | deletion | user: tombstone vs restore LWW; provider: per-channel LWW | user deletion wins |
//! | suppression | OR-Set | suppressed facts are hidden from views |
//!
//! Only `BTreeMap`/`BTreeSet` are used (deterministic iteration on every platform).

use std::collections::{BTreeMap, BTreeSet};
use std::fmt;
use std::sync::OnceLock;

use crate::event::{CURRENT_SCHEMA_VERSION, Event, EventPayload, FactRef, OrderKey};
use crate::identity::MatchEvidence;
use crate::plan::{ChannelState, RegisterOp};
use crate::registers::{Canonical, PropertyRow, RegisterState, RelationRow, resolve_canonical};
use crate::{
    EmailAddress, EntityId, EntityKind, EventId, MergeId, OwnerId, PropertyKey, PropertyValue,
    Provenance, ProviderId, RelationId, RelationKind, SourceKind, SuppressionId,
};

/// Why an event was not applied. A rejected event leaves the state unchanged.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum ApplyError {
    /// The event belongs to another owner (SEC-20, AP-003 §6 T2).
    #[error("event owner does not match the graph owner")]
    OwnerMismatch,
    /// Newer schema; the adapter wraps it in `Opaque` and re-applies.
    #[error("event schema version is newer than this core")]
    SchemaTooNew,
    /// Invalid payload from an untrusted source (owner/provenance mismatch, self-merge, …).
    #[error("invalid event payload")]
    InvalidPayload,
    /// Same event id, different content (protocol violation; the first one is kept).
    #[error("conflicting duplicate event id")]
    ConflictingDuplicate,
}

/// Result of a successful `apply`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Applied {
    /// First time this event id was applied.
    New,
    /// Already applied (idempotent no-op).
    Duplicate,
}

/// Neighbor search depth. Only one hop in this scope (AP-003 §4).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Depth {
    /// Direct neighbors.
    One,
}

/// Direction of a relation seen from the queried entity.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum Direction {
    /// Queried entity is the source.
    Out,
    /// Queried entity is the destination.
    In,
}

/// One neighbor (always with provenance, VISION §3).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Neighbor {
    /// Relation kind.
    pub kind: RelationKind,
    /// Neighbor (merge representative).
    pub neighbor: EntityId,
    /// Direction.
    pub direction: Direction,
    /// Relation tag.
    pub relation: RelationId,
    /// Origin of the relation.
    pub provenance: Provenance,
}

/// A fact with its origin and suppression state (AP-003 §4 `facts`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Fact<'a> {
    /// Latest kind assertion of one channel.
    Kind {
        /// Entity (component member).
        entity: EntityId,
        /// Kind.
        kind: EntityKind,
        /// Origin.
        provenance: &'a Provenance,
        /// Hidden by a suppression.
        suppressed: bool,
    },
    /// Current value of one channel's register.
    Property {
        /// Entity (component member).
        entity: EntityId,
        /// Key.
        key: PropertyKey,
        /// Value.
        value: &'a PropertyValue,
        /// Origin (its source is the channel).
        provenance: &'a Provenance,
        /// Hidden by a suppression.
        suppressed: bool,
    },
    /// A live relation touching the entity.
    Relation {
        /// Tag.
        relation: RelationId,
        /// Source.
        src: EntityId,
        /// Destination.
        dst: EntityId,
        /// Kind.
        kind: RelationKind,
        /// Origin.
        provenance: &'a Provenance,
        /// Hidden by a suppression.
        suppressed: bool,
    },
}

/// Something the user or an operator may want to know; never an error.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub enum Diagnostic {
    /// Different kinds were asserted for one entity; the latest wins.
    KindConflict {
        /// Entity.
        entity: EntityId,
        /// Distinct kinds asserted.
        kinds: Vec<EntityKind>,
    },
    /// A live relation points at an entity that was never asserted (kept as pending).
    PendingRelation {
        /// Relation.
        relation: RelationId,
        /// Missing endpoint.
        missing: EntityId,
    },
    /// Property values exist for an entity that was never asserted.
    PendingProperties {
        /// Entity.
        entity: EntityId,
    },
    /// An automatic merge edge is inactive because the user rejected the pair.
    AutoMergeRejected {
        /// Edge.
        merge: MergeId,
    },
}

/// Resolved value of a property in an entity view.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ResolvedProperty<'a> {
    /// Component member the value comes from.
    pub entity: EntityId,
    /// Value.
    pub value: &'a PropertyValue,
    /// Origin (its source is the winning channel).
    pub provenance: &'a Provenance,
}

/// Derived data, rebuilt lazily after each change.
#[derive(Debug, Default)]
struct Derived {
    /// Member → representative, for entities in a non-trivial component.
    rep: BTreeMap<EntityId, EntityId>,
    /// Representative → sorted members.
    members: BTreeMap<EntityId, Vec<EntityId>>,
    /// Facts hidden by a live suppression.
    suppressed: BTreeSet<FactRef>,
    /// Automatic merge edges disabled because their component would join a rejected pair.
    inactive_auto: BTreeSet<MergeId>,
    diagnostics: Vec<Diagnostic>,
}

/// Ontology graph of exactly one owner (SEC-20: there is no API taking two owners or graphs).
///
/// State = the register tables of AP-003 appendix A ([`RegisterState`]); events are folded by
/// applying their [`crate::plan`] operations, the same semantics PostgreSQL applies.
pub struct Graph {
    owner: OwnerId,
    events: BTreeMap<EventId, Event>,
    reg: RegisterState,
    /// Every kind ever asserted per entity — diagnostics only (not a register).
    kinds_seen: BTreeMap<EntityId, BTreeSet<EntityKind>>,
    /// Entity → relation ids touching it (index over `reg.relation_add`).
    adjacency: BTreeMap<EntityId, BTreeSet<RelationId>>,
    derived: OnceLock<Derived>,
}

impl fmt::Debug for Graph {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Graph")
            .field("owner", &self.owner)
            .field("events", &self.events.len())
            .field("entities", &self.reg.entity_kind_last.len())
            .field("relations", &self.reg.relation_add.len())
            .field("merges", &self.reg.merge_edge.len())
            .finish_non_exhaustive()
    }
}

/// Acceptance rules shared by [`Graph::apply`] and [`crate::plan`] (AP-003 §3.4, appendix A §2.1):
/// owner match (SEC-20 T2), schema version, provenance owner (T4), no self-merge/self-reject.
pub(crate) fn validate_event(owner: OwnerId, event: &Event) -> Result<(), ApplyError> {
    if event.owner != owner {
        return Err(ApplyError::OwnerMismatch);
    }
    if let EventPayload::Opaque { .. } = event.payload {
        return Ok(());
    }
    if event.schema_version > CURRENT_SCHEMA_VERSION {
        return Err(ApplyError::SchemaTooNew);
    }
    if event.schema_version == 0 {
        return Err(ApplyError::InvalidPayload);
    }
    if event
        .payload
        .provenance()
        .is_some_and(|p| p.owner() != event.owner)
    {
        return Err(ApplyError::InvalidPayload); // T4
    }
    match &event.payload {
        EventPayload::EntitiesMerged { a, b, .. } | EventPayload::MergeRejected { a, b }
            if a == b =>
        {
            Err(ApplyError::InvalidPayload)
        }
        _ => Ok(()),
    }
}

impl Graph {
    /// Empty graph of `owner`.
    #[must_use]
    pub fn new(owner: OwnerId) -> Self {
        Self::from_registers(owner, RegisterState::default())
    }

    /// Graph over register state read back from storage (e.g. the PostgreSQL projection), for
    /// queries only: it carries no events, and kind-conflict diagnostics see only the last kind.
    #[must_use]
    pub fn from_registers(owner: OwnerId, reg: RegisterState) -> Self {
        let mut adjacency: BTreeMap<EntityId, BTreeSet<RelationId>> = BTreeMap::new();
        for (id, row) in &reg.relation_add {
            adjacency.entry(row.src).or_default().insert(*id);
            adjacency.entry(row.dst).or_default().insert(*id);
        }
        let kinds_seen = reg
            .entity_kind_last
            .iter()
            .map(|(e, (_, k))| (*e, BTreeSet::from([*k])))
            .collect();
        Self {
            owner,
            events: BTreeMap::new(),
            reg,
            kinds_seen,
            adjacency,
            derived: OnceLock::new(),
        }
    }

    /// Register state (the server projection of this graph, appendix A §3).
    #[must_use]
    pub const fn registers(&self) -> &RegisterState {
        &self.reg
    }

    /// Merge representatives as stored in `entity_canonical` (non-trivial components only).
    #[must_use]
    pub fn canonical_rows(&self) -> &BTreeMap<EntityId, EntityId> {
        &self.derived().rep
    }

    /// Owner.
    #[must_use]
    pub const fn owner(&self) -> OwnerId {
        self.owner
    }

    /// Number of distinct applied events (including `Opaque`).
    #[must_use]
    pub fn event_count(&self) -> usize {
        self.events.len()
    }

    /// Applied events in id order (for re-sending, including `Opaque` ones unchanged).
    pub fn events(&self) -> impl Iterator<Item = &Event> {
        self.events.values()
    }

    fn validate(&self, event: &Event) -> Result<(), ApplyError> {
        validate_event(self.owner, event)
    }

    /// Folds `event` into the state (AP-003 §3.4: tolerant, order-independent).
    ///
    /// # Errors
    /// See [`ApplyError`]; a rejected event changes nothing.
    pub fn apply(&mut self, event: &Event) -> Result<Applied, ApplyError> {
        self.validate(event)?;
        if let Some(previous) = self.events.get(&event.id) {
            return if previous == event {
                Ok(Applied::Duplicate)
            } else {
                Err(ApplyError::ConflictingDuplicate)
            };
        }
        let plan = crate::plan::plan(self.owner, event)?;
        for op in &plan.ops {
            self.apply_op(op);
        }
        self.events.insert(event.id, event.clone());
        self.derived = OnceLock::new();
        Ok(Applied::New)
    }

    fn apply_op(&mut self, op: &RegisterOp) {
        match op {
            RegisterOp::EntityChannel {
                entity,
                state: ChannelState::Asserted { kind },
                ..
            } => {
                self.kinds_seen.entry(*entity).or_default().insert(*kind);
            }
            RegisterOp::RelationAdd {
                relation, src, dst, ..
            } => {
                self.adjacency.entry(*src).or_default().insert(*relation);
                self.adjacency.entry(*dst).or_default().insert(*relation);
            }
            _ => {}
        }
        self.reg.apply(op);
    }

    // ---------------------------------------------------------------------------------------
    // Derived state
    // ---------------------------------------------------------------------------------------

    fn derived(&self) -> &Derived {
        self.derived.get_or_init(|| self.build_derived())
    }

    fn build_derived(&self) -> Derived {
        let reg = &self.reg;
        let Canonical { rep, inactive_auto } =
            resolve_canonical(&reg.merge_edge, &reg.merge_reverted, &reg.merge_rejected);
        let mut diagnostics: Vec<Diagnostic> = inactive_auto
            .iter()
            .map(|merge| Diagnostic::AutoMergeRejected { merge: *merge })
            .collect();
        let mut members: BTreeMap<EntityId, Vec<EntityId>> = BTreeMap::new();
        for (node, root) in &rep {
            members.entry(*root).or_default().push(*node);
        }

        let suppressed = reg
            .suppression
            .iter()
            .filter(|(id, _)| !reg.suppression_lifted.contains(id))
            .map(|(_, row)| row.target.clone())
            .collect();

        for (entity, kinds) in &self.kinds_seen {
            if kinds.len() > 1 {
                diagnostics.push(Diagnostic::KindConflict {
                    entity: *entity,
                    kinds: kinds.iter().copied().collect(),
                });
            }
        }
        for (id, record) in &reg.relation_add {
            if reg.relation_removed.contains(id) {
                continue;
            }
            for end in [record.src, record.dst] {
                if !reg.entity_kind_last.contains_key(&end) {
                    diagnostics.push(Diagnostic::PendingRelation {
                        relation: *id,
                        missing: end,
                    });
                }
            }
        }
        let pending: BTreeSet<EntityId> = reg
            .property
            .iter()
            .filter(|((e, _, _), row)| row.value.is_some() && !reg.entity_kind_last.contains_key(e))
            .map(|((e, _, _), _)| *e)
            .collect();
        diagnostics.extend(
            pending
                .into_iter()
                .map(|entity| Diagnostic::PendingProperties { entity }),
        );
        diagnostics.sort();
        diagnostics.dedup();

        Derived {
            rep,
            members,
            suppressed,
            inactive_auto,
            diagnostics,
        }
    }

    fn is_suppressed(&self, fact: &FactRef) -> bool {
        self.derived().suppressed.contains(fact)
    }

    fn user_deleted(&self, entity: EntityId) -> bool {
        let restore = self.reg.user_restore.get(&entity);
        self.reg
            .user_tombstone
            .range((entity, OrderKey::MIN)..=(entity, OrderKey::MAX))
            .any(|(_, k)| restore.is_none_or(|r| k > r))
    }

    /// True when the entity was asserted, is not deleted by the user, and at least one channel
    /// currently asserts it (its latest channel event is an assertion).
    fn is_visible(&self, entity: EntityId) -> bool {
        !self.user_deleted(entity)
            && self
                .reg
                .channels_of(entity)
                .any(|(_, row)| matches!(row.state, ChannelState::Asserted { .. }))
    }

    fn kind_of(&self, entity: EntityId) -> Option<EntityKind> {
        if self.is_suppressed(&FactRef::Kind { entity }) {
            return None;
        }
        self.reg.entity_kind_last.get(&entity).map(|(_, k)| *k)
    }

    fn members_of(&self, rep: EntityId) -> Vec<EntityId> {
        self.derived()
            .members
            .get(&rep)
            .cloned()
            .unwrap_or_else(|| vec![rep])
    }

    fn relation_live(&self, id: RelationId, record: &RelationRow) -> bool {
        !self.reg.relation_removed.contains(&id)
            && self.is_visible(record.src)
            && self.is_visible(record.dst)
    }

    // ---------------------------------------------------------------------------------------
    // Queries (AP-003 §4)
    // ---------------------------------------------------------------------------------------

    /// Merge representative of `id` (smallest id of its component; `id` itself if unmerged).
    #[must_use]
    pub fn canonical(&self, id: EntityId) -> EntityId {
        self.derived().rep.get(&id).copied().unwrap_or(id)
    }

    /// View of the component of `id`, or `None` if no member is visible (deleted or pending).
    #[must_use]
    pub fn entity(&self, id: EntityId) -> Option<EntityView<'_>> {
        let rep = self.canonical(id);
        let members: Vec<EntityId> = self
            .members_of(rep)
            .into_iter()
            .filter(|m| self.is_visible(*m))
            .collect();
        if members.is_empty() {
            return None;
        }
        Some(EntityView {
            graph: self,
            id: rep,
            members,
        })
    }

    /// Visible entities whose (representative) kind is `kind`, in id order.
    pub fn entities_of_kind(&self, kind: EntityKind) -> impl Iterator<Item = EntityView<'_>> {
        let reps: BTreeSet<EntityId> = self
            .reg
            .entity_kind_last
            .keys()
            .map(|e| self.canonical(*e))
            .collect();
        reps.into_iter()
            .filter_map(|r| self.entity(r))
            .filter(move |v| v.kind() == Some(kind))
    }

    /// Live, unsuppressed relations of the component of `id` with visible endpoints, keyed by
    /// representative. Relations inside the component are skipped. Sorted by
    /// `(kind, neighbor, direction, relation)`.
    #[must_use]
    pub fn neighbors(&self, id: EntityId, depth: Depth) -> Vec<Neighbor> {
        let Depth::One = depth;
        let Some(view) = self.entity(id) else {
            return Vec::new();
        };
        let mut seen = BTreeSet::new();
        let mut out = Vec::new();
        for member in &view.members {
            for rid in self.adjacency.get(member).into_iter().flatten() {
                let Some(record) = self.reg.relation_add.get(rid) else {
                    continue;
                };
                if (record.src != *member && record.dst != *member)
                    || !seen.insert(*rid)
                    || !self.relation_live(*rid, record)
                    || self.is_suppressed(&FactRef::Relation {
                        src: record.src,
                        dst: record.dst,
                        kind: record.kind,
                    })
                {
                    continue;
                }
                let (s, d) = (self.canonical(record.src), self.canonical(record.dst));
                if s == d {
                    continue;
                }
                let (neighbor, direction) = if s == view.id {
                    (d, Direction::Out)
                } else {
                    (s, Direction::In)
                };
                out.push(Neighbor {
                    kind: record.kind,
                    neighbor,
                    direction,
                    relation: *rid,
                    provenance: record.provenance.clone(),
                });
            }
        }
        out.sort_by(|x, y| {
            (x.kind, x.neighbor, x.direction, x.relation).cmp(&(
                y.kind,
                y.neighbor,
                y.direction,
                y.relation,
            ))
        });
        out
    }

    /// Every fact of the component of `id` with its origin and suppression state: latest kind
    /// assertion per channel, current value per property channel, live relations.
    #[must_use]
    pub fn facts(&self, id: EntityId) -> Vec<Fact<'_>> {
        let Some(view) = self.entity(id) else {
            return Vec::new();
        };
        let mut out = Vec::new();
        for member in &view.members {
            let entity = *member;
            let kind_hidden = self.is_suppressed(&FactRef::Kind { entity });
            // One kind fact per channel that currently asserts the entity.
            for (_, row) in self.reg.channels_of(entity) {
                if let ChannelState::Asserted { kind } = row.state {
                    out.push(Fact::Kind {
                        entity,
                        kind,
                        provenance: &row.provenance,
                        suppressed: kind_hidden,
                    });
                }
            }
            for (key, channel, register) in self.reg.properties_of(entity) {
                if let Some(value) = &register.value {
                    out.push(Fact::Property {
                        entity,
                        key,
                        value,
                        provenance: &register.provenance,
                        suppressed: self.is_suppressed(&FactRef::Property {
                            entity,
                            key,
                            source: channel.clone(),
                        }),
                    });
                }
            }
            for rid in self.adjacency.get(member).into_iter().flatten() {
                let Some(r) = self.reg.relation_add.get(rid) else {
                    continue;
                };
                // Report each relation once, from its source side when both ends are members.
                let from_here =
                    r.src == entity || (r.dst == entity && !view.members.contains(&r.src));
                if from_here && self.relation_live(*rid, r) {
                    out.push(Fact::Relation {
                        relation: *rid,
                        src: r.src,
                        dst: r.dst,
                        kind: r.kind,
                        provenance: &r.provenance,
                        suppressed: self.is_suppressed(&FactRef::Relation {
                            src: r.src,
                            dst: r.dst,
                            kind: r.kind,
                        }),
                    });
                }
            }
        }
        out
    }

    /// Diagnostics (kind conflicts, pending references, rejected auto merges), sorted.
    #[must_use]
    pub fn diagnostics(&self) -> &[Diagnostic] {
        &self.derived().diagnostics
    }

    /// True if the user rejected merging any member of `a`'s component with any member of
    /// `b`'s component.
    #[must_use]
    pub fn is_merge_rejected(&self, a: EntityId, b: EntityId) -> bool {
        let (ra, rb) = (self.canonical(a), self.canonical(b));
        self.reg.merge_rejected.iter().any(|(x, y)| {
            let (cx, cy) = (self.canonical(*x), self.canonical(*y));
            (cx == ra && cy == rb) || (cx == rb && cy == ra)
        })
    }

    /// True if the entity was asserted and is currently deleted by the user.
    #[must_use]
    pub fn is_user_deleted(&self, entity: EntityId) -> bool {
        self.reg.entity_kind_last.contains_key(&entity) && self.user_deleted(entity)
    }

    /// True if `merge` exists and is active (not reverted, not a rejected auto merge).
    #[must_use]
    pub fn is_merge_active(&self, merge: MergeId) -> bool {
        self.reg.merge_edge.contains_key(&merge)
            && !self.reg.merge_reverted.contains(&merge)
            && !self.derived().inactive_auto.contains(&merge)
    }

    /// True if `relation` is live (added, not removed, endpoints visible).
    #[must_use]
    pub fn is_relation_live(&self, relation: RelationId) -> bool {
        self.reg
            .relation_add
            .get(&relation)
            .is_some_and(|r| self.relation_live(relation, r))
    }

    /// True if `suppression` exists and is not lifted.
    #[must_use]
    pub fn is_suppression_active(&self, suppression: SuppressionId) -> bool {
        self.reg.suppression.contains_key(&suppression)
            && !self.reg.suppression_lifted.contains(&suppression)
    }

    /// True if `fact` currently exists (used by the command layer before suppressing it).
    #[must_use]
    pub fn fact_exists(&self, fact: &FactRef) -> bool {
        match fact {
            FactRef::Kind { entity } => self.is_visible(*entity),
            FactRef::Property {
                entity,
                key,
                source,
            } => {
                self.is_visible(*entity)
                    && self
                        .reg
                        .property
                        .get(&(*entity, *key, source.clone()))
                        .is_some_and(|r| r.value.is_some())
            }
            FactRef::Relation { src, dst, kind } => self
                .adjacency
                .get(src)
                .into_iter()
                .flatten()
                .filter_map(|rid| self.reg.relation_add.get(rid).map(|r| (rid, r)))
                .any(|(rid, r)| {
                    r.src == *src && r.dst == *dst && r.kind == *kind && self.relation_live(*rid, r)
                }),
        }
    }

    /// Merge evidence of an edge, for display. `None` if unknown.
    #[must_use]
    pub fn merge_evidence(&self, merge: MergeId) -> Option<&MatchEvidence> {
        self.reg.merge_edge.get(&merge).map(|row| &row.evidence)
    }
}

/// Read view of a (merged) entity: the visible members of one component.
#[derive(Debug, Clone)]
pub struct EntityView<'a> {
    graph: &'a Graph,
    id: EntityId,
    members: Vec<EntityId>,
}

fn channel_rank(source: &SourceKind) -> u8 {
    match source {
        SourceKind::UserInput => 2,
        SourceKind::Provider(_) => 1,
        SourceKind::Derived => 0,
    }
}

impl<'a> EntityView<'a> {
    /// Representative id.
    #[must_use]
    pub const fn id(&self) -> EntityId {
        self.id
    }

    /// Visible members (sorted), including the representative if visible.
    #[must_use]
    pub fn members(&self) -> &[EntityId] {
        &self.members
    }

    /// Kind of the first member (in id order) with an unsuppressed kind — the representative's
    /// kind when it has one (AP-003 §3.5 invariant 5).
    #[must_use]
    pub fn kind(&self) -> Option<EntityKind> {
        self.members.iter().find_map(|m| self.graph.kind_of(*m))
    }

    fn registers(
        &self,
    ) -> impl Iterator<Item = (EntityId, PropertyKey, &'a SourceKind, &'a PropertyRow)> {
        let graph = self.graph;
        self.members.clone().into_iter().flat_map(move |m| {
            graph
                .reg
                .properties_of(m)
                .filter(move |(key, channel, r)| {
                    r.value.is_some()
                        && !graph.is_suppressed(&FactRef::Property {
                            entity: m,
                            key: *key,
                            source: (*channel).clone(),
                        })
                })
                .map(move |(key, channel, r)| (m, key, channel, r))
        })
    }

    /// Resolved value of `key` across members: UserInput > Provider (latest) > Derived.
    #[must_use]
    pub fn property(&self, key: PropertyKey) -> Option<ResolvedProperty<'a>> {
        self.registers()
            .filter(|(_, k, _, _)| *k == key)
            .max_by_key(|(_, _, channel, r)| (channel_rank(channel), r.ok))
            .and_then(|(entity, _, _, r)| {
                r.value.as_ref().map(|value| ResolvedProperty {
                    entity,
                    value,
                    provenance: &r.provenance,
                })
            })
    }

    /// All resolved properties, in key order.
    #[must_use]
    pub fn properties(&self) -> Vec<(PropertyKey, ResolvedProperty<'a>)> {
        let keys: BTreeSet<PropertyKey> = self.registers().map(|(_, k, _, _)| k).collect();
        keys.into_iter()
            .filter_map(|k| self.property(k).map(|p| (k, p)))
            .collect()
    }

    /// Every unsuppressed email value of every channel and member.
    #[must_use]
    pub fn emails(&self) -> BTreeSet<&'a EmailAddress> {
        self.registers()
            .filter_map(|(_, _, _, r)| match &r.value {
                Some(PropertyValue::Email(e)) => Some(e),
                _ => None,
            })
            .collect()
    }

    /// `(provider, source_id)` of every member's current channel records.
    #[must_use]
    pub fn source_ids(&self) -> BTreeSet<(&'a ProviderId, &'a str)> {
        let graph = self.graph;
        self.members
            .iter()
            .flat_map(|m| graph.reg.channels_of(*m).map(|(_, row)| row))
            .filter_map(
                |a| match (a.provenance.source(), a.provenance.source_id()) {
                    (SourceKind::Provider(p), Some(s)) => Some((p, s)),
                    _ => None,
                },
            )
            .collect()
    }

    /// True if the user rejected merging this entity with `other`.
    #[must_use]
    pub fn is_merge_rejected_with(&self, other: &EntityView<'_>) -> bool {
        self.graph.is_merge_rejected(self.id, other.id)
    }
}
