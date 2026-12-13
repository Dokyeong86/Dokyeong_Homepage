//! Test-only crate (AP-003 appendix A §6, ADR-0011 §4.2): no library API.
//!
//! `tests/pgdiff.rs` folds proptest event sets with `ontology_core::Graph`, applies the same events
//! to PostgreSQL 17 through `ontology_core::plan` and the monotone SQL of appendix A §4, reads the
//! tables back as a `RegisterState`, and compares register state and views. It needs a database:
//! `PGDIFF_DATABASE_URL` (CI service container `rust:pgdiff`, locally
//! `bash scripts/check-local.sh pgdiff`).
