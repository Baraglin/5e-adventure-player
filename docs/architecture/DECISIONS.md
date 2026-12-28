# Architecture decisions

Owner-approved design for phases 1.2–1.3. Approval establishes requirements only. [System design](../../ARCHITECTURE.md) and [tool choices](../../DEVELOPMENT.md) are recommendations unless specified here. [Roadmap](../../ROADMAP.md) tracks verification gates.

## ADR-001 — Adventure Matrix Package

Adopt [5EAP-AMP 1.0.0](../contracts/AMP.md) and its declarative execution principles. Pin immutable releases by digest, retain PAP provenance and generated-field traceability, and require no runtime generative AI. Formal schema delivered. Full executable conformance remains pending.

## ADR-002 — Edition coverage

Target all legally published content and mechanics of SRD 5.1 (2014) and SRD 5.2.1 (2024). Separate versioned catalogues and semantics. Reject mixed parties and implicit conversion. Track coverage by edition and verify before claiming completeness.

## ADR-003 — Homebrew

Initially support custom creatures and items only through validated declarative structures and supported rules operations. No scripts, arbitrary code or implicit overrides. Broader homebrew is deferred.

## ADR-004 — Party authority

Rooms select designated leader or player voting. Only authorized controllers direct individual characters. The [voting defaults](../../ARCHITECTURE.md#party-decisions) require owner approval before use.

## ADR-005 — Disconnection

Preserve all state and wait under room policy. Permit only explicit, recorded, authorized control reassignment and safe restoration. Ownership never transfers through delegation. No automatic AI play.

## ADR-006 — Release approval

One administrator approval covers the complete validated adventure digest. Preserve per-record provenance, classifications, findings and outstanding decisions. No separate per-record approval interaction. Blocking findings prevent publication. Any content edit invalidates approval for the edited release.

## ADR-007 — Resource budgets

Pin configurable versioned profiles with enforceable finite bounds for every validation and runtime operation. Set production budgets from measurements and provider constraints. No capacity commitment precedes evidence.

## ADR-008 — Reference adventure

Use The Glass Tide from the [pinned 5EAW v1.1.0 fixture](../contracts/PAP.md). Codex may propose missing decisions while preserving meaning, alternatives, consequences and provenance. Submit the complete adaptation with generated interpretations for administrator approval. The existing mapping is illustrative. No adaptation is approved or published.

## ADR-009 — Complete Indexed, Edition-Isolated and Event-Driven SRD Rules Architecture

**ACCEPTED.** After architecture and evidence consolidation, permit bounded local reference qualification with validated AMP, pinned supported operations and recorded or manual dice. Reject unsupported operations. Before further product implementation or production qualification, inventory and register all official content in both ADR-002 editions and implement all applicable mechanics, character lifecycle and rules-facing dice behavior. Compile separate immutable versioned artifacts with source traceability, direct indexed lookup, bounded edition-specific loading, event dispatch and incremental dependency invalidation. Require entry-level conformance and complete coverage evidence. No runtime LLM. See the [foundation gate](../../ROADMAP.md#phase-15a--mandatory-srd-foundation) and [implementation checkpoint](../srd/README.md).
