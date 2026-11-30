# Shared data and migration
001 and 002 remain authoritative for onboarding, accounts, explicit property/tenancy grants, cases, appointments, quotations, documents and invoices. 003 adds foundation relationships; 004 adds import runs and mappings; 005 separates global access administration from scoped administration. Apply in order; do not edit applied migrations.
## Relationship model
```mermaid
erDiagram
 ORGANISATION ||--o{ MEMBERSHIP : has
 ACCOUNT ||--o{ MEMBERSHIP : holds
 CUSTOMER ||--o{ PORTFOLIO : owns
 PORTFOLIO ||--o{ PORTFOLIO_PROPERTY : includes
 PROPERTY ||--o{ PORTFOLIO_PROPERTY : appears
 PROPERTY ||--o{ PROPERTY_PARTY : relates
 CUSTOMER ||--o{ PROPERTY_PARTY : participates
 PROPERTY ||--o{ ASSET : contains
 PROPERTY ||--o{ TENANCY : has
 TENANCY ||--o{ OCCUPANCY : records
 CUSTOMER ||--o{ OCCUPANCY : occupies
 REQUEST ||--o{ ASSIGNMENT : assigned
 WORKER ||--o{ ASSIGNMENT : performs
 PROPERTY ||--o{ INSPECTION : receives
 INSPECTION ||--o{ DOCUMENT_VERSION : produces
 CUSTOMER ||--o{ ENROLMENT : enrols
 ENROLMENT ||--o{ ENTITLEMENT : provides
 PROPERTY ||--o{ OBLIGATION : incurs
 OBLIGATION ||--o{ ALLOCATION_REF : allocated
 TRANSACTION_REF ||--o{ ALLOCATION_REF : references
```
## Data dictionary
| Relation (foundation schema) | Meaning / constraints |
| --- | --- |
| organisations, customers | Stable business references; customer links to organisation or account |
| memberships | Dated organisation responsibility; one current membership |
| portfolios, portfolio_properties, property_parties | Portfolio membership and dated business relationships, not access grants |
| property_programmes, assets | Overlapping sector programmes and property-scoped asset hierarchy |
| occupancies | Dated tenancy/customer/asset relationship, not a portal grant |
| workers, assignments | Staff or contractor identity and dated request responsibility |
| inspections, document_versions | Property-scoped inspection and historical document reference; no implicit publication |
| enrolments, entitlements, recurring_services | Service catalogue references and prospective delivery relationships |
| obligations, transaction_refs, allocation_refs | AUD integer cents; provider mode/account/reference uniqueness; guarded allocation ceiling; not ledger postings |
| access_administrators, access_scopes, staff_invitations | Global flag and explicit resource administration grants; single-use invitations |
| history | Immutable actor/context and selected state-change metadata |
| import_runs, import_keys | Import reconciliation evidence and source-to-target mappings |
## Import operations
Version 1 JSON envelope: version, source, records array; each record has entity, key, data, optional match_id. Canonical schemas and allowed fields are in scripts/development/import-format.mjs. Relationships use source keys. Identities and service catalogue records are lookup-only. Unknown fields, duplicates, conflicting targets and unresolved relationships reject the batch. No implicit grants or live finance references are imported.
Use pnpm foundation preview PATH, import PATH, imports, rollback RUN_ID. Preview makes no operational writes; applied batches preserve mappings and reject changed payload replays; guarded rollback refuses shared or changed targets. Examples: tests/foundation/data/valid.json and invalid.json. Never import real data. Subsequent phases own full service workflows, binary historical imports, ledger postings, settlements and sector-specific rules. The local cluster owner runs migrations and tests; hosted least-privilege role grants remain a separate activation decision. Review role grants before any hosted use.
