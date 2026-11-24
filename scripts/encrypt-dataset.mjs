/**
 * Encrypt the dataset ZIP for distribution inside the public repository.
 *
 * Why: Render Secret Files accept plaintext only and are capped at 1 MB
 * total, so the 3.2 MB dataset ZIP cannot be mounted that way. Instead the
 * ZIP is encrypted with AES-256-GCM and the ciphertext is committed to this
 * (public) repository as base64 text chunks under data/. The server holds
 * the key only in the DATASET_KEY environment variable (set in the Render
 * Dashboard, never in git) and decrypts in memory at startup.
 *
 * Encrypted file format (dataset.zip.enc, self-contained):
 *
 *   offset  size  field
 *   0       16    salt    (random, per encryption)
 *   16      12    iv      (random, per encryption)
 *   28      16    authTag (AES-256-GCM authentication tag)
 *   44      n     ciphertext
 *
 * Key derivation: AES key = scrypt(DATASET_KEY bytes, salt, 32)
 *   - DATASET_KEY is base64 of 32 random bytes (the master secret).
 *   - scrypt params: N=16384, r=8, p=1 (Node defaults).
 * Decryption lives in src/app.js (decryptDataset) and mirrors this layout.
 *
 * Outputs:
 *   dataset.zip.enc            binary ciphertext (gitignored, local use /
 *                              DATASET_ENC_PATH testing)
 *   data/dataset.enc.b64.NNN   base64 of the same ciphertext, split into
 *                              700,000-char chunks (multiple of 4 so plain
 *                              concatenation restores the base64 string).
 *                              These text files ARE committed to git.
 *
 * Usage:
 *   node scripts/encrypt-dataset.mjs [path-to-zip]
 * The key is read from .dataset-key.local (base64, first line).
 */
import { createCipheriv, randomBytes, scryptSync } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");

const zipPath =
  process.argv[2] ||
  path.join(
    root,
    "..",
    "jp-business-register",
    "full_output",
    "jp_business_register_v1_full_10000.zip"
  );
const keyPath = path.join(root, ".dataset-key.local");

const keyB64 = readFileSync(keyPath, "utf8").trim().split(/\s+/)[0];
const keyBytes = Buffer.from(keyB64, "base64");
if (keyBytes.length !== 32) {
  throw new Error(`DATASET_KEY in ${keyPath} must decode to 32 bytes, got ${keyBytes.length}`);
}

const zip = readFileSync(zipPath);
const salt = randomBytes(16);
const iv = randomBytes(12);
const aesKey = scryptSync(keyBytes, salt, 32);
const cipher = createCipheriv("aes-256-gcm", aesKey, iv);
const ciphertext = Buffer.concat([cipher.update(zip), cipher.final()]);
const authTag = cipher.getAuthTag();
const enc = Buffer.concat([salt, iv, authTag, ciphertext]);

const encPath = path.join(root, "dataset.zip.enc");
writeFileSync(encPath, enc);
console.log(`wrote ${encPath} (${enc.length} bytes)`);

const dataDir = path.join(root, "data");
rmSync(dataDir, { recursive: true, force: true });
mkdirSync(dataDir, { recursive: true });
const b64 = enc.toString("base64");
const CHUNK = 700000; // multiple of 4
let n = 0;
for (let off = 0; off < b64.length; off += CHUNK, n++) {
  const name = `dataset.enc.b64.${String(n).padStart(3, "0")}`;
  writeFileSync(path.join(dataDir, name), b64.slice(off, off + CHUNK) + "\n");
  console.log(`wrote data/${name}`);
}
console.log(`done: ${zip.length} bytes plaintext -> ${enc.length} bytes encrypted, ${n} base64 part(s)`);
