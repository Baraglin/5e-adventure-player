# Quality and documentation obligations

Every task: inspect authoritative implementation, consumers and tests; identify impacted contracts; run native Codex targeted tests and applicable lint/type/static checks. Expand to integration, security, migration, concurrency, recovery and end-to-end checks when affected. Release qualification covers all impacted chains and critical smoke paths; broader regression for cross-cutting changes. Selected mandatory checks must pass without skips. Optional missing capability is explicitly reported; configured broken dependency fails. Reuse evidence only for identical relevant inputs and environment. Never weaken assertions, hide failures or use production databases in tests.

Required evidence: exact commit, commands, results/counts, failures/skips, environment and limitations. Add focused regression for escaped defects. Validate AMP schema and semantic graph, rules edition coverage, dice distribution and reproducibility, multiplayer authorization and race conditions, persistence recovery and upload security as applicable. No invented coverage or test counts.

Documentation is part of Definition of Done: update README, PRODUCT, architecture decisions, contracts/schemas, setup, operations, security, migrations and changelog as affected, in the same change. Current docs describe current behavior; planned features explicitly labeled. Git owns detailed history. Document public APIs, data ownership, invariants, failure modes and rollback. No credentials or generated evidence in tracked files.

Track coverage separately for each ADR-002 catalogue by source section, content ID, mechanic, implementation status, positive and negative test evidence and reviewed gaps. Start every entry unverified. Missing inventory or evidence blocks completeness claims. Apply the [slice gates](ROADMAP.md) alongside these obligations.

Run [contract checks](docs/contracts/AMP.md#contract-checks-and-interpretation) for AMP changes. Additional application gates remain pending. Do not report unrun checks as passed.

For ADR-009 run [source reconciliation, compiler, domain regressions and native benchmark](docs/srd/README.md) alongside AMP checks. Separate extraction candidates, reviewed entries, tested primitives and complete mechanical conformance. Require independent source-derived denominators, enumerated exceptions and reviewed non-mechanical justifications. Partial or unknown coverage blocks runtime implementation. Regenerate the checkpoint only after reviewing changes in pinned inputs and expected results.
