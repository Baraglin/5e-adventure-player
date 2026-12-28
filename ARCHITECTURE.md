# System architecture

Design baseline governed by [approved decisions](docs/architecture/DECISIONS.md). Specific mechanisms below are recommendations pending verification. No application or deployment is evidenced here.

## Trust boundaries and content

One serverless application. The browser sends intent and displays projections. A Worker authenticates HTTP and WebSocket entry, authorizes resources, enforces quotas and routes to application modules. Pure domain logic consumes typed data through ports. Storage, identity and transport adapters depend inward. No engine is a separate network service.

1. The administrator verifies a trusted [PAP](docs/contracts/PAP.md) selection offline. Before manually supplying permitted material to a Claude Pro Project, check third-party processing rights and remove private account information. Use versioned instructions and source keys. Treat model output as untrusted draft data. No provider credentials or live runtime model calls.
2. Run [AMP gates](docs/contracts/AMP.md#disclosure-and-validation-gates) locally and independently at trusted intake, pinning validator, edition and limits. Check source inventory, adaptations, attribution, redistribution rights and asset hashes. Keep private drafts and findings separate from public catalogue metadata. Invite-only playtests pin a draft digest and isolated test characters with no library settlement.
3. Stage verified immutable bytes under digest keys in private R2. Include asset hashes in AMP. Read back and verify before recording readiness. Apply ADR-006 with strong administrator reauthentication. In one Neon transaction compare current digest, validation evidence, rights clearance and approval, record audit and expose catalogue pointer. Retry by release and operation ID. Reconcile orphan uploads against references before cleanup. Never expose a partial release.
4. Pin release and catalogue versions at session creation. Cache verified immutable bytes server-side by digest. Fail closed on missing or corrupt required content. Enforce disclosure on every projection and asset request, including reconnect, vote labels, chat history and alternative text. Never send the full matrix or cache private views publicly. Serve required credits. Retirement prevents new starts and preserves pinned sessions unless rights or safety require suspension.

## Runtime ownership

Each session has one Durable Object (DO). Its durable transaction is the sole commit point for active play, including room membership, decisions, character working copies, event order and pending operations. Modules below compute changes only within that boundary. The coordinator accepts a command with identity, command ID, expected revision, control epoch and typed intent. It returns a receipt and recipient-specific revision delta or a safe rejection.

| Module | Exclusive responsibility |
| --- | --- |
| Session Coordinator | Validate envelope and current authority, serialize commands, apply module results atomically and persist receipts, event sequence and outbox before broadcast |
| Multiplayer decision coordinator | Membership, invitations, delegation epochs, leader checks and ballot transitions. Emit a single authorized party intent |
| Adventure Matrix Engine | Select enabled AMP edges, order events and continuations, route requests and close endings |
| Narrative and Dialogue Engine | Dialogue cursor, eligible replies and audience-filtered rendering from approved text and fact grants |
| World State Engine | Typed variable mutations, fact grants, quest stages and reward receipts. Submit character grants through Character Engine |
| Rules Engine | Sole edition-specific legality, modifiers, target numbers and outcome calculations. Return typed rulings or requests for dice |
| Character Engine | Validate builds and apply ruled character deltas and lifecycle transitions |
| Combat Engine | Initiative order, turn and action sequencing, participant and encounter status. Delegate calculations to Rules and mutations to Character |
| Physical Dice Engine | Produce and validate roll evidence for a fixed dice request. Rules alone interpret totals |

A choice can suspend on a rules request. Persist the request ID and inputs before work outside the transaction. Resume only against the matching pending state. Recheck revision after asynchronous work. Reject stale or conflicting writes, never hold a transaction across network calls. See [AMP ordering](docs/contracts/AMP.md#ordering-and-authority) for transition semantics.

## Rooms and recovery

Solo uses the same command path with one controller. Public rooms advertise safe metadata and explicit join eligibility. Private rooms require expiring, single-use, room-bound invitations stored as hashes. Joining atomically checks bans, capacity and seat assignment. Spectators cannot act. Bound, escape and authorize room chat independently of game actions.

Authenticate WebSocket upgrades and check origin, session revocation, membership and control on messages. Reauthorize after wake. Rate-limit by user and room. Match retries by actor, command ID and payload digest before checking expected revision. Return only authorized receipts. Reject reused IDs with different payloads. After receipt expiry reject old sequence numbers. Persist before acknowledging. On gaps send a fresh filtered snapshot or contiguous authorized deltas. Slow consumers resync instead of accumulating queues.

Use hibernatable sockets and persisted deadlines with alarms, avoiding polling. Persist snapshots, event tail, random evidence, ballots, authority, deadlines, receipts and pending effects. Recover by checking snapshot and replaying committed events in order without external side effects. Compact only after verified checkpoint. Test restore from encrypted versioned backups with a single fenced writer and reconciled outbox. Halt on gaps or uncertain settlement. Neon holds a rebuildable session directory, never a second live game copy.

### Party decisions

ADR-004 fixes the modes. **Proposed defaults requiring owner approval** cover all ballot rules below. Pin policy at room creation. Leader mode accepts only the current designated member. Voting covers only choices safe for the entire electorate. Private information must first be legitimately shared or the action remains personal.

- Freeze decision ID, gameplay revision, options and one vote per seated player account controlling a participating character. Exclude spectators. Reject empty electorate. Accept one authenticated final ballot per voter, including explicit abstention. Serialize ballots against decision ID and voter status independently of unchanged gameplay revision.
- Require strictly more than half of eligible accounts to respond, counting abstentions for quorum only. Close when all respond or at the persisted server deadline set by a finite room profile. At or after deadline reject ballots even if the alarm runs late. Silence contributes nothing. Unique highest positive count wins. Tie, no quorum or no votes pauses for an explicit new ballot. No leader override.
- Queue new seats until closure. Revocation, departure, reassignment or changed gameplay invalidates the ballot and requires a fresh snapshot. A disconnected required participant pauses the decision and freezes remaining time under ADR-005. Serialize timeout and disconnect by server receipt order, checking expiry first. On closure recheck eligibility and guards, commit the winner and consume the decision ID in one transaction. Duplicate closures are inert.

Recommend a bounded reconnect window followed by persistent suspension, never automatic delegation. Require authenticated character-owner consent, named delegate acceptance and room authorization. Record scope, expiry, original controller and audit event. Increment control epoch and invalidate stale commands and sockets on grant, expiry, revocation and restoration. Verify returning identity and end delegation atomically before restoring control. Keep ownership and progression rights unchanged. Leader replacement requires explicit room authorization. Final windows and replacement policy need owner confirmation.

## Character lifecycle and cross-store consistency

Neon owns library characters, ownership, revision and exclusive participation reservations. Creation and standardized fillable PDF import produce drafts. Allowlist form versions and fields, cap file and parsing work, discard active content and reject unsupported or ambiguous forms. Show normalized values and discrepancies for player confirmation. Revalidate server-side against the edition catalogue, recompute derived values and save with version checks. Never trust PDF totals.

Character handles levels 1–20, multiclass prerequisites and choices, class, subclass, background, species and feats, known and prepared spells, slots, equipment, inventory, HP, conditions, rests, XP, advancement, death saves, death and recovery through Rules. Track effect duration and provenance. Defer unresolved advancement choices to the owner.

1. Reserve the party in a Neon transaction against expected character versions and unique active reservations. Bind session ID and fencing token. Reject competing sessions and library edits. Retry the same start ID. Initialize DO once from confirmed snapshots. Reconcile stranded reservations with the DO before release, never by timeout alone.
2. During play only the DO advances working state. Separate temporary modifiers and scenario flags from eligible persistent changes. Proposed settlement includes earned XP, permanent choices, inventory consumption and grants, remaining resources, injury and death according to reviewed campaign policy. Exclude local facts, borrowed gear and temporary effects. Owner must confirm carryover and abandonment rules before persistent play.
3. Freeze play at settlement. Persist a final change set in the DO outbox. Neon atomically checks reservation, fence and base revisions, validates deltas, applies once, records a unique settlement receipt and unlocks. A lost acknowledgement replays the same ID and digest for the receipt. Mark DO settled after confirmation. Conflicts quarantine for audited reconciliation without overwrites. Recovery checks receipts before retrying or restoring old sessions. No silent loss on disconnect.

## Physical dice

Implement custom rigid-body physics for d4, d6, d8, d10, d12, d20 and percentile pairs. Rules fixes the pool before rolling. Generate server cryptographic entropy once per request, persist protected seed, engine version, geometry, tray and initial conditions. Sample independent positions without overlap, uniform rotations, linear and angular impulses. Never sample a target face.

Use numbered convex solids with calibrated mass and inertia, fixed timesteps, bounded substeps, contact detection and friction, restitution and angular collision response against tray and dice. Require sustained low linear and angular speeds, stable support and unique orientation within calibrated tolerance. Read upper face by world normal, d4 by marked upper vertex. Distinguish tens and units d10, with 00 plus 0 equal to 100. Reject cocked, escaped, overlapping, non-finite or unsettled rolls. Log invalid attempts and derive the next seed by attempt index under a finite cap. Suspend on exhaustion. No player-selected retries.

Server validates geometry, legal face, count and request binding and commits evidence once. Retry retrieves the same result. Persist enough trajectory samples for browser playback and reduced-motion text. Rendering never decides results. Floating-point contact order and rounding can diverge across engines. Test fixed-point or constrained WASM kernels against cross-runtime golden traces before promising deterministic resimulation. Until proven, replay recorded server evidence. Benchmark CPU and checkpoint bounded simulation steps before accepting Worker feasibility.

Predefine sample sizes, significance and tolerances. Test per-face frequencies, percentile independence, serial correlation, orientation bias and invalid-roll rates by geometry and engine version. Investigate failures before release. Optional room-authorized physical entries validate actor, request, count and range and record manual provenance. Never present them as simulated or independently verified.

## Identity and privacy

Compare maintained WebAuthn passkeys with external OIDC and local passwords. Prefer passkeys with multiple authenticators and hashed one-use recovery codes to reduce password and email operations. Verify browser support, stable relying-party domain and recovery usability first. OIDC can simplify recovery at the cost of provider dependence. Passwords add hashing budgets, reset delivery and abuse controls. No paid identity dependency assumed.

Neon owns accounts, verified credentials, revocable sessions, administrator grants, catalogue, review and audit. Bind registration and login to expiring one-use challenges and verify origin and relying party. Rotate opaque Secure, HttpOnly, SameSite cookies, hash tokens at rest, enforce idle and absolute expiry, CSRF checks and throttling. Recovery requires verified proof, rotates credentials and revokes sessions including sockets. Deny when authority cannot be established. Bootstrap one owner outside public signup. Require step-up for administration and recovery changes. Log actor, action, digest, time and result without secrets or private prose.

Reauthenticate for export or deletion. Export only the user's records through an expiring private download, redacting other participants and spoilers. Revoke access, fence participation, reconcile pending writes, remove identifiers and private files, pseudonymize necessary shared history and expire backups under a documented retention policy. Track deletion completion across stores and reapply tombstones after restore.

## Hosting and operating envelope

Use the qualified account subdomain `greenlakopark.workers.dev`. Proposed dedicated bindings below leave unrelated resources untouched.

| Environment | Worker | Private R2 | Neon branch |
| --- | --- | --- | --- |
| Production | 5eap | 5eap-production | production |
| Development | 5eap-dev | 5eap-development | development |

Use separate DO namespaces, secrets, origins, keys and caches. Reject mismatched bindings. Existing Neon project `5e-adventure-player` (`purple-hill-02068567`, aws-eu-central-1) stays on PostgreSQL 18 absent a verified blocker. Use branch-specific TLS bindings, restricted application DML roles and a separate migration owner inaccessible at runtime. Start with [Neon HTTP](https://neon.com/docs/serverless/serverless-driver) for bounded queries and transaction batches. Use atomic conditional writes. Evaluate request-scoped interactive connections only where needed. Consider Hyperdrive with a compatible Postgres driver only if measured latency and connection churn justify another binding. Avoid caching authority reads.

Serve fingerprinted public UI through Workers Static Assets to avoid dynamic invocations. Keep protected routes in the Worker. [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/) exempts static asset requests. [Limits](https://developers.cloudflare.com/workers/platform/limits/) list 10 ms Free CPU per invocation and 128 MB isolate memory. Do not assume physics or large validation fits. [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/) depends on requests, active duration and storage. Hibernation reduces idle duration. Batch writes and avoid chatty broadcasts. [R2](https://developers.cloudflare.com/r2/pricing/) charges for storage and operation classes. Deduplicate assets. [Neon pricing](https://neon.com/pricing) includes compute and storage. Allow [idle suspension](https://neon.com/docs/guides/scale-to-zero-guide) where supported, measure wake latency and avoid database heartbeats. Track transfer, backups and logs. Review quotas and spend alerts before rollout. Free access does not guarantee free operation.

ADR-007 profiles must bound payloads, graph size, recursion, parsing, CPU, memory, wall time, dice steps, actors, fan-out, queues, database work, retries and retention. Start local tests with one fixture, one session, one pending command and at most one retry per failed transport operation. Derive remaining caps from fixture counts and controlled stress runs before enabling each path. Reject absent limits. Reject oversized input early, roll back exhausted work and resume only from safe checkpoints. Measure peak memory, tail latency, CPU, cold starts, storage growth, messages per room and cost per completed session on target plans before setting production values.

## Rules catalogue boundary

[ADR-009](docs/architecture/DECISIONS.md#adr-009--complete-indexed-edition-isolated-and-event-driven-srd-rules-architecture) requires a qualified catalogue before production adventure execution and permits bounded local integration against pinned, explicitly supported operations. Build offline from one pinned edition at a time. Pin the resulting digest in session metadata. A trusted loader must verify bytes before sharing read-only data, bound cache size and reload on eviction. No PDF, search service, per-roll database lookup or ambient entropy belongs in Rules. Resolve events to affected IDs, then apply trusted calculations in dependency order. Character owns application of ruled changes, Combat owns turn sequencing and physical dice supplies evidence. Never interpret registry prose as instructions. Keep custom content separate from immutable official artifacts. [Current coverage](docs/srd/README.md) is incomplete.
