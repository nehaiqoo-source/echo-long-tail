"use client";
import { mainnet } from "../lib/cluster.mjs";
import { parseDraft } from "../lib/parser.mjs";
import { useCallback, useEffect, useState } from "react";
import { Connection, PublicKey } from "@solana/web3.js";
import { Icon, SignalGraphic, AssetMark } from "./ui";
import idl from "../lib/idl.json";
import verificationWallets from "../lib/verification-wallets.json";
import {
  registry,
  creation,
  revelation,
  address,
  sendWallet,
} from "../lib/chain.mjs";
import {
  terms,
  usdMicros,
  commitmentV2,
  toHex,
  REGISTRY_GENESIS,
} from "../lib/protocol.mjs";
import { sealBackup, openBackup } from "../lib/vault.mjs";
import { normalizeTweetUrl, attachTweetMemo } from "../lib/tweet-reference.mjs";
type TweetPayload = {
  prediction: string;
  url: string;
  signature: string;
  network: string;
};
function tweetStorageKey(p: TweetPayload) {
  return "echo:tweet:" + p.network + ":" + p.prediction;
}
function storedTweets(network: string): TweetPayload[] {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith("echo:tweet:" + network + ":"))
      .flatMap((k) => {
        try {
          const p = JSON.parse(localStorage.getItem(k) || "null");
          return p &&
            typeof p.prediction === "string" &&
            typeof p.url === "string" &&
            typeof p.signature === "string" &&
            p.network === network
            ? [p]
            : [];
        } catch {
          return [];
        }
      });
  } catch {
    return [];
  }
}

type Terms = {
  asset: string;
  operator: string;
  targetMicros: number;
  deadlineMs: number;
  revealByMs: number;
};
type Prediction = {
  id: string;
  owner: string;
  nonce: string;
  status: string;
  commitment: string;
  deadlineMs: number;
  revealByMs: number;
  createdMs: number;
  evidenceHash: string;
  priceMicros: number;
  observedMs: number;
  terms: Terms | null;
  tweetReference?: { url: string; signature: string; proof: string } | null;
};
type Rank = {
  owner: string;
  total: number;
  correct: number;
  incorrect: number;
  expired: number;
  insufficient: number;
  pending: number;
  resolved: number;
  accuracy: number | null;
  score: number;
};
type Wallet = {
  publicKey: PublicKey;
  connect: () => Promise<unknown>;
  disconnect: () => Promise<void>;
  signTransaction: (tx: any) => Promise<any>;
  signAllTransactions: (txs: any[]) => Promise<any[]>;
  on?: (event: string, cb: () => void) => void;
  removeListener?: (event: string, cb: () => void) => void;
};
type Health = {
  configured: boolean;
  network: string;
  programId?: string;
  message?: string;
  coingeckoConfigured: boolean;
  genesis?: string;
};
const short = (s: string) => s.slice(0, 5) + "…" + s.slice(-5);
const date = (n: number) =>
  new Date(n).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
const usd = (n: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 6,
  }).format(n / 1e6);
const labels: Record<string, string> = {
  sealed: "Sealed",
  open: "Awaiting observation",
  correct: "Correct",
  incorrect: "Incorrect",
  expired: "Unrevealed expiry",
  insufficient_data: "Insufficient data",
};
function saveFile(name: string, data: unknown) {
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function json(url: string, options?: RequestInit) {
  const r = await fetch(url, options);
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Request failed");
  return data;
}
const demo = process.env.NEXT_PUBLIC_ECHO_DEMO === "1";
export default function Home() {
  const [health, setHealth] = useState<Health | null>(null),
    [predictions, setPredictions] = useState<Prediction[]>([]),
    [ranks, setRanks] = useState<Rank[]>([]);
  const [wallet, setWallet] = useState<Wallet | null>(null),
    [owner, setOwner] = useState(""),
    [tab, setTab] = useState("Record"),
    [filter, setFilter] = useState("all");
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [loading, setLoading] = useState(true),
    [signature, setSignature] = useState("");
  const [tweetUrl, setTweetUrl] = useState("");
  const [autoToken, setAutoToken] = useState(true),
    [tokenSource, setTokenSource] = useState("sentence"),
    [tokenPending, setTokenPending] = useState(false),
    [tokenMessage, setTokenMessage] = useState(""),
    [tweetText, setTweetText] = useState(""),
    [tokenCandidates, setTokenCandidates] = useState<
      { id: string; name: string; symbol: string }[]
    >([]);
  const [reviewTweet, setReviewTweet] = useState<string | null>(null);
  const [pendingTweets, setPendingTweets] = useState<TweetPayload[]>([]);
  const [asset, setAsset] = useState("solana"),
    [operator, setOperator] = useState("gte"),
    [target, setTarget] = useState(""),
    [deadline, setDeadline] = useState(""),
    [revealBy, setRevealBy] = useState(""),
    [sealed, setSealed] = useState(false),
    [passphrase, setPassphrase] = useState(""),
    [confirmed, setConfirmed] = useState(false);
  const [natural, setNatural] = useState(""),
    [parser, setParser] = useState(""),
    [review, setReview] = useState<Terms | null>(null);
  const [selected, setSelected] = useState<Prediction | null>(null),
    [evidence, setEvidence] = useState<any>(null),
    [evidenceLoading, setEvidenceLoading] = useState(false),
    [revealPass, setRevealPass] = useState(""),
    [restored, setRestored] = useState<any>(null),
    [passportOwner, setPassportOwner] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const input = tokenSource === "tweet" ? tweetUrl : natural;
    if (!autoToken || !input.trim()) {
      setTokenPending(false);
      return;
    }
    if (tokenSource === "tweet") {
      try {
        normalizeTweetUrl(input);
      } catch {
        setTokenMessage("Paste a full X post link, or paste its text above.");
        setTokenPending(false);
        return;
      }
    }
    setTokenPending(true);
    const timer = setTimeout(async () => {
      try {
        const data = await json("/api/detect-token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            tokenSource === "tweet" ? { tweetUrl: input } : { text: input },
          ),
          signal: controller.signal,
        });
        if (!active) return;
        setTokenCandidates(data.candidates);
        if (tokenSource === "tweet") setTweetText(data.text);
        setAsset(data.asset || "");
        setReview(null);
        setConfirmed(false);
        setTokenMessage(
          data.asset
            ? `Detected ${data.candidates[0].name} (${data.candidates[0].symbol.toUpperCase()}). Check the asset before signing.`
            : data.total
              ? `Choose the token you mean. ${data.total} CoinGecko assets matched.${data.total > 100 ? " Only the first 100 are shown; enter an exact ID if needed." : ""}${data.unknown.length ? " Unrecognized cashtags: " + data.unknown.join(", ") + "." : ""}`
              : "No matching token found. Use a $cashtag, a full token name, or enter its CoinGecko ID manually.",
        );
      } catch (e) {
        if (active) setTokenMessage((e as Error).message);
      } finally {
        if (active) setTokenPending(false);
      }
    }, 650);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [natural, tweetUrl, tokenSource, autoToken]);
  function changeTokenText(value: string, source: string) {
    if (source === "sentence") setNatural(value);
    else setTweetUrl(value);
    setTokenSource(source);
    setParser("");
    setReview(null);
    setConfirmed(false);
    setTokenMessage("");
    setTweetText("");
    setTokenCandidates([]);
    if (autoToken) {
      setAsset("");
      setTokenPending(Boolean(value.trim()));
    }
  }
  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const h = await json("/api/health");
      setHealth(h);
      if (h.configured) {
        const d = await json("/api/predictions");
        setPredictions(d.predictions);
        setRanks(d.passports || d.leaderboard);
      } else {
        setPredictions([]);
        setRanks([]);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  useEffect(() => {
    if (!wallet) return;
    const changed = () => {
      setOwner(wallet.publicKey?.toBase58() || "");
      setReview(null);
      setConfirmed(false);
      setPassphrase("");
      setRevealPass("");
    };
    wallet.on?.("accountChanged", changed);
    wallet.on?.("disconnect", changed);
    return () => {
      wallet.removeListener?.("accountChanged", changed);
      wallet.removeListener?.("disconnect", changed);
    };
  }, [wallet]);
  useEffect(() => {
    if (!selected) return;
    const previous = document.activeElement as HTMLElement | null;
    const modal = document.querySelector(".modal") as HTMLElement | null;
    const focusable = () =>
      modal?.querySelectorAll<HTMLElement>(
        "button:not(:disabled),a[href],input:not(:disabled)",
      );
    focusable()?.[0]?.focus();
    const keys = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelected(null);
      if (event.key === "Tab") {
        const items = focusable();
        if (!items?.length) return;
        const first = items[0],
          last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", keys);
    return () => {
      document.removeEventListener("keydown", keys);
      previous?.focus();
    };
  }, [selected]);
  useEffect(() => {
    if (
      !selected ||
      !/^[0-9a-f]{64}$/.test(selected.evidenceHash) ||
      /^0+$/.test(selected.evidenceHash)
    )
      return;
    const controller = new AbortController();
    let active = true;
    setEvidenceLoading(true);
    json("/api/evidence/" + selected.evidenceHash, {
      signal: controller.signal,
    })
      .then((data) => {
        if (
          data.hash !== selected.evidenceHash ||
          data.evidence?.prediction !== selected.id
        )
          throw Error("Evidence does not match this prediction");
        if (active) setEvidence(data);
      })
      .catch((e) => {
        if (active) setError((e as Error).message);
      })
      .finally(() => {
        if (active) setEvidenceLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [selected]);
  useEffect(() => {
    if (health?.genesis) setPendingTweets(storedTweets(health.genesis));
  }, [health?.genesis]);
  async function indexTweet(payload: TweetPayload) {
    await json("/api/tweet-references", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    try {
      localStorage.removeItem(tweetStorageKey(payload));
    } catch {}
    setPendingTweets((current) =>
      current.filter(
        (p) =>
          p.prediction !== payload.prediction || p.network !== payload.network,
      ),
    );
  }
  async function syncTweets() {
    await run(async () => {
      for (const p of pendingTweets) await indexTweet(p);
      await refresh();
      setNotice("X post links synced.");
    });
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function connect(kind: string) {
    await run(async () => {
      const w = window as any;
      const provider =
        kind === "Phantom" ? w.phantom?.solana || w.solana : w.solflare;
      if (!provider?.connect)
        throw Error(`Install the ${kind} browser wallet to connect.`);
      await provider.connect();
      if (!provider.publicKey) throw Error("Wallet did not return an account");
      setWallet(provider);
      setOwner(provider.publicKey.toBase58());
      setPassportOwner(provider.publicKey.toBase58());
      setNotice(
        "Wallet connected. Transactions use " +
          (health?.network || (mainnet ? "mainnet" : "devnet")) +
          ".",
      );
    });
  }
  function prepare() {
    if (tokenPending) {
      setError(
        "Wait for token detection, or turn it off and enter an asset ID.",
      );
      return;
    }
    setError("");
    try {
      const deadlineMs = new Date(deadline).getTime();
      if (deadlineMs <= Date.now() + 60000)
        throw Error("Choose a deadline at least a minute from now");
      const revealByMs = sealed ? new Date(revealBy).getTime() : deadlineMs;
      const p = terms({
        asset,
        operator,
        targetMicros: usdMicros(target),
        deadlineMs,
        revealByMs,
      });
      if (revealByMs <= Date.now())
        throw Error("Reveal time must be in the future");
      setReviewTweet(normalizeTweetUrl(tweetUrl));
      setReview(p);
      setConfirmed(false);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  async function parse() {
    await run(async () => {
      const p = parseDraft(tweetText || natural.trim());
      if (!autoToken) setAsset(p.asset);
      else if (!asset)
        throw Error(
          "Choose the detected token or enter its CoinGecko ID before parsing terms.",
        );
      setOperator(p.operator);
      setTarget(
        (BigInt(p.targetMicros) / BigInt(1000000)).toString() +
          "." +
          String(p.targetMicros % 1000000).padStart(6, "0"),
      );
      const local = (ms: number) => {
        const d = new Date(ms);
        return new Date(ms - d.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 19);
      };
      setDeadline(p.deadlineMs ? local(p.deadlineMs) : "");
      setRevealBy(p.deadlineMs ? local(p.deadlineMs) : "");
      setReview(null);
      setParser("rule-based");
      setNotice(
        p.deadlineMs
          ? "Draft terms filled in. Review the form before signing."
          : "Price filled in. Choose the exact deadline and time before signing.",
      );
    });
  }
  async function liveProgram() {
    if (!wallet || !owner) throw Error("Connect your wallet first");
    const h = await json("/api/health");
    if (!h.configured) throw Error(h.message);
    if (h.programId !== idl.address)
      throw Error("Registry ID does not match this app");
    const connection = new Connection(window.location.origin + "/api/rpc", {
      commitment: "confirmed",
      disableRetryOnRateLimit: true,
    });
    const genesis = await connection.getGenesisHash();
    if (
      genesis !== h.genesis ||
      (h.network !== "localnet" && genesis !== REGISTRY_GENESIS) ||
      (mainnet && h.network !== "mainnet") ||
      health?.genesis !== genesis
    )
      throw Error("Wallet request is on an unexpected network");
    return {
      program: registry(idl, connection, wallet),
      connection,
      genesis: h.genesis as string,
    };
  }
  async function create() {
    await run(async () => {
      if (!review || !confirmed)
        throw Error("Confirm the structured terms first");
      const { program, connection, genesis } = await liveProgram();
      const nonce = new DataView(
        crypto.getRandomValues(new Uint8Array(8)).buffer,
      )
        .getBigUint64(0, true)
        .toString();
      const domain = {
        programId: idl.address,
        network: REGISTRY_GENESIS,
        owner,
        nonce,
      };
      let digest: string | null = null;
      if (sealed) {
        const salt = toHex(crypto.getRandomValues(new Uint8Array(32)));
        digest = await commitmentV2(review, salt, domain);
        const record = { terms: review, salt, domain, commitment: digest };
        const encrypted = await sealBackup(record, passphrase);
        const id = address(idl.address, owner, nonce).toBase58();
        localStorage.setItem("echo:sealed:" + id, JSON.stringify(encrypted));
        saveFile("echo-sealed-" + id + ".json", encrypted);
      }
      const tx = await creation(program, owner, review, nonce, digest);
      const predictionId = address(idl.address, owner, nonce).toBase58();
      if (reviewTweet)
        attachTweetMemo(
          tx,
          {
            programId: idl.address,
            network: genesis,
            prediction: predictionId,
            owner,
          },
          reviewTweet,
        );
      const sig = await sendWallet(connection, wallet!, tx);
      setSignature(sig);
      setNotice(
        sealed
          ? "Sealed prediction confirmed. Keep the encrypted backup and passphrase until reveal."
          : "Public prediction confirmed.",
      );
      if (reviewTweet) {
        const payload = {
          prediction: predictionId,
          url: reviewTweet,
          signature: sig,
          network: genesis,
        };
        setPendingTweets((current) => [
          ...current.filter((p) => p.prediction !== predictionId),
          payload,
        ]);
        try {
          localStorage.setItem(
            tweetStorageKey(payload),
            JSON.stringify(payload),
          );
        } catch {}
        try {
          await indexTweet(payload);
        } catch {
          setNotice(
            "Prediction confirmed. Your X link is signed on-chain, but its display has not synced. Use Sync X links to retry without creating another prediction.",
          );
        }
      }
      setReview(null);
      setPassphrase("");
      setConfirmed(false);
      setTweetUrl("");
      setTweetText("");
      setTokenMessage("");
      setTokenCandidates([]);
      setNatural("");
      setParser("");
      setReviewTweet(null);
      await refresh();
    });
  }
  function details(p: Prediction) {
    setSelected(p);
    setEvidence(null);
    setError("");
    setEvidenceLoading(
      /^[0-9a-f]{64}$/.test(p.evidenceHash) && !/^0+$/.test(p.evidenceHash),
    );
    setRestored(null);
    setRevealPass("");
  }
  async function reveal() {
    await run(async () => {
      if (!selected || !wallet)
        throw Error("Connect the prediction owner wallet");
      if (owner !== selected.owner)
        throw Error("Connect the wallet that created this prediction");
      const stored =
        restored ||
        JSON.parse(
          localStorage.getItem("echo:sealed:" + selected.id) || "null",
        );
      if (!stored)
        throw Error("Import the encrypted backup for this prediction");
      const record = await openBackup(stored, revealPass);
      if (
        record.domain.owner !== owner ||
        record.domain.programId !== idl.address ||
        record.domain.network !== REGISTRY_GENESIS ||
        record.domain.nonce !== selected.nonce ||
        record.commitment !== selected.commitment
      )
        throw Error(
          "Backup belongs to a different prediction, wallet, or network",
        );
      const { program, connection } = await liveProgram();
      const tx = await revelation(
        program,
        owner,
        record.terms,
        record.domain.nonce,
        record.salt,
      );
      const sig = await sendWallet(connection, wallet, tx);
      setSignature(sig);
      setNotice("Prediction revealed and confirmed.");
      setRevealPass("");
      setSelected(null);
      await refresh();
    });
  }
  const shown = predictions.filter(
    (p) =>
      filter === "all" ||
      (filter === "mine" ? p.owner === owner : p.status === filter),
  );
  const verification = (address: string) =>
    health?.network === "devnet" && verificationWallets.includes(address);
  const passport = ranks.find((r) => r.owner === (passportOwner || owner));
  const explorer = (id: string, tx = false) =>
    "https://explorer.solana.com/" +
    (tx ? "tx/" : "address/") +
    id +
    (mainnet ? "" : "?cluster=devnet");
  return (
    <div className="shell">
      {mainnet && (
        <p role="status" className="notice">
          Solana Mainnet. Signing costs real SOL for fees and account rent.
          Check your wallet before confirming.
        </p>
      )}
      <header className="app-header">
        <div className="header-inner">
          <a className="brand" href="/" aria-label="Echo home">
            <span className="echo-mark">
              <i />
              <i />
              <i />
            </span>
            echo<span className="brand-dot">.</span>
          </a>
          <nav aria-label="Main navigation">
            {["Record", "Leaderboard", "Passport"].map((t, i) => (
              <button
                key={t}
                className={tab === t ? "nav-item active" : "nav-item"}
                onClick={() => setTab(t)}
              >
                <Icon name={["record", "rank", "passport"][i]} />
                {t === "Record"
                  ? "Prediction record"
                  : t === "Passport"
                    ? "Prediction Passport"
                    : t}
              </button>
            ))}
          </nav>
          <div className="header-actions">
            <div className="network">
              <span />
              {health?.network === "localnet"
                ? "Local validator"
                : mainnet
                  ? "Solana Mainnet"
                  : "Solana devnet"}
            </div>
            <div className="wallet-actions">
              {demo ? (
                <span className="wallet-id">Devnet demo</span>
              ) : owner ? (
                <>
                  <span className="wallet-id">{short(owner)}</span>
                  <button
                    className="button small secondary"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await wallet?.disconnect();
                        setWallet(null);
                        setOwner("");
                      })
                    }
                  >
                    Disconnect
                  </button>
                </>
              ) : (
                <>
                  <button
                    className="button small secondary"
                    disabled={busy}
                    onClick={() => void connect("Solflare")}
                  >
                    Solflare
                  </button>
                  <button
                    className="button small"
                    disabled={busy}
                    onClick={() => void connect("Phantom")}
                  >
                    <Icon name="wallet" />
                    Connect Phantom
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </header>
      <main>
        <div className="content">
          <div className="page-crumb">
            <span>
              Echo protocol <span className="crumb-slash">/</span>{" "}
              {tab === "Record"
                ? "Prediction registry"
                : tab === "Passport"
                  ? "Prediction Passport"
                  : tab}
            </span>
            <span className="crumb-note">
              <Icon name="shield" />
              Accountability without financial stakes
            </span>
          </div>
          {error && (
            <div className="alert error" role="alert">
              {error}
            </div>
          )}
          {notice && (
            <div className="alert" role="status">
              {notice}
            </div>
          )}
          {signature && (
            <p className="transaction">
              Confirmed transaction:{" "}
              {health?.network !== "localnet" ? (
                <a
                  href={explorer(signature, true)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {short(signature)}
                </a>
              ) : (
                <code>{short(signature)} (local validator)</code>
              )}
            </p>
          )}
          {pendingTweets.length > 0 && (
            <div className="alert" role="status">
              {pendingTweets.length} signed X link
              {pendingTweets.length === 1 ? "" : "s"} waiting to sync.{" "}
              <button
                className="text-button"
                disabled={busy}
                onClick={() => void syncTweets()}
              >
                Sync X links
              </button>
            </div>
          )}
          {health && !health.configured && (
            <div className="setup">
              <strong>Registry setup needed</strong>
              <span>
                {health.message}. Follow the setup steps in README.md. The
                record stays empty until real accounts are available.
              </span>
            </div>
          )}
          {tab === "Record" && (
            <>
              <section className="intro">
                <div className="intro-copy">
                  <div className="intro-badge">
                    <Icon name="signal" />
                    {health?.network === "localnet"
                      ? "Local prediction registry"
                      : "Predictions, recorded on Solana"}
                  </div>
                  <h1>
                    Your calls.
                    <br />
                    On the record.
                  </h1>
                  <p>
                    Sign what you believe. Build a track record
                    <br className="desktop-break" /> that anyone can check.
                  </p>
                  <a className="hero-link" href="#create">
                    Make a prediction <Icon name="arrow" />
                  </a>
                </div>
                <SignalGraphic programId={health?.programId} />
                <div className="hero-footnote">
                  <Icon name="lock" />
                  <span>
                    {demo
                      ? "Explore Devnet records and draft a prediction. Signing is disabled in this demo."
                      : "Public or sealed. Fixed terms. Evidence at the deadline."}
                  </span>
                </div>
              </section>
              <a className="field-note" href="https://www.coingecko.com/en/api">
                Data by CoinGecko API
              </a>
              <section
                className="registry-overview"
                aria-label="On-chain registry overview"
              >
                {[
                  ["On-chain records", predictions.length, "record"],
                  [
                    "Resolved calls",
                    predictions.filter((p) =>
                      ["correct", "incorrect"].includes(p.status),
                    ).length,
                    "check",
                  ],
                  [
                    "Awaiting outcome",
                    predictions.filter((p) =>
                      ["open", "sealed"].includes(p.status),
                    ).length,
                    "clock",
                  ],
                  [
                    "Wallets on record",
                    new Set(predictions.map((p) => p.owner)).size,
                    "wallet",
                  ],
                ].map(([label, value, icon]) => (
                  <div className="registry-metric" key={String(label)}>
                    <span className="metric-label">
                      <Icon name={String(icon)} />
                      {label}
                    </span>
                    <strong>
                      {loading
                        ? "···"
                        : health?.configured
                          ? value
                          : "Unavailable"}
                    </strong>
                  </div>
                ))}
              </section>
              {predictions.some((p) => verification(p.owner)) && (
                <p className="verification-note">
                  <Icon name="shield" />
                  Counts include labeled devnet verification calls. These
                  wallets are excluded from rankings.
                </p>
              )}
              <div className="workspace">
                <section className="record-panel">
                  <div className="section-heading">
                    <div className="section-title">
                      <Icon name="record" />
                      <h2>The public record</h2>
                      <span className="record-count">{shown.length}</span>
                    </div>
                    <button
                      className="text-button"
                      disabled={loading || busy}
                      onClick={() => void refresh()}
                    >
                      <Icon name="refresh" />
                      {loading ? "Loading…" : "Refresh"}
                    </button>
                  </div>
                  <div
                    className="filters"
                    role="group"
                    aria-label="Filter predictions"
                  >
                    {[
                      ["all", "All predictions"],
                      ["mine", "My predictions"],
                      ["sealed", "Sealed"],
                      ["correct", "Correct"],
                    ].map(([value, label]) => (
                      <button
                        className={filter === value ? "selected" : ""}
                        key={value}
                        onClick={() => setFilter(value)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="record-list">
                    {shown.length === 0 ? (
                      <div className="empty">
                        <div className="empty-orbit">
                          <span />
                          <span />
                          <span />
                        </div>
                        <h3>
                          {loading
                            ? "Reading the registry…"
                            : "The record starts with a prediction."}
                        </h3>
                        <p>
                          {filter === "mine" && !owner
                            ? "Connect your wallet to see your history."
                            : "Confirmed predictions will appear here, with their terms and evidence."}
                        </p>
                        <a href="#create">Make a prediction</a>
                      </div>
                    ) : (
                      shown.map((p) => (
                        <article className="prediction-record" key={p.id}>
                          <button
                            className="prediction"
                            onClick={() => void details(p)}
                          >
                            <div className="prediction-top">
                              <span className={"status " + p.status}>
                                {labels[p.status] || p.status}
                              </span>
                              {verification(p.owner) && (
                                <span className="test-label">
                                  Devnet verification
                                </span>
                              )}
                              <span className="date">{date(p.createdMs)}</span>
                            </div>
                            <div className="prediction-call">
                              <AssetMark asset={p.terms?.asset} />
                              <div>
                                <span className="call-caption">
                                  {p.terms
                                    ? "Deadline price prediction"
                                    : "Private commitment"}
                                </span>
                                <h3>
                                  {p.terms ? (
                                    <>
                                      {p.terms.asset}{" "}
                                      {p.terms.operator === "gte" ? "≥" : "≤"}{" "}
                                      {usd(p.terms.targetMicros)}
                                    </>
                                  ) : (
                                    "Terms are sealed"
                                  )}
                                </h3>
                              </div>
                            </div>
                            <div className="prediction-meta">
                              <span>
                                <Icon name="clock" />
                                Deadline {date(p.deadlineMs)}
                              </span>
                              <span className="record-owner">
                                <Icon name="wallet" />
                                {short(p.owner)}
                              </span>
                            </div>
                            <div className="prediction-bottom">
                              <span>
                                {p.observedMs
                                  ? "Observed " + usd(p.priceMicros)
                                  : p.status === "sealed"
                                    ? "Reveal by " + date(p.revealByMs)
                                    : "Deadline price observation"}
                              </span>
                              <span className="inspect-link">
                                Inspect record <Icon name="arrow" />
                              </span>
                            </div>
                          </button>
                          {p.tweetReference && (
                            <a
                              className="tweet-link"
                              href={p.tweetReference.url}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <span className="x-symbol" aria-hidden="true">
                                𝕏
                              </span>{" "}
                              View X post <Icon name="external" />
                            </a>
                          )}
                        </article>
                      ))
                    )}
                  </div>
                  <section id="rules" className="rules">
                    <h2>What your record means</h2>
                    <div>
                      <article>
                        <span className="rule-icon">
                          <Icon name="clock" />
                        </span>
                        <h3>A fixed observation</h3>
                        <p>
                          We use the first CoinGecko sample from the deadline
                          through one hour after it. A price reached earlier
                          does not count. Prices round to the nearest USD micro.
                        </p>
                      </article>
                      <article>
                        <span className="rule-icon">
                          <Icon name="shield" />
                        </span>
                        <h3>Evidence you can check</h3>
                        <p>
                          The source response and query are archived. A trusted
                          resolver signs the outcome; the registry stores its
                          evidence hash. This is not a trustless price oracle.
                        </p>
                      </article>
                      <article>
                        <span className="rule-icon">
                          <Icon name="record" />
                        </span>
                        <h3>A complete history</h3>
                        <p>
                          Correct and incorrect calls count toward accuracy.
                          Missing data and unrevealed expiries stay visible as
                          separate counts. Wallet reputation does not prove a
                          unique identity.
                        </p>
                      </article>
                    </div>
                  </section>
                </section>
                <section className="composer" id="create">
                  <div className="section-heading">
                    <div className="section-title">
                      <span className="composer-icon">
                        <Icon name="signal" />
                      </span>
                      <h2>Put it on record</h2>
                    </div>
                    <span className="pill">
                      <Icon name="shield" />
                      Wallet signed
                    </span>
                  </div>
                  <p className="muted">
                    Define a price and a time. Your terms stay fixed once
                    signed.
                  </p>
                  <div
                    className="composer-steps"
                    aria-label="Prediction creation steps"
                  >
                    <span className={!review ? "current" : "complete"}>
                      1 <span>Define terms</span>
                    </span>
                    <i />
                    <span className={review ? "current" : ""}>
                      2 <span>Review</span>
                    </span>
                    <i />
                    <span>
                      3 <span>Sign</span>
                    </span>
                  </div>
                  <label htmlFor="natural">
                    Tweet text or prediction sentence{" "}
                    <span className="optional">Optional</span>
                  </label>
                  <textarea
                    id="natural"
                    placeholder="$BTC above $100000 at 2026-12-15T12:00:00Z, or paste a tweet mentioning a token"
                    value={natural}
                    maxLength={10000}
                    onChange={(e) =>
                      changeTokenText(e.target.value, "sentence")
                    }
                  />
                  <label className="token-toggle">
                    <input
                      type="checkbox"
                      checked={autoToken}
                      onChange={(e) => {
                        setAutoToken(e.target.checked);
                        setTokenMessage("");
                        setTokenCandidates([]);
                        setReview(null);
                      }}
                    />
                    Auto-detect token
                  </label>
                  <p className="field-note">
                    Token matching sends this text to Echo. Turn it off to keep
                    a private draft in this browser. Price and deadline still
                    need your review.
                  </p>
                  <button
                    className="text-button parse"
                    disabled={
                      busy ||
                      tokenPending ||
                      !(tweetText || natural.trim()) ||
                      (tweetText || natural.trim()).length > 1000
                    }
                    onClick={() => void parse()}
                  >
                    {busy ? "Working…" : "Fill prediction terms"}
                  </button>
                  {parser && (
                    <span className="field-note">Parser: {parser}</span>
                  )}
                  <div className="form-divider" />
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      prepare();
                    }}
                    onChange={() => {
                      setReview(null);
                      setConfirmed(false);
                    }}
                  >
                    <label htmlFor="tweetUrl">
                      X / Twitter post link{" "}
                      <span className="optional">Optional</span>
                    </label>
                    <input
                      id="tweetUrl"
                      type="url"
                      value={tweetUrl}
                      maxLength={1000}
                      placeholder="https://x.com/username/status/123456789"
                      onChange={(e) => changeTokenText(e.target.value, "tweet")}
                    />
                    <p className="field-note">
                      Attach the post where you made this call. The link stays
                      public, even when your prediction is sealed.
                    </p>
                    {tweetText && (
                      <blockquote className="tweet-excerpt">
                        {tweetText}
                        <span>
                          Public text returned by X. This does not verify that
                          you wrote the post.
                        </span>
                      </blockquote>
                    )}
                    <div
                      className="token-feedback"
                      role="status"
                      aria-live="polite"
                    >
                      {tokenPending
                        ? "Finding the token on CoinGecko…"
                        : tokenMessage}
                    </div>
                    {tokenCandidates.length > 1 && (
                      <>
                        <label htmlFor="detected-token">
                          Choose the prediction token
                        </label>
                        <select
                          id="detected-token"
                          value={
                            tokenCandidates.some((c) => c.id === asset)
                              ? asset
                              : ""
                          }
                          onChange={(e) => setAsset(e.target.value)}
                        >
                          <option value="">
                            Select a token, including its CoinGecko ID
                          </option>
                          {tokenCandidates.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} ({c.symbol.toUpperCase()}) · {c.id}
                            </option>
                          ))}
                        </select>
                      </>
                    )}
                    <label htmlFor="asset">CoinGecko asset ID</label>
                    <input
                      id="asset"
                      list="asset-suggestions"
                      aria-describedby="asset-help"
                      required
                      value={asset}
                      onChange={(e) => {
                        setAsset(e.target.value);
                        setAutoToken(false);
                        setTokenPending(false);
                        setTokenMessage(
                          "Using your manually entered CoinGecko ID.",
                        );
                      }}
                      pattern="[a-z0-9-]{1,100}"
                      placeholder="bitcoin, ethereum, solana…"
                    />
                    <datalist id="asset-suggestions">
                      <option value="bitcoin">Bitcoin (BTC)</option>
                      <option value="ethereum">Ethereum (ETH)</option>
                      <option value="solana">Solana (SOL)</option>
                    </datalist>
                    <p className="field-note" id="asset-help">
                      Predict crypto prices across networks using a CoinGecko
                      asset ID. Resolution needs historical USD price data for
                      that asset. Records are stored on Solana {health?.network}
                      .
                    </p>
                    <div className="form-row">
                      <div>
                        <label htmlFor="operator">At the deadline</label>
                        <select
                          id="operator"
                          value={operator}
                          onChange={(e) => setOperator(e.target.value)}
                        >
                          <option value="gte">At or above (≥)</option>
                          <option value="lte">At or below (≤)</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="target">Price in USD</label>
                        <input
                          id="target"
                          required
                          inputMode="decimal"
                          placeholder="250.00"
                          value={target}
                          onChange={(e) => setTarget(e.target.value)}
                        />
                      </div>
                    </div>
                    <label htmlFor="deadline">
                      Deadline <span className="optional">Your local time</span>
                    </label>
                    <input
                      id="deadline"
                      type="datetime-local"
                      step="1"
                      required
                      value={deadline}
                      onChange={(e) => setDeadline(e.target.value)}
                    />
                    <fieldset className="visibility">
                      <legend>Visibility</legend>
                      <label className={!sealed ? "chosen" : ""}>
                        <input
                          type="radio"
                          name="visibility"
                          checked={!sealed}
                          onChange={() => setSealed(false)}
                        />
                        <span>
                          Public<small>Terms visible immediately</small>
                        </span>
                      </label>
                      <label className={sealed ? "chosen" : ""}>
                        <input
                          type="radio"
                          name="visibility"
                          checked={sealed}
                          onChange={() => setSealed(true)}
                        />
                        <span>
                          Sealed<small>Reveal before your cutoff</small>
                        </span>
                      </label>
                    </fieldset>
                    {sealed && (
                      <>
                        <label htmlFor="revealBy">
                          Reveal by{" "}
                          <span className="optional">
                            At or before the deadline
                          </span>
                        </label>
                        <input
                          id="revealBy"
                          type="datetime-local"
                          step="1"
                          required
                          value={revealBy}
                          onChange={(e) => setRevealBy(e.target.value)}
                        />
                        <label htmlFor="passphrase">Backup passphrase</label>
                        <input
                          id="passphrase"
                          type="password"
                          minLength={12}
                          maxLength={1024}
                          required
                          autoComplete="new-password"
                          value={passphrase}
                          onChange={(e) => setPassphrase(e.target.value)}
                        />
                        <p className="field-note">
                          At least 12 characters. Keep it separately from your
                          encrypted backup. Lost backups cannot be recovered.
                        </p>
                      </>
                    )}
                    <button
                      type="submit"
                      className="button full secondary"
                      disabled={busy || tokenPending}
                    >
                      Review terms
                    </button>
                  </form>
                  {review && (
                    <div className="review">
                      <h3>Confirm your prediction</h3>
                      {reviewTweet && (
                        <p className="review-tweet">
                          X post:{" "}
                          <a
                            href={reviewTweet}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {reviewTweet}
                          </a>
                          <span className="field-note">
                            Your wallet signs this link with the prediction.
                            Post authorship and contents are unverified.
                          </span>
                        </p>
                      )}
                      <p>
                        {review.asset} {review.operator === "gte" ? "≥" : "≤"}{" "}
                        {usd(review.targetMicros)} at {date(review.deadlineMs)}.
                        <span className="utc-time">
                          {new Date(review.deadlineMs).toISOString()} (UTC)
                        </span>
                      </p>
                      <p className="field-note">
                        First sample in the hour after the deadline.
                        Finalization waits for the full hour. Missing data is
                        not a loss.
                      </p>
                      {sealed && (
                        <p className="field-note">
                          Reveal by {date(review.revealByMs)}. An encrypted
                          backup will download before the wallet opens.
                        </p>
                      )}
                      <label className="check">
                        <input
                          type="checkbox"
                          checked={confirmed}
                          onChange={(e) => setConfirmed(e.target.checked)}
                        />
                        I confirm these exact terms
                        {sealed
                          ? " and will keep my backup and passphrase"
                          : ""}
                        .
                      </label>
                      <button
                        className="button full"
                        disabled={
                          busy || !confirmed || !owner || !health?.configured
                        }
                        onClick={() => void create()}
                      >
                        {busy
                          ? "Waiting for confirmation…"
                          : sealed
                            ? "Back up & sign commitment"
                            : "Sign public prediction"}
                      </button>
                      {!owner && (
                        <p className="field-note">
                          {demo
                            ? "Demo only. Run Echo locally to sign on Devnet."
                            : "Connect a wallet to sign."}
                        </p>
                      )}
                    </div>
                  )}
                </section>
              </div>
            </>
          )}
          {tab === "Leaderboard" && (
            <section>
              <div className="page-intro">
                <span className="intro-badge">
                  <Icon name="rank" />
                  Reputation, backed by a record
                </span>
                <h1>
                  A track record,
                  <br />
                  with the receipts.
                </h1>
                <p>
                  Ranked by the 95% Wilson lower confidence bound. More resolved
                  predictions give accuracy more weight. Wallets can be created
                  freely.
                </p>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Wallet</th>
                      <th>Correct / resolved</th>
                      <th>Accuracy</th>
                      <th>Unrevealed</th>
                      <th>No data</th>
                      <th>Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ranks.some((r) => !verification(r.owner)) ? (
                      ranks
                        .filter((r) => !verification(r.owner))
                        .map((r) => (
                          <tr key={r.owner}>
                            <td data-label="Wallet">
                              <button
                                className="text-button"
                                onClick={() => {
                                  setPassportOwner(r.owner);
                                  setTab("Passport");
                                }}
                              >
                                {short(r.owner)}
                              </button>
                            </td>
                            <td data-label="Correct / resolved">
                              {r.correct} / {r.resolved}
                            </td>
                            <td data-label="Accuracy">
                              {r.accuracy === null
                                ? "No resolved calls"
                                : (r.accuracy * 100).toFixed(1) + "%"}
                            </td>
                            <td data-label="Unrevealed">{r.expired}</td>
                            <td data-label="No data">{r.insufficient}</td>
                            <td data-label="Score">
                              {(r.score * 100).toFixed(1)}
                            </td>
                          </tr>
                        ))
                    ) : (
                      <tr>
                        <td colSpan={6}>
                          No ranked forecasters yet. Automated verification
                          wallets are excluded.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          {tab === "Passport" && (
            <section>
              <div className="page-intro">
                <span className="intro-badge">
                  <Icon name="passport" />A wallet’s public history
                </span>
                <h1>
                  Your Prediction
                  <br />
                  Passport.
                </h1>
                <p>
                  A public view of one wallet’s calls, with every outcome
                  accounted for.
                </p>
              </div>
              <form
                className="passport-search"
                onSubmit={(e) => {
                  e.preventDefault();
                  try {
                    new PublicKey(passportOwner);
                  } catch {
                    setError("Enter a valid Solana wallet address");
                  }
                }}
              >
                <input
                  aria-label="Passport wallet address"
                  placeholder="Enter a Solana wallet address"
                  value={passportOwner}
                  onChange={(e) => setPassportOwner(e.target.value)}
                />
                <button className="button secondary" type="submit">
                  View passport
                </button>
              </form>
              <div className="passport">
                <div className="passport-banner">
                  <span className="echo-mark">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>Prediction Passport</span>
                  <span className="passport-network">
                    <span />
                    {health?.network || (mainnet ? "mainnet" : "devnet")}
                  </span>
                </div>
                <h2>
                  {passportOwner
                    ? short(passportOwner)
                    : "Connect a wallet to start"}
                </h2>
                {passportOwner && (
                  <p className="full-address">{passportOwner}</p>
                )}
                <div className="passport-stats">
                  {[
                    ["Predictions", passport?.total || 0],
                    ["Correct", passport?.correct || 0],
                    ["Incorrect", passport?.incorrect || 0],
                    ["Unrevealed", passport?.expired || 0],
                    ["No data", passport?.insufficient || 0],
                    ["Pending", passport?.pending || 0],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <span>{k}</span>
                      <strong>{v}</strong>
                    </div>
                  ))}
                </div>
                {verification(passportOwner) && (
                  <p className="field-note">
                    Automated devnet verification wallet. These calls test the
                    integration and are excluded from the leaderboard.
                  </p>
                )}
                <p>
                  {passport?.resolved
                    ? `${((passport.accuracy || 0) * 100).toFixed(1)}% accuracy across ${passport.resolved} resolved predictions.`
                    : "Accuracy appears after the first resolved prediction."}
                </p>
                <button
                  className="button secondary"
                  disabled={!passport}
                  onClick={() =>
                    saveFile("echo-passport.json", {
                      network: health?.network,
                      programId: health?.programId,
                      generatedAt: new Date().toISOString(),
                      summary: passport,
                      predictions: predictions.filter(
                        (p) => p.owner === passportOwner,
                      ),
                    })
                  }
                >
                  <Icon name="external" />
                  Export passport
                </button>
              </div>
            </section>
          )}
          <footer>
            <span className="footer-brand">
              <span className="echo-mark">
                <i />
                <i />
                <i />
              </span>
              echo
            </span>
            <span>
              Echo is an accountability record. No bets, deposits, or payouts.
            </span>
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noreferrer"
            >
              Data by CoinGecko API
            </a>
          </footer>
        </div>
      </main>
      {selected && (
        <div className="modal-backdrop" onClick={() => setSelected(null)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="detail-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="section-heading">
              <h2 id="detail-title">Prediction evidence</h2>
              <button
                aria-label="Close evidence"
                className="text-button"
                onClick={() => setSelected(null)}
              >
                Close
              </button>
            </div>
            {error && (
              <div className="alert error" role="alert">
                {error}
              </div>
            )}
            <span className={"status " + selected.status}>
              {labels[selected.status]}
            </span>
            <h3>
              {selected.terms
                ? `${selected.terms.asset} ${selected.terms.operator === "gte" ? "≥" : "≤"} ${usd(selected.terms.targetMicros)}`
                : "Sealed commitment"}
            </h3>
            <dl>
              <dt>Owner</dt>
              <dd>
                {selected.owner}
                {verification(selected.owner) && (
                  <span className="test-label">
                    {" "}
                    Automated verification wallet
                  </span>
                )}
              </dd>
              {selected.tweetReference && (
                <>
                  <dt>X post</dt>
                  <dd>
                    <a
                      href={selected.tweetReference.url}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {selected.tweetReference.url}
                    </a>
                    <p className="field-note">
                      Owner-signed reference. Post authorship and contents are
                      unverified.
                    </p>
                  </dd>
                </>
              )}
              <dt>Deadline</dt>
              <dd>{date(selected.deadlineMs)}</dd>
              <dt>Reveal by</dt>
              <dd>{date(selected.revealByMs)}</dd>
              <dt>Commitment</dt>
              <dd>{selected.commitment}</dd>
              <dt>Registry account</dt>
              <dd>
                {health?.network !== "localnet" ? (
                  <a
                    href={explorer(selected.id)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {selected.id}
                  </a>
                ) : (
                  selected.id
                )}
              </dd>
            </dl>
            {selected.status === "sealed" && (
              <div className="reveal">
                <h3>Reveal your terms</h3>
                <p>
                  Use the creator wallet and the encrypted backup passphrase.
                  The registry accepts reveals only before the cutoff.
                </p>
                <label htmlFor="restore">Import backup if needed</label>
                <input
                  id="restore"
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file)
                      void run(async () => {
                        if (file.size > 25000)
                          throw Error("Backup is too large");
                        setRestored(JSON.parse(await file.text()));
                        setNotice(
                          "Encrypted backup imported. Enter its passphrase to reveal.",
                        );
                      });
                  }}
                />
                <label htmlFor="unlock">Backup passphrase</label>
                <input
                  id="unlock"
                  type="password"
                  autoComplete="current-password"
                  value={revealPass}
                  onChange={(e) => setRevealPass(e.target.value)}
                />
                <button
                  className="button"
                  disabled={
                    busy ||
                    owner !== selected.owner ||
                    Date.now() > selected.revealByMs
                  }
                  onClick={() => void reveal()}
                >
                  Unlock & sign reveal
                </button>
                <button
                  className="text-button"
                  onClick={() =>
                    void run(async () => {
                      const backup = localStorage.getItem(
                        "echo:sealed:" + selected.id,
                      );
                      if (!backup) throw Error("No backup in this browser");
                      saveFile(
                        "echo-sealed-" + selected.id + ".json",
                        JSON.parse(backup),
                      );
                    })
                  }
                >
                  Export browser backup
                </button>
              </div>
            )}
            {evidence ? (
              <>
                <h3>Reproducible source</h3>
                <p>
                  Source and outcome hashes verified by this server. Compare the
                  evidence hash with the registry account.
                </p>
                <dl>
                  <dt>Evidence hash</dt>
                  <dd>{evidence.hash}</dd>
                  <dt>Fetched</dt>
                  <dd>{evidence.evidence.source.retrievedAt}</dd>
                  <dt>Source payload hash</dt>
                  <dd>{evidence.evidence.source.payloadHash}</dd>
                </dl>
                <pre>
                  {JSON.stringify(
                    {
                      query: evidence.evidence.source.query,
                      result: evidence.evidence.result,
                    },
                    null,
                    2,
                  )}
                </pre>
                <button
                  className="button secondary"
                  onClick={() =>
                    saveFile(
                      "echo-evidence-" + evidence.hash + ".json",
                      evidence,
                    )
                  }
                >
                  Download full evidence
                </button>
              </>
            ) : (
              <p className="muted">
                {evidenceLoading
                  ? "Loading evidence…"
                  : ["open", "sealed"].includes(selected.status)
                    ? "Evidence appears after resolution."
                    : "No archived evidence is available on this server for this account."}
              </p>
            )}
            <p className="field-note">
              Data by CoinGecko API. The resolver is trusted off-chain.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
