# Edition registry checkpoint

[ADR-009](../architecture/DECISIONS.md) is mandatory. **Partial, development only.** [Progress](../../tools/srd/progress.json) records current batches and findings. Keep the adventure runtime gate closed.

## Sources and rights

[Publisher pins](../../tools/srd/sources.json) give the URLs, SHA-256 values, physical page counts, extraction hashes and license metadata. Retain the applicable notice with each distribution, indicate changes, preserve license and disclaimer links and avoid extra legal or technical restrictions on the CC material. The [license terms](https://creativecommons.org/licenses/by/4.0/legalcode) govern reuse. Changes here include extracted text, indexing, numeric normalization and translations into code. These permissions do not extend to private adventures.

This work includes material taken from the System Reference Document 5.1 (“SRD 5.1”) by Wizards of the Coast LLC and available at https://dnd.wizards.com/resources/systems-reference-document. The SRD 5.1 is licensed under the Creative Commons Attribution 4.0 International License available at https://creativecommons.org/licenses/by/4.0/legalcode.

This work includes material from the System Reference Document 5.2.1 (“SRD 5.2.1”) by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode.

## Reproduce

Use Node 24, npm 11, Python 3, PyMuPDF 1.26.6, Poppler pdftotext 25.03.0 and curl. These PDF readers are local build tools only. The first build requires HTTPS access to the pinned documents. Subsequent builds reuse hash-checked files in the ignored .srd-cache directory.

```sh
npm ci --ignore-scripts
npm run srd:build
npm run srd:test
npm test
```

With the audited extraction and candidate files present, use `npm run srd:resume` in place of the full build. After reviewing intended changes, regenerate the manifest with `node tests/srd/rules.ts --record`. The ordinary test compares it byte for byte. Never treat passing partial tests as the milestone exit gate.

## What the outputs mean

Each source digest directory contains the original PDF, page geometry and styled text spans, independent raw text, audit, inventory, tables, coverage and compiled JSON named by its digest. Every page is retained. The independent pass checks alphanumeric multisets after Unicode compatibility normalization. Seven 2014 pages differ only by modifier-letter apostrophe counts in that comparison. Mapping U+02BC to U+2019 reconciles them. [Normalization](../../tools/srd/semantic.py) also compares page text in order with Poppler after compatibility normalization, apostrophe mapping, whitespace removal and contents leader folding. Original extractions stay untouched.

The semantic corpus shares body lines across overlapping records. IDs hash source digest plus one-based physical page and layout line. Spans are zero-based, end-exclusive body offsets. The [content compiler](../../tools/srd/content.ts) links the primitive digest to a source index and immutable eight-page partitions. Resolve a record by edition and ID, then load only the pages required by its span. Verify partition digests before use. Source dependencies and class progression links are separate from executable dispatch.

`source-coverage.json` tracks source records separately from heading candidates. Independent signatures count classes, class levels, spell descriptions, statblocks and magic item descriptors. Tests also reconcile the 2024 printed statblock index. Overlapping records, retained text and matching counts cannot establish a complete semantic denominator. Table bands describe layout. Only parsed rows have cell semantics. Source findings retain conflicting spell declarations and an unsigned save without choosing an interpretation.

## Implementation boundary

[Registry types](../../src/domain/srd/registry.ts) separate descriptive records from closed operation declarations. The [compiler](../../tools/srd/build.ts) checks pinned source, local anchors, normalized shapes, operation dependencies and edition. It emits per-edition primary, category, name/alias, dependency, reverse dependency, event, progression and operation indexes. Progression keys currently address XP levels only. Artifacts include attribution. Reversing input order must yield identical bytes. Trusted consumers must check the digest before loading. Persist no cache-derived state.

[Rules](../../src/domain/srd/rules.ts) dispatch by operation. Score changes invalidate only dependent IDs. Table lookups cover ability modifiers and XP/proficiency thresholds. Tests cover basic d20 selection, exhaustion modifiers, critical damage dice, single-component defenses, [character HP changes](../../src/domain/srd/vitality.ts), base death saves and hit-dice recovery after a completed rest. Callers must establish applicability. The request interface returns dice requirements without entropy and checks bound recorded faces. It lacks complete effects, interrupts, rerolls, selection and adjudication. There is no complete character model, combat sequence or simulation.

AMP still accepts the existing slice-1 vocabulary only. Its validator shares edition metadata and tests check the source pins against the unchanged schema. Full trusted operation routing remains open. Any wire expansion requires separate compatibility review.

Defer full performance qualification until both inventories close. Existing primitive benchmarks use separate local Node processes, first file read with hash and parsing, process RSS and heap delta after GC, then nine timed batches of 50,000 calls after warmup. Report medians. Warm access is a Map hit. Linear comparison uses a short array. Startup and allocator noise dominate small measurements. Choose partitioning only after benchmarking the full registry under target limits.

## Resume

Review remaining wrapped and uncaptioned tables, embedded content, inline exceptions, ambiguous citations and implicit cross-references against page layouts. Split composite headings into stable semantic IDs with explicit source spans. Review each non-mechanical classification and each justified adjudication input. Complete the domain mechanics, character lifecycle, dice and AMP bindings against that inventory. Extend independent conformance and load tests through every entry and exception. No unreviewed content may enter a playable release.
