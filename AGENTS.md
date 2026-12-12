# Echo build instructions
Build a Solana prediction accountability MVP for Analytics, Data & Media. No betting or financial stakes. Use installed Humanizer for prose if available. Never fabricate live evidence.
## Phase 1
Keep the tested core as a starting point. Review canonical encoding, decimal precision and the observation rule; use explicit versioning. Current rule is deadline observation, NOT intraperiod target hit. Add tests before changing it.
## Phase 2
Create Anchor registry with owner-bound PDA, unique nonce, chain clock, immutable commitment, reveal window, and explicit states. Bind canonical bytes to program/network/owner/nonce before production. Test unauthorized reveal, duplicate creation, replay, expiry and double resolution. Never expose wallet secrets. Use devnet first.
## Phase 3
Implement server-side CoinGecko Analyst API adapter; verify actual endpoints, sampling granularity and rate limits. Store source payload hashes, timestamps, query parameters and reproducible resolution evidence. Missing data is not a loss. Resolver is trusted off-chain; document that limitation. Add retries and idempotent jobs. Never expose API keys in frontend.
## Phase 4
Build Next.js TypeScript UI with wallet signing, public/sealed prediction forms, evidence detail, leaderboard and passport. AI parser optional; require explicit confirmation of structured terms. Persist sealed salts securely client-side with backup/export; count expired unrevealed commitments separately. No fake profiles in live mode.
## Phase 5
Run unit, contract and integration tests, actual devnet create/reveal/resolve, verify explorer links and real API response. Document all untested features. Add arena only after core flow works. Check official hackathon eligibility and deadline before submission.
