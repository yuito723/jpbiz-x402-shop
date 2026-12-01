# JP Business Register x402 Shop (Node / Render)

Self-hosted [x402](https://www.x402.org/) sales endpoint for four Japanese
business datasets:

1. **JP Business Register — Japanese Customer Support Dialogue Dataset v1**
   (`GET /sample` / `GET /download`)
2. **JP Business Email Register — Japanese Business Email Dataset v1**
   (`GET /email/sample` / `GET /email/download`, added 2026-11-29)
3. **JP Business Proofreading Register — Japanese Business Proofreading Dataset v1**
   (`GET /proofreading/sample` / `GET /proofreading/download`, added 2026-11-30)
4. **JP Business Rewrite Register — Japanese Business Rewrite (Casual → Keigo) Dataset v1**
   (`GET /rewrite/sample` / `GET /rewrite/download`, added 2026-12-01)

A buyer (human or AI agent) pays **$5.00 in USDC on Base mainnet** through the
x402 protocol and immediately receives the dataset ZIP. Payment verification
and settlement are delegated to the [PayAI facilitator](https://facilitator.payai.network);
funds settle directly to the seller wallet — this service never custodies money
and never sees a private key.

> The dataset ZIPs are **not** in this repository in plaintext. They are
> distributed **encrypted**: the AES-256-GCM ciphertext ships as base64
> chunks under [`data/`](data/) (product 1), [`data-email/`](data-email/)
> (product 2), [`data-proofreading/`](data-proofreading/)
> (product 3) and [`data-rewrite/`](data-rewrite/)
> (product 4), and the server decrypts them in memory with `DATASET_KEY`
> (one shared key for all products), which exists only in the Render
> Dashboard environment — never in git. A file is delivered only after a
> payment has been verified **and** settled. Setup: see
> [deploy-runbook.md](deploy-runbook.md).

## Product 1 — JP Business Register v1

- 10,000 fully synthetic Japanese customer-support dialogues in business
  keigo (honorific Japanese), for SFT / DPO / register-error evaluation.
- Each row: customer inquiry, an ideal response matched to a specified
  politeness register, plus a deliberately inappropriate response with a
  labeled reason.
- 10 fictional domains, 12 intents, 4 register labels
  (`teineigo` / `sonkeigo_heavy` / `kenjougo_heavy` / `business_standard`),
  difficulty 1–3. No real conversations, no scraping, no personal data.
- Generated with Qwen2.5-14B-Instruct (Apache 2.0) from programmatic
  scenario seeds; rule-based validation, 77.3% acceptance rate.
- Format: ZIP containing Parquet (primary), JSONL, and a codebook README.
- License: **CC-BY-4.0** (attribution: "JP Business Register v1").

### Schema (10 columns)

| column | type | description |
| --- | --- | --- |
| `id` | string | Unique row ID, e.g. `jpbiz-000001` |
| `domain` | string (enum) | ecommerce / telecom / hotel / municipal / saas / clinic_reception / banking / logistics / airline / utility |
| `intent` | string (enum) | delivery_delay / refund_request / plan_change / complaint / how_to / reservation_change / billing_question / cancellation / appointment_booking / account_issue / product_question / service_outage |
| `register_required` | string (enum) | teineigo / sonkeigo_heavy / kenjougo_heavy / business_standard |
| `customer_text` | string | Customer utterance (Japanese) |
| `ideal_response` | string | Model response in Japanese, matching `register_required` |
| `ng_response` | string | Inappropriate response for the same scene (keigo misuse / rudeness) |
| `ng_reason` | string | Short explanation (Japanese) of what is wrong with `ng_response` |
| `difficulty` | int (1–3) | Complexity of the conditions |
| `char_count_response` | int | Character count of `ideal_response` |

## Product 2 — JP Business Email Register v1

- 10,000 fully synthetic Japanese business emails (subject + body) in
  business keigo, for SFT / DPO / register-error evaluation.
- Each row: subject line, an ideal body matched to a specified politeness
  register, plus a deliberately inappropriate body with a labeled reason.
- 10 fictional domains, 12 intents, 4 register labels, difficulty 1–3.
  Addressees are masked names. No real emails, no scraping, no personal data.
- Generated with Qwen2.5-14B-Instruct (Apache 2.0) from programmatic
  scenario seeds; rule-based validation, 89.2% acceptance rate.
- Format: ZIP containing Parquet (primary), JSONL, and a codebook README.
- License: **CC-BY-4.0** (attribution: "JP Business Email Register v1").
- Schema (10 columns): `id`, `domain`, `intent`, `register_required`,
  `subject`, `ideal_body`, `ng_body`, `ng_reason`, `difficulty`,
  `char_count_body`.

## Product 3 — JP Business Proofreading Register v1

- 10,000 fully synthetic Japanese business proofreading pairs: an erroneous
  text and its corrected version, with character-exact error span
  annotations, for GEC training / evaluation and proofreading assistants.
- Built by generating correct business texts first and injecting errors
  programmatically, so every `error_spans` entry describes the true
  difference between the two texts (verified in both directions for all
  10,000 rows).
- 10 error types (punctuation, particle, missing_char, okurigana,
  homophone, ranuki, typo, keigo_misuse, inuki, double_keigo; 18,119 spans
  total), 10 fictional domains, difficulty 1–3 (= number of errors).
  No real texts, no scraping, no personal data.
- Base texts generated with Qwen2.5-14B-Instruct (Apache 2.0); errors
  injected by a deterministic rule-based engine.
- Format: ZIP containing Parquet (primary), JSONL, and a codebook README.
- License: **CC-BY-4.0** (attribution: "JP Business Proofreading Register v1").
- Schema (9 columns): `id`, `domain`, `source_text`, `corrected_text`,
  `error_types`, `error_spans`, `num_errors`, `difficulty`,
  `char_count_source`.

## Product 4 — JP Business Rewrite Register v1

- 10,000 fully synthetic Japanese rewrite pairs: casual, internal-chat-style
  sentences rewritten into correct business keigo, for SFT / DPO /
  register-error evaluation.
- Each row: casual source, a faithful keigo rewrite labeled with its target
  register, and the individual change points (every `from` is an exact
  substring of the source, every `to` an exact substring of the rewrite —
  23,025 change points, mechanically verified, 0 fidelity failures).
  33.9% of rows also carry a deliberately bad rewrite (double keigo /
  over-polite / mixed registers) with a labeled reason.
- 10 scenes, 10 fictional domains, 4 register labels, difficulty 1–3.
  No real messages, no scraping, no personal data.
- Generated with Qwen2.5-14B-Instruct (Apache 2.0) from programmatic
  scenario seeds; rule-based validation, register-marker agreement 100%,
  acceptance rate 44–53% (rejected candidates discarded, never relaxed).
- Format: ZIP containing Parquet (primary), JSONL, and a codebook README.
- License: **CC-BY-4.0** (attribution: "JP Business Rewrite Register v1").
- Schema (11 columns): `id`, `scene`, `domain`, `source_text`,
  `target_register`, `rewritten_text`, `change_points`, `ng_rewrite`,
  `ng_reason`, `difficulty`, `char_count_rewritten`.

## Endpoints

| route | price | description |
| --- | --- | --- |
| `GET /` | free | Shop catalog JSON (all products; top-level fields are product 1, `products` lists all) |
| `GET /.well-known/x402` | free | Same catalog (x402 discovery convention) |
| `GET /sample` | free | 5 verbatim sample rows of product 1 |
| `GET /email/sample` | free | 5 verbatim sample rows of product 2 |
| `GET /proofreading/sample` | free | 5 verbatim sample rows of product 3 |
| `GET /rewrite/sample` | free | 5 verbatim sample rows of product 4 |
| `GET /openapi.json` | free | OpenAPI 3.1 doc with `x-payment-info` for all paid paths (read by x402scan) |
| `GET /healthz` | free | Liveness probe (`{"status":"ok"}`), used by Render health checks |
| `GET /download` | **$5.00** | Product 1 dataset ZIP, behind x402 payment |
| `GET /email/download` | **$5.00** | Product 2 dataset ZIP, behind x402 payment |
| `GET /proofreading/download` | **$5.00** | Product 3 dataset ZIP, behind x402 payment |
| `GET /rewrite/download` | **$5.00** | Product 4 dataset ZIP, behind x402 payment |

## Payment terms (x402)

- Protocol: x402 **v2** on the wire (`PAYMENT-REQUIRED` / `PAYMENT-SIGNATURE`
  / `PAYMENT-RESPONSE` headers); x402 **v1** payloads (`X-PAYMENT` header,
  network `base`) are also accepted.
- Scheme: `exact` (EIP-3009 `transferWithAuthorization`)
- Network: `eip155:8453` (Base mainnet)
- Asset: USDC `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`
- Amount: `5000000` atomic units = $5.00
- Pay to: `0x09Ca92BDba3da86B0253840285dbA66dce1A78D7`
- Facilitator: PayAI — `POST /verify` then `POST /settle`. The file is
  delivered only after settlement succeeds; a failed settlement returns 402
  and no funds are taken for an undeliverable file.

Unpaid `GET /download` returns HTTP 402 with the `PaymentRequired` object in
both the `PAYMENT-REQUIRED` header (base64 JSON) and the response body.

## Run locally

Node 20+, no dependencies.

Plaintext ZIP (local dev):

```sh
DATASET_ZIP_PATH=/path/to/jp_business_register_v1_full_10000.zip \
PORT=10000 npm start
```

Encrypted dataset (production mode; key from `.dataset-key.local`, which is
gitignored):

```sh
DATASET_KEY=$(cat .dataset-key.local) PORT=10000 npm start
```

Local verification (mock facilitator, no real money):

```sh
npm run test:local               # plaintext mode (product 1) — writes test/verification.log
node scripts/local-test-enc.mjs  # encrypted mode (product 1) — appends to test/verification.log
node scripts/local-test-email.mjs # product 2 encrypted mode + catalog — appends
node scripts/local-test-proofreading.mjs # product 3 encrypted mode + catalog — appends
node scripts/local-test-rewrite.mjs # product 4 encrypted mode + four-product catalog — appends
```

## Configuration (environment variables)

Dataset sources are tried in this priority order; the first that loads wins:

| variable | required | meaning |
| --- | --- | --- |
| `PORT` | set by Render | Listen port |
| `PAY_TO` | no | USDC recipient (default: the seller address above) |
| `FACILITATOR_URL` | no | Facilitator base URL (default: `https://facilitator.payai.network`) |
| `FACILITATOR_API_KEY` | no | Optional facilitator bearer key (Dashboard only, never in git) |
| `DATASET_ZIP_PATH` | no | **Priority 1.** Path to a plaintext dataset ZIP (e.g. a Render Secret File at `/etc/secrets/dataset.zip`). Render Secret Files are plaintext-only with a 1 MB total cap, so the 3.2 MB ZIP does not fit there — unused in production. |
| `DATASET_KEY` | yes (for sales) | **Secret.** Base64 of 32 random bytes. Set in the Render Dashboard only; never commit. |
| `DATASET_ENC_PATH` | no | **Priority 2.** Encrypted ZIP file (default `./dataset.zip.enc`; not in git). |
| `DATASET_ENC_B64_DIR` | no | **Priority 3 — production source.** Directory with `dataset.enc.b64.NNN` chunks (default `./data`). |
| `EMAIL_DATASET_ZIP_PATH` | no | Product 2, priority 1: plaintext ZIP path. |
| `EMAIL_DATASET_ENC_PATH` | no | Product 2, priority 2: encrypted ZIP file (default `./email.zip.enc`; not in git). |
| `EMAIL_DATASET_ENC_B64_DIR` | no | Product 2, priority 3 — production source. Directory with `email.enc.b64.NNN` chunks (default `./data-email`). Product 2 uses the same `DATASET_KEY`. |
| `PROOFREADING_DATASET_ZIP_PATH` | no | Product 3, priority 1: plaintext ZIP path. |
| `PROOFREADING_DATASET_ENC_PATH` | no | Product 3, priority 2: encrypted ZIP file (default `./proofreading.zip.enc`; not in git). |
| `PROOFREADING_DATASET_ENC_B64_DIR` | no | Product 3, priority 3 — production source. Directory with `proofreading.enc.b64.NNN` chunks (default `./data-proofreading`). Product 3 uses the same `DATASET_KEY`. |
| `REWRITE_DATASET_ZIP_PATH` | no | Product 4, priority 1: plaintext ZIP path. |
| `REWRITE_DATASET_ENC_PATH` | no | Product 4, priority 2: encrypted ZIP file (default `./rewrite.zip.enc`; not in git). |
| `REWRITE_DATASET_ENC_B64_DIR` | no | Product 4, priority 3 — production source. Directory with `rewrite.enc.b64.NNN` chunks (default `./data-rewrite`). Product 4 uses the same `DATASET_KEY`. |

## Encrypted dataset format

Produced by `scripts/encrypt-dataset.mjs` (product 1),
`scripts/encrypt-email-dataset.mjs` (product 2, chunks under
`data-email/`), `scripts/encrypt-proofreading-dataset.mjs` (product 3,
chunks under `data-proofreading/`) and
`scripts/encrypt-rewrite-dataset.mjs` (product 4, chunks under
`data-rewrite/`). Layout of the ciphertext (before
base64 chunking):

```
salt(16 bytes) || iv(12 bytes) || authTag(16 bytes) || ciphertext
AES key = scrypt(DATASET_KEY bytes, salt, 32)   (N=16384, r=8, p=1)
Cipher: AES-256-GCM
```

The chunks under `data/` are safe to publish: without `DATASET_KEY` they
are indistinguishable from random bytes, and a wrong key fails the GCM
auth tag, so the server answers 503 instead of delivering anything.

## Layout

- `server.js` — Node http adapter (standard library only)
- `src/app.js` — shop logic: catalog, samples, OpenAPI, x402 verify→settle→deliver, per-product dataset load/decrypt
- `src/sample.js` / `src/sample-email.js` / `src/sample-proofreading.js` / `src/sample-rewrite.js` — the 5 free preview rows per product (verbatim production data)
- `data/dataset.enc.b64.NNN` — product 1 encrypted dataset (base64 chunks, committed)
- `data-email/email.enc.b64.NNN` — product 2 encrypted dataset (base64 chunks, committed)
- `data-proofreading/proofreading.enc.b64.NNN` — product 3 encrypted dataset (base64 chunks, committed)
- `data-rewrite/rewrite.enc.b64.NNN` — product 4 encrypted dataset (base64 chunks, committed)
- `scripts/encrypt-dataset.mjs` / `scripts/encrypt-email-dataset.mjs` / `scripts/encrypt-proofreading-dataset.mjs` / `scripts/encrypt-rewrite-dataset.mjs` — build the `.enc` files + chunk dirs from the plaintext ZIPs and `.dataset-key.local`
- `scripts/local-test.mjs` / `scripts/local-test-enc.mjs` / `scripts/local-test-email.mjs` / `scripts/local-test-proofreading.mjs` / `scripts/local-test-rewrite.mjs` — local verification suites
- `render.yaml` — Render Blueprint (Web Service, free plan)
- `deploy-runbook.md` — deployment procedure

Contact: yuito723@muse.ai
