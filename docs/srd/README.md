# Edition registry checkpoint

[ADR-009](../architecture/DECISIONS.md) is mandatory. **Partial, development only.** [Progress](../../tools/srd/progress.json) records current batches and findings. Only the [bounded local qualification](../../DEVELOPMENT.md#local-reference) is authorized before full SRD qualification. See the [consolidation checkpoint](remediation.json).

## Phase 1.5A continuation

Partial at `ef77ff9`. Execution reached the session context limit before full qualification. The aggregate gate passed and unchanged-input reuse matched `2a48b848efcba1919b18a96ff38a02e42f46f82bcd7096558ef3ef2b96a5ef8e`. Scoped witnesses cover 2,596 legacy and 2,643 revised entries. Reviewed complete rows remain 32 and 170. All 3,016 historical case mappings remain intact. Resume with secondary saves and Inspiration timing relative to Discipline rerolls in the areas and weapons families. Preserve existing catalogue pins for old saves. Remaining obligations stay in the progress manifest.

## Sources and rights

[Publisher pins](../../tools/srd/sources.json) give the URLs, SHA-256 values, physical page counts, extraction hashes and license metadata. Retain the applicable notice with each distribution, indicate changes, preserve license and disclaimer links and avoid extra legal or technical restrictions on the CC material. The [license terms](https://creativecommons.org/licenses/by/4.0/legalcode) govern reuse. Changes here include extracted text, indexing, numeric normalization and translations into code. These permissions do not extend to private adventures.

This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.

This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

## Reproduce

Use Node 24, npm 11, Python 3, PyMuPDF 1.26.6, Poppler pdftotext 25.03.0 and curl. These PDF readers are local build tools only. The first build requires HTTPS access to the pinned documents. Subsequent builds reuse hash-checked files in the ignored .srd-cache directory.

```sh
npm ci --ignore-scripts
npm run srd:build
npm run srd:impact -- --aggregate
```

With the audited extraction and candidate files present, use `npm run srd:resume` in place of the full build. After reviewing intended changes, regenerate the manifest with `node tests/srd/rules.ts --record`. The ordinary test compares it byte for byte. Never treat passing partial tests as the milestone exit gate.

## What the outputs mean

Each source digest directory contains the original PDF, page geometry and styled text spans, independent raw text, audit, inventory, tables, coverage and compiled JSON named by its digest. Every page is retained. The independent pass checks alphanumeric multisets after Unicode compatibility normalization. Seven 2014 pages differ only by modifier-letter apostrophe counts in that comparison. Mapping U+02BC to U+2019 reconciles them. [Normalization](../../tools/srd/semantic.py) also compares page text in order with Poppler after compatibility normalization, apostrophe mapping, whitespace removal and contents leader folding. Original extractions stay untouched.

The semantic corpus shares body lines across overlapping records. IDs hash source digest plus one-based physical page and layout line. Spans are zero-based, end-exclusive body offsets. The [content compiler](../../tools/srd/content.ts) links the primitive digest to a source index and immutable eight-page partitions. Resolve a record by edition and ID, then load only the pages required by its span. Verify partition digests before use. Source dependencies and class progression links are separate from executable dispatch.

`source-coverage.json` tracks source records separately from heading candidates. Independent signatures count classes, class levels, spell descriptions, statblocks and magic item descriptors. Tests also reconcile the 2024 printed statblock index. Overlapping records, retained text and matching counts cannot establish a complete semantic denominator. Table bands describe layout. Only parsed rows have cell semantics. Source findings retain conflicting spell declarations and an unsigned save without choosing an interpretation.

## Implementation boundary

[Registry types](../../src/domain/srd/registry.ts) separate descriptive records from closed operation declarations. The [compiler](../../tools/srd/build.ts) checks pinned source, local anchors, normalized shapes, operation dependencies and edition. It emits per-edition primary, category, name/alias, dependency, reverse dependency, event, progression and operation indexes. Source progression keys also resolve class features and legendary action budgets. Artifacts include attribution. Reversing input order must yield identical bytes. Trusted consumers must check the digest before loading. Persist no cache-derived state.

[Rules](../../src/domain/srd/rules.ts) dispatch by operation. Score changes invalidate only dependent IDs. Table lookups cover ability modifiers and XP/proficiency thresholds. Tests cover basic d20 selection, exhaustion modifiers, critical damage dice, single-component defenses, [character HP changes](../../src/domain/srd/vitality.ts), base death saves and hit-dice recovery after a completed rest. Callers must establish applicability. The request interface returns dice requirements without entropy and checks bound recorded faces. It lacks complete effects, interrupts, rerolls, selection and adjudication. There is no complete character model, combat sequence or simulation.

[Character calculations](../../src/domain/srd/character.ts) replay up to 20 class choices at constant scores. They resolve base HP, starting saves, skill proficiency, multiclass eligibility, linked features, standard armor and separate spell and Pact Magic pools. Advancement checks XP. Training, conditional modifiers, authorized choices and completed rests are caller inputs. Select one qualified base AC formula for Unarmored Defense or Draconic Resilience. Draconic HP follows Sorcerer levels. Arcane Recovery requires completed study and either the authoritative campaign day (2014) or long-rest reset (2024). Danger Sense consumes effect visibility in 2014. Evasion modifies Dexterity saves for half damage. Ability checks take explicit Reliable Talent or Jack of All Trades elections with authoritative proficiency evidence. Other feature IDs alone grant no execution. [Fighter](../../src/domain/srd/fighter.ts) resolves class-level resource limits, rest recovery, failed-roll retries and attack counts. The caller must enforce turn ownership, eligibility and atomic resource use. Point buy uses the 2024 table only. A 2014 HP gain below one requires review. Halfling rerolls require recorded evidence and an acquired trait.

[Casting](../../src/domain/srd/casting.ts) checks class-list membership, casting time, ritual access, components, triggers and turn restrictions. [Class selection](../../src/domain/srd/character.ts) checks class-level spell rank, counts, list membership, automatic subclass grants and Wizard book membership. Fiend choices in 2014 expand eligibility only. The caller supplies authorized preparation changes, owned spells, campaign land choices and materials. Exceptions such as Magical Secrets and full level-up replacement rules remain open. A verified grant row covers access only. Source-conflicted spells block. [Cantrip proposals](../../src/domain/srd/cantrips.ts) include damage, critical dice and timed effects. Casting checks alone never verify a spell. Long casting and general interruption chains remain open.

[Support spells](../../src/domain/srd/support.ts) consume the registry policy for range, sight, target count and roll mode. Compilation and settlement reject mismatched healing modes. All selections share the staged payment and revision.

[Cure Wounds and Healing Word](../../src/domain/srd/healing.ts) resolve single-target healing with edition-specific scaling, target restrictions and bound dice evidence. The caller must establish preparation, action timing and casting permission. Slot and HP updates form one proposal.

[Travel](../../src/domain/srd/travel.ts) evaluates consecutive duration units. The 2024 terrain footnote refers to Vehicles on page 192. High Altitude refers to Travel Pace there because Extended Travel supplies the daily hour limit. The other two citations explicitly name Rules Glossary and Gameplay Toolbox. [Challenge](../../src/domain/srd/challenge.ts) resolves printed fixed XP and lair variants. The 2024 Archmage prints 8,000 XP against 8,400 at CR 12. This lookup blocks pending review. Keep the unsigned Young White Dragon save and conflicting Flaming Sphere, Mind Spike and Phantasmal Force statements unresolved.

[AMP dispatch](../../src/domain/srd/amp.ts) proposes results for the five [slice operations](../contracts/CATALOGUE.md) after qualification. Supply verified same-build artifacts, frozen roster, resolved effects, entitlement and trusted predecessor evidence. The pure `settle` reducer applies those results to a versioned domain roster, consumes the preceding failed save and records reward receipts. Pending and blocked operations leave the ledger unchanged. The caller must enforce trusted request identity, authorization, durable atomic commits and replay protection.

[Combat](../../src/domain/srd/combat.ts) consumes authoritative groups, tie decisions and legal triggers. It tracks turn costs, occupied terrain, movement and reactions. [Condition projections](../../src/domain/srd/conditions.ts) and [concentration events](../../src/domain/srd/concentration.ts) require resolved source relationships, individual damage events and game time. World geometry, general interrupts and creature behavior remain open.

[Creature calculations](../../src/domain/srd/creatures.ts) use partitioned HP, save and initiative declarations. They also resolve printed AC, movement, skills, sense ranges and defense clauses. Nonpositive rolled HP needs review. Trait tests cover breathing, breath holding, climbing, senses, pack advantage and magical and legendary resistance. [Strike proposals](../../src/domain/srd/strikes.ts) cover melee, ranged and dual-mode attacks, including range penalties and selected knockdowns. Commit against current authorized targets, including source-specific defense inputs. Riders and encounter-level conformance remain open. [Items](../../src/domain/srd/items.ts) take authoritative ownership, wearing, rest and action inputs. Resistance options use immutable IDs, expiry uses game seconds and recharge uses recorded d6 pairs for d3. Supply a single reader’s study intervals in game minutes and the campaign calendar for a century of recharge. Commit proposals atomically with the triggering action. Inventory persistence and remaining item effects are open.

[Effect transactions](../../src/domain/srd/effects.ts) take a trusted same-edition battle snapshot and expected revision. Publish only a resolved frame. Retry pending rolls against the unchanged revision with bound evidence. Supply authorized repertoire, current components, geometry in feet, defenses, attack context and legal movement costs. Advance the monotone clock in seconds and signal each turn boundary. Same-source bonuses overlap without adding. Concentration loss clears linked effects across targets. Shield interrupts hits before damage. Power Word outcomes use current HP. Supply bound Constitution saves in active effect order at the end of a stunned target’s turn. Stored multiattacks consume one action and resolve one target at a time.

[Area resolution](../../src/domain/srd/area.ts) uses point positions, per-target saves, one shared damage roll and individual defenses. Supply authoritative paths including 2014 Fireball spread, carried-object state, cover and aim. Turn advancement requests recharge evidence for an expended breath. Completed rests refresh supported pools. During the outgoing turn’s closing window, the turn owner can resolve indexed Tail Attack, Pounce and Detect options against the legendary budget before advancing. Other legendary effects remain open. World traversal, opportunity interrupts and large-creature footprints need further qualification.

[Unarmed actions](../../src/domain/srd/unarmed.ts) use the ordinary five-foot Strength profile and spend attacks individually. Extra Attack counts do not stack. Action Surge expires at the turn boundary and excludes the 2024 Magic action. Resolve 2014 grapples and shoves by opposed checks, 2024 attempts by target-selected saves. Supply authoritative free hands, distances, modifiers and legal destinations. Linked holds end on escape, release, loss of reach or grappler incapacitation. Special reach and general interruption sequencing remain open.

The turn owner supplies death-save evidence on entering a dying actor’s turn. Stabilization schedules recovery from a bound d4 in game hours. Damage cancels the deadline. Revivify requires a recorded death time, an authorized return ruling and valued diamond instances. No missing timestamp is inferred from loading a dead character.

[Falling](../../src/domain/srd/falling.ts) takes an authoritative vertical distance and landing surface. Start reactions before advancing descent once per battle round. Slow Fall, Feather Fall, the attuned ring and the 2024 liquid landing check affect committed outcomes. The world owner supplies worn instances, sensory context and landing skill modifiers.

[State witnesses](../../tests/srd/effects.ts) cover healing, restoration, speed, protection, offensive cantrips, melee, Second Wind, Tactical Shift, consumables and study. Group healing uses separate recipient rolls because the shared damage rule addresses damage. Chill Touch retains partial status pending full object recovery and attack interactions. Item transactions cover self-use and completed study intervals. Persistent storage, session authorization and general event ordering remain open.

The [historical fixture](../../tests/srd/claims.json) freezes ordered source ID hashes, claim membership (least significant bit first) and both complete ledger hashes at 78f9170. The historical fields in `source-coverage.json` reproduce that evidence exclusively. Any ID, order or regression evidence change needs explicit migration. The old suite labels cannot certify new records.

The aggregate gate writes private `reconciliation.json` matrices beside those ledgers. Every row links location, span, partition, operations, events, progression selectors, historical evidence and a review decision. Explicit publisher conflicts propagate through required mechanical edges only. The counts measure affected records, so a single conflict may have multiple links. Missing dependencies and cyclic closure are tested. Operation indexing measures direct dispatch entries separately from primary indexing or tested behavior. Positive and negative cases include cast planning, item options, movement, creature traits, strikes and series. Reviewed complete rows cover only weather stages, score costs, class hit points, spell scroll costs, coin rates, object defenses and hit points, carrying capacities, spellcasting fees and trinket outcomes corroborated by independent text extraction. The evidence ledger rejects duplicate writers and ambiguous case IDs. Spell lists, shared material rows and alternative breath modes combine their cases once per record. The aggregate gate requires distinct positive and negative case identifiers and a recorded expectation for every historical claim. A scoped witness may leave other obligations open. Never extrapolate row verification to a parent spell, class or creature. The final semantic denominator remains open.

The source compiler delegates item and table rows to independent family functions sharing validated edge insertion. Family tests rebuild those outputs from the pinned semantic input and compare rows and family-specific reverse links with the aggregate artifacts. The source compiler resolves spell operations, condition keys, skills, resistances and class capabilities before gameplay. Creature option and series handlers preserve source edge order. Each indexed action resolves only on its owning statblock. Alternative breath modes retain separate events on one source identity. After an index change regenerate with `npm run srd:resume` before local play. Old saves require the original pinned build and catalogue. Never edit their identity to bypass replay checks. The requires and consumers indexes capture reviewed mechanical edges separately from contextual links. The link set is incomplete, so changes outside narrowly isolated tests trigger aggregate qualification. [Admission](../../src/domain/srd/admission.ts) validates the snapshot and enforces pending interrupt order before the transaction clones it. The transaction owns staged state. [Projection](../../src/domain/srd/projection.ts) reads derived combat values without consuming any state. [Temporal dispatch](../../src/domain/srd/temporal.ts) selects turn deadlines by actor and round and rebuilds subscriptions from current units. Each time advance lazily indexes focused effects by owner on first expiration. This index expires with the window. Keep the bounded roster refresh for cross-unit focus and grapple changes. Typed mastery and cantrip tags are compiled vocabulary. Other source families still need consistent declarations and dependency review.

Defer full performance qualification until both inventories close. Existing primitive benchmarks use separate local Node processes, first file read with hash and parsing, process RSS and heap delta after GC, then nine timed batches of 50,000 calls after warmup. Report medians. Warm access is a Map hit. Linear comparison uses a short array. Startup and allocator noise dominate small measurements. Choose partitioning only after benchmarking the full registry under target limits.

## Resume

Review remaining wrapped and uncaptioned tables, embedded content, inline exceptions, ambiguous citations and implicit cross-references against page layouts. Split composite headings into stable semantic IDs with explicit source spans. Review each non-mechanical classification and each justified adjudication input. Complete the domain mechanics, character lifecycle, dice and AMP bindings against that inventory. Extend independent conformance and load tests through every entry and exception. No unreviewed content may enter a playable release.

`finishRest` settles hero recovery from trusted, time-aligned activity segments and ordered Hit Die evidence. It reports interruption credits through `restWindow`. For SRD 5.2.1, stage a trusted hero sleep segment with `sleepInterval` through the next interruption or wake. This breaks concentration, projects Unconscious and leaves the hero Prone at expiry. Advance the shared clock separately. No segment grants recovery by itself. Positive damage and credited interruptions end natural sleep independently of magical effects. Use `interruptRest` in record mode for SRD 5.2.1 interruptions before an hour of rest. It records the immutable prefix and wakes a sleeping hero without granting benefits. Claim mode still requires credit. Exertion triggers at the hour threshold, including across segments. World event scheduling and reduced-stat restoration remain open.

Bardic Inspiration uses timed effects, the bonus action and a Charisma-based pool. Invoke the staged D20 resolver before disclosing a legacy result or after a modern failure. The authoritative caller supplies sensory context and the exact roll evidence. Font of Inspiration changes recovery and allows modern slot exchange. Use `rollEncounterInitiative` on a fresh encounter frame to apply Superior Inspiration after all rolls and tie decisions resolve. Death saves accept bound inspiration evidence and preserve natural 1 and 20 behavior. Weapon, unarmed, creature and net attacks, shared area saves, presence saves, Medicine, opposed checks and escapes accept actor-bound Inspiration evidence. Submit the same evidence when resuming pending damage. The attack retains the bonus across defensive responses. Cantrips, Mockery and individual beams use the same evidence window. Secondary saves and further check contexts remain open. Combining an area inspiration die with a discipline reroll is rejected pending timing qualification.

Natural Recovery and Arcane Recovery share ordinary slot selection with independent class-level budgets. Supply `natural.ranks` on short rest and confirm meditation and communion with `natural.communed` for SRD 5.1. SRD 5.2.1 also permits a separate free Circle Spell cast via the natural pool at printed rank. The active land and prepared grant must match. Both Natural Recovery uses reset on long rest. Spell execution remains limited to supported effects.

SRD 5.1 Eldritch Master restores all spent pact slots at Warlock level 20. Both that rite and SRD 5.2.1 Magical Cunning consume a trusted uninterrupted minute ending at the frame clock. Magical Cunning restores up to half of Pact Magic capacity rounded up, or every spent Pact Magic slot with Eldritch Master. The rite resets only at long rest. Reject attempts with no spent slots or a mismatched class pool.

Both editions release explicitly held scene objects on unconsciousness. Each unit's `heldObjects` lists unique IDs of carried objects, excluding worn gear. The world supplies this ownership mapping. The transaction moves dropped objects to the unit position and persists Prone until standing or removal. Full equipment and inventory synchronization remains open.

`augment` resolves False Life, Expeditious Retreat, Darkvision and See Invisibility. Sight providers combine projected magical senses with intrinsic senses and world visibility. `resolveSpell` settles Aid using the strongest active increase, including expiration without a damage event.

Blur requires the sight provider to report how the attacker perceives the target. Protection from Energy contributes resistance before damage settlement for area, cantrip and creature attacks. Both effects end with concentration.

`traverse` resolves a climbing or swimming segment. The world supplies surface constraints, selected movement speed and any required Athletics check. Failed checks leave position unchanged for scenario adjudication. Spider Climb grants hands-free wall and ceiling movement at walking speed while concentration holds.

`travelGear` projects Goggles of Night, Boots of Elvenkind, Ring of Swimming and Slippers of Spider Climbing from the current worn inventory and bonds. `stealth` applies edition-specific advantage to Dexterity (Stealth) checks.

Creature traits resolve through the parent statblock. Supply flight context on opportunity crossings and distinguish web or ice costs from unrelated terrain. Web location knowledge grants no sight. Ice Walk treats the 2014 printed “extra moment” as extra movement cost in the difficult terrain clause. Parry consumes a reaction for one melee hit and reuses the same roll. Reactive refreshes that budget on every turn.

Illumination supplies local bright and dim radii before occlusion. False Appearance projects a disguise only while its stated conditions hold. Callers must distinguish sunlight from bright light and provide rocky hiding context for Stone Camouflage.

Swarm movement accepts a world-verified opening for the indexed Tiny member and permits shared occupancy in either direction. The unit projection blocks regained HP and temporary HP for swarms.

Turn boundaries process Incorporeal Movement damage from the printed average or recorded d10, then start-turn regeneration. Supply post-defense damage types, holy water provenance and vampire exposure. For Power Word Kill versus a troll’s exclusive death condition, the trusted scenario authority must choose which source clause takes precedence. The pending request commits nothing. Only a matching ruling may resume the cast within the same session revision.

Font of Magic uses the indexed Creating Spell Slots table. The `created` slot pool tracks available temporary slots separately from ordinary and Pact expenditures. Sorcerous Restoration applies automatically in 2014 and by explicit short-rest choice in 2024. Lay on Hands tracks pool expenditure by Paladin level. Legacy poison choices select a linked dose or disease by effect index within the revision. Modern choices select condition IDs.

Class movement and saving throw proficiencies derive from the current progression and equipment. Supply the resulting speed to the unit. Acrobatic segments cover movement only, so the world must resolve unsupported endpoints. Failed area saves support Monk rerolls with mandatory replacement and point expenditure. Legacy Ki recovery requires 30 minutes of meditation within recorded light activity. Champion recovery runs at turn start, with Defy Death only in 2024. Elusive suppresses attack advantage while the Rogue remains capable.

Uncanny Dodge halves the hit before defenses. For mixed damage with several odd components, the scenario assigns residual points explicitly by component index. Monk recovery distinguishes a selected legacy effect from removal of a modern condition at turn end.

`provision` settles one day of intake in ounces and US fluid ounces. Supply consecutive day identifiers and hazard ordering. Legacy quantities between printed ration bands require explicit classification. Track locked Exhaustion by cause until full intake. Apply the day settlement before claiming corresponding recovery on a rest.

`rays` uses separate indexed attack and damage evidence for Eldritch Blast, Scorching Ray and Guiding Bolt. An incomplete sequence commits no frame. Guiding Bolt and Vicious Mockery affect the next eligible attack roll, including misses, and expire at their respective turn boundaries.

Magic Missile assigns simultaneous darts and settles Shield before damage. The trusted scenario must resolve the shared versus individual d4 and damage-source grouping questions. The source gives damage per dart and simultaneous timing. The grouping decision affects resistance rounding and concentration checks.

Object profiles resolve material AC and printed or rolled section HP. Load limits use ounces and effective size. Weather stages use session seconds, recorded d4 delays and edition-specific exposure events. The world must supply initial conditions, order simultaneous changes and ends, and adjudicate gradual restoration. These table tests do not qualify the full spell or Bag of Tricks.

Bag of Tricks draws bind an edition-specific stat block, spend the action and track companions through zero HP and calendar dawn. The turn coordinator supplies the owner's closing boundary for modern companions. Orders and natural behavior still require creature action resolution. Coverage counts the draw rows only.

Coin settlement uses integer copper values compiled from the edition's printed rates. Parties supply exact tender and change from separate purses. The operation validates both balances before returning either update.

Character armor changes consume evidence of uninterrupted dressing time or a shield action supplied by the turn owner and recompute defense. Legacy assisted doffing halves elapsed time for suits. The legacy shield table specifies one action and provides no fractional action procedure.

At 2024 character creation the optional d100 trinket grant records its source row through advancement. The trusted creation workflow supplies roll evidence before level advancement. World stocking uses the same lookup without granting a character item. Descriptions remain inert.

Legacy trap tables provide indexed guidance for authored levels and danger bands. The scenario selects exact DCs or attack bonuses. Mundane Dexterity or Constitution saves for half damage use the shared area resolver. Attack tests return hit evidence for further resolution. This does not qualify every trap or rider.

Character load and team cargo accept an optional purse alongside non-coin ounces. Compare all denominations together at 50 coins per pound. Re-evaluate using the returned purses after settlement.

SRD 5.2.1 passenger booking uses the ship's existing crew and cargo checks. Supply occupied places, accommodation mode and Small or Medium travelers. Settlement covers whole days at printed defaults or an explicitly agreed daily price per traveler. Commit the returned occupancy and purses together. Other sizes require adjudication. Older saves require the original pinned catalogue.

Transport purchases settle printed prices. Teams use unique animal instances, printed capacity and vehicle tare in ounces. Vessel speed uses quarter miles per hour. The scenario supplies current, propulsion, crew and berth conditions. Modern hull repairs settle labor and materials together. Eligibility for upstream towing, animal behavior and exceptional vessel configurations still need scenario decisions.

Food, lodging and service rows use printed billing units and settle against separate purses. Skilled pay and legacy aristocratic living costs are minima. Modern spellcasting fees require a qualifying settlement and explicit component cost. The modern food table retains its continuation coordinates after the intervening ship table.

Modern inscription uses a dedicated project budget, trusted workdays, a validated daily repertoire and matching component sets. Completion debits the budget and consumed components and records spell statistics. Brewing spends Herbalism Kit materials. Scroll activation and scheduling conflicts across projects remain separate checks.

Modern workshop projects use fixed equipment prices, half-cost materials in whole copper and eight-hour shifts. Final labor is expressed in worker-minutes divided by simultaneous workers. Trusted rulings bind unlisted tools and additional assistants to the item and tool. Variable prices, ammunition subtypes and magical items do not use this work path.

Ordinary melee weapon attacks share attack spending, conditions, reactions and damage with unarmed attacks. Inputs include validated hands, mounted status and proficiency from equipment. The two editions retain different Heavy and lance rules. Base attacks are partial weapon evidence while mastery, rider and inventory interactions remain open.

Ordinary ranged and thrown attacks track range disadvantage, hand use, weapon-instance loading, ammunition and thrown inventory. The trusted world supplies nearby threats, landing points and post-combat search time. Search recovers half of each expended ammunition type, rounded down. Legacy net handling and weapon mastery remain outside these attack paths.

Nets consume thrown inventory. Legacy nets use one ranged attack and modern nets replace one attack with a Dexterity save. The scenario locates misses. Escape releases a recoverable net with its remaining durability. Confirmed hits on the net use edition-specific damage rules. Simultaneous automatic success and failure require adjudication.

Modern mastery choices are keyed by acquired class feature. Level growth preserves selections. A completed long rest can replace one Fighter or Barbarian selection per feature and refresh Paladin, Ranger or Rogue choices within proficiency. Ordinary attacks resolve all eight printed mastery properties, including immediate Cleave and the Light extra attack. Weapon substitutions, exceptional action sources and further interactions still require conformance.

Ordinary weapon attacks support Fighter style bonuses, legacy Great Weapon Fighting replacement evidence and modern minimum die choices. Light attacks use distinct instances and require opposite hands for legacy melee weapons. Tactical Master substitutions require the acquired feature and a mastered weapon. Fighting Style selections are keyed to the granting feature.

Champion critical thresholds apply to personal weapon and unarmed attack rolls. Additional Fighting Style unlocks at the edition's subclass level and cannot duplicate an existing style.

For a modern long rest, submit each qualifying interruption through `interruptRest` at the triggering boundary before applying its effects. The character retains the exact credited prefix. Resuming requires that prefix, all intervening credits and the extra rest time. The ordinary short-rest resource and Hit Die path handles the credit.

Modern Invulnerability grants one minute of projected all-damage resistance. Longevity uses physical age, prior doses and recorded percentile/d6 evidence. Vitality ends Poisoned, clears removable exhaustion and maximizes short-rest Hit Dice for 24 hours. Both Vitality and rests respect the explicit malnutrition and dehydration removal restrictions.

Shatter checks inorganic composition in 2014 and creature type in 2024. Eligible nonmagical objects share the damage roll. Cone of Cold marks only creatures killed by the spell. A trusted world event resolves thawing, with no automatic resurrection.

Thunderwave uses an oriented cube with its origin on a face. Failed saves and unsecured objects entirely inside the volume trigger physical displacement. The world supplies obstruction rulings and routes the 300-foot sound event.

Creature attacks recognize printed feet and abbreviated range variants. Legacy prone-only actions require a currently Prone creature before dice are requested.

Legacy creature grapples bind printed escape DCs, size limits, restraint and grip capacity. Dragging halves eligible legacy speed while modern dragging charges additional movement. Compound riders require separate bindings.

Resolve pending magmin and mephit deaths through `deathBurst` before advancing the frame. The transition guard reports `BURST_PENDING:<actor>`. Simultaneous deaths use initiative order as a deterministic tie-break. Retry pending evidence against the same revision. A resolved burst consumes that death and can trigger another. Legacy Dust Mephit blindness permits one optional `clearDust` attempt on each affected turn.

For legacy venom, a save that negates damage precedes the poison dice. Some attacks instead deal their full damage and use the save only for the Poisoned condition. At turn end, supply one entry per unexpired repeat save in effect order. Optional poison and legacy Blindness/Deafness saves accept `null` to decline. Removing the source condition also removes any healing restriction bound to it.

Acid Splash uses one or two nearby targets in 2014 and a five-foot sphere in 2024. Inflict Wounds uses the single melee attack path in `rays` for 2014 and the Constitution save path in `inflictWounds` for 2024. The world supplies touch reach and unobstructed paths.

For Color Spray in 2014, supply the eligible creatures in increasing HP order, explicitly breaking ties. One round expires at the start of the caster’s next turn. The 2024 version requests Constitution saves and ends at the end of that turn. Blindness/Deafness tracks repeat saves per affected target, optional in 2014 and mandatory in 2024.

Goodberry consumption requires world-confirmed access to the holder’s batch. Interpret one day of nourishment as full food for the declared daily intake interval. Water remains separate. Report the matching day to `provision` before advancing to another intake interval. Legacy expiry leaves inert berries, while modern expiry removes them.

Travel gear uses the current worn instances and bonds. Legacy Manta Ray hood changes cost an action and follow the item instance. Modern underwater breathing and the 60-foot swim speed require attunement. Attuned Swimming and Climbing gloves add five to relevant Athletics checks. They remove extra movement cost in 2014 and grant speeds equal to Speed in 2024.

Cloak of Elvenkind uses the same legacy hood action. Its 2014 benefits apply to hiding and visual detection. In 2024 it affects Stealth and checks to perceive the wearer across senses. Eyes of the Eagle require attunement only in 2014 and support distant detail in clear sight down to two feet across. A successful check remains separate from that visual capability.

`gearCheck` applies Eyes of Minute Seeing to examination within one foot (2014 requires visual search or object study, 2024 also grants Darkvision there). Worn 2024 Gloves of Thievery conceal the gloves themselves and add five to Sleight of Hand. Travel gear rejects overlapping eyewear or glove pairs. The 2014 Ring of Water Walking permits standing and walking on a liquid surface at ground movement cost. The scenario supplies the surface and hazards. The 2024 ring requires a separate spell and gets no passive benefit.

Restoration traits interrupt at death in initiative order. The world supplies the death plane, killer’s Bless state, anchor availability and legal return site. Recorded dice set delays. Resolved prevention events identify the exact edition’s spell or Holy Water. A new body is stored on the death record with its location, timestamp and restored health. The old initiative slot stays dead and cannot be revived after replacement. Same-body returns restore that slot directly. The 2024 mummy heart takes only Fire damage and destruction before the deadline cancels rebuilding. The 2014 anchor check uses its state at death. These timing interpretations require interaction review alongside the wider resurrection rules.

Sight providers distinguish bright light from sunlight. Bright light penalizes Cloaker attacks in both editions and sight-based Perception only in 2014.

Aggressive, Charge and Bubble Dash use an action-specific movement allowance. The world supplies hostility, sensory contact, legal paths and submersion. Charge checks straight-line progress. Bubble Dash suppresses opportunity attacks on its own crossing only. Pass the bound seahorse statblock and action cost to the crossing check.

2024 Nimble Escape, Shadow Stealth and Cunning Action consume the bonus action. Eligible hiding uses the resolved cover and enemy sight supplied by the world. The Stealth total sets the search DC. Hiding grants a distinct source of Invisible until discovery, excessive noise, an attack roll, verbal casting or voluntary release. The world supplies resolved enemy search totals and noise events. In 2014 the same traits use individual observer contests. The scenario supplies suitability, clear sight, noise and resolved Perception. A passive tie exposes a newly hiding creature, while a tied active search preserves existing concealment. This tie interpretation follows the contest rule. An attack uses the pre-roll visibility and reveals even on a miss.

Snow and underwater camouflage require explicit Stealth context. Agile uses the mover’s bound statblock and enemy relationship. Divine Awareness consumes trusted audibility and lie determinations and records only detected statement IDs on the listener. Recipient projection must keep this knowledge private.

Death Throes shares the mandatory death queue. Legacy Balor weapons become unusable and eligible objects ignite. Modern Fire and Force damage use independent evidence and defenses, then a single hit for concentration. Successful saves halve each component before resistance. The world supplies the same planar destination evidence as other instant returns.

2024 Fire Aura resolves at turn end before the next creature’s Burning damage. The source is outside its own emanation. Use the aura target map for deliberate selections and include every exposed creature for mandatory effects. Supply obstruction, defenses, submersion and recorded dice separately. The Burning hazard uses creature turn starts and explicit world turns for objects. Dousing, submersion and suffocation end burning. Rolling on the ground costs an action and applies Prone.

2014 Heated Body and Balor contact use a mandatory damage response after a qualifying hit and before death events. Explicit touches use the same response. The legacy Balor aura uses turn start, excludes carried and worn objects from ignition and does not apply the 2024 Burning hazard.

Fire Form uses the world’s occupied-space segment to track first entry per creature per turn. Both editions allow one-inch passages. The 2014 ongoing fire requires an action to douse and uses its own d10. The 2024 entry hit does not itself ignite the target.

Water Form permits hostile overlap and one-inch clearance. For straight burrowing segments the world supplies material, magic and workmanship. Earth Glide leaves no disturbance. Tunneler records a ten-foot-diameter tunnel and halves Burrow Speed through solid rock.

Water Susceptibility tracks movement in water across segments. End each segment at or before the next five-foot boundary. Swimming supplies exposure automatically. For other movement the world identifies wet segments. Whole gallons use the splash operation. Resolve each increment separately, with fixed 2014 damage or recorded 2024 dice.

Absorption requires a matching unconditional immunity in the same statblock. Apply healing to the adjusted component before immunity and before unrelated components reduce HP. Maximum HP and healing suppression still apply.

When a strike displaces a target, the world supplies the legal endpoint and whether an obstruction curtailed movement. The attack checks the size cap, direction and distance, then releases out-of-reach holds. Hammer Throw can also move an object. Burn ignites creatures and flammable objects, including carried objects.

Touch attacks preserve each source’s ignition exclusions and timing. Legacy Fire Elemental fire ticks at turn start, Magmin fire at turn end. The 2024 Magmin excludes worn or carried objects. Legacy object turns must supply the matching damage phase.

Pirate Rapier advantage is spent on the next attack roll and expires at the current turn end. Pass submersion separately from independent resistance. Dragon Turtle Bite ignores only the former for its Fire component.

The 2014 Violet Fungus commits its d4 count before target selection. Hits and misses each consume one stored Rotting Touch attempt.

Melee-only Multiattack uses the owner’s printed melee attacks, including the melee use of dual-mode weapons. The Lizardfolk sequence removes used weapons. Choosing an alternate ranged sequence fixes its mode and count even when the same weapon permits melee attacks.

The 2014 Gladiator chooses three melee attacks or two ranged spear attacks. Shield Bash requires a Strength save only for Medium or smaller targets. A thrown spear cannot use two-handed melee damage.

Both legacy Veteran variants can add one Shortsword strike when the world confirms the weapon is drawn and the actor selects it. A drawn second weapon prevents two-handed Longsword attacks in that sequence.

In SRD 5.1 the Dragon Turtle may replace both Claws with one Tail. Bite leaves that choice open. A failed DC 20 Strength save against Tail permits up to 10 feet of outward movement and knocks the creature prone. The Giant Crocodile’s Tail excludes targets it grapples, so a successful Bite hold requires another Tail target.

Multiattack tracks fixed and interchangeable slots. The 2014 Tyrannosaurus must choose different targets even after a miss. A Grick’s Tentacles hit opens an optional same-target Beak strike. A breath replacement identifies the strike it consumes. Both Chimeras and the supported 2024 dragon sequences enforce the printed eligible attacks, slot cost and availability. Pending rolls leave the original sequence intact.

The legacy Drider can exchange one declared weapon slot for Bite. Wyvern Claws require flight confirmed by the world at substitution time. A legacy Merrow’s Harpoon pulls Huge or smaller creatures only on a winning Strength contest. A tie preserves position. The 2024 Planetar commits either three sword attacks or two independently targeted Holy Bursts.

Legacy weapon damage uses the Oni’s current form size and the Duergar’s world-confirmed enlargement status. Missing context fails closed. A cramped space can limit the Duergar’s size without removing the additional weapon die. These bindings cover the attacks only.

Shape actions keep the original statblock and apply the printed size, equipment, movement and armor exceptions. Legacy Doppelganger likenesses require world-confirmed prior sight. Legacy Wererat and Weretiger animal sizes come from the Giant Rat and Tiger entries. Their hybrids retain Medium size because no different hybrid size is specified. Legacy death reversion is explicit. Vampire forms remain outside this binding.

The five SRD 5.1 lycanthrope natural attacks apply persistent, source-identified curses on failed humanoid Constitution saves. The world must confirm humanoid eligibility for characters without a statblock. No 2024 transformation trigger is inferred. Werebear and Weretiger sequences commit to one weapon. Wereboar and Wererat can spend at most one slot on Tusks or Bite. Werewolf Multiattack remains unresolved because its humanoid option requires an unavailable Bite.
