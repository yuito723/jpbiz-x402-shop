/**
 * Local verification for the ENCRYPTED dataset mode. No real money moves.
 *
 * Spawns server.js in four configurations against a mock PayAI facilitator:
 *   E1: DATASET_ENC_B64_DIR -> repo data/ chunks + correct DATASET_KEY
 *       (this is the production configuration on Render)
 *   E2: DATASET_ENC_PATH -> dataset.zip.enc + correct DATASET_KEY
 *   E3: data/ chunks + WRONG key  -> paid /download must NOT deliver (503)
 *   E4: data/ chunks + NO key     -> paid /download 503 dataset_not_configured
 * E1 also checks the free routes and the unpaid 402.
 *
 * Run:  node scripts/local-test-enc.mjs
 * Log:  APPENDS a section to test/verification.log (run npm run test:local
 *       first to regenerate the base log).
 */
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const ZIP = readFileSync(
  path.join(root, "..", "jp-business-register", "full_output", "jp_business_register_v1_full_10000.zip")
);
const KEY = readFileSync(path.join(root, ".dataset-key.local"), "utf8").trim().split(/\s+/)[0];
const WRONG_KEY = randomBytes(32).toString("base64");
const PAY_TO = "0x09Ca92BDba3da86B0253840285dbA66dce1A78D7";
const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const MOCK_PORT = 18751;

const lines = [];
function log(...args) {
  const s = args.join(" ");
  lines.push(s);
  console.log(s);
}
let failures = 0;
function check(label, cond, detail = "") {
  log(`${cond ? "PASS" : "FAIL"}  ${label}${detail ? " — " + detail : ""}`);
  if (!cond) failures++;
}

// Mock facilitator (same behaviour as scripts/local-test.mjs)
const mock = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const parsed = JSON.parse(body || "{}");
    const sig = parsed.paymentPayload?.payload?.signature || "";
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/verify") {
      res.end(JSON.stringify(
        String(sig).includes("INVALID")
          ? { isValid: false, invalidReason: "invalid_signature", payer: "0x0000000000000000000000000000000000000000" }
          : { isValid: true, payer: "0x1111111111111111111111111111111111111111" }
      ));
    } else if (req.url === "/settle") {
      res.end(JSON.stringify({
        success: true,
        transaction: "0x" + "ab".repeat(32),
        network: parsed.paymentRequirements?.network || "eip155:8453",
        payer: "0x1111111111111111111111111111111111111111",
      }));
    } else {
      res.statusCode = 404;
      res.end("{}");
    }
  });
});
await new Promise((r) => mock.listen(MOCK_PORT, "127.0.0.1", r));
log(`mock facilitator listening on 127.0.0.1:${MOCK_PORT}`);

const children = [];
async function startServer(port, extraEnv) {
  const child = spawn(process.execPath, [path.join(root, "server.js")], {
    cwd: root,
    env: {
      ...process.env,
      PORT: String(port),
      FACILITATOR_URL: `http://127.0.0.1:${MOCK_PORT}`,
      PAY_TO,
      // Explicitly clear dataset vars so each instance is hermetic:
      DATASET_ZIP_PATH: "",
      DATASET_KEY: "",
      DATASET_ENC_PATH: "",
      DATASET_ENC_B64_DIR: "",
      ...extraEnv,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  children.push(child);
  child.stderr.on("data", (d) => log(`[server:${port} stderr] ${String(d).trim()}`));
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`${base}/healthz`);
      if (r.status === 200) return base;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`server on :${port} did not come up`);
}

const b64 = (obj) => Buffer.from(JSON.stringify(obj), "utf8").toString("base64");
function v2PaymentHeader() {
  return b64({
    x402Version: 2,
    resource: { url: "http://localhost/download", description: "dataset", mimeType: "application/zip" },
    accepted: {
      scheme: "exact",
      network: "eip155:8453",
      amount: "5000000",
      asset: USDC_BASE,
      payTo: PAY_TO,
      maxTimeoutSeconds: 300,
      extra: { name: "USD Coin", version: "2" },
    },
    payload: {
      signature: "0xVALID_SIGNATURE",
      authorization: {
        from: "0x1111111111111111111111111111111111111111",
        to: PAY_TO,
        value: "5000000",
        validAfter: "0",
        validBefore: "9999999999",
        nonce: "0x" + "00".repeat(32),
      },
    },
  });
}

log("\n=== Encrypted dataset mode (AES-256-GCM) ===");

// --- E1: base64 chunks + correct key (production configuration) ---
log("\n--- E1: DATASET_ENC_B64_DIR=data/ + correct DATASET_KEY ---");
const E1 = await startServer(18752, {
  DATASET_KEY: KEY,
  DATASET_ENC_B64_DIR: "./data",
  // Mirrors production: DATASET_ENC_PATH is configured but the file is not
  // in git, so the server must fall through to the base64 chunks.
  DATASET_ENC_PATH: "./dataset.zip.enc.absent-in-production",
});
let res = await fetch(`${E1}/healthz`);
check("E1 GET /healthz -> 200", res.status === 200);
await res.text();
res = await fetch(`${E1}/`);
check("E1 GET / -> 200", res.status === 200);
await res.text();
res = await fetch(`${E1}/sample`);
const sampleBody = await res.json();
check("E1 GET /sample -> 200 with 5 rows", res.status === 200 && sampleBody.sample_rows?.length === 5);
res = await fetch(`${E1}/download`);
check("E1 GET /download unpaid -> 402", res.status === 402, `status=${res.status}`);
await res.text();
res = await fetch(`${E1}/download`, { headers: { "PAYMENT-SIGNATURE": v2PaymentHeader() } });
const zipE1 = Buffer.from(await res.arrayBuffer());
check("E1 paid v2 -> 200", res.status === 200, `status=${res.status}`);
check("E1 decrypted ZIP bytes identical to original", zipE1.equals(ZIP), `${zipE1.length} vs ${ZIP.length}`);

// --- E2: single .enc file + correct key ---
log("\n--- E2: DATASET_ENC_PATH=dataset.zip.enc + correct DATASET_KEY ---");
const E2 = await startServer(18753, {
  DATASET_KEY: KEY,
  DATASET_ENC_PATH: "./dataset.zip.enc",
  DATASET_ENC_B64_DIR: "./nonexistent-dir",
});
res = await fetch(`${E2}/download`, { headers: { "PAYMENT-SIGNATURE": v2PaymentHeader() } });
const zipE2 = Buffer.from(await res.arrayBuffer());
check("E2 paid v2 -> 200", res.status === 200, `status=${res.status}`);
check("E2 decrypted ZIP bytes identical to original", zipE2.equals(ZIP));

// --- E3: wrong key must not deliver ---
log("\n--- E3: data/ chunks + WRONG DATASET_KEY ---");
const E3 = await startServer(18754, {
  DATASET_KEY: WRONG_KEY,
  DATASET_ENC_B64_DIR: "./data",
  DATASET_ENC_PATH: "./dataset.zip.enc",
});
res = await fetch(`${E3}/download`);
check("E3 unpaid -> 402 still served", res.status === 402);
await res.text();
res = await fetch(`${E3}/download`, { headers: { "PAYMENT-SIGNATURE": v2PaymentHeader() } });
const e3body = Buffer.from(await res.arrayBuffer());
check("E3 paid with wrong key -> 503 (no delivery)", res.status === 503, `status=${res.status}`);
check("E3 response is not the ZIP", !e3body.equals(ZIP) && e3body.subarray(0, 2).toString("latin1") !== "PK");

// --- E4: no key -> not configured ---
log("\n--- E4: data/ chunks present but DATASET_KEY unset ---");
const E4 = await startServer(18755, {
  DATASET_ENC_B64_DIR: "./data",
});
res = await fetch(`${E4}/download`, { headers: { "PAYMENT-SIGNATURE": v2PaymentHeader() } });
const e4json = await res.json().catch(() => ({}));
check("E4 paid without key -> 503 dataset_not_configured", res.status === 503 && e4json.error === "dataset_not_configured", `status=${res.status} error=${e4json.error}`);

for (const child of children) child.kill("SIGTERM");
mock.close();
log(`\n${failures === 0 ? "ALL ENCRYPTED-MODE CHECKS PASSED" : failures + " ENCRYPTED-MODE CHECK(S) FAILED"}`);
writeFileSync(path.join(root, "test", "verification.log"), "\n" + lines.join("\n") + "\n", { flag: "a" });
process.exit(failures === 0 ? 0 : 1);
