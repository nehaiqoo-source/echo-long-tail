# Echo

[Open the Devnet demo](https://echo-long-tail.vercel.app) · [Watch the English demo (1m 53s)](https://youtu.be/Z7GwXdlbx9A) · [Source](https://github.com/nehaiqoo-source/echo-long-tail)

Built solo by [@anki_anc](https://x.com/anki_anc) for [Long Tail, Analytics, Data & Media](https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data/).

[Inspect a real Devnet record](https://explorer.solana.com/address/Fm1CB9kFNq23wjGXYj1ED9evTdK8RmoJj4abRRVE1Ns9?cluster=devnet) · [Download the evidence](docs/verification/evidence-sealed.json)

Echo records wallet-signed price predictions and the evidence used to judge them. Researchers can publish their terms immediately or seal them until a reveal cutoff. Readers can inspect the history, check the source response, and export a wallet's Prediction Passport.

This is a Solana devnet MVP for Long Tail's Analytics, Data & Media track. It has no bets, deposits, or payouts.

## What changed during Long Tail

The original starter was a dependency-free resolver and commitment prototype. The December 12, 2026 implementation adds a separately versioned registry, data adapter, web app, encrypted backups, and integration tests. The original engine remains in `core.mjs`. The new registry and resolver use v2 commitments.

## Try the demo

Open a labeled record and choose Download full evidence. Look up `8gyhrUXiUNaViLAnKFueDPJn3wKFPJFu1YjreHWLdisS` in Prediction Passport. The first two automated calls check registration and resolution with a tiny threshold. The leaderboard excludes them.

The hosted app accepts Phantom and Solflare signatures on Devnet. Use free Devnet SOL for rent and fees. The [hosted browser test](docs/verification/hosted-wallet.json) used injected adapters to sign real public, sealed and reveal transactions. The video predates this update.

On Vercel, set ECHO_PROGRAM_ID and configure the server secrets COINGECKO_API_KEY, ECHO_DEVNET_SIGNER (the dedicated Devnet resolver keypair as JSON) and CRON_SECRET. Connect a private Blob store for BLOB_READ_WRITE_TOKEN. Keep NEXT_PUBLIC_ECHO_DEMO unset to enable signing. Never use a deployer key for the resolver.

History requests trigger background checks after the one-hour observation window. A daily cron job also checks up to four eligible records at a time. Results can take longer during quiet periods, backlogs or provider outages. The hosted worker stores evidence, job state and signed X references in private Blob storage.

## Run the app

Use Node 22.9 or newer.

```bash
npm ci --ignore-scripts
cp .env.example .env.local
```

If `.env.local` already exists, keep it. Add your Analyst key to `COINGECKO_API_KEY` there. Set `ECHO_PROGRAM_ID` to the deployed devnet registry:

```text
J3m2HXSZyESmeSvDUkBLtEuxE6yG8ZBMZbqCRxkK9U8b
```

```bash
npm run dev
```

Open [localhost:3000](http://localhost:3000). The current deployment and its byte-for-byte build check are recorded in [deployment evidence](docs/verification/devnet-deployment.json). A clone can read that deployment and create/reveal predictions through an injected Phantom or Solflare wallet. Use a wallet funded with free devnet SOL for rent and transaction fees. The source tree does not include deployment or resolver private keys.

For a production build:

```bash
npm run build
npm start
```

Stop a running production server before replacing its `.next` build, then restart it. The web server and resolver need the same persistent `ECHO_DATA_DIR`. A separate host can read chain accounts but cannot serve evidence it has not received.

The deployed registry's resolver key belongs to the project operator. A clone cannot resolve that deployment without it. To operate your own resolver, deploy your own program and initialize its config with your dedicated key. The UI stays in an explicit setup state when the configured program is absent or mismatched.

## How a prediction resolves

A prediction specifies a CoinGecko coin ID, an inclusive comparison (`>=` or `<=`), a positive USD target with up to six decimal places, and a deadline. It uses the first available price sample at or after the deadline and no later than one hour after it. A target hit before the deadline does not count.

V2 waits for that entire hour before finalizing. Targets use integer USD micros. Sample prices use JavaScript's `Math.round(price * 1e6)` after parsing the provider's JSON number. Missing or unusable data has its own state and never becomes an incorrect call. Provider errors leave the job retryable. The original v1 prototype and its tests remain unchanged.

The trusted resolver fetches data, archives the raw response and reproducible query, and signs the evidence hash and observed price. The program checks the timestamp and computes the comparison. It cannot verify that the resolver supplied a complete or truthful provider response. CoinGecko may revise historical values for two days; Echo preserves the first finalization snapshot.

## Public and sealed calls

Public terms are visible on creation. Sealed creation publishes a commitment with the deadline and reveal cutoff. The owner must reveal the exact terms and salt before or at that cutoff. The cutoff cannot be later than the deadline. An unrevealed account expires separately from incorrect predictions.

The browser encrypts sealed terms and salts using AES-GCM with a passphrase-derived key. It stores an encrypted copy locally and downloads a backup before opening the wallet. Keep the passphrase separately. Another browser can import the backup and reveal through the same owner wallet. Lost backups or passphrases cannot be recovered. Automatic token detection sends entered tweet or sentence text to Echo. Turn off Auto-detect token and use the structured form to keep sealed terms in the browser until reveal.

## Attach an X / Twitter post

In Put it on record, paste a full X or Twitter post URL or enter tweet text in the sentence field. Echo tries to read public post text through X’s official oEmbed endpoint, then matches cashtags, token names, and uppercase tickers against CoinGecko’s active coin list. Common tickers use explicit mappings: `$BTC` fills `bitcoin`, `$ETH` fills `ethereum`, and `$SOL` fills `solana`, even when other coins share those symbols. Each mapped ID and symbol must exist in the current catalogue. Other unique matches also fill the asset ID. Unmapped duplicate symbols or multiple tokens require a choice; unknown tokens need a manual ID. URLs and dollar amounts are not treated as token mentions.

It does not infer the price, deadline, or author. Check the structured terms before signing. If X cannot return a deleted, protected, or unavailable post, paste its text instead. Turn off Auto-detect token to use the structured form without sending draft text for matching. You can attach a post link independently of detection. The wallet signs the normalized link in the prediction's creation transaction. The saved record shows View X post, and the detail view and passport export retain the reference.

A tweet link stays public even when prediction terms are sealed. Echo saves the URL and transaction proof. Imported text is used to draft terms in the browser, not archived as tweet evidence or proof of authorship. The post can change or disappear. Resolution still uses the wallet-signed terms and CoinGecko observations. The public oEmbed lookup needs no X API credentials.

If the transaction confirms but the link has not synced, use Sync X links. That operation retries the saved transaction proof without creating a new prediction. The web server needs its persistent data directory to retain the reference index.

## Verification

The recorded public and sealed devnet flows completed on December 12, 2026. Both resolved from real CoinGecko responses, and their evidence hashes match the on-chain accounts. See [live resolution receipts](docs/verification/live-resolution.json). These automated calls are labeled and excluded from rankings.

```bash
npm test
npm run test:contract
npm run typecheck
npm run build
npm audit --omit=dev
```

`npm run test:contract` requires a built release binary. Run `npm run program:build` first if `target/deploy/echo_registry.so` is absent; this needs the Solana and Anchor toolchain described below.

`npm test` covers the preserved engine, v2 encoding and observation rules, mocked API failures, parser validation, encrypted backups, and wallet message checks. Contract tests execute the built sBPFv3 binary in LiteSVM with synthetic prices and a controlled clock. They also exercise the actual resolver job's archive-and-retry behavior. These are local tests, not live network evidence.

The browser tests require a running local validator and a production app pointing at it:

```bash
npm run test:browser
```

They inject a test wallet whose signing key stays in Node, then send actual local-validator create/reveal transactions. They do not test an extension's approval window. [Verification receipts](docs/verification) distinguish local tests, real API calls, deployment, and devnet operations. The wallet tests use local-validator accounts. The automated devnet verification wallet is labeled in the UI and excluded from the leaderboard.

Check a real Analyst response:

```bash
npm run test:live
```

Run the complete devnet smoke flow with the operator's configured resolver key:

```bash
npm run test:devnet
```

The script creates a public account and a sealed account, reveals the latter, waits for the complete hour, resolves both from real API data, and checks confirmed transactions. It resumes its recorded run from `docs/verification/devnet-smoke.json`. Its tiny positive threshold is an integration check, not a meaningful forecast. To start another run, archive that report under a different name before rerunning.

Inspect downloaded evidence independently:

```bash
node --env-file=.env.local scripts/verify-evidence.mjs path/to/echo-evidence.json --chain
```

The verifier hashes the `evidence` object inside the download wrapper, hashes the raw response, recomputes the result, and optionally compares the on-chain hash and outcome.

## Deploy your own devnet registry

Install a current Solana CLI and standalone `cargo-build-sbf` with sBPFv3 support, plus Anchor CLI 0.31.3. See the [official migration guide](https://solana.com/es/upgrades/sbpfv3-programs). New devnet deployments reject sBPF versions below 3. The Rust crate is pinned to patched Anchor 0.31.3, and the lockfile is checked in.

```bash
npm run program:prepare
npm run program:build
```

Prepare generates dedicated keys under ignored paths and updates program addresses. Build emits a v3 binary and its IDL, checks the ELF version, and records the binary hash. Keep deployment keys and the program keypair out of version control. Fund `.echo/deployer.json` with free devnet SOL; approximately four SOL leaves room for deployment and test account rent.

Use an explicit buffer keypair for deployment; the generated key files are development credentials.

```bash
solana program deploy --url https://api.devnet.solana.com \
  --keypair .echo/deployer.json \
  --buffer .echo/deploy-buffer.json \
  --program-id target/deploy/echo_registry-keypair.json \
  target/deploy/echo_registry.so
npm run initialize:devnet
```

Initialization checks the program upgrade authority, sets the resolver, funds that resolver with a small devnet fee balance, and updates the local program ID. Rebuild the web app after initialization to include its verification-wallet label.

If deployment fails, inspect and close the specific failed buffer before retrying. A buffer larger than the final ELF can fail under current loader sizing rules. The operator can verify the deployed binary and transaction with:

```bash
node scripts/verify-deployment.mjs DEPLOYMENT_SIGNATURE
```

Run resolution continuously in a separate terminal or supervised process:

```bash
npm run worker
```

Or run one pass, optionally for a specific prediction address:

```bash
npm run resolve
npm run resolve -- PREDICTION_ADDRESS
```

Jobs are persisted before broadcast and retried without changing evidence. A crash may leave a lock in `ECHO_DATA_DIR/locks`. Stop the worker and inspect the account and transaction before removing that specific stale lock. Back up the data directory and signer files through separate secure channels.

## Local validator

After preparing and building your own program:

```bash
npm run setup:local
```

In another terminal:

```bash
node scripts/initialize.mjs --local
SOLANA_RPC_URL=http://127.0.0.1:8899 ECHO_ALLOW_LOCAL=1 \
  ECHO_PROGRAM_ID=YOUR_BUILT_PROGRAM_ID npm run dev
```

Fund the dedicated deployer from the local validator faucet if needed. Local mode accepts only an explicitly enabled loopback RPC and displays a local-validator label. It still uses the devnet commitment domain for tests. Do not enable local mode for a public deployment.

## Prediction sentences

Click Fill prediction terms to parse a sentence in your browser. Try `$BTC above $120K on 25 Dec 2027 at 18:30 UTC` or `SOL below $250 at 2027-12-15T12:00:00Z`. Above and below include equality. K, M and B mean thousand, million and billion. A missing time leaves the deadline blank for you to complete. A target hit before the deadline is a different prediction and needs clarification.

## How CoinGecko API is used

Token assistance uses the [active coins list](https://docs.coingecko.com/reference/coins-list) for IDs, names, and symbols, with a shared in-process cache lasting one hour and a cooldown after failures. The [X oEmbed adapter](https://docs.x.com/x-for-websites/oembed-api) extracts plain post text; it never renders provider HTML. Token metadata is separate from resolution evidence.

The resolver calls the Analyst Pro `coins/{id}/market_chart/range` endpoint on the server. It queries USD samples for the committed deadline window with full provider precision and automatic interval selection. The raw response, payload hash, query, retrieval time, and result become downloadable resolution evidence. API keys never enter frontend bundles or evidence files. Requests use a configurable 120 RPM budget by default, with bounded retries for temporary errors. Data by CoinGecko API.

## How Solana is used

The Anchor registry stores owner-bound prediction PDAs, immutable v2 commitments, deadlines, explicit states, and final evidence hashes. Wallet transactions create and reveal predictions. The trusted resolver signs finalization, and the program computes the inclusive price comparison. History and passports come from actual program accounts. The live deployment uses Devnet. The [separate Mainnet build](docs/mainnet.md) has been tested locally.

## Screenshots

The draft is unsigned. The public record, evidence and passport show automated Devnet checks.

![Devnet prediction record](docs/screenshots/devnet-record.png)
![Unsigned draft review](docs/screenshots/devnet-review.png)
![Evidence for a resolved prediction](docs/screenshots/devnet-evidence.png)
![Verification wallet passport](docs/screenshots/devnet-passport.png)

## Limits

The MVP relies on a trusted resolver, an upgrade authority, and a single persistent evidence host. It has no Sybil resistance, dispute mechanism, or mainnet review. It supports injected browser wallets, not mobile wallet adapters. Arena and financial features are excluded.

See [official research and requirements](docs/research.md), [architecture](docs/architecture.md), and [security review](docs/security.md).
