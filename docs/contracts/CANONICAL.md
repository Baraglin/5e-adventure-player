# AMP 1.0.0 canonical bytes

Apply these rules before trusting parsed data. They implement the PAP encoding for a stricter numeric domain.

1. Bound input bytes before decoding. Accept exactly one strict UTF-8 JSON value without BOM. Reject malformed or overlong UTF-8, surrogate code points, invalid escapes, duplicate decoded object keys at any depth, trailing tokens and unpaired escaped surrogates. Combine escaped high and low pairs into one scalar. Draft whitespace is limited to space, tab, LF and CR outside tokens.
2. Accept only numeric tokens matching the whole ASCII grammar `0|-?[1-9][0-9]*` in signed 32-bit range. Reject negative zero, fractions, exponents, NaN and infinities before lossy conversion. Booleans remain distinct. Emit plain decimal integers and lowercase true, false and null.
3. Preserve Unicode scalars without normalization. Recursively order keys lexicographically by unsigned scalar value, shorter prefix first. Valid UTF-8 unsigned byte order is equivalent. Preserve array order. Emit braces, brackets, commas and colons with no whitespace or final newline.
4. Quote strings and keys with double quotes. Escape quote and backslash as `\"` and `\\`. Emit U+0008, 0009, 000A, 000C and 000D as `\b`, `\t`, `\n`, `\f` and `\r`. Other U+0000–001F use lowercase four-digit `\u00xx`. Emit every other scalar literally including slash, DEL, U+2028, U+2029 and supplementary characters. Encode UTF-8.
5. Omit only the root sha256 member, hash canonical bytes with SHA-256 and restore its 64 lowercase hex characters. Verify both digest and exact canonical file bytes with member restored. Release identity is (id, sha256). Approval and session state stay outside. Nested hashes remain covered. A checksum grants neither authenticity nor rights.

After lexical checks Python json.dumps with sort_keys=True, ensure_ascii=False, allow_nan=False and compact comma/colon separators is the independent reference. Ordinary JavaScript parsing loses duplicate keys and numeric spelling. Default sorting compares UTF-16 units and object enumeration reorders index keys. The Node tool sorts UTF-8 keys and emits members directly, using JSON.stringify for validated scalar values only.

[Vectors](../../tests/amp/vectors.json) store raw input and expected canonical bytes as hex. Python json.dumps and hashlib.sha256 generated the expected values independently. Hash the entire vector value, with no package exclusion. [Package cases](../../tests/amp/cases.json) separately exercise root digest semantics.
