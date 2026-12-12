# Echo

[Open the Devnet demo](https://echo-long-tail.vercel.app) · [Watch the English demo (1m 53s)](https://youtu.be/Z7GwXdlbx9A) · [Source](https://github.com/nehaiqoo-source/echo-long-tail)

Built solo by [@anki_anc](https://x.com/anki_anc) for Analytics, Data & Media.

Echo lets readers check a crypto forecaster’s full wallet history. A forecaster signs a price target and deadline on Solana and can attach the X post where they made the call. Echo checks the price against CoinGecko data and publishes downloadable evidence. The Prediction Passport shows wins and misses alongside calls that were never revealed. A signed link does not prove control of an X account.

## The reader's problem

A market commentary post can be edited, deleted, or remembered only when it was right. Echo gives readers fixed prediction terms, a deadline observation rule, and a wallet's complete record. Unrevealed calls and missing data remain visible as separate counts.

## CoinGecko's role

CoinGecko Analyst API supplies the historical USD observations used to judge each prediction. Echo archives the response text, query, retrieval time, payload hash, and computed result. A reader can download that evidence and compare its hash with the registry. Data by CoinGecko API.

## Solana's role

An Anchor program on devnet stores the owner, nonce, immutable commitment, deadline, reveal cutoff, explicit state, and evidence hash. A Solana wallet signs creation and reveal. A trusted resolver signs finalization; the program checks the time window and computes the price comparison.

## What was built during this implementation

On December 12, 2026, the supplied Node prediction prototype became the starting point for a new versioned protocol and full-stack MVP. The original v1 engine and tests remain unchanged. New work includes the Rust registry, binary commitments, server API adapter and resolver, evidence archives, Next.js interface, encrypted sealed backups, wallet transactions, leaderboard, passport, rule-based parsing, and security/integration tests. Deployment and live API receipts record this work separately from synthetic tests.

## What judges should know

Echo does not involve betting or financial stakes. The resolver and archive operator remain trusted, and wallet reputation has no Sybil resistance. The initial devnet calls are automated integration checks and are excluded from the leaderboard.

The live public and sealed flows completed on December 12, 2026 at 08:47:49 UTC. Both resolution transactions and their evidence hashes were verified on devnet. `verification/devnet-smoke.json` and `verification/live-resolution.json` contain the receipts. These two calls use a tiny positive target to test integration, and do not establish forecasting skill.

The hosted app now accepts Phantom and Solflare signatures on Devnet. [Browser test receipts](verification/hosted-wallet.json) cover public creation, sealed creation and reveal using injected test adapters. The video shows the earlier unsigned draft.
