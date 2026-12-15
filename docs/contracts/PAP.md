# PAP compatibility audit

5EAW owns the wire format. This audit pins [5e-adventure-writer v1.1.0](https://github.com/Baraglin/5e-adventure-writer/tree/cce50d1288acefaf7a666cb1d465b7dddaf5b89e) at `cce50d1288acefaf7a666cb1d465b7dddaf5b89e`. Only `5EAW-PAP` version `1.0.0` is in scope. Release and format versions are independent.

## Verified upstream contract

Paths relative to that commit, with their roles in this audit

| Source | Authority |
| --- | --- |
| `docs/playable/README.md` | Acquisition, serialization and DM interpretation |
| `agent/playable/pap-1.0.0.schema.json` | Closed root and structural constraints, JSON Schema Draft 2020-12 |
| `agent/playable/package.py` | Compilation and cross-field validation |
| `agent/publication/policies/srd_sources.json` | Exact edition source hashes and attribution records |
| `docs/playable/tide.5eaw.json` | Synthetic 2014 fixture |
| `tests/test_playable_package.py` | Byte equality, both editions, tampering, clearance and privacy cases |

### Required root and interpretation

| Fields | Meaning |
| --- | --- |
| `format version adventure_id revision sha256` | Dispatch, selected input revision and payload integrity |
| `title language ruleset party_size level duration` | Adventure brief metadata |
| `access adjudication` | Fixed to `private-dm` and `dm` |
| `markdown sections` | Exact manuscript and ordered hierarchy with nullable parents, including material outside scenes |
| `graph creatures entry_points` | Semantic index, normalized statblocks and ordered IDs of all nonblank OPENING scenes |
| `knowledge play` | Evidence and discovery guidance, authored cues |
| `assets sources` | Optional-in-play media descriptors and provenance inventory |

Resolve opaque case-sensitive keys by (adventure_id, revision, namespace, id). Never join by position or name. Require explicit cross-revision mappings. Graph scenes, locations, NPCs, encounters, read-alouds, clues, revelations, rewards, mechanics, handouts, magic items, appendices and ambiguities share one ID space with creatures. Resolve scene, location, revelation and creature references by target type. Null means unbound and empty strings or lists carry no declaration. Graph spans must match their section's zero-based, end-exclusive manuscript Unicode code point range. Scene title and prose match heading and body. Consult full sections for excerpts.

Fact, information path and progression IDs are mutually unique and disjoint from graph and creature IDs. Facts cite entity evidence and scene components. Paths bind a fact and scenes (empty endpoint allowed). Progression connects scenes through fact dependencies and alternate path IDs. Each handout has one binding with valid fact references. Inferred dependencies indicate possible discovery only. Neither ordering nor knowledge levels grant access or create routes. Keep everything private until the DM cues a `read_on_cue` passage or clears handout access, progression and spoilers.

Creatures match the package ruleset and include defenses, movement, abilities, modifiers, traits, actions, reactions, spellcasting and source information. Keep `HOMEBREW`, `FIVEAW_HOMEBREW` and `OFFICIAL_SRD` distinct. Structured fields still contain prose. A group label cannot establish statblock identity.

### Cues and limits of automation

Standalone bold Play or Játék directives compile to `play`. Cue keys match `[a-z][a-z0-9-]{0,47}` and are unique across collections. Anchors map keys to scene IDs at both ends of a route. An option fires only on DM confirmation. Test zero or one pre-state comparison, then apply zero or one effect once on traversal. Omission means unrestricted by machine condition or no mutation respectively.

Flags use boolean eq/set. Signed integer counters and clocks also allow lte/gte and add, with at most nine digits per literal. No coercion or implicit ticks. Checks and saves carry DC and label, groups quantity and local label, damage dice and type label. The DM chooses triggers, participants, rolls, consequences and exceptions. Cycles, free actions and adventures without cues are legal. Ambiguities, prose mechanics, dialogue, reward timing and resolution text remain DM decisions. PAP supplies neither exhaustive outcomes nor session state. Direct autoplay would invent behavior.

### Integrity and rejection

The documented reader rejects duplicate keys, non-integer numeric encodings and non-finite numbers before offline schema validation. Decode UTF-8. Remove only root `sha256`. Recursively sort object keys by Unicode code point, retain array order and unnormalized Unicode. Use Python json.dumps semantics with `sort_keys=True, ensure_ascii=False, allow_nan=False, separators=(',', ':')`. Hash compact UTF-8 without BOM or trailing newline and compare lowercase SHA-256 hex. Restore the digest for canonical file encoding. Hash exact UTF-8 markdown separately against the manuscript source. The revision covers additional private inputs and cannot be reconstructed from PAP alone.

The reference validator checks parsed data. Reject schema, digest or trusted selection mismatch, duplicate or dangling identities, invalid knowledge or source bindings, wrong edition, inconsistent sections, spans or scene text, incorrect opening lists, missing populated resolution scene or resolution section, and cues differing from recompilation. Reject detected private or active strings including credential links, scripts and internal API paths. Export additionally requires complete creatures, current revision, clearance and, per acquisition policy, QA and semantic approval. Checksums prove none of those approvals.

Source IDs are unique and limited to manuscript, template and asset:, setting: or srd: categories. Asset IDs and hashes must exactly match asset sources. Preserve all claims, rights bases, hashes and credits. CC BY 4.0 requires title, creator or explicit unavailable status, source and license references, notice and modification flag. Official creatures require the pinned SRD record. Every SRD claim or srd: source must match the entire policy record with ALLOWED_SRD and CC_BY_4_0, including notice and hash. 2014 uses SRD-5.1 and 2024 uses SRD-5.2.1. Private transformation grants do not authorize redistribution.

## Proposed 5EAP intake

Accept only trusted owner selections with matching ID and revision. Enforce canonical file bytes and all checks above atomically, including equivalent section parsing and cue recompilation. Block unsupported versions or unavailable checks. Keep source private, treat strings as inert and never fetch links. Ignore absent, wrong-type or hash-mismatched optional local media. Apply [ADR-003](../architecture/DECISIONS.md#adr-003--homebrew) to custom content eligibility. Require separate distribution clearance and release-level [AMP review](AMP.md) before release. A valid PAP can remain unplayable. No importer or conformance run is claimed.
