# Product specification

## Vision
Free browser-based roleplaying platform with automated DM, solo and multiplayer rooms, written narrative and selectable actions. Registered players use persistent characters; the sole administrator imports and releases adventures. Responsive desktop/tablet/mobile experience.

## Content pipeline
5EAW PAP JSON -> administrator-operated Claude Pro Project -> declarative Adventure Matrix Package (AMP, provisional name) -> deterministic validation -> admin playtest -> immutable release in R2/catalogue. Claude Pro is an offline authoring workflow, not an assumed API. Runtime requires no generative AI. Audit actual PAP contract before defining AMP; do not silently change upstream. Matrix supports scenes, locations, NPCs, dialogue, choices, conditions, effects, encounters, quests, triggers, world state, endings and assets. Validate references, reachability, termination/recovery, compatibility and integrity; reject invalid packages.

## Game runtime
Stateful narrative graph, contextual actions, skill checks, combat, NPC behavior, rewards, saves and resume. Solo is a one-player session; multiplayer supports rooms, invitations, synchronized decisions, individual actions, chat, reconnect and shared authoritative state. Prevent concurrent conflicting character progression. No claim of unrestricted human-DM improvisation.

## Rules and characters
Target full legally published SRD coverage for supported editions (2014 SRD 5.1 and 2024-based SRD 5.2.x, exact revisions to be pinned). Separate edition semantics. Character creation, standardized fillable PDF import with review, levels 1–20, multiclassing, classes/subclasses, species/races, backgrounds, feats, spells, equipment, rests, conditions, combat and death saves. Persistent character library and progression. Track coverage explicitly; do not claim completeness before verified.

## Dice
Own physical simulation for standard polyhedral dice, including percentile dice. Outcome determined from simulated resting orientation, never preselected face animation. Define initial-condition entropy, reproducibility, fairness tests, collision handling and server authority. Optional manual physical dice entry governed by room policy.

## Administration
Single owner/admin; catalogue, draft upload, validation, private playtest, publication, versioning, retirement and audit. Active games remain pinned to their original content version. No public author upload in initial scope.

## Delivery sequence
First audit PAP and prove one complete AI-free adventure through AMP and runtime; then expand rules, character lifecycle, combat, dice, multiplayer and admin release workflow. Exact milestones require owner approval. Target stack: TypeScript, Workers, Durable Objects, R2, Neon; frontend and library choices remain subject to architecture validation. Free player access is a product goal, not a guarantee of zero infrastructure cost.
