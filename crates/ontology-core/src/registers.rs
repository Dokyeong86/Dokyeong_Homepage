//! Register state — the server-side storage model of AP-003 appendix A §3, held in memory.
//!
//! [`crate::Graph`] stores exactly this state and folds events by applying the [`RegisterOp`]s of
//! [`crate::plan`], so the in-memory fold and the PostgreSQL projection share one semantics:
//! LWW registers overwrite only with a strictly larger [`OrderKey`], sets only grow. Queries read
//! only this state, so a `RegisterState` read back from PostgreSQL gives the same views
//! ([`crate::Graph::from_registers`], differential test HP-033 ③).

use std::collections::{BTreeMap, BTreeSet};

use crate::event::{FactRef, MergeActor, OrderKey};
use crate::identity::MatchEvidence;
use crate::plan::{ChannelState, RegisterOp};
use crate::{
    EntityId, EntityKind, MergeId, PropertyKey, PropertyValue, Provenance, RelationId,
    RelationKind, SourceKind, SuppressionId,
};

/// `entity_channel` row.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ChannelRow {
    /// Order key of the winning event.
    pub ok: OrderKey,
    /// Asserted (with kind) or deleted at the source.
    pub state: ChannelState,
    /// Origin.
    pub provenance: Provenance,
}

/// `property_register` row.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PropertyRow {
    /// Order key.
    pub ok: OrderKey,
    /// Value; `None` = the channel's value was cleared.
    pub value: Option<PropertyValue>,
    /// Origin.
    pub provenance: Provenance,
}

/// `relation_add` row.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RelationRow {
    /// Order key.
    pub ok: OrderKey,
    /// Source.
    pub src: EntityId,
    /// Destination.
    pub dst: EntityId,
    /// Kind.
    pub kind: RelationKind,
    /// Origin.
    pub provenance: Provenance,
}

/// `merge_edge` row.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MergeRow {
    /// Order key.
    pub ok: OrderKey,
    /// One end.
    pub a: EntityId,
    /// Other end.
    pub b: EntityId,
    /// Creator.
    pub actor: MergeActor,
    /// Evidence.
    pub evidence: MatchEvidence,
}

/// `suppression` row.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SuppressionRow {
    /// Order key.
    pub ok: OrderKey,
    /// Hidden fact.
    pub target: FactRef,
}

/// The register tables of one owner (appendix A §3), without the derived `entity_canonical`.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct RegisterState {
    /// `entity_channel` (LWW per entity and channel).
    pub entity_channel: BTreeMap<(EntityId, SourceKind), ChannelRow>,
    /// `entity_kind_last` (LWW over assertions only).
    pub entity_kind_last: BTreeMap<EntityId, (OrderKey, EntityKind)>,
    /// `user_tombstone` (set).
    pub user_tombstone: BTreeSet<(EntityId, OrderKey)>,
    /// `user_restore` (max register).
    pub user_restore: BTreeMap<EntityId, OrderKey>,
    /// `property_register` (LWW per entity, key, channel).
    pub property: BTreeMap<(EntityId, PropertyKey, SourceKind), PropertyRow>,
    /// `relation_add` (LWW per relation id).
    pub relation_add: BTreeMap<RelationId, RelationRow>,
    /// `relation_removed` (set).
    pub relation_removed: BTreeSet<RelationId>,
    /// `merge_edge` (LWW per merge id).
    pub merge_edge: BTreeMap<MergeId, MergeRow>,
    /// `merge_reverted` (set).
    pub merge_reverted: BTreeSet<MergeId>,
    /// `merge_rejected` (set of ordered pairs).
    pub merge_rejected: BTreeSet<(EntityId, EntityId)>,
    /// `suppression` (LWW per suppression id).
    pub suppression: BTreeMap<SuppressionId, SuppressionRow>,
    /// `suppression_lifted` (set).
    pub suppression_lifted: BTreeSet<SuppressionId>,
}

/// LWW write: replace only when the new order key is strictly larger (same rule as the SQL
/// `ON CONFLICT … DO UPDATE … WHERE (excluded.ok…) > (current.ok…)`).
fn lww<K: Ord, V>(
    map: &mut BTreeMap<K, V>,
    key: K,
    value: V,
    ok: OrderKey,
    ok_of: impl Fn(&V) -> OrderKey,
) {
    if map.get(&key).is_none_or(|old| ok_of(old) < ok) {
        map.insert(key, value);
    }
}

impl RegisterState {
    /// Applies one operation with the monotone, commutative semantics of appendix A §4.
    /// `RefreshCanonical` changes nothing here (components are derived from the merge tables).
    pub fn apply(&mut self, op: &RegisterOp) {
        match op {
            RegisterOp::EntityChannel {
                entity,
                channel,
                ok,
                state,
                provenance,
            } => {
                let row = ChannelRow {
                    ok: *ok,
                    state: *state,
                    provenance: provenance.clone(),
                };
                lww(
                    &mut self.entity_channel,
                    (*entity, channel.clone()),
                    row,
                    *ok,
                    |r| r.ok,
                );
                if let ChannelState::Asserted { kind } = state {
                    lww(
                        &mut self.entity_kind_last,
                        *entity,
                        (*ok, *kind),
                        *ok,
                        |r| r.0,
                    );
                }
            }
            RegisterOp::UserTombstone { entity, ok } => {
                self.user_tombstone.insert((*entity, *ok));
            }
            RegisterOp::UserRestore { entity, ok } => {
                lww(&mut self.user_restore, *entity, *ok, *ok, |r| *r);
            }
            RegisterOp::Property {
                entity,
                key,
                channel,
                ok,
                value,
                provenance,
            } => {
                let row = PropertyRow {
                    ok: *ok,
                    value: value.clone(),
                    provenance: provenance.clone(),
                };
                lww(
                    &mut self.property,
                    (*entity, *key, channel.clone()),
                    row,
                    *ok,
                    |r| r.ok,
                );
            }
            RegisterOp::RelationAdd {
                relation,
                src,
                dst,
                kind,
                ok,
                provenance,
            } => {
                let row = RelationRow {
                    ok: *ok,
                    src: *src,
                    dst: *dst,
                    kind: *kind,
                    provenance: provenance.clone(),
                };
                lww(&mut self.relation_add, *relation, row, *ok, |r| r.ok);
            }
            RegisterOp::RelationRemove { relation } => {
                self.relation_removed.insert(*relation);
            }
            RegisterOp::MergeAdd {
                merge,
                a,
                b,
                actor,
                evidence,
                ok,
            } => {
                let row = MergeRow {
                    ok: *ok,
                    a: *a,
                    b: *b,
                    actor: *actor,
                    evidence: evidence.clone(),
                };
                lww(&mut self.merge_edge, *merge, row, *ok, |r| r.ok);
            }
            RegisterOp::MergeRevert { merge } => {
                self.merge_reverted.insert(*merge);
            }
            RegisterOp::MergeReject { a, b } => {
                self.merge_rejected.insert((*a, *b));
            }
            RegisterOp::SuppressionAdd {
                suppression,
                target,
                ok,
                ..
            } => {
                let row = SuppressionRow {
                    ok: *ok,
                    target: target.clone(),
                };
                lww(&mut self.suppression, *suppression, row, *ok, |r| r.ok);
            }
            RegisterOp::SuppressionLift { suppression } => {
                self.suppression_lifted.insert(*suppression);
            }
            RegisterOp::RefreshCanonical => {}
        }
    }

    /// `entity_channel` rows of one entity.
    pub fn channels_of(
        &self,
        entity: EntityId,
    ) -> impl Iterator<Item = (&SourceKind, &ChannelRow)> {
        self.entity_channel
            .range((entity, SourceKind::UserInput)..=(entity, SourceKind::Derived))
            .map(|((_, ch), row)| (ch, row))
    }

    /// `property_register` rows of one entity.
    pub fn properties_of(
        &self,
        entity: EntityId,
    ) -> impl Iterator<Item = (PropertyKey, &SourceKind, &PropertyRow)> {
        self.property
            .range(
                (entity, PropertyKey::Name, SourceKind::UserInput)
                    ..=(entity, PropertyKey::Status, SourceKind::Derived),
            )
            .map(|((_, key, ch), row)| (*key, ch, row))
    }
}

/// Union-find over entity ids. The root of a component is always its smallest id (union links
/// the larger root under the smaller), so the root is the merge representative.
#[derive(Debug, Clone, Default)]
pub(crate) struct Dsu {
    parent: BTreeMap<EntityId, EntityId>,
}

impl Dsu {
    pub(crate) fn find(&mut self, x: EntityId) -> EntityId {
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

    pub(crate) fn union(&mut self, a: EntityId, b: EntityId) {
        self.parent.entry(a).or_insert(a);
        self.parent.entry(b).or_insert(b);
        let (ra, rb) = (self.find(a), self.find(b));
        if ra != rb {
            let (lo, hi) = if ra < rb { (ra, rb) } else { (rb, ra) };
            self.parent.insert(hi, lo);
        }
    }

    fn nodes(&self) -> Vec<EntityId> {
        self.parent.keys().copied().collect()
    }
}

/// Merge representatives (AP-003 §3.5, revised by REVIEW-HP-022 M2).
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Canonical {
    /// Member → representative for every entity in a non-trivial component, representatives
    /// included (`entity_canonical` rows). Entities not listed are their own representative.
    pub rep: BTreeMap<EntityId, EntityId>,
    /// Automatic merge edges disabled because their component would join a rejected pair.
    pub inactive_auto: BTreeSet<MergeId>,
}

/// Computes merge components from the merge tables — the `RefreshCanonical` function shared by
/// the in-memory graph and the server write path (appendix A §4 (4)). A function of the sets, so
/// independent of event order:
/// 1. drop reverted edges;
/// 2. components of the User edges alone; a rejected pair already joined by User edges is
///    overridden by the user's own merge and ignored;
/// 3. add the Auto edges; every component that now contains both ends of a remaining rejected
///    pair has **all** its Auto edges disabled (User edges stay);
/// 4. final components = User edges + still-active Auto edges.
#[must_use]
pub fn resolve_canonical(
    merge_edge: &BTreeMap<MergeId, MergeRow>,
    merge_reverted: &BTreeSet<MergeId>,
    merge_rejected: &BTreeSet<(EntityId, EntityId)>,
) -> Canonical {
    let live: Vec<(&MergeId, &MergeRow)> = merge_edge
        .iter()
        .filter(|(id, _)| !merge_reverted.contains(id))
        .collect();
    let is_auto = |r: &MergeRow| matches!(r.actor, MergeActor::Auto { .. });
    let mut user = Dsu::default();
    for (_, r) in live.iter().filter(|(_, r)| !is_auto(r)) {
        user.union(r.a, r.b);
    }
    let mut rejections: Vec<(EntityId, EntityId)> = Vec::new();
    for &(a, b) in merge_rejected {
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
    let mut inactive_auto = BTreeSet::new();
    let mut last = user;
    for (id, r) in live.iter().filter(|(_, r)| is_auto(r)) {
        if tainted.contains(&with_auto.find(r.a)) {
            inactive_auto.insert(**id);
        } else {
            last.union(r.a, r.b);
        }
    }
    let mut rep = BTreeMap::new();
    for node in last.nodes() {
        let root = last.find(node);
        rep.insert(node, root);
    }
    Canonical { rep, inactive_auto }
}
