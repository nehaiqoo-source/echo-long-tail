# Verification record

The live public and sealed smoke flows completed on December 12, 2026 at 08:47:49 UTC (14:17:49 IST). Both used real CoinGecko responses and confirmed devnet transactions. Their deliberately tiny price target tests integration; it is not a meaningful forecasting claim.

| Check | Observed result | Evidence |
| --- | --- | --- |
| Original engine | Seven original tests passed before development | Preserved `core.test.mjs` |
| Node tests | 51 passed, including synthetic API, wallet, X reference, and token detection tests | `npm test` |
| Contract and resolver integration | 55 checks passed against the compiled sBPFv3 binary | `contract-tests.json` |
| Wallet browser flow | Eleven checks passed against a local validator running the release binary, including public and sealed X references | `browser-tests.json` |
| Token assistance UI | Twelve checks passed with explicit mocked CoinGecko and X responses, including ambiguity, privacy toggle, stale response, parser ID preservation, and mobile layout | `token-ui-tests.json` |
| Common ticker correction | BTC, ETH, SOL, and BONK auto-filled their preferred IDs in a browser using the real CoinGecko catalogue, with no duplicate-symbol dropdown | `live-common-tickers.json` |
| Token assistance live providers | Three browser checks passed using the real active CoinGecko catalogue and a public X oEmbed response; no transactions sent | `live-token-assistance.json` |
| Evidence UI regression | Three checks passed using explicit mocked responses | `evidence-ui-tests.json` |
| HTTP boundaries | Eighteen checks passed; the allowed RPC check used a real devnet genesis read | `http-tests.json` |
| Production build and TypeScript | Passed | `npm run build`, `npm run typecheck` |
| Dependency audit | Zero reported vulnerabilities | `npm audit --omit=dev` |
| Release binary | sBPFv3, uploaded bytes match the local release hash | `build.json`, `devnet-deployment.json` |
| Analyst API | HTTP 200, exact source response archived | `live-coingecko.json` |
| Public create and resolve | Confirmed on devnet | `devnet-smoke.json` |
| Sealed create, reveal and resolve | Confirmed on devnet | `devnet-smoke.json` |
| Resolution evidence | Both payload/result hashes recompute and match on-chain state | `live-resolution.json`, `evidence-public.json`, `evidence-sealed.json` |
| Explorer | Program and both prediction accounts rendered with the expected devnet addresses and ownership | `explorer-browser.json`, `explorer-accounts.json` |

The final resolution responses each contained 12 samples. The selected observation was December 12 at 07:50 UTC, with a rounded price of 57,858,670 USD micros. This is a historical observation from the archived response, not a current price quote.

Direct HTTP requests to Explorer initially returned 429. Browser checks then returned 200 and rendered the program and prediction accounts. The local byte comparison is not an Explorer source-verification badge; a public source-verification service has not verified this deployment.

The program uses a trusted off-chain resolver. Local tests use synthetic prices and controlled time. Browser signing tests use an injected test wallet, with its key kept in Node; the Phantom and Solflare extension approval windows have not been tested. Public frontend hosting, repository publication, and a submitted demo video are not claimed.

The web server and resolver need persistent access to the same evidence directory. The full resolution downloads are also copied here so reviewers can inspect the receipts without the operator's private files. No credentials are included.

X reference tests use synthetic URLs and mocked proof fixtures where labeled. Public and sealed reference indexing was exercised through actual local-validator transactions and server persistence. Token assistance separately fetched public X post text, as recorded in `live-token-assistance.json`. No X authorship verification is claimed.
