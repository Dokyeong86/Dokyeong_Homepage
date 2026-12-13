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

use crate::event::{CURRENT_SCHEMA_VERSION, Event, EventPayload, FactRef, MergeActor, OrderKey};
use crate::identity::MatchEvidence;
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

#[derive(Debug, Clone)]
struct Assertion {
    kind: EntityKind,
    provenance: Provenance,
}

#[derive(Debug, Clone)]
struct Register {
    key: OrderKey,
    value: Option<PropertyValue>,
    provenance: Provenance,
}

#[derive(Debug, Clone)]
struct RelationRecord {
    key: OrderKey,
    src: EntityId,
    dst: EntityId,
    kind: RelationKind,
    provenance: Provenance,
}

#[derive(Debug, Clone)]
struct MergeRecord {
    key: OrderKey,
    a: EntityId,
    b: EntityId,
    actor: MergeActor,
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
pub struct Graph {
    owner: OwnerId,
    events: BTreeMap<EventId, Event>,
    assertions: BTreeMap<EntityId, BTreeMap<OrderKey, Assertion>>,
    tombstones: BTreeMap<EntityId, BTreeMap<OrderKey, Provenance>>,
    restores: BTreeMap<EntityId, OrderKey>,
    properties: BTreeMap<EntityId, BTreeMap<(PropertyKey, SourceKind), Register>>,
    relations: BTreeMap<RelationId, RelationRecord>,
    removed: BTreeSet<RelationId>,
    adjacency: BTreeMap<EntityId, BTreeSet<RelationId>>,
    merges: BTreeMap<MergeId, MergeRecord>,
    reverted: BTreeSet<MergeId>,
    rejected: BTreeSet<(EntityId, EntityId)>,
    suppressions: BTreeMap<SuppressionId, (OrderKey, FactRef)>,
    lifted: BTreeSet<SuppressionId>,
    derived: OnceLock<Derived>,
}

impl fmt::Debug for Graph {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Graph")
            .field("owner", &self.owner)
            .field("events", &self.events.len())
            .field("entities", &self.assertions.len())
            .field("relations", &self.relations.len())
            .field("merges", &self.merges.len())
            .finish_non_exhaustive()
    }
}

fn ordered_pair(a: EntityId, b: EntityId) -> (EntityId, EntityId) {
    if a <= b { (a, b) } else { (b, a) }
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

/// Union-find over entity ids. The root of a component is always its smallest id (union links
/// the larger root under the smaller), so the root is the merge representative.
#[derive(Debug, Clone, Default)]
struct Dsu {
    parent: BTreeMap<EntityId, EntityId>,
}

impl Dsu {
    fn find(&mut self, x: EntityId) -> EntityId {
        let mut root = x;
        while let Some(&p) = self.parent.get(&root) {
            if p == root {
                break;
            }
            root = p;
        }
        let mut cur = x;
        while let Some(&p) = self.parent.get(&cur) {
            if p == root {
                break;
            }
            self.parent.insert(cur, root);
            cur = p;
        }
        root
    }

    fn union(&mut self, a: EntityId, b: EntityId) {
        self.parent.entry(a).or_insert(a);
        self.parent.entry(b).or_insert(b);
        let (ra, rb) = (self.find(a), self.find(b));
        if ra != rb {
            let (lo, hi) = if ra < rb { (ra, rb) } else { (rb, ra) };
            self.parent.insert(hi, lo);
        }
    }

    fn nodes(&self) -> impl Iterator<Item = EntityId> + use<> {
        self.parent.keys().copied().collect::<Vec<_>>().into_iter()
    }
}

impl Graph {
    /// Empty graph of `owner`.
    #[must_use]
    pub fn new(owner: OwnerId) -> Self {
        Self {
            owner,
            events: BTreeMap::new(),
            assertions: BTreeMap::new(),
            tombstones: BTreeMap::new(),
            restores: BTreeMap::new(),
            properties: BTreeMap::new(),
            relations: BTreeMap::new(),
            removed: BTreeSet::new(),
            adjacency: BTreeMap::new(),
            merges: BTreeMap::new(),
            reverted: BTreeSet::new(),
            rejected: BTreeSet::new(),
            suppressions: BTreeMap::new(),
            lifted: BTreeSet::new(),
            derived: OnceLock::new(),
        }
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
        self.fold(event);
        self.events.insert(event.id, event.clone());
        self.derived = OnceLock::new();
        Ok(Applied::New)
    }

    fn fold(&mut self, event: &Event) {
        let key = event.order_key();
        match &event.payload {
            EventPayload::EntityAsserted {
                entity,
                kind,
                provenance,
            } => {
                self.assertions.entry(*entity).or_default().insert(
                    key,
                    Assertion {
                        kind: *kind,
                        provenance: provenance.clone(),
                    },
                );
            }
            EventPayload::PropertySet {
                entity,
                key: prop,
                value,
                provenance,
            } => {
                let registers = self.properties.entry(*entity).or_default();
                let slot = (*prop, provenance.source().clone());
                if registers.get(&slot).is_none_or(|r| r.key < key) {
                    registers.insert(
                        slot,
                        Register {
                            key,
                            value: value.clone(),
                            provenance: provenance.clone(),
                        },
                    );
                }
            }
            EventPayload::RelationAdded {
                relation,
                src,
                dst,
                kind,
                provenance,
            } => {
                if self.relations.get(relation).is_none_or(|r| r.key < key) {
                    self.relations.insert(
                        *relation,
                        RelationRecord {
                            key,
                            src: *src,
                            dst: *dst,
                            kind: *kind,
                            provenance: provenance.clone(),
                        },
                    );
                }
                self.adjacency.entry(*src).or_default().insert(*relation);
                self.adjacency.entry(*dst).or_default().insert(*relation);
            }
            EventPayload::RelationRemoved { relations } => {
                self.removed.extend(relations.iter().copied());
            }
            EventPayload::EntitiesMerged {
                merge, a, b, actor, ..
            } => {
                if self.merges.get(merge).is_none_or(|r| r.key < key) {
                    self.merges.insert(
                        *merge,
                        MergeRecord {
                            key,
                            a: *a,
                            b: *b,
                            actor: *actor,
                        },
                    );
                }
            }
            EventPayload::MergeReverted { merges } => {
                self.reverted.extend(merges.iter().copied());
            }
            EventPayload::MergeRejected { a, b } => {
                self.rejected.insert(ordered_pair(*a, *b));
            }
            EventPayload::EntityTombstoned { entity, provenance } => {
                self.tombstones
                    .entry(*entity)
                    .or_default()
                    .insert(key, provenance.clone());
            }
            EventPayload::EntityRestored { entity } => {
                let slot = self.restores.entry(*entity).or_insert(key);
                if *slot < key {
                    *slot = key;
                }
            }
            EventPayload::FactSuppressed {
                target,
                suppression,
            } => {
                let replace = self
                    .suppressions
                    .get(suppression)
                    .is_none_or(|(old, _)| *old < key);
                if replace {
                    self.suppressions
                        .insert(*suppression, (key, target.clone()));
                }
            }
            EventPayload::SuppressionLifted { suppressions } => {
                self.lifted.extend(suppressions.iter().copied());
            }
            EventPayload::Opaque { .. } => {}
        }
    }

    // ---------------------------------------------------------------------------------------
    // Derived state
    // ---------------------------------------------------------------------------------------

    fn derived(&self) -> &Derived {
        self.derived.get_or_init(|| self.build_derived())
    }

    /// Merge components (AP-003 §3.5, revised by REVIEW-HP-022 M2) — a function of the event
    /// set, so independent of application order:
    /// 1. drop reverted edges;
    /// 2. components of the User edges alone; a rejected pair already joined by User edges is
    ///    overridden by the user's own merge and ignored;
    /// 3. add the Auto edges; every component that now contains both ends of a remaining
    ///    rejected pair has **all** its Auto edges disabled (User edges stay);
    /// 4. final components = User edges + still-active Auto edges.
    ///
    /// Returns `(parent map of the final union-find, disabled Auto edges)`.
    fn merge_components(&self) -> (Dsu, BTreeSet<MergeId>) {
        let live: Vec<(&MergeId, &MergeRecord)> = self
            .merges
            .iter()
            .filter(|(id, _)| !self.reverted.contains(id))
            .collect();
        let is_auto = |r: &MergeRecord| matches!(r.actor, MergeActor::Auto { .. });
        let mut user = Dsu::default();
        for (_, r) in live.iter().filter(|(_, r)| !is_auto(r)) {
            user.union(r.a, r.b);
        }
        let mut rejections: Vec<(EntityId, EntityId)> = Vec::new();
        for &(a, b) in &self.rejected {
            if user.find(a) != user.find(b) {
                rejections.push((a, b));
            }
        }
        let mut with_auto = user.clone();
        for (_, r) in live.iter().filter(|(_, r)| is_auto(r)) {
            with_auto.union(r.a, r.b);
        }
        let tainted: BTreeSet<EntityId> = rejections
            .iter()
            .filter_map(|(a, b)| {
                let ra = with_auto.find(*a);
                (ra == with_auto.find(*b)).then_some(ra)
            })
            .collect();
        let mut inactive = BTreeSet::new();
        let mut last = user;
        for (id, r) in live.iter().filter(|(_, r)| is_auto(r)) {
            if tainted.contains(&with_auto.find(r.a)) {
                inactive.insert(**id);
            } else {
                last.union(r.a, r.b);
            }
        }
        (last, inactive)
    }

    fn build_derived(&self) -> Derived {
        let (mut parent, inactive_auto) = self.merge_components();
        let mut diagnostics: Vec<Diagnostic> = inactive_auto
            .iter()
            .map(|merge| Diagnostic::AutoMergeRejected { merge: *merge })
            .collect();
        let nodes: Vec<EntityId> = parent.nodes().collect();
        let mut rep = BTreeMap::new();
        let mut members: BTreeMap<EntityId, Vec<EntityId>> = BTreeMap::new();
        for node in nodes {
            let root = parent.find(node);
            rep.insert(node, root);
            members.entry(root).or_default().push(node);
        }

        let suppressed = self
            .suppressions
            .iter()
            .filter(|(id, _)| !self.lifted.contains(id))
            .map(|(_, (_, target))| target.clone())
            .collect();

        for (entity, list) in &self.assertions {
            let kinds: BTreeSet<EntityKind> = list.values().map(|a| a.kind).collect();
            if kinds.len() > 1 {
                diagnostics.push(Diagnostic::KindConflict {
                    entity: *entity,
                    kinds: kinds.into_iter().collect(),
                });
            }
        }
        for (id, record) in &self.relations {
            if self.removed.contains(id) {
                continue;
            }
            for end in [record.src, record.dst] {
                if !self.assertions.contains_key(&end) {
                    diagnostics.push(Diagnostic::PendingRelation {
                        relation: *id,
                        missing: end,
                    });
                }
            }
        }
        for (entity, registers) in &self.properties {
            if !self.assertions.contains_key(entity)
                && registers.values().any(|r| r.value.is_some())
            {
                diagnostics.push(Diagnostic::PendingProperties { entity: *entity });
            }
        }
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

    /// True when the entity was asserted, is not deleted by the user, and at least one channel
    /// still asserts it.
    fn is_visible(&self, entity: EntityId) -> bool {
        let Some(assertions) = self.assertions.get(&entity) else {
            return false;
        };
        let tombstones = self.tombstones.get(&entity);
        let restore = self.restores.get(&entity);
        let user_deleted = tombstones.is_some_and(|t| {
            t.iter()
                .filter(|(_, p)| *p.source() == SourceKind::UserInput)
                .any(|(k, _)| restore.is_none_or(|r| k > r))
        });
        if user_deleted {
            return false;
        }
        // Per channel: alive when its latest assertion is newer than its latest tombstone.
        let mut latest: BTreeMap<&SourceKind, OrderKey> = BTreeMap::new();
        for (k, a) in assertions {
            latest.insert(a.provenance.source(), *k); // iteration is ascending: last = max
        }
        latest.into_iter().any(|(channel, asserted)| {
            *channel == SourceKind::UserInput
                || tombstones.is_none_or(|t| {
                    t.iter()
                        .filter(|(_, p)| p.source() == channel)
                        .all(|(k, _)| *k < asserted)
                })
        })
    }

    fn kind_of(&self, entity: EntityId) -> Option<EntityKind> {
        if self.is_suppressed(&FactRef::Kind { entity }) {
            return None;
        }
        self.assertions
            .get(&entity)
            .and_then(|a| a.values().next_back())
            .map(|a| a.kind)
    }

    fn members_of(&self, rep: EntityId) -> Vec<EntityId> {
        self.derived()
            .members
            .get(&rep)
            .cloned()
            .unwrap_or_else(|| vec![rep])
    }

    fn relation_live(&self, id: RelationId, record: &RelationRecord) -> bool {
        !self.removed.contains(&id) && self.is_visible(record.src) && self.is_visible(record.dst)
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
        let reps: BTreeSet<EntityId> = self.assertions.keys().map(|e| self.canonical(*e)).collect();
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
                let Some(record) = self.relations.get(rid) else {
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
            let mut per_channel: BTreeMap<&SourceKind, &Assertion> = BTreeMap::new();
            for a in self
                .assertions
                .get(member)
                .into_iter()
                .flat_map(BTreeMap::values)
            {
                per_channel.insert(a.provenance.source(), a);
            }
            let kind_hidden = self.is_suppressed(&FactRef::Kind { entity });
            for a in per_channel.into_values() {
                out.push(Fact::Kind {
                    entity,
                    kind: a.kind,
                    provenance: &a.provenance,
                    suppressed: kind_hidden,
                });
            }
            for ((key, channel), register) in self.properties.get(member).into_iter().flatten() {
                if let Some(value) = &register.value {
                    out.push(Fact::Property {
                        entity,
                        key: *key,
                        value,
                        provenance: &register.provenance,
                        suppressed: self.is_suppressed(&FactRef::Property {
                            entity,
                            key: *key,
                            source: channel.clone(),
                        }),
                    });
                }
            }
            for rid in self.adjacency.get(member).into_iter().flatten() {
                let Some(r) = self.relations.get(rid) else {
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
        self.rejected.iter().any(|(x, y)| {
            let (cx, cy) = (self.canonical(*x), self.canonical(*y));
            (cx == ra && cy == rb) || (cx == rb && cy == ra)
        })
    }

    /// True if the entity was asserted and is currently deleted by the user.
    #[must_use]
    pub fn is_user_deleted(&self, entity: EntityId) -> bool {
        let restore = self.restores.get(&entity);
        self.assertions.contains_key(&entity)
            && self.tombstones.get(&entity).is_some_and(|t| {
                t.iter()
                    .filter(|(_, p)| *p.source() == SourceKind::UserInput)
                    .any(|(k, _)| restore.is_none_or(|r| k > r))
            })
    }

    /// True if `merge` exists and is active (not reverted, not a rejected auto merge).
    #[must_use]
    pub fn is_merge_active(&self, merge: MergeId) -> bool {
        self.merges.get(&merge).is_some_and(|_| {
            !self.reverted.contains(&merge) && !self.derived().inactive_auto.contains(&merge)
        })
    }

    /// True if `relation` is live (added, not removed, endpoints visible).
    #[must_use]
    pub fn is_relation_live(&self, relation: RelationId) -> bool {
        self.relations
            .get(&relation)
            .is_some_and(|r| self.relation_live(relation, r))
    }

    /// True if `suppression` exists and is not lifted.
    #[must_use]
    pub fn is_suppression_active(&self, suppression: SuppressionId) -> bool {
        self.suppressions.contains_key(&suppression) && !self.lifted.contains(&suppression)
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
                        .properties
                        .get(entity)
                        .and_then(|p| p.get(&(*key, source.clone())))
                        .is_some_and(|r| r.value.is_some())
            }
            FactRef::Relation { src, dst, kind } => self
                .adjacency
                .get(src)
                .into_iter()
                .flatten()
                .filter_map(|rid| self.relations.get(rid).map(|r| (rid, r)))
                .any(|(rid, r)| {
                    r.src == *src && r.dst == *dst && r.kind == *kind && self.relation_live(*rid, r)
                }),
        }
    }

    /// Merge evidence of an edge, for display. `None` if unknown.
    #[must_use]
    pub fn merge_evidence(&self, merge: MergeId) -> Option<&MatchEvidence> {
        let key = self.merges.get(&merge)?.key;
        match &self.events.get(&key.id)?.payload {
            EventPayload::EntitiesMerged { evidence, .. } => Some(evidence),
            _ => None,
        }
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
    ) -> impl Iterator<Item = (EntityId, PropertyKey, &'a SourceKind, &'a Register)> {
        let graph = self.graph;
        self.members.clone().into_iter().flat_map(move |m| {
            graph
                .properties
                .get(&m)
                .into_iter()
                .flatten()
                .filter(move |((key, channel), r)| {
                    r.value.is_some()
                        && !graph.is_suppressed(&FactRef::Property {
                            entity: m,
                            key: *key,
                            source: channel.clone(),
                        })
                })
                .map(move |((key, channel), r)| (m, *key, channel, r))
        })
    }

    /// Resolved value of `key` across members: UserInput > Provider (latest) > Derived.
    #[must_use]
    pub fn property(&self, key: PropertyKey) -> Option<ResolvedProperty<'a>> {
        self.registers()
            .filter(|(_, k, _, _)| *k == key)
            .max_by_key(|(_, _, channel, r)| (channel_rank(channel), r.key))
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

    /// `(provider, source_id)` of every member's assertions.
    #[must_use]
    pub fn source_ids(&self) -> BTreeSet<(&'a ProviderId, &'a str)> {
        let graph = self.graph;
        self.members
            .iter()
            .flat_map(|m| {
                graph
                    .assertions
                    .get(m)
                    .into_iter()
                    .flat_map(BTreeMap::values)
            })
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
