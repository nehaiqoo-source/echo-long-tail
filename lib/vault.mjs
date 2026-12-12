import { hexBytes, toHex, terms, commitmentV2 } from "./protocol.mjs";
const encode = new TextEncoder(),
  decode = new TextDecoder();
async function derive(passphrase, salt) {
  if (!globalThis.crypto?.subtle)
    throw Error("Encrypted backups require HTTPS or localhost");
  if (
    typeof passphrase !== "string" ||
    passphrase.length < 12 ||
    passphrase.length > 1024
  )
    throw Error("Use a backup passphrase between 12 and 1,024 characters");
  const material = await crypto.subtle.importKey(
    "raw",
    encode.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 250000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function sealBackup(record, passphrase) {
  terms(record.terms);
  if (
    (await commitmentV2(record.terms, record.salt, record.domain)) !==
    record.commitment
  )
    throw Error("Backup commitment mismatch");
  const salt = crypto.getRandomValues(new Uint8Array(32)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(passphrase, salt);
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encode.encode(JSON.stringify(record)),
  );
  return {
    version: 1,
    kdf: "PBKDF2-SHA256-250000",
    cipher: "AES-256-GCM",
    salt: toHex(salt),
    iv: toHex(iv),
    ciphertext: toHex(new Uint8Array(ciphertext)),
  };
}
export async function openBackup(blob, passphrase) {
  if (
    !blob ||
    blob.version !== 1 ||
    blob.kdf !== "PBKDF2-SHA256-250000" ||
    blob.cipher !== "AES-256-GCM" ||
    typeof blob.salt !== "string" ||
    blob.salt.length !== 64 ||
    typeof blob.iv !== "string" ||
    blob.iv.length !== 24 ||
    typeof blob.ciphertext !== "string" ||
    blob.ciphertext.length > 20000
  )
    throw Error("Unsupported encrypted backup");
  const key = await derive(passphrase, hexBytes(blob.salt));
  let plain;
  try {
    plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: hexBytes(blob.iv) },
      key,
      hexBytes(blob.ciphertext),
    );
  } catch {
    throw Error("Backup passphrase is incorrect or the file was changed");
  }
  const record = JSON.parse(decode.decode(plain));
  terms(record.terms);
  if (
    (await commitmentV2(record.terms, record.salt, record.domain)) !==
    record.commitment
  )
    throw Error("Backup commitment mismatch");
  return record;
}
