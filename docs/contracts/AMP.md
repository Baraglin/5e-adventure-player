# Adventure Matrix Package design

**5EAP-AMP 1.0.0** — identity and principles approved in the [ADR register](../architecture/DECISIONS.md). The [Draft 2020-12 schema](../../contracts/amp/1.0.0/schema.json) is authoritative for shape. Local qualification checks are implemented. Runtime conformance and gameplay remain pending.

## Immutable release

One closed JSON document per adventure edition. Required root groups follow. Collections may be empty where unused. Unknown fields, operations and versions fail closed.

| Fields | Contract |
| --- | --- |
| format, version, id, sha256 | Exact dispatch and logical ID. Immutable release key is (id, sha256), using [PAP canonicalization](PAP.md#integrity-and-rejection) over AMP itself excluding only root sha256 |
| source, origins, reviews | PAP format, version, adventure_id, revision, sha256 and pinned exporter commit. Per-record source mappings, classifications and review findings |
| metadata, compatibility | Title, language, party and level ranges, supported modes, single edition, exact SRD hash and rules catalogue revision |
| variables, entries, scenes, locations, npcs, dialogues | Typed defaults, explicit starts, geography, participants and conversation nodes |
| choices, triggers, requests, encounters | Player actions, event handlers, rules requests and encounter plans |
| quests, rewards, endings | Objectives, grants and terminal results |
| facts, presentations, assets, sources | Disclosure rules, audience-specific text and media, verified asset manifest and rights records |

Use globally unique opaque case-sensitive record IDs and typed local references. Keep PAP keys separately qualified as in the audit. Every origin identifies source entities, cues or section spans and classifies each mapped field as copied, adapted or generated. Mark generated expansions with rationale even when based on prose. Inventory every source decision, including omitted material and reasons. Preserve authored prerequisites, alternatives, costs, consequences and uncertainty. Record conflicts, missing DM decisions and proposed resolutions with affected IDs. Unresolved blocking findings prevent release. Retain evidence and findings per record. Apply ADR-006 once to the complete validated digest outside the hashed document. Edits require revalidation and renewed administrator approval.

Pin one compatible rules catalogue for 2014 or 2024 per release using the PAP edition policy. Reject mixed parties, implicit edition conversion and homebrew outside ADR-003. Validate custom creatures and items against edition types and permitted operations without overriding catalogue rules. New editions or edits require new digests. Sessions retain their original release. This prevents a content update from changing a pending decision.

## Execution model

The server initializes a fresh session from declared defaults and one selected eligible entry for the mode. Entries declare party and level bounds and initial scene. Persist release key, roster, controllers, decision policy and ballot state, active scene and dialogue cursor, scoped variables, facts, quest and encounter progress, reward receipts, pending requests, ordered events, recorded outcomes, command receipts, revision and terminal status separately. Never mutate the package.

- Locations describe where scenes occur. Each scene binds location, present NPCs, entry presentations, available choice IDs and triggers. NPCs link to dialogue starts. Dialogue nodes offer gated lines and replies using the same choice machinery, with explicit next node, exit to scene control or scene transfer. No inferred travel or generated replies.
- Variables have session or character scope and a boolean, bounded integer or finite enum domain. Each has one typed initial value. Clocks advance only through effects. Conditions are finite trees of all, any, unary not and typed leaves for equality, integer ordering, fact possession, mode, role, quest stage or encounter status. Operands are literals or declared scoped references. No casts, missing values or expression strings.
- Choices declare origin, authorized actor, safe label, visibility and eligibility guards and one transition. A transition declares ordered effects and exactly one continuation (scene, dialogue, resume control, rules request, encounter or ending). Effects can set variables, add integers, grant facts, advance declared quest edges, issue rewards and queue presentations. Reject conflicting writes, overflow and illegal stage changes atomically. No direct character-sheet edits.
- Requests specify a catalogue operation, actor selector, targets, typed parameters such as ability, skill and DC, and exactly one transition per possible result tag. Resolve quantities and target order explicitly. Only the pinned rules engine adjudicates rolls, saves, damage, incapacitation and character grants. Store validated outcomes including dice and deltas for replay. Invalid responses leave the request pending. Never reroll a retry.
- Encounters define participants, resolved statblock IDs where needed, counts, setup, turn authority, goals and exhaustive exits including defeat or retreat when supported. Social encounters can use dialogue alone. Quests specify starting stage, legal edges and final stages. Rewards specify recipients, catalogue grant and once-only receipt scope. Endings settle required quests and rewards, present approved epilogue and close input. No outgoing edges.

### Ordering and authority

1. Solo uses the sole player. Multiplayer applies the room's leader or voting policy to party choices and the authorized character controller to personal turns. See [party decisions](../../ARCHITECTURE.md#party-decisions). Pin roster order for group resolution. A disconnected required actor pauses input until reconnection or recorded authorized reassignment. Never assume consent. Expose only currently visible and eligible choices.
2. Serialize commands per session. Authenticate actor, deduplicate command ID against actor and payload, return prior receipt for exact retries and reject conflicts or stale revisions. Recheck context and all guards on the current snapshot. Only explicit selection fires a choice.
3. Apply effects in order to a working copy, then install the continuation. Enqueue resulting fact and quest changes in effect order, then scene entry, dialogue entry or encounter events as applicable. Process FIFO. Triggers specify event kind, subject, guard, integer priority, repeat policy and transition. For each event evaluate against current state, select the single highest eligible priority, reject ambiguous ties and consume unmatched events. Mark once-only triggers in session state. Disallow stale context handlers. Entry presentation passes the same audience checks as any other output.
4. Drain automatic events until input, suspension or closure. A pending request freezes ordinary input and queued events. Match its unique result once, follow its outcome edge before resuming the queue. Endings require no outstanding work and suppress further triggers. Commit state, receipts and authorized outputs together per command or result. On a bound violation or invalid transition roll back and flag review. Replay uses recorded event order and results. No wall-clock inference, live generative AI, scripts, dynamic evaluation or remote resolution.

## Disclosure and validation gates

Reject invalid input atomically. Hold uncertain material privately for review with record path, reason and required resolution. Only fully approved digests may be published.

| Gate | Required evidence |
| --- | --- |
| Structure and limits | Strict PAP-style decoding, closed types, exact supported versions and hashes. Enforce a pinned finite limit profile before allocation and during processing for bytes, nesting, text, records, edges, condition depth, integer ranges, media dimensions and decoded size, queued events and automatic steps per command. Reject missing profile or exceeded limits |
| References and rules | Unique IDs, matching target kinds, valid origins, entries, scopes, defaults, catalogue symbols, creature provenance, request parameters, outcome coverage and legal quest, dialogue and encounter transitions |
| Graph | Traverse from every allowed start across choices, events and outcomes. Report unreachable records, impossible guards, nonterminal states without actions, missing exits and forced loops. Block unexplained findings. Allow documented player-driven cycles with reachable exits and safe repeat effects. Reject unbounded automatic cycles |
| Privacy and security | Default private. Presentations require explicit audience (party or named participant), event, progression and fact guards. Grant facts only by declared effects. Recheck per recipient at delivery and reconnect, including labels, handouts, alt text and asset access. Never ship raw package, hidden IDs, guards or private logs. Escape inert text, reject active content, credentials and external resource instructions. Test before and after disclosure with different players and review prose for implicit spoilers |
| Rights and media | Preserve PAP credits and modification history. Require evidence for transformation and redistribution of each source, expansion and asset, plus player-accessible required notices. Bind local media by ID, SHA-256, byte length and allowed type verified from bytes. Block missing or corrupt required media. Omit optional failures only with a reviewed safe fallback |
| Playability | Explore bounded states and simulate success, failure, retries, repeated rewards, resource exhaustion, disconnects, stale commands and each ending per mode. Require reviewed witness paths and negative tests for blocked actions. Escalate inconclusive analysis to human review. Schema and finite traces cannot prove universal termination or complete playability |

## The Glass Tide — illustrative mapping only

The [pinned fixture](PAP.md) is `p-glass-tide`, 2014, PAP digest `31f93b2c8904c760b6b172662b5de88f6ad03ab081c8eaafca4ab98f0170fadc`. Use anchor names below as shorthand for resolved scene IDs. For example, archive binds `scene-003-scene-archive-encounter`. The right column consists of proposed adaptations or generated decisions requiring review.

| Authored evidence | Proposed AMP realization |
| --- | --- |
| quay opens with tuned false and tide 0. Réka offers help. The read-aloud is marked read_on_cue | Initialize party state once. Approve a quay entry cue for the passage only. Asking Réka grants first-verse knowledge. Confirm whether that suffices for the ferry song |
| investigate adds 1 and enters archive. rush goes directly to bell | Apply the increment only on investigate. Model the one brass sentinel as a social obstacle. No creature statblock is supplied |
| Song or DC 12 Charisma (Performance) opens quietly. Failure summons the keeper | Verified song knowledge bypasses the roll. On check success grant quiet access. On failure open keeper dialogue. Promising safe passage reveals the ledger. Declining leaves retreat. Review how access and promises persist |
| retrieve requires tide ≤ 1 and sets tuned true on travel to bell. At 2 the ledger sinks | Require reviewed fork access as well as the authored guard. Reveal the margin clue only on discovery. retreat returns to quay without granting the fork. Confirm the interpretation of tuned as possession |
| ring requires tuned true and leads to shelter. reconsider returns to quay | Map the double strike to a deliberate choice. Shelter preserves the village, awards one pearl and teaches the song. Review whether clue knowledge gates the choice |
| break leads to exile. Each hero saves at DC 13 Dexterity or takes 1d6 slashing | Resolve saves in roster order, no damage on success and a damage request per failure. After resolution pay the pearl once and narrate migration inland. Review total incapacitation and whether prose restricts break when tuned despite the unconditional cue |

Witness sketches: investigate → tide 1 → successful check → retrieve → tuned true → ring → shelter. Alternatively, fail the check → decline → retreat → investigate → tide 2 → retrieve disabled even with access → retreat → rush → break → resolve all saves → exile. Review repeated visits, clock bounds and reward allocation before accepting either path. These sketches are not executable content.

ADR-008 governs the complete adaptation still to be authored. Resolve open questions in that proposal and identify generated choices for release review. No adventure approval is implied.

## Contract checks and interpretation

Use [canonical encoding](CANONICAL.md), the [rules interface](CATALOGUE.md) and [offline instructions](../authoring/CLAUDE_PROJECT_INSTRUCTIONS.md). Resolve only bundled fragment references. No network lookup for schema IDs. Every record ID starts with its singular kind. Origins and findings target JSON Pointers, with / reserved for whole-document commentary. An origin covers its subtree unless a more specific pointer overrides it. Cite revision-local IDs or play.collection.key. Document generated changes to adapted records in reasons and findings. Origin records themselves need no recursive origins.

The schema checks fields, literal edition bindings, local reference syntax, tagged operations and complete outcome shapes. The qualification layer checks unique IDs, pointer and target existence, coverage, ownership, operand domains, entry ranges, guard privacy, trigger subject kinds, valid exits, reachability, clocks and catalogue compatibility. Resume returns to current input without entry events. Scene transfer clears dialogue. An exit consumes the active encounter and follows its named plan edge. Suppress guarded presentations if their post-effect guards fail. No other implicit authoring logic.

[Local profile 1.0.0](../../contracts/amp/1.0.0/test-limits.json) is provisional for controlled tests. The decoder enforces raw bytes, decoded Unicode scalars, container nesting (root one), text scalars and signed integer bounds. Schema limits individual arrays, fields and encoded media descriptors. Qualification bounds total records, graph edges including continuations, condition depth (root one), media count and static automatic paths. Content intake still needs to verify media type, decoded bytes and total media budget before display. Runtime must cap simultaneous pending requests, queue length and automatic steps per command. Refuse missing limits. Production profiles require measurements and owner approval.

Run from repository root with Node 24 and npm 11.

```sh
npm ci --ignore-scripts
npm test
node tools/amp.ts finalize /private/draft.json /private/new.amp.json
node tools/amp.ts verify /private/new.amp.json
node tools/amp.ts qualify /private/new.amp.json
node tools/amp.ts qualify /private/new.amp.json --human
```

Finalize only authorized local drafts with the 64-zero marker. Output is exclusive-create. Verify requires canonical bytes and digest. Neither command approves a release. [Sample](../../tests/amp/sample.json) is original synthetic data with simulated source hashes, for structural checks only. Cases use slash-separated paths relative to that sample, null deletes a field. Structural mutations operate on parsed data before digest checks. Integrity cases retain stale digests. Later-layer cases refresh digests. npm test also supplies isolated synthetic trust evidence. The two runtime traces remain pending.

## Qualification results

The CLI runs the existing decoder, Ajv schema and canonical integrity checks before [indexed qualification](../../tools/qualification.ts). JSON is the default output. Diagnostics contain layer, stable code, record ID, JSON Pointer path and severity. The root path is empty. Error denotes invalid input or a missing gate, review denotes unresolved analysis, and notice flags a runtime obligation. Results use deterministic layer, path, code and ID order. Human output lists issues only. Qualification exits nonzero without publication authorization. Use verify when only checking structure and integrity.

| Result | Scope |
| --- | --- |
| structural, integrity | Exact contract, tagged operations and complete outcomes, canonical bytes and digest. An early failure leaves dependent results false |
| semantic | Indexed IDs, typed links, entry and variable domains, local arithmetic bounds, quest edges, ownership, pointers, graph and scoped catalogue. Errors or review-level graph uncertainty prevent a pass |
| privateDraft | Also requires static security checks, valid source inventory, attribution and trusted private evidence for every source |
| releaseReview | Also requires redistribution clearance, reviewed disclosure and playability, verified media and no blocking findings |
| publicationAuthorized | Additionally requires trusted administrator approval matching this exact digest. This predicate does not publish |

The CLI has no authority provider. Its rights and approval gates deliberately remain closed. Only isolated tests pass trusted evidence directly, bound to the digest and source IDs. Neither declarations, hashes nor generated prose establish permission. Only user-owned originals can omit credits in this profile. Other bases require nonblank credit and notice plus external review. Media holds release pending actual byte verification. The validator cannot authenticate source artifacts, their evidence identifiers or legal claims.

### Analysis limits

- Graph traversal follows explicit control links from all entries, checks reverse paths to endings and screens constant impossibilities. Automatic chains use topological elimination excluding player selection. Forced self-entry is invalid. Potential automatic cycles and ambiguous trigger priorities need review. Player-selected retries with exits are allowed. Paths merge modes, guards and event histories. Edge or step exhaustion is inconclusive and blocks acceptance. No proof of termination, per-state reachability or gameplay is implied.
- The scoped catalogue accepts the pinned edition bindings and slice-1 operations only. Damage requires a preceding failed save. Only the treasure item template is known. Creature templates remain unsupported until pinned. No rolls, effects or character deltas are applied.
- Static checks flag active text patterns, actor-only guards on shared views and direct normalized fact disclosures without matching guards. Paraphrases, hidden context, legitimate citations and actual authorization need human and runtime review. Never interpret text as executable or fetch links.
- Runtime must recheck actual integer bounds, current quest stage, encounter context, queues and step ceilings, permissions, per-recipient projections, save outcomes, idempotent rewards, retries and recovery.

The original private Glass Tide proposal and review were available and checked in phase 1.5 outside Git. Static checks passed. Trusted rights evidence, disclosure and gameplay review, resolution of blocking findings and release approval remain outstanding. No redistribution is authorized.
