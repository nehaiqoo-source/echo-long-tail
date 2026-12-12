# Starter engine review

The initial repository contained `core.mjs`, `core.test.mjs`, `package.json`, README, and the project instructions. All seven original tests passed when run independently at the start of this implementation. There was no registry, API client, frontend, or deployment.

## Findings

The original resolver checks the first valid sample at or after the deadline, within one hour. It does not establish that the price hit a target before the deadline. Regression tests now make that distinction explicit, including equality, the inclusive window boundary, and future samples.

The v1 commitment hashes JSON containing a textual owner, normalized terms, and a salt. It lacks a program, network, or nonce domain. Its owner string is not a verified public key. Asset validation also relies on regular-expression coercion, so some non-string values can pass. V2 uses strict string validation and an unambiguous binary encoding bound to the deployed program, devnet genesis hash, owner public key, and u64 nonce.

V1 can return an outcome before the full observation window closes. It also filters out invalid prices before choosing a timestamp, which can skip a corrupt first observation. V2 waits for the whole hour and treats an invalid earliest observation as insufficient data. Conflicting earliest observations stop the resolution job. Provider failures and malformed response schemas do not finalize a call.

Targets are integer USD micros in both versions. V2's form converts decimal strings using integer arithmetic and rejects more than six decimal places. Both the program and JavaScript evaluator enforce the safe-integer price limit. The six-decimal precision limit and sample-rounding behavior remain explicit product constraints.

The new registry supplies chain time, wallet authorization, immutable account identity, reveal checks, and final-state protection. Those guarantees were absent from the dependency-free starter. The server adapter and evidence archive provide source provenance and replayable computation, while leaving the off-chain resolver trusted.

## Compatibility

The original `core.mjs` and its seven tests remain unchanged so v1 behavior can still be inspected. V1 is a legacy prototype and is not imported by the app, registry client, or production resolver. The new flow exclusively uses `lib/protocol.mjs` and commitment version 2. The v1 deadline rule remains the conceptual starting point; v2 explicitly versions the stricter validation, finalization timing, and commitment domain.
