# Official documentation and hackathon requirements

Checked December 12, 2026. The live receipts in `verification` record what was actually observed.

## Long Tail

The [official Analytics, Data & Media listing](https://superteam.fun/earn/listing/long-tail-analytics-data-and-media-with-coingecko-data/) asks for a useful, accurate tool whose insight people would read or share. CoinGecko data must drive the product, and the project must use Solana. Echo's intended contribution is a forecaster's public, evidence-backed record, with unrevealed calls visible in its statistics.

The [official hackathon page](https://superteam.fun/earn/hackathon/long-tail/) gives the December 1 to 15 build window and December 22 results date. Its page data sets the deadline to December 15, 2026 at 23:59:59 UTC, which is December 16 at 05:29:59 IST. Submit through the Analytics track only.

The listing permits individuals and teams worldwide, subject to Superteam Earn terms and CoinGecko regional requirements. It accepts existing projects only with a clearly separate feature built from December 1 onward and described in the README. One project may enter one track. The user's location, account eligibility, team composition, and actual work dates have not been independently verified.

The submission needs a live app or demo, a public GitHub repository, a video of up to three minutes, setup instructions, `.env.example`, API and Solana usage explanations, and two to four screenshots or GIFs. Data screens need attribution. The [Builder Kit](https://faint-thicket-5vqq.here.now/) specifies the wording `Data by Coingecko API`. Leaked credentials and fabricated results disqualify an entry. A lightly reskinned starter is insufficient.

Complimentary Analyst access must be claimed by December 12 at 23:59 UTC (December 13 at 05:29 IST), and ends December 31. The listing states 500,000 calls and 500 requests per minute for that hackathon access. Echo defaults to 120 RPM to leave capacity for other uses. The adapter rejects configurations above 500 RPM.

Before submission, the owner still needs to verify regional eligibility and the Earn profile, publish the repository and live host, record the demo, and provide team X handles. This implementation does not submit or send messages on the owner's behalf.

## Solana and Anchor

[Solana's PDA documentation](https://solana.com/developers/docs/core/pda/pda-accounts) explains program-derived accounts and signing. Echo combines Anchor account initialization and owner/nonce seeds with Signer accounts for user authorization.

The [Anchor account constraints reference](https://www.anchor-lang.com/docs/references/account-constraints) documents `init`, seeds/bump, `has_one`, and custom constraints. Echo uses these to enforce account identity and authority. [Program structure](https://www.anchor-lang.com/docs/basics/program-structure) and the generated IDL define the client interface. The Rust program is pinned to patched Anchor 0.31.3; the JavaScript client remains 0.31.1, with matching Borsh layouts checked by integration tests.

The [sBPFv3 migration guide](https://solana.com/es/upgrades/sbpfv3-programs) says new devnet deployments require v3 after SIMD-0500. The [December 3 changelog](https://solana.com/news/solana-changelog-december-3-2026) confirms the devnet activation. The build uses platform tools 1.58 and explicit `--arch v3`, and checks ELF flags equal 3. A build with legacy flags was rejected by devnet and was not counted as a successful deployment. The failed buffer accounts were closed.

[GetGenesisHash](https://solana.com/developers/docs/rpc/http/getgenesishash) supplies a runtime network check. The live devnet hash was queried and matched the domain embedded in the protocol. The program itself cannot read this RPC property from a transaction. The current deployment verifier supports RPC transaction version 1; wallet transactions currently use the legacy format accepted during the live checks. Transaction-format migration is a future compatibility requirement.

[Anchor's LiteSVM guide](https://www.anchor-lang.com/docs/testing/litesvm) supports compiled-program testing with controlled time. The test suite uses the current LiteSVM package and bridges web3.js transactions into its Kit API.

## CoinGecko

The [range endpoint reference](https://docs.coingecko.com/reference/coins-id-market-chart-range) documents the Pro host, key header, USD query, timestamps, precision and auto-granularity. CoinGecko IDs are used directly; ticker symbols are not assumed unique. The live check received HTTP 200 and two observations for its one-hour historical SOL query. That single receipt demonstrates the queried range, not all supported assets or plan endpoints.

The reference describes hourly historical samples for many short past ranges and five-minute samples for a recent range. It allows hourly overrides, while the [support article](https://support.coingecko.com/articles/6354546812-interval-hourly-not-working-on-market-chart-endpoints) says Analyst granularity is automatic. Echo omits the override and records the samples actually returned. It does not claim access to tick prices or proof of an intraperiod high.

The reference warns that historical values may change for two days. Echo stores the exact first finalization response. Its result can therefore differ from a later provider revision. The [errors and rate limits guide](https://docs.coingecko.com/docs/errors-and-rate-limits) says all requests, including failures, count toward limits. Echo spaces requests and retries transient failures up to four total attempts, honoring bounded Retry-After delays. Authentication and malformed response errors do not become prediction outcomes.

## Web

[Next.js environment variable guidance](https://nextjs.org/docs/app/guides/environment-variables) distinguishes server credentials from public variables. Echo keeps API keys outside `NEXT_PUBLIC_*` and separates the resolver signer from web routes.

The listing's [regional eligibility link](https://support.coingecko.com/articles/1193865412-excluded-countries-list) leads to CoinGecko's excluded-country list. India was not on that list when checked. That alone does not establish the owner's eligibility; domicile, residence, Earn terms, and the rest of the submission rules still apply.
