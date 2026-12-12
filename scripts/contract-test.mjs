import assert from "node:assert/strict";
import { readFile, mkdir, writeFile, mkdtemp, rm } from "node:fs/promises";
import { LiteSVM, FailedTransactionMetadata } from "litesvm";
import { getTransactionDecoder } from "@solana/kit";
import {
  Keypair,
  Connection,
  PublicKey,
  Transaction,
  VersionedTransaction,
  SystemProgram,
} from "@solana/web3.js";
import {
  registry,
  address,
  configAddress,
  creation,
  revelation,
  rustTerms,
  BN,
} from "../lib/chain.mjs";
import { commitmentV2, REGISTRY_GENESIS } from "../lib/protocol.mjs";
import { storage } from "../server/store.mjs";
import { resolveOne } from "../server/resolver.mjs";
import { hash } from "../server/coingecko.mjs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import bs58 from "bs58";
const idl = JSON.parse(await readFile("lib/idl.json", "utf8"));
const native = new LiteSVM();
// Bridge Anchor's web3.js transaction format into LiteSVM's current Kit API.
const svm = {
  addProgramFromFile: (id, path) =>
    native.addProgramFromFile(id.toBase58(), path),
  airdrop: (id, lamports) => native.airdrop(id.toBase58(), lamports),
  getAccount(id) {
    const a = native.getAccount(id.toBase58());
    return a
      ? {
          data: a.data,
          owner: new PublicKey(a.programAddress),
          lamports: Number(a.lamports),
          executable: a.executable,
        }
      : null;
  },
  setAccount: (id, a) =>
    native.setAccount({
      address: id.toBase58(),
      data: a.data,
      programAddress: a.owner.toBase58(),
      lamports: BigInt(a.lamports),
      executable: a.executable,
      space: BigInt(a.data.length),
    }),
  getClock: () => native.getClock(),
  setClock: (c) => native.setClock(c),
  expireBlockhash: () => native.expireBlockhash(),
  latestBlockhash: () => native.latestBlockhash(),
  sendTransaction: (tx) =>
    native.sendTransaction(getTransactionDecoder().decode(tx.serialize())),
};
const programId = new PublicKey(idl.address);
svm.addProgramFromFile(programId, "target/deploy/echo_registry.so");
const owner = Keypair.generate(),
  attacker = Keypair.generate(),
  resolver = Keypair.generate();
for (const k of [owner, attacker, resolver])
  svm.airdrop(k.publicKey, 10_000_000_000n);
const loader = new PublicKey("BPFLoaderUpgradeab1e11111111111111111111111");
const [programData] = PublicKey.findProgramAddressSync(
  [programId.toBuffer()],
  loader,
);
// LiteSVM loads an immutable program by default. This fixture installs the
// upgrade authority metadata; every protocol operation below runs compiled SBF.
const data = svm.getAccount(programData);
const bytes = Buffer.from(data.data);
bytes[12] = 1;
owner.publicKey.toBuffer().copy(bytes, 13);
svm.setAccount(programData, { ...data, data: bytes });
const wallet = {
  publicKey: owner.publicKey,
  signTransaction: async (tx) => tx,
  signAllTransactions: async (tx) => tx,
};
const program = registry(idl, new Connection("http://127.0.0.1:8899"), wallet);
const config = configAddress(programId);
const now = 1800000000;
function clock(seconds) {
  const c = svm.getClock();
  c.unixTimestamp = BigInt(seconds);
  svm.setClock(c);
}
clock(now);
const cases = [];
function send(tx, signers = [owner]) {
  svm.expireBlockhash();
  tx.recentBlockhash = svm.latestBlockhash();
  tx.feePayer = signers[0].publicKey;
  tx.sign(...signers);
  return svm.sendTransaction(
    VersionedTransaction.deserialize(
      tx.serialize({ requireAllSignatures: false, verifySignatures: false }),
    ),
  );
}
function success(name, tx, signers) {
  const r = send(tx, signers);
  assert.ok(
    !(r instanceof FailedTransactionMetadata),
    name +
      ": " +
      r.toString() +
      (r instanceof FailedTransactionMetadata
        ? "\n" + r.meta().logs().join("\n")
        : ""),
  );
  cases.push({ name, passed: true });
  console.log("PASS", name);
  return r;
}
function failure(name, tx, signers, expected) {
  const r = send(tx, signers);
  assert.ok(
    r instanceof FailedTransactionMetadata,
    name + " unexpectedly succeeded",
  );
  if (expected)
    assert.match(r.meta().logs().join("\n"), new RegExp(expected), name);
  cases.push({ name, passed: true });
  console.log("PASS", name);
  return r;
}
function read(nonce) {
  return program.coder.accounts.decode(
    "prediction",
    Buffer.from(
      svm.getAccount(address(programId, owner.publicKey, nonce)).data,
    ),
  );
}
const init = (signer) =>
  program.methods
    .initialize(resolver.publicKey)
    .accountsStrict({
      authority: signer.publicKey,
      config,
      program: programId,
      programData,
      systemProgram: SystemProgram.programId,
    })
    .transaction();
failure(
  "unauthorized config initialization",
  await init(attacker),
  [attacker],
  "Unauthorized",
);
success("upgrade authority initializes resolver config", await init(owner));
failure("config cannot be reinitialized", await init(owner));
const p = {
  asset: "solana",
  operator: "gte",
  targetMicros: 250000000,
  deadlineMs: (now + 120) * 1000,
  revealByMs: (now + 60) * 1000,
};
success(
  "public creation",
  await creation(program, owner.publicKey.toBase58(), p, "1"),
);
assert.equal(read("1").state, 1);
assert.equal(
  Buffer.from(read("1").commitment).toString("hex"),
  await commitmentV2(p, "00".repeat(32), {
    programId: idl.address,
    network: REGISTRY_GENESIS,
    owner: owner.publicKey.toBase58(),
    nonce: "1",
  }),
);
cases.push({ name: "Rust and JavaScript canonical hash agree", passed: true });
failure(
  "duplicate nonce creation",
  await creation(program, owner.publicKey.toBase58(), p, "1"),
);
const salt = "ab".repeat(32);
const domain = {
  programId: idl.address,
  owner: owner.publicKey.toBase58(),
  nonce: "2",
};
const digest = await commitmentV2(p, salt, domain);
success(
  "sealed creation",
  await creation(program, owner.publicKey.toBase58(), p, "2", digest),
);
const key = address(programId, owner.publicKey, "2");
failure(
  "unauthorized reveal",
  await program.methods
    .reveal(rustTerms(p), Array.from(Buffer.from(salt, "hex")))
    .accountsStrict({ owner: attacker.publicKey, prediction: key })
    .transaction(),
  [attacker],
  "Unauthorized",
);
const unsignedReveal = await revelation(
  program,
  owner.publicKey.toBase58(),
  p,
  "2",
  salt,
);
assert.throws(() => send(unsignedReveal, [attacker]), /sign/i);
cases.push({
  name: "missing owner signature rejected by transaction validation",
  passed: true,
});
failure(
  "wrong salt",
  await revelation(
    program,
    owner.publicKey.toBase58(),
    p,
    "2",
    "cd".repeat(32),
  ),
  undefined,
  "CommitmentMismatch",
);
failure(
  "changed terms",
  await revelation(
    program,
    owner.publicKey.toBase58(),
    { ...p, targetMicros: 1 },
    "2",
    salt,
  ),
  undefined,
  "CommitmentMismatch",
);
success(
  "owner reveal",
  await revelation(program, owner.publicKey.toBase58(), p, "2", salt),
);
failure(
  "double reveal",
  await revelation(program, owner.publicKey.toBase58(), p, "2", salt),
  undefined,
  "InvalidState",
);
success(
  "copy commitment into new nonce creates only a new sealed account",
  await creation(program, owner.publicKey.toBase58(), p, "3", digest),
);
failure(
  "cross-nonce commitment replay cannot reveal",
  await revelation(program, owner.publicKey.toBase58(), p, "3", salt),
  undefined,
  "CommitmentMismatch",
);
const attackerDigest = await commitmentV2(p, salt, {
  ...domain,
  owner: attacker.publicKey.toBase58(),
  nonce: "4",
});
success(
  "second replay fixture creation",
  await creation(program, owner.publicKey.toBase58(), p, "4", attackerDigest),
);
failure(
  "cross-owner commitment replay",
  await revelation(program, owner.publicKey.toBase58(), p, "4", salt),
  undefined,
  "CommitmentMismatch",
);
for (const [nonce, field] of [
  ["5", "programId"],
  ["6", "network"],
]) {
  const d = await commitmentV2(p, salt, {
    ...domain,
    nonce,
    [field]: "11111111111111111111111111111111",
  });
  success(
    field + " replay fixture",
    await creation(program, owner.publicKey.toBase58(), p, nonce, d),
  );
  failure(
    "cross-" + field + " replay",
    await revelation(program, owner.publicKey.toBase58(), p, nonce, salt),
    undefined,
    "CommitmentMismatch",
  );
}
const resolve = (
  nonce,
  who = resolver,
  price = 250000000,
  time = p.deadlineMs,
  insufficient = false,
  hash = Array(32).fill(7),
) =>
  program.methods
    .resolve(hash, new BN(time), new BN(String(price)), insufficient)
    .accountsStrict({
      resolver: who.publicKey,
      prediction: address(programId, owner.publicKey, nonce),
    })
    .transaction();
failure(
  "unauthorized resolver",
  await resolve("1", attacker),
  [attacker],
  "Unauthorized",
);
failure(
  "resolution before complete observation window",
  await resolve("1"),
  [resolver],
  "TooEarly",
);
failure(
  "premature sealed expiry",
  await program.methods
    .expire()
    .accountsStrict({ prediction: address(programId, owner.publicKey, "3") })
    .transaction(),
  undefined,
  "TooEarly",
);
clock(now + 60);
success(
  "sealed boundary fixture creation",
  await creation(
    program,
    owner.publicKey.toBase58(),
    { ...p, revealByMs: p.deadlineMs },
    "7",
    await commitmentV2({ ...p, revealByMs: p.deadlineMs }, salt, {
      ...domain,
      nonce: "7",
    }),
  ),
);
clock(now + 61);
failure(
  "reveal after cutoff",
  await revelation(program, owner.publicKey.toBase58(), p, "3", salt),
  undefined,
  "RevealExpired",
);
success(
  "permissionless expiry",
  await program.methods
    .expire()
    .accountsStrict({ prediction: address(programId, owner.publicKey, "3") })
    .transaction(),
  [attacker],
);
assert.equal(read("3").state, 4);
failure(
  "expired sealed account cannot reveal",
  await revelation(program, owner.publicKey.toBase58(), p, "3", salt),
  undefined,
  "InvalidState",
);
clock(now + 120);
success(
  "reveal at exact cutoff",
  await revelation(
    program,
    owner.publicKey.toBase58(),
    { ...p, revealByMs: p.deadlineMs },
    "7",
    salt,
  ),
);
clock(now + 3720);
failure(
  "sample before deadline",
  await resolve("1", resolver, 250000000, p.deadlineMs - 1),
  [resolver],
  "InvalidEvidence",
);
failure(
  "sample beyond observation window",
  await resolve("1", resolver, 250000000, p.deadlineMs + 3600001),
  [resolver],
  "InvalidEvidence",
);
failure(
  "zero evidence hash",
  await resolve(
    "1",
    resolver,
    250000000,
    p.deadlineMs,
    false,
    Array(32).fill(0),
  ),
  [resolver],
  "InvalidEvidence",
);
success("deadline equality resolves correct", await resolve("1"), [resolver]);
assert.equal(read("1").state, 2);
failure("double resolution", await resolve("1"), [resolver], "InvalidState");
success(
  "incorrect outcome recomputed on chain",
  await resolve("2", resolver, 249000000),
  [resolver],
);
assert.equal(read("2").state, 3);
success(
  "missing data is separate from incorrect",
  await resolve("7", resolver, 0, 0, true),
  [resolver],
);
assert.equal(read("7").state, 5);
failure(
  "past deadline creation",
  await creation(program, owner.publicKey.toBase58(), p, "8"),
  undefined,
  "InvalidTerms",
);

// Run the real job implementation against the compiled program. The only
// synthetic input here is the provider response and the SVM clock.
clock(now + 4000);
const pipelineTerms = {
  ...p,
  deadlineMs: (now + 4100) * 1000,
  revealByMs: (now + 4050) * 1000,
};
success(
  "resolver pipeline public creation",
  await creation(program, owner.publicKey.toBase58(), pipelineTerms, "9"),
);
success(
  "resolver retry fixture creation",
  await creation(program, owner.publicKey.toBase58(), pipelineTerms, "10"),
);
clock(now + 7700);
const originalFetch = program.account.prediction.fetch;
program.account.prediction.fetch = async (key) =>
  program.coder.accounts.decode(
    "prediction",
    Buffer.from(svm.getAccount(new PublicKey(key)).data),
  );
const temp = await mkdtemp(join(tmpdir(), "echo-resolver-svm-"));
const store = storage(temp);
let calls = 0;
const raw = JSON.stringify({ prices: [[pipelineTerms.deadlineMs, 250]] });
const api = {
  history: async () => {
    calls++;
    return {
      provider: "CoinGecko",
      endpoint:
        "https://pro-api.coingecko.com/api/v3/coins/solana/market_chart/range",
      query: {
        vs_currency: "usd",
        from: String(pipelineTerms.deadlineMs / 1000),
        to: String((pipelineTerms.deadlineMs + 3600000) / 1000),
        precision: "full",
      },
      retrievedAt: new Date().toISOString(),
      httpStatus: 200,
      payloadHash: hash(raw),
      raw,
      samples: JSON.parse(raw).prices,
    };
  },
};
const dependencies = {
  store,
  api,
  getWallet: async () => ({ publicKey: resolver.publicKey }),
  connect: async () => ({
    program,
    connection: {
      getSlot: async () => 1,
      getBlockTime: async () => Number(svm.getClock().unixTimestamp),
    },
  }),
};
try {
  let loseConfirmation = true;
  program.provider.sendAndConfirm = async (tx) => {
    const result = send(tx, [resolver]);
    if (result instanceof FailedTransactionMetadata)
      throw Error(result.meta().logs().join("\n"));
    if (loseConfirmation) {
      loseConfirmation = false;
      throw Error("synthetic confirmation timeout after landed transaction");
    }
    return bs58.encode(result.signature());
  };
  await assert.rejects(
    resolveOne(
      address(programId, owner.publicKey, "9").toBase58(),
      dependencies,
    ),
    /synthetic confirmation timeout/,
  );
  assert.equal(read("9").state, 2);
  const done = await resolveOne(
    address(programId, owner.publicKey, "9").toBase58(),
    dependencies,
  );
  assert.equal(done.alreadyResolved, true);
  assert.equal(calls, 1);
  cases.push({
    name: "landed transaction with lost confirmation is idempotent",
    passed: true,
  });
  console.log("PASS landed transaction with lost confirmation is idempotent");
  let failBeforeSend = true;
  program.provider.sendAndConfirm = async (tx) => {
    if (failBeforeSend) {
      failBeforeSend = false;
      throw Error("synthetic transport failure before send");
    }
    const result = send(tx, [resolver]);
    if (result instanceof FailedTransactionMetadata)
      throw Error(result.meta().logs().join("\n"));
    return bs58.encode(result.signature());
  };
  await assert.rejects(
    resolveOne(
      address(programId, owner.publicKey, "10").toBase58(),
      dependencies,
    ),
    /synthetic transport failure/,
  );
  assert.equal(read("10").state, 1);
  const count = calls;
  const doneRetry = await resolveOne(
    address(programId, owner.publicKey, "10").toBase58(),
    dependencies,
  );
  assert.equal(doneRetry.status, "correct");
  assert.equal(calls, count);
  assert.equal(read("10").state, 2);
  cases.push({
    name: "retry reuses archived evidence after failure before broadcast",
    passed: true,
  });
  console.log(
    "PASS retry reuses archived evidence after failure before broadcast",
  );
} finally {
  program.account.prediction.fetch = originalFetch;
  await rm(temp, { recursive: true, force: true });
}

clock(now + 8000);
const bounded = {
  ...p,
  deadlineMs: (now + 8100) * 1000,
  revealByMs: (now + 8050) * 1000,
};
// Invalid on-chain fixtures deliberately bypass SDK validation.
const rawCreation = (nonce, t) =>
  program.methods
    .createPublic(new BN(nonce), {
      asset: t.asset,
      operator: t.operator === "gte" ? 0 : 1,
      targetMicros: new BN(String(t.targetMicros)),
      deadlineMs: new BN(t.deadlineMs),
      revealByMs: new BN(t.revealByMs),
    })
    .accountsStrict({
      owner: owner.publicKey,
      config,
      prediction: address(programId, owner.publicKey, nonce),
      systemProgram: SystemProgram.programId,
    })
    .transaction();
for (const [name, overrides] of [
  ["uppercase asset rejected", { asset: "SOLANA" }],
  ["oversized asset rejected", { asset: "a".repeat(101) }],
  ["zero target rejected", { targetMicros: 0 }],
  ["unsafe target rejected", { targetMicros: 9007199254740992 }],
  [
    "reveal cutoff after deadline rejected",
    { revealByMs: bounded.deadlineMs + 1 },
  ],
])
  failure(
    name,
    await rawCreation("11", { ...bounded, ...overrides }),
    undefined,
    "InvalidTerms",
  );
success(
  "maximum u64 nonce and longest supported asset",
  await creation(
    program,
    owner.publicKey.toBase58(),
    { ...bounded, asset: "a".repeat(100), operator: "lte" },
    "18446744073709551615",
  ),
);
success(
  "second lte fixture",
  await creation(
    program,
    owner.publicKey.toBase58(),
    { ...bounded, operator: "lte" },
    "12",
  ),
);
success(
  "unrevealed resolution fixture",
  await creation(
    program,
    owner.publicKey.toBase58(),
    bounded,
    "13",
    await commitmentV2(bounded, salt, { ...domain, nonce: "13" }),
  ),
);
clock(now + 11700);
const attestation = (
  nonce,
  observed = bounded.deadlineMs,
  price = 250000000,
  insufficient = false,
) =>
  program.methods
    .resolve(
      Array(32).fill(8),
      new BN(observed),
      new BN(String(price)),
      insufficient,
    )
    .accountsStrict({
      resolver: resolver.publicKey,
      prediction: address(programId, owner.publicKey, nonce),
    })
    .transaction();
failure(
  "sealed prediction cannot resolve",
  await attestation("13"),
  [resolver],
  "InvalidState",
);
failure(
  "missing data cannot carry a price",
  await attestation("12", 0, 1, true),
  [resolver],
  "InvalidEvidence",
);
failure(
  "missing data cannot carry a timestamp",
  await attestation("12", bounded.deadlineMs, 0, true),
  [resolver],
  "InvalidEvidence",
);
failure(
  "unsafe observed price rejected",
  await attestation("12", bounded.deadlineMs, 9007199254740992),
  [resolver],
  "InvalidEvidence",
);
success(
  "lte equality resolves correct",
  await attestation("18446744073709551615"),
  [resolver],
);
assert.equal(read("18446744073709551615").state, 2);
success(
  "lte above-target price resolves incorrect",
  await attestation("12", bounded.deadlineMs, 251000000),
  [resolver],
);
assert.equal(read("12").state, 3);
const releaseBinary = await readFile("target/deploy/echo_registry.so");

await mkdir("docs/verification", { recursive: true });
await writeFile(
  "docs/verification/contract-tests.json",
  JSON.stringify(
    {
      kind: "local-litesvm-compiled-sbf",
      binarySHA256: hash(releaseBinary),
      sbpfVersion: releaseBinary.readUInt32LE(48),
      liveDevnet: false,
      liveMainnet: false,
      commitmentNetwork: REGISTRY_GENESIS,
      syntheticPrices: true,
      clockWarped: true,
      programId: idl.address,
      runAt: new Date().toISOString(),
      passed: cases.length,
      cases,
    },
    null,
    2,
  ) + "\n",
);
console.log(
  `${cases.length} compiled-program assertions passed. Local SVM, synthetic prices and clock.`,
);
