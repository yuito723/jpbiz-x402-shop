/**
 * Local verification for product 2 (JP Business Email Register v1) in the
 * ENCRYPTED dataset mode, plus the two-product catalog/OpenAPI surface.
 * No real money moves.
 *
 * Spawns server.js against a mock PayAI facilitator:
 *   M1: EMAIL_DATASET_ENC_B64_DIR -> repo data-email/ chunks + correct
 *       DATASET_KEY (the production configuration on Render), product 1
 *       served from data/ chunks with the same key.
 *       Checks: catalog lists both products; /email/sample returns the 5
 *       verbatim production rows; /email/download unpaid -> 402 with the
 *       right accepts and resource URL; paid v2 -> ZIP byte-identical to
 *       the original email ZIP; paid v1 -> 200; product 1 /download still
 *       delivers its own ZIP byte-identical (no cross-talk).
 *   M2: data-email/ chunks + WRONG key -> paid /email/download must NOT
 *       deliver (503).
 *   M3: data-email/ chunks + NO key -> paid /email/download 503
 *       dataset_not_configured.
 *
 * Run:  node scripts/local-test-email.mjs
 * Log:  APPENDS a section to test/verification.log.
 */
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const EMAIL_ZIP = readFileSync(
  path.join(root, "..", "jp-business-email", "full_output", "jp_business_email_v1_full_10000.zip")
);
const REG_ZIP = readFileSync(
  path.join(root, "..", "jp-business-register", "full_output", "jp_business_register_v1_full_10000.zip")
);
const KEY = readFileSync(path.join(root, ".dataset-key.local"), "utf8").trim().split(/\s+/)[0];
const WRONG_KEY = randomBytes(32).toString("base64");
const PAY_TO = "0x09Ca92BDba3da86B0253840285dbA66dce1A78D7";
const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const MOCK_PORT = 18761;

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

// Mock facilitator (same behaviour as scripts/local-test-enc.mjs)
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
      EMAIL_DATASET_ZIP_PATH: "",
      EMAIL_DATASET_ENC_PATH: "",
      EMAIL_DATASET_ENC_B64_DIR: "",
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
const unb64 = (s) => JSON.parse(Buffer.from(s, "base64").toString("utf8"));
function v2PaymentHeader(resourcePath) {
  return b64({
    x402Version: 2,
    resource: { url: `http://localhost${resourcePath}`, description: "dataset", mimeType: "application/zip" },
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
function v1PaymentHeader() {
  return b64({
    x402Version: 1,
    scheme: "exact",
    network: "base",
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

log("\n=== Product 2: JP Business Email Register (encrypted mode) ===");

// --- M1: base64 chunks + correct key (production configuration) ---
log("\n--- M1: data-email/ + data/ chunks + correct DATASET_KEY ---");
const M1 = await startServer(18762, {
  DATASET_KEY: KEY,
  DATASET_ENC_B64_DIR: "./data",
  DATASET_ENC_PATH: "./dataset.zip.enc.absent-in-production",
  EMAIL_DATASET_ENC_B64_DIR: "./data-email",
  EMAIL_DATASET_ENC_PATH: "./email.zip.enc.absent-in-production",
});
let res = await fetch(`${M1}/healthz`);
check("M1 GET /healthz -> 200", res.status === 200);
await res.text();

res = await fetch(`${M1}/`);
const catalogBody = await res.json();
check("M1 GET / -> 200", res.status === 200);
check("M1 catalog lists products (register + email first)", Array.isArray(catalogBody.products) && catalogBody.products.length >= 2);
check(
  "M1 catalog products are register + email",
  catalogBody.products?.[0]?.slug === "jp-business-register-v1" &&
    catalogBody.products?.[1]?.slug === "jp-business-email-register-v1",
  catalogBody.products?.map((p) => p.slug).join(",")
);
check(
  "M1 catalog email endpoints",
  catalogBody.endpoints?.email_download?.endsWith("/email/download") &&
    catalogBody.endpoints?.email_sample?.endsWith("/email/sample")
);
check(
  "M1 catalog email price $5.00 atomic",
  catalogBody.products?.[1]?.price?.amount_atomic === "5000000" &&
    catalogBody.products?.[1]?.price?.amount_usd === "5.00"
);
check("M1 catalog top-level still product 1", catalogBody.slug === "jp-business-register-v1");

res = await fetch(`${M1}/openapi.json`);
const oa = await res.json();
check("M1 openapi has /email/download with x-payment-info",
  !!oa.paths?.["/email/download"]?.get?.["x-payment-info"]);
check("M1 openapi /email/download price 5.00",
  oa.paths?.["/email/download"]?.get?.["x-payment-info"]?.price?.amount === "5.00");
check("M1 openapi still has /download with x-payment-info",
  !!oa.paths?.["/download"]?.get?.["x-payment-info"]);
check("M1 openapi has /email/sample", !!oa.paths?.["/email/sample"]?.get);

res = await fetch(`${M1}/email/sample`);
const emailSample = await res.json();
check("M1 GET /email/sample -> 200 with 5 rows", res.status === 200 && emailSample.sample_rows?.length === 5);
check(
  "M1 /email/sample rows carry full email schema",
  emailSample.sample_rows?.every((r) => ["id", "domain", "intent", "register_required", "subject", "ideal_body", "ng_body", "ng_reason", "difficulty", "char_count_body"].every((k) => k in r))
);
check(
  "M1 /email/sample ids are the listing selection",
  JSON.stringify(emailSample.sample_rows?.map((r) => r.id)) ===
    JSON.stringify(["jpmail-000003", "jpmail-000101", "jpmail-000074", "jpmail-000018", "jpmail-000042"]),
  emailSample.sample_rows?.map((r) => r.id).join(",")
);
check("M1 /email/sample dataset name", (emailSample.dataset || "").startsWith("JP Business Email Register"));

res = await fetch(`${M1}/sample`);
const regSample = await res.json();
check("M1 GET /sample unchanged (5 register rows)",
  res.status === 200 && regSample.sample_rows?.length === 5 && "customer_text" in (regSample.sample_rows?.[0] || {}));

res = await fetch(`${M1}/email/download`);
const unpaidText = await res.text();
check("M1 GET /email/download unpaid -> 402", res.status === 402, `status=${res.status}`);
const hdr = res.headers.get("PAYMENT-REQUIRED");
check("M1 402 has PAYMENT-REQUIRED header", !!hdr);
const decoded = hdr ? unb64(hdr) : {};
const acc = decoded.accepts?.[0] || {};
check("M1 accepts scheme/network/amount/asset/payTo",
  acc.scheme === "exact" && acc.network === "eip155:8453" && acc.amount === "5000000" &&
  acc.asset === USDC_BASE && acc.payTo === PAY_TO);
check("M1 resource.url ends /email/download", (decoded.resource?.url || "").endsWith("/email/download"), decoded.resource?.url);
check("M1 402 body JSON == header JSON", JSON.stringify(JSON.parse(unpaidText)) === JSON.stringify(decoded));

res = await fetch(`${M1}/email/download`, { headers: { "PAYMENT-SIGNATURE": v2PaymentHeader("/email/download") } });
const zipM1 = Buffer.from(await res.arrayBuffer());
check("M1 paid v2 /email/download -> 200", res.status === 200, `status=${res.status}`);
check("M1 email ZIP bytes identical to original", zipM1.equals(EMAIL_ZIP), `${zipM1.length} vs ${EMAIL_ZIP.length}`);
check("M1 email download filename", (res.headers.get("Content-Disposition") || "").includes("jp_business_email_v1_full_10000.zip"));

res = await fetch(`${M1}/email/download`, { headers: { "X-PAYMENT": v1PaymentHeader() } });
const zipM1v1 = Buffer.from(await res.arrayBuffer());
check("M1 paid v1 /email/download -> 200 + identical ZIP", res.status === 200 && zipM1v1.equals(EMAIL_ZIP));

// Product 1 must still deliver its own ZIP on the same instance (no cross-talk)
res = await fetch(`${M1}/download`, { headers: { "PAYMENT-SIGNATURE": v2PaymentHeader("/download") } });
const zipReg = Buffer.from(await res.arrayBuffer());
check("M1 paid v2 /download still delivers register ZIP byte-identical",
  res.status === 200 && zipReg.equals(REG_ZIP), `${zipReg.length} vs ${REG_ZIP.length}`);

// --- M2: wrong key must not deliver ---
log("\n--- M2: data-email/ chunks + WRONG DATASET_KEY ---");
const M2 = await startServer(18763, {
  DATASET_KEY: WRONG_KEY,
  EMAIL_DATASET_ENC_B64_DIR: "./data-email",
  EMAIL_DATASET_ENC_PATH: "./email.zip.enc",
});
res = await fetch(`${M2}/email/download`);
check("M2 unpaid -> 402 still served", res.status === 402);
await res.text();
res = await fetch(`${M2}/email/download`, { headers: { "PAYMENT-SIGNATURE": v2PaymentHeader("/email/download") } });
const m2body = Buffer.from(await res.arrayBuffer());
check("M2 paid with wrong key -> 503 (no delivery)", res.status === 503, `status=${res.status}`);
check("M2 response is not the ZIP", !m2body.equals(EMAIL_ZIP) && m2body.subarray(0, 2).toString("latin1") !== "PK");

// --- M3: no key -> not configured ---
log("\n--- M3: data-email/ chunks present but DATASET_KEY unset ---");
const M3 = await startServer(18764, {
  EMAIL_DATASET_ENC_B64_DIR: "./data-email",
});
res = await fetch(`${M3}/email/download`, { headers: { "PAYMENT-SIGNATURE": v2PaymentHeader("/email/download") } });
const m3json = await res.json().catch(() => ({}));
check("M3 paid without key -> 503 dataset_not_configured", res.status === 503 && m3json.error === "dataset_not_configured", `status=${res.status} error=${m3json.error}`);

for (const child of children) child.kill("SIGTERM");
mock.close();
log(`\n${failures === 0 ? "ALL PRODUCT-2 CHECKS PASSED" : failures + " PRODUCT-2 CHECK(S) FAILED"}`);
writeFileSync(path.join(root, "test", "verification.log"), "\n" + lines.join("\n") + "\n", { flag: "a" });
process.exit(failures === 0 ? 0 : 1);
