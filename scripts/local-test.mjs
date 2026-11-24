/**
 * Local verification for the x402 shop (Node / Render version).
 * No real money moves.
 *
 * - Runs a mock PayAI facilitator on 127.0.0.1.
 * - Spawns server.js twice as child processes:
 *     instance A: DATASET_ZIP_PATH -> the real dataset ZIP
 *     instance C: DATASET_ZIP_PATH unset (not configured)
 * - Exercises the same checks as the Workers version: free routes, the
 *   unpaid 402 accepts (header == body), paid v2/v1 verify->settle->deliver
 *   with byte-identical ZIP, invalid/wrong-amount rejection, and the
 *   no-storage 402/503 behaviour. Plus the Render-only /healthz route.
 *
 * Run:  npm run test:local     (or: node scripts/local-test.mjs)
 * Log:  test/verification.log  (also printed to stdout)
 */
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const ZIP_PATH =
  process.env.DATASET_ZIP_PATH ||
  path.join(
    root,
    "..",
    "jp-business-register",
    "full_output",
    "jp_business_register_v1_full_10000.zip"
  );
const ZIP = readFileSync(ZIP_PATH);
const PAY_TO = "0x09Ca92BDba3da86B0253840285dbA66dce1A78D7";
const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const MOCK_PORT = 18741;
const PORT_A = 18742;
const PORT_C = 18743;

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

// ---------------------------------------------------------------------------
// Mock PayAI facilitator
// ---------------------------------------------------------------------------
const facilitatorCalls = [];
const mock = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const parsed = JSON.parse(body || "{}");
    facilitatorCalls.push({ path: req.url, body: parsed });
    const sig =
      parsed.paymentPayload?.payload?.signature ||
      parsed.paymentPayload?.payload?.transaction ||
      "";
    res.setHeader("Content-Type", "application/json");
    if (req.url === "/verify") {
      if (String(sig).includes("INVALID")) {
        res.end(JSON.stringify({ isValid: false, invalidReason: "invalid_signature", payer: "0x0000000000000000000000000000000000000000" }));
      } else {
        res.end(JSON.stringify({ isValid: true, payer: "0x1111111111111111111111111111111111111111" }));
      }
    } else if (req.url === "/settle") {
      res.end(
        JSON.stringify({
          success: true,
          transaction: "0x" + "ab".repeat(32),
          network: parsed.paymentRequirements?.network || "eip155:8453",
          payer: "0x1111111111111111111111111111111111111111",
        })
      );
    } else {
      res.statusCode = 404;
      res.end("{}");
    }
  });
});
await new Promise((r) => mock.listen(MOCK_PORT, "127.0.0.1", r));
log(`mock facilitator listening on 127.0.0.1:${MOCK_PORT}`);
log(`dataset ZIP: ${ZIP_PATH} (${ZIP.length} bytes)`);

// ---------------------------------------------------------------------------
// Server process management
// ---------------------------------------------------------------------------
const children = [];
async function startServer(port, extraEnv) {
  const child = spawn(process.execPath, [path.join(root, "server.js")], {
    env: {
      ...process.env,
      PORT: String(port),
      FACILITATOR_URL: `http://127.0.0.1:${MOCK_PORT}`,
      PAY_TO,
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
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`server on :${port} did not come up`);
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const b64 = (obj) => Buffer.from(JSON.stringify(obj), "utf8").toString("base64");
const unb64 = (s) => JSON.parse(Buffer.from(s, "base64").toString("utf8"));

function v2PaymentHeader(sig = "0xVALID_SIGNATURE") {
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
      signature: sig,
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

function v1PaymentHeader(sig = "0xVALID_SIGNATURE") {
  return b64({
    x402Version: 1,
    scheme: "exact",
    network: "base",
    payload: {
      signature: sig,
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

// ---------------------------------------------------------------------------
// Instance A: DATASET_ZIP_PATH -> real ZIP
// ---------------------------------------------------------------------------
log("\n=== Instance A (dataset ZIP configured) ===");
const A = await startServer(PORT_A, { DATASET_ZIP_PATH: ZIP_PATH });

let res = await fetch(`${A}/healthz`);
check("GET /healthz -> 200", res.status === 200, `status=${res.status}`);
await res.text();

res = await fetch(`${A}/`);
let body = await res.json();
check("GET / -> 200", res.status === 200, `status=${res.status}`);
check("GET / product name", body.name?.startsWith("JP Business Register"), body.name);
check("GET / price atomic 5000000", body.price?.amount_atomic === "5000000");
check("GET / price network eip155:8453", body.price?.network === "eip155:8453");
check("GET / pay_to", body.price?.pay_to === PAY_TO);
check("GET / schema has 10 columns", Array.isArray(body.schema) && body.schema.length === 10);

res = await fetch(`${A}/.well-known/x402`);
check("GET /.well-known/x402 -> 200", res.status === 200);
await res.text();

res = await fetch(`${A}/sample`);
body = await res.json();
check("GET /sample -> 200", res.status === 200);
check("GET /sample has 5 rows", Array.isArray(body.sample_rows) && body.sample_rows.length === 5);
check(
  "GET /sample rows carry full schema",
  body.sample_rows.every((r) => ["id", "domain", "intent", "register_required", "customer_text", "ideal_response", "ng_response", "ng_reason", "difficulty", "char_count_response"].every((k) => k in r))
);

res = await fetch(`${A}/openapi.json`);
body = await res.json();
const dl = body.paths?.["/download"]?.get || {};
check("GET /openapi.json -> 200 with x-payment-info", res.status === 200 && !!dl["x-payment-info"]);
check("openapi x-payment-info price", dl["x-payment-info"]?.price?.amount === "5.00" && dl["x-payment-info"]?.price?.mode === "fixed");

// --- unpaid 402 ---
res = await fetch(`${A}/download`);
const bodyText = await res.text();
check("GET /download unpaid -> 402", res.status === 402, `status=${res.status}`);
const hdr = res.headers.get("PAYMENT-REQUIRED");
check("402 has PAYMENT-REQUIRED header", !!hdr);
const decoded = hdr ? unb64(hdr) : {};
check("PAYMENT-REQUIRED x402Version === 2", decoded.x402Version === 2);
const acc = decoded.accepts?.[0] || {};
check("accepts.scheme === exact", acc.scheme === "exact");
check("accepts.network === eip155:8453", acc.network === "eip155:8453");
check("accepts.amount === '5000000' ($5.00)", acc.amount === "5000000");
check("accepts.asset === USDC on Base", acc.asset === USDC_BASE);
check("accepts.payTo === seller address", acc.payTo === PAY_TO);
check("accepts.maxTimeoutSeconds === 300", acc.maxTimeoutSeconds === 300);
check("accepts.extra EIP-712 domain", acc.extra?.name === "USD Coin" && acc.extra?.version === "2");
check("resource.url ends /download", (decoded.resource?.url || "").endsWith("/download"));
check("resource.mimeType application/zip", decoded.resource?.mimeType === "application/zip");
check("402 body JSON == header JSON", JSON.stringify(JSON.parse(bodyText)) === JSON.stringify(decoded));

res = await fetch(`${A}/download`, { method: "HEAD" });
check("HEAD /download unpaid -> 402", res.status === 402);
await res.text();

// --- paid v2 ---
facilitatorCalls.length = 0;
res = await fetch(`${A}/download`, {
  headers: { "PAYMENT-SIGNATURE": v2PaymentHeader() },
});
const zipBuf = Buffer.from(await res.arrayBuffer());
check("GET /download paid v2 -> 200", res.status === 200, `status=${res.status}`);
check("paid v2 content-type zip", (res.headers.get("Content-Type") || "").includes("application/zip"));
check("paid v2 ZIP size matches", zipBuf.length === ZIP.length, `${zipBuf.length} vs ${ZIP.length}`);
check("paid v2 ZIP bytes identical", zipBuf.equals(ZIP));
check("paid v2 ZIP magic PK", zipBuf.subarray(0, 2).toString("latin1") === "PK");
const receipt = res.headers.get("PAYMENT-RESPONSE") ? unb64(res.headers.get("PAYMENT-RESPONSE")) : {};
check("PAYMENT-RESPONSE success", receipt.success === true && !!receipt.transaction);
check(
  "facilitator called verify then settle",
  facilitatorCalls.length === 2 && facilitatorCalls[0].path === "/verify" && facilitatorCalls[1].path === "/settle",
  facilitatorCalls.map((c) => c.path).join(",")
);
check(
  "verify body shape (x402Version/paymentPayload/paymentRequirements)",
  facilitatorCalls[0]?.body?.x402Version === 2 &&
    !!facilitatorCalls[0]?.body?.paymentPayload &&
    facilitatorCalls[0]?.body?.paymentRequirements?.payTo === PAY_TO &&
    facilitatorCalls[0]?.body?.paymentRequirements?.amount === "5000000"
);

// --- paid v1 via X-PAYMENT ---
facilitatorCalls.length = 0;
res = await fetch(`${A}/download`, {
  headers: { "X-PAYMENT": v1PaymentHeader() },
});
check("GET /download paid v1 (X-PAYMENT) -> 200", res.status === 200, `status=${res.status}`);
check(
  "v1 facilitator requirements use maxAmountRequired + network 'base'",
  facilitatorCalls[0]?.body?.paymentRequirements?.maxAmountRequired === "5000000" &&
    facilitatorCalls[0]?.body?.paymentRequirements?.network === "base"
);
await res.arrayBuffer();

// --- invalid payment rejected ---
res = await fetch(`${A}/download`, {
  headers: { "PAYMENT-SIGNATURE": v2PaymentHeader("0xINVALID_SIGNATURE") },
});
check("GET /download invalid payment -> 402", res.status === 402, `status=${res.status}`);
await res.text();

// --- wrong amount rejected before facilitator ---
const badAmount = unb64(v2PaymentHeader());
badAmount.accepted.amount = "100";
facilitatorCalls.length = 0;
res = await fetch(`${A}/download`, {
  headers: { "PAYMENT-SIGNATURE": b64(badAmount) },
});
check("GET /download wrong amount -> 402 (no facilitator call)", res.status === 402 && facilitatorCalls.length === 0);
await res.text();

// ---------------------------------------------------------------------------
// Instance C: DATASET_ZIP_PATH unset
// ---------------------------------------------------------------------------
log("\n=== Instance C (DATASET_ZIP_PATH unset) ===");
const C = await startServer(PORT_C, { DATASET_ZIP_PATH: "" });
res = await fetch(`${C}/download`);
check("no-storage unpaid -> 402 still served", res.status === 402);
await res.text();
res = await fetch(`${C}/download`, {
  headers: { "PAYMENT-SIGNATURE": v2PaymentHeader() },
});
check("no-storage paid -> 503 dataset_not_configured", res.status === 503, `status=${res.status}`);
await res.text();

for (const child of children) child.kill("SIGTERM");
mock.close();
log(`\n${failures === 0 ? "ALL CHECKS PASSED" : failures + " CHECK(S) FAILED"}`);
mkdirSync(path.join(root, "test"), { recursive: true });
writeFileSync(path.join(root, "test", "verification.log"), lines.join("\n") + "\n");
process.exit(failures === 0 ? 0 : 1);
