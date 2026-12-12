# Security review

Echo is a devnet MVP. The repository's tests are engineering checks, not an independent audit. The program has a trusted resolver and an upgrade authority.

## What the program enforces

Every prediction address includes the creator and a unique u64 nonce. The creator signs creation. Anchor's account initialization rejects reused addresses. Predictions cannot be closed or reset through the program.

Initialization checks the executable program's associated ProgramData account and its upgrade authority, preventing an attacker from claiming the singleton config. A prediction copies the configured resolver at creation. Only that signer can finalize it.

A sealed reveal needs the owner signature, a matching v2 preimage, and a chain time at or before the public reveal cutoff. The cutoff cannot be after the prediction deadline. Commitments include the program, network domain, owner, and nonce, so copied preimages cannot reveal another prediction. Terminal states reject further changes.

The resolver can finalize only after the deadline's complete one-hour window. For a price outcome, the program checks the sample timestamp, positive bounded integer price, nonzero evidence hash, and inclusive comparison. Missing data has a distinct terminal state and requires zero observed time and price. The caller cannot choose correct or incorrect independently of the attested price.

## What remains trusted

The resolver can supply a fabricated price, omit earlier samples, mark data insufficient, or withhold service. The program cannot call CoinGecko or verify the payload hash against an external publisher signature. Reproducible evidence lets readers inspect an attestation; it does not remove this trust.

The upgrade authority can replace program code. The config is fixed under the current implementation, but that does not make an upgradeable deployment immutable. Use a reviewed multisig and an explicit upgrade policy before public reliance. The Mainnet build has no independent audit or live deployment.

The archive operator controls evidence availability. A hash protects integrity, not availability. Keep filesystem backups and mount persistent storage. Publishing archives to content-addressed storage is a future availability improvement. Historical provider revisions may differ from the frozen resolution snapshot.

Wallet addresses are cheap to create. Wilson scoring reduces the effect of a small sample size; it does not prevent Sybil accounts, copied calls, selective revealing, or coordinated manipulation. Expiries stay visible so readers can judge missing disclosures.

## Secrets and browser storage

CoinGecko keys are server-only environment variables. The Next.js frontend receives only configuration booleans. API credentials are sent in headers and omitted from archived URLs and evidence. The resolver keypair is read only by command-line worker code; the web routes do not import the signer.

The browser asks an injected wallet to sign a transaction. It checks the active account and signed message before sending. It never asks for a seed phrase or wallet private key. Transaction rejection leaves the registry unchanged.

Encrypted sealed backups use AES-256-GCM with a fresh IV and a PBKDF2-derived key. The password stays in component memory until the action completes and is cleared on success. Backup files contain encrypted terms and salts. An XSS attack or compromised wallet/browser can still read material in use. Passphrases and backups have no recovery service.

The deployment uses dedicated devnet keys under the ignored `.echo` directory, with file permissions set to 0600. A deployment buffer is temporary. Failed buffers were closed before retrying. Never reuse devnet deployment keys for mainnet.

## Server boundaries

The API exposes history, health, evidence, parsing, and a small RPC method allowlist. It does not expose create/reveal signing or the resolver job. State changes require a wallet or resolver signature on Solana.

Request bodies have byte limits. RPC calls check the configured network, have a global process quota, and reject non-allowlisted methods and batches. Mutation-style browser endpoints reject mismatched Origin headers. These measures suit a single-host MVP. They do not provide distributed abuse protection. Deploy behind a trusted proxy with shared rate limits before serving substantial public traffic.

Evidence identifiers allow a SHA-256 hex digest only. Storage paths reject separators. Evidence writes use temporary files and atomic rename. A per-prediction filesystem lock prevents competing local worker jobs. A crashed process can leave a lock; operators must inspect and remove that lock after ensuring no worker is active.

HTTP responses set nosniff, frame denial, a referrer policy, and restrictive browser permissions. React renders user-visible text without raw HTML injection. A nonce-based Content Security Policy, account-based parser quotas, telemetry, and production alerting remain future hardening work.

## Verification boundaries

`core.test.mjs` and `tests/*.test.mjs` use synthetic inputs. API mocks are named as mocks. Contract tests execute the compiled sBPFv3 program in LiteSVM with a controlled clock, funded test accounts, and synthetic prices. The program-data upgrade-authority metadata is an explicit simulator fixture.

Browser tests sign actual transactions against a local validator through an injected test-wallet interface. The signing key stays in the Node process. This verifies transaction construction and the UI flow, but it does not verify the UX of the Phantom or Solflare extension approval windows.

Live API and devnet checks have separate files in `docs/verification`. A passing local test does not imply a live check passed. The deployed program's bytes are compared with the local release artifact. The checked-in deployment transaction uses transaction version 1; the current browser SDK sends legacy transactions, which must remain accepted on the chosen devnet. A future network migration that removes legacy transactions requires an SDK and wallet integration update.

The deployed smoke-test wallet is listed in `lib/verification-wallets.json`. Its actual devnet calls carry a verification label and are excluded from the leaderboard. They can still be inspected in the record and its passport. A new deployment's setup adds its dedicated verification wallet to this list.

## X post references

An optional X/Twitter URL is normalized to a specific HTTPS post on x.com. Tracking parameters are removed. The owner signs a versioned Memo instruction containing the URL, prediction address, owner, program, and network in the same transaction that creates the prediction. The server checks the successful confirmed transaction, owner signature, registry creation instruction, and exact memo before storing a reference. A reference cannot be replaced through the API or attached retrospectively with an unrelated signed message.

The URL is public, including on a sealed prediction. It is separate from the v2 commitment encoding and does not change the resolution rule. Automatic token assistance can fetch public post text from X’s fixed oEmbed endpoint. It extracts plain text and never executes provider HTML. This text is a drafting aid; Echo does not archive it as tweet evidence, verify who controls its X account, or establish the tweet's original publication time. A post can be edited or deleted. Wallet ownership of the Echo prediction does not prove authorship of the linked post.

The persistent reference directory is an index of these transaction proofs. The record and passport export include the source URL and creation signature. If indexing fails after confirmation, the browser keeps a retry entry and shows Sync X links; retrying does not create another prediction. Unit tests use explicit mocked proofs. Browser checks submit synthetic post URLs only to the local validator, and do not claim those posts exist.

## Token assistance

Sentence text is sent to the Echo server when Auto-detect token is enabled. Turn it off and use the structured form for private drafts. Public post links are normalized before the server contacts the fixed https://publish.x.com/oembed endpoint. Redirects are rejected. Fetches have deadlines and streamed body limits. No arbitrary URL is fetched.

Token IDs come from CoinGecko’s active coins list, cached for an hour with one shared in-flight request and a failure cooldown. Cashtags take priority over surrounding names. Common tickers use explicit preferred IDs, checked against the live catalogue and exact symbol. If a preferred ID is absent, a copycat cannot replace it. Other full names use word boundaries and prefer longer names; unmapped bare symbols require uppercase spelling. Common sentence words are ignored. This matching is a heuristic and can miss mentions or identify an unintended coin. The form requires review before signing. Unmapped duplicate symbols, multiple tokens, and unknown cashtags do not produce an automatic choice. Matching does not establish that historical data will be available for resolution.

Changing source text invalidates the review. Aborted or late responses cannot replace a newer selection, and manual ID entry stops automatic detection. The routes enforce body limits, Origin checks, and global process quotas.
