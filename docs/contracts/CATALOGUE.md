# AMP rules boundary

The [schema](../../contracts/amp/1.0.0/schema.json) defines the closed operation union. This document specifies semantics for the proposed slice-1 catalogue revision. The [domain evaluator](../../src/domain/srd/amp.ts) implements scoped proposals under the [current limitations](../srd/README.md#implementation-boundary). Resolve the exact edition, SRD version, source hash and immutable catalogue revision together. Never substitute another revision. ADR-002 requires separate 2014 and 2024 implementations. Unknown operations, unsupported edition combinations and missing templates block acceptance.

On dispatch freeze request ID, session revision, roster order, actor and target IDs, operation parameters and authoritative character versions. The server resolves selectors, never accepting client target substitutions. Return the same binding, one declared tag, per-target evidence and only the permitted typed deltas. Validate against pinned rules and current pending ID before committing once. Invalid responses remain pending. A fault is never a successful branch.

| Operation | Selection and parameters | Exhaustive routing and permitted change |
| --- | --- | --- |
| check.performance | active authorized performer, Charisma (Performance), integer DC | success or failure from edition check, unavailable if no legal performer. No character delta |
| save.dexterity | eachHero, every roster hero in order, Dexterity and integer DC | Resolve each legal save including edition-mandated automatic failures. Preserve individual results. Route once to failure if any failed, otherwise success if any resolved, unavailable only if no legal targets. No character delta |
| damage.slashing | saveFailures from immediately preceding failed group save, independent 1d6 per failed target | Require nonempty bound set, consume once. Rules applies defenses and determines HP, temporary HP, death and condition changes. incapacitated if any affected target becomes incapacitated, otherwise applied |
| party.availability | eachHero after committed consequences | available when at least one can act, otherwise none. No mutation |
| inventory.grant | partyRecipient, item template reference and quantity | granted permits the specified inventory increment only. blocked makes no change. Reward effects use the same ruling and a session receipt keyed by reward ID. Blocked rewards suspend settlement without partial grants |

Party recipient is the first entitled character in frozen roster order under the reviewed adventure allocation. Incapacity alone does not remove entitlement. No legal recipient yields blocked. A missing ruling or ambiguous eligibility suspends for review. No bypass through retry. Combat or condition changes outside this vocabulary require future contracts.

Map custom items and creatures only through pinned declarative template keys and allowed operation subsets. The proposed treasure template is an inert inventory unit without mechanical bonuses. Verify rights, edition and parameters independently. No arbitrary stat overrides. Extend through versioned catalogue manifests listing edition, source hashes, templates, operation signatures, result tags and allowed deltas. New wire shapes require a new supported schema version, matching validator, tests and explicit dispatch. Never infer support from an SRD label.
