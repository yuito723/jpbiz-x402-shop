# JP Business Register v1 — x402 Shop (Node / Render)

Self-hosted [x402](https://www.x402.org/) sales endpoint for the
**JP Business Register — Japanese Customer Support Dialogue Dataset v1**.

A buyer (human or AI agent) pays **$5.00 in USDC on Base mainnet** through the
x402 protocol and immediately receives the dataset ZIP. Payment verification
and settlement are delegated to the [PayAI facilitator](https://facilitator.payai.network);
funds settle directly to the seller wallet — this service never custodies money
and never sees a private key.

> The dataset ZIP itself is **not** in this repository. On Render it is
> mounted as a Secret File (`/etc/secrets/dataset.zip`) and is only read
> after a payment has been verified **and** settled. Setup: see
> [deploy-runbook.md](deploy-runbook.md).

## The product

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

## Endpoints

| route | price | description |
| --- | --- | --- |
| `GET /` | free | Product catalog JSON (name, description, price, schema) |
| `GET /.well-known/x402` | free | Same catalog (x402 discovery convention) |
| `GET /sample` | free | 5 verbatim sample rows from the production file |
| `GET /openapi.json` | free | OpenAPI 3.1 doc with `x-payment-info` (read by x402scan) |
| `GET /healthz` | free | Liveness probe (`{"status":"ok"}`), used by Render health checks |
| `GET /download` | **$5.00** | The dataset ZIP, behind x402 payment |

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

```sh
DATASET_ZIP_PATH=/path/to/jp_business_register_v1_full_10000.zip \
PORT=10000 npm start
```

Local verification (mock facilitator, no real money):

```sh
npm run test:local   # writes test/verification.log
```

## Configuration (environment variables)

| variable | required | meaning |
| --- | --- | --- |
| `PORT` | set by Render | Listen port |
| `PAY_TO` | no | USDC recipient (default: the seller address above) |
| `FACILITATOR_URL` | no | Facilitator base URL (default: `https://facilitator.payai.network`) |
| `FACILITATOR_API_KEY` | no | Optional facilitator bearer key (Dashboard only, never in git) |
| `DATASET_ZIP_PATH` | yes (for sales) | Path to the dataset ZIP. On Render: `/etc/secrets/dataset.zip` (Secret File) |

## Layout

- `server.js` — Node http adapter (standard library only)
- `src/app.js` — shop logic: catalog, sample, OpenAPI, x402 verify→settle→deliver
- `src/sample.js` — the 5 free preview rows (verbatim production data)
- `scripts/local-test.mjs` — local verification suite
- `render.yaml` — Render Blueprint (Web Service, free plan)
- `deploy-runbook.md` — deployment procedure

Contact: yuito723@muse.ai
