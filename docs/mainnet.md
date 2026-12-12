# Mainnet build

The root project runs on Devnet. Mainnet has a separate build, program address, commitment domain, evidence directory and resolver configuration. Existing Devnet accounts stay on Devnet.

Run from the project root with the same Solana build tools used for Devnet.

```sh
node scripts/mainnet-build.mjs
npm --prefix .echo/mainnet run build
```

The script creates or reuses the private program key at `.echo/mainnet-program-keypair.json`. Protect it and back it up separately. The generated workspace under `.echo/mainnet` uses the same instruction layout with a different IDL address. Rebuild after source changes. Use the default Next.js bundler. The Webpack build failed to load the IDL at runtime.

The [local simulator report](verification/mainnet-local-tests.json) records the compiled binary hash and program address. A fresh checkout generates another address. The only live checks were RPC reads. No program was deployed or initialized on Mainnet.

## Release configuration

Set `ECHO_MAINNET_PROGRAM_ID` to the generated ID and `ECHO_MAINNET_RPC` to the production HTTPS RPC. The default public RPC is suitable for a connectivity check. Set `ECHO_MAINNET_DATA_DIR` to an absolute persistent directory shared by the web app and worker. Supply `COINGECKO_API_KEY` through the server environment. Start the preview with `npm --prefix .echo/mainnet start -- --hostname 127.0.0.1 --port 3003`. Signing requires a deployed registry and initialized config.

Deployment uses real SOL. Review the compiled program, fee budget, account rent and upgrade authority before deployment. Use the generated program key with the Mainnet binary at `.echo/mainnet/target/deploy/echo_registry.so`. Verify deployed bytes before initialization. Keep the authority and resolver keys separate from each other and from Devnet. Only the initialization process needs `ECHO_MAINNET_AUTHORITY_KEYPAIR`. Set `ECHO_MAINNET_RESOLVER_KEYPAIR` for initialization and resolution. Both variables take absolute file paths. Keep signing keys off the web server.

From the generated workspace, the initialization command is `node scripts/initialize.mjs --mainnet`. Fund the resolver separately. Run `node scripts/worker.mjs` there with the resolver environment after checking the on-chain configuration. Monitor resolver costs because anyone can create predictions. The resolver remains trusted. Evidence downloads depend on archive availability.
