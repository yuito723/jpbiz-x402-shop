/**
 * Encrypt the JP Business Meeting Summary Register ZIP for distribution inside the
 * public repository — the manufacturing product 4 (shop product 5) counterpart of
 * scripts/encrypt-rewrite-dataset.mjs.
 *
 * Same scheme and SAME master key (DATASET_KEY) as products 1-4, so the
 * server can decrypt all datasets with the one Render environment variable:
 *
 *   salt(16) || iv(12) || authTag(16) || ciphertext
 *   AES key = scrypt(DATASET_KEY bytes, salt, 32), AES-256-GCM.
 *
 * Outputs:
 *   meeting.zip.enc                    binary ciphertext (gitignored,
 *                                      local use /
 *                                      MEETING_DATASET_ENC_PATH testing)
 *   data-meeting/meeting.enc.b64.NNN   base64 of the same ciphertext, split
 *                                      into 700,000-char chunks. These text
 *                                      files ARE committed to git.
 *
 * Usage:
 *   node scripts/encrypt-rewrite-dataset.mjs [path-to-zip]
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
    "jp-meeting-summary",
    "full_output",
    "jp_meeting_summary_v1_full_5000.zip"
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

const encPath = path.join(root, "meeting.zip.enc");
writeFileSync(encPath, enc);
console.log(`wrote ${encPath} (${enc.length} bytes)`);

const dataDir = path.join(root, "data-meeting");
rmSync(dataDir, { recursive: true, force: true });
mkdirSync(dataDir, { recursive: true });
const b64 = enc.toString("base64");
const CHUNK = 700000; // multiple of 4
let n = 0;
for (let off = 0; off < b64.length; off += CHUNK, n++) {
  const name = `meeting.enc.b64.${String(n).padStart(3, "0")}`;
  writeFileSync(path.join(dataDir, name), b64.slice(off, off + CHUNK) + "\n");
  console.log(`wrote data-meeting/${name}`);
}
console.log(`done: ${zip.length} bytes plaintext -> ${enc.length} bytes encrypted, ${n} base64 part(s)`);
