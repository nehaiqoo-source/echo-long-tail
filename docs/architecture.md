# Echo architecture and implementation plan

Echo records USD deadline price forecasts and the evidence used to judge them. The MVP has no betting, escrow, paid entry, or payouts. Account rent and transaction fees are ordinary Solana network costs.

## Product scope

A researcher creates a public prediction or a sealed commitment. Their wallet signs a transaction that creates a permanent registry account. A sealed prediction becomes public when its owner reveals the terms and salt before the chosen cutoff. A reader can inspect the history, download evidence, or export a wallet's Prediction Passport.

The supported claim is precise: the first available CoinGecko price sample from the deadline through one hour after it must meet an inclusive USD price comparison. A price hit before the deadline does not satisfy this claim. Echo does not support event outcomes, arbitrary prose resolution, or intraperiod target hits.

## Components

```mermaid
flowchart LR
  User[Browser and Solana wallet] -->|signed transactions| Registry[Anchor registry on devnet]
  User -->|read history| Web[Next.js server]
  Web -->|read accounts| Registry
  Worker[Resolver process] -->|server API key| CG[CoinGecko Analyst API]
  Worker -->|raw response and evidence| Archive[Persistent evidence directory]
  Worker -->|signed result and hash| Registry
  Web -->|evidence download| Archive
  User -->|optional text with consent| Parser[Browser sentence parser]
```

The browser builds transactions with the checked-in IDL. An allowlisted RPC proxy keeps any private RPC endpoint out of the browser configuration. The server reads actual program accounts; it does not maintain a second prediction database. The resolver runs as a separate process and owns a separate keypair. Web routes do not import that signer. Public API routes cannot trigger resolution.

The archive uses atomic file replacement and per-account directory locks. It needs a persistent filesystem shared by the web server and resolver. It is suitable for one MVP host. Ephemeral serverless storage and independent replicas are unsupported without replacing this layer with durable object storage and database-backed jobs.

## Registry

`Config` is a singleton PDA derived from `config`. Only the deployed program's upgrade authority can initialize it. It stores the resolver public key. There is no permissionless resolver selection or rotation instruction.

`Prediction` is a PDA derived from `prediction`, the owner's public key, and a little-endian u64 nonce. `init` rejects duplicate creation. Accounts have no close instruction, so completed predictions cannot release their nonce or disappear through the program. Each prediction snapshots the resolver.

The chain clock supplies creation, reveal, and resolution times. Rust converts its integer Unix seconds to milliseconds. Deadlines use milliseconds in canonical terms, but the chain enforces boundaries at its clock's one-second granularity.

| State    | Allowed transition                                                          | Authority                |
| -------- | --------------------------------------------------------------------------- | ------------------------ |
| Sealed   | Open, before or at reveal cutoff with a matching preimage                   | Owner signer             |
| Sealed   | Expired, strictly after reveal cutoff                                       | Any transaction payer    |
| Open     | Correct, incorrect, or insufficient data, after the full observation window | Recorded resolver signer |
| Terminal | None                                                                        | None                     |

Public predictions enter Open directly. The commitment, owner, nonce, resolver, deadline, and reveal cutoff remain fixed. Resolution supplies an evidence hash, observed timestamp, integer price, and a missing-data flag. The program checks the window and computes the comparison itself. It cannot establish which API sample was first or whether the provider response was complete.

## Commitment v2

V1 remains in `core.mjs` for compatibility and regression coverage. On-chain instructions use v2 exclusively. The commitment is SHA-256 of this exact concatenation, with no JSON or separators beyond the prefix:

| Field         | Encoding                                                                                       |
| ------------- | ---------------------------------------------------------------------------------------------- |
| Domain prefix | UTF-8 `echo-v2` followed by one zero byte, eight bytes total                                   |
| Program       | 32 raw public-key bytes                                                                        |
| Network       | 32 decoded devnet genesis-hash bytes                                                           |
| Owner         | 32 raw public-key bytes                                                                        |
| Nonce         | u64 little endian                                                                              |
| Asset         | u32 little-endian byte length followed by 1 to 100 ASCII lowercase letters, digits, or hyphens |
| Operator      | u8: 0 means greater than or equal; 1 means less than or equal                                  |
| Target        | u64 little endian, USD micros                                                                  |
| Deadline      | u64 little endian, Unix milliseconds                                                           |
| Reveal cutoff | u64 little endian, Unix milliseconds                                                           |
| Salt          | 32 random bytes; public predictions use all zeroes                                             |

The Terms portion uses Borsh's matching field order. Cross-language tests compare the Rust-generated on-chain hash against the JavaScript encoding. Each build binds commitments to its own genesis hash and program ID. Only the Devnet build allows an explicitly enabled local validator. See [Mainnet](mainnet.md).

Target input uses integer decimal parsing. Both targets and attested sample prices must fit JavaScript's safe-integer range. Targets support six decimal places; smaller positive prices are unsupported. CoinGecko JSON prices are parsed as JavaScript numbers, multiplied by one million, and rounded using `Math.round`. Archived raw JSON and the versioned evaluator reproduce that decision. Rust only receives the resulting integer.

## Deterministic evidence and jobs

The Analyst adapter requests `/coins/{id}/market_chart/range` over the Pro API with `vs_currency=usd`, a bounded `from`/`to` range, and `precision=full`. It leaves `interval` unset because the reference and support documentation disagree on Analyst overrides. The returned sampling interval is observable evidence, not an assumed tick feed.

V2 waits for the complete one-hour window before finalization. It selects the earliest returned timestamp in the committed range. Conflicting observations at that timestamp suspend resolution. Invalid or missing observations produce insufficient data, never an incorrect result. Authentication errors, timeouts, malformed responses, and exhausted retries fail the job without producing an outcome.

Evidence contains the prediction address and commitment, program and domain, normalized terms, exact response text, response SHA-256, source URL without credentials, query parameters, retrieval time, evaluation time, and computed result. SHA-256 of `JSON.stringify(evidence)` is recorded on chain. A reader can verify the downloaded file and recompute the result. The download wrapper contains `hash` and `evidence`; hash only its `evidence` object.

The worker persists evidence and a prepared job before broadcasting. A retry reuses that snapshot. If a transaction succeeded but confirmation or the final job write failed, the worker sees the terminal on-chain state and does not submit another resolution. Local locks serialize jobs for the same address; the program rejects a second finalization regardless of worker coordination. A process crash can leave a lock directory. Stop the worker and inspect the transaction/account before removing that specific stale lock.

CoinGecko says historical values can be revised for two days. Echo retains the first successfully archived finalization snapshot. Later revisions do not alter an existing outcome. This is a published-source accountability model, not an immutable market oracle.

## Wallets and sealed storage

The MVP supports injected Phantom and Solflare browser wallets. It asks wallets to sign transactions and never requests their private keys. The browser checks the signed transaction's message and active account before broadcasting. A pending or expired confirmation shows the signature so a user can inspect it before retrying.

Sealed terms and salt are encrypted with AES-256-GCM. PBKDF2-SHA256 uses 250,000 iterations and a random 32-byte salt; encryption uses a random 12-byte IV. A passphrase of at least 12 characters is required. The encrypted envelope is stored under the prediction address in browser storage and downloaded before signing. The passphrase is not persisted. Another browser can import the file and reveal after checking its owner, network, program, nonce, and commitment.

Encryption protects stored backups, but browser compromise can read a passphrase while it is entered. A lost backup or passphrase cannot be recovered. A canceled transaction may leave an unused encrypted backup; this is harmless and lets the user inspect the attempted commitment.

## Parsing and reputation

The browser parses supported sentences locally. Users review the structured terms before signing.

Accuracy is correct divided by correct plus incorrect. Expired unrevealed and insufficient-data counts stay separate. Pending calls remain visible. Leaderboard order uses the 95% Wilson lower confidence bound, with resolved count and wallet address as deterministic tie breakers. Scores describe wallet histories. They do not resist Sybil wallets, coordinated forecasting, copied predictions, or selective disclosure. A passport is a JSON export of actual registry history, not a transferable credential or an identity claim.

## Delivery phases

1. Preserve the v1 core and add regression tests before introducing v2. Done.
2. Build the owner-bound registry, versioned binary encoding, explicit states, chain-clock checks, and adversarial contract tests. Done; the release binary targets sBPFv3.
3. Add the server-only Analyst adapter, raw response archives, deterministic evaluator, retry policy, and durable idempotent jobs. Done; live API verification is recorded separately from mocks.
4. Build wallet creation/reveal, encrypted backup import/export, evidence detail, history, leaderboard, passport, and optional parsing. Done; local browser tests cover actual validator transactions with a test wallet.
5. Verify the deployed program, live create/reveal/resolve, explorer references, and real API evidence. Done: both live devnet calls resolved on December 12, with archived CoinGecko responses and matching on-chain evidence hashes. Receipts are in `docs/verification`. Public hosting and submission publication remain owner tasks.

Arena, mobile native support, social profiles, on-chain price oracles, advanced forecasting metrics, and live Mainnet deployment are outside this MVP. Add them only after the core has a reliable deployed flow and evidence retention.
