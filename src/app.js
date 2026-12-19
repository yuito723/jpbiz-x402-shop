/**
 * JP Business Register v1 — self-hosted x402 sales endpoint (Node / Render)
 *
 * Ported from the Cloudflare Workers version (../x402-shop/src/index.js).
 * The handler below is written against the web-standard fetch API
 * (Request/Response); server.js adapts Node's http server to it.
 *
 * Routes
 *   GET /                     free: shop catalog (all products)
 *   GET /.well-known/x402     free: same catalog (x402 discovery convention)
 *   GET /sample               free: 5 verbatim sample rows (product 1)
 *   GET /email/sample         free: 5 verbatim sample rows (product 2)
 *   GET /proofreading/sample  free: 5 verbatim sample rows (product 3)
 *   GET /rewrite/sample       free: 5 verbatim sample rows (product 4)
 *   GET /meeting/sample       free: 5 verbatim sample rows (product 5)
 *   GET /openapi.json         free: OpenAPI doc with x-payment-info (x402scan reads this)
 *   GET /healthz              free: 200 liveness probe (Render health check)
 *   GET /download             paid: x402 (exact, USDC on Base) -> product 1 ZIP
 *   GET /email/download       paid: x402 (exact, USDC on Base) -> product 2 ZIP
 *   GET /proofreading/download paid: x402 (exact, USDC on Base) -> product 3 ZIP
 *   GET /rewrite/download     paid: x402 (exact, USDC on Base) -> product 4 ZIP
 *   GET /meeting/download     paid: x402 (exact, USDC on Base) -> product 5 ZIP
 *
 * Protocol: x402 v2 on the wire (PAYMENT-REQUIRED / PAYMENT-SIGNATURE /
 * PAYMENT-RESPONSE headers, CAIP-2 network id), with x402 v1 payment payloads
 * (X-PAYMENT header, network "base") also accepted for older clients.
 * Facilitator: PayAI (https://facilitator.payai.network) POST /verify -> /settle.
 *
 * Spec references (verified 2026-11-24):
 *   - x402-foundation/x402 specs/x402-specification-v2.md (sections 5.1-5.4, 7.1-7.3)
 *   - PayAI facilitator OpenAPI: https://facilitator.payai.network/openapi.json
 *   - PayAI /supported: x402Version 2 "exact" on eip155:8453 is live.
 *
 * The ZIP is NEVER served from a public URL and is only delivered after the
 * facilitator has verified AND settled the payment. Dataset sources, in
 * priority order (first one that loads wins):
 *   1. DATASET_ZIP_PATH — plaintext ZIP file (local dev / Render Secret File
 *      at /etc/secrets/dataset.zip; Render Secret Files are plaintext-only
 *      and capped at 1 MB total, so this does not fit the 3.2 MB ZIP there).
 *   2. DATASET_ENC_PATH (default ./dataset.zip.enc) — AES-256-GCM encrypted
 *      ZIP, decrypted in memory with DATASET_KEY.
 *   3. DATASET_ENC_B64_DIR (default ./data) — the same ciphertext as base64
 *      text chunks (data/dataset.enc.b64.NNN), committed to the public git
 *      repository; decrypted in memory with DATASET_KEY. This is the source
 *      used in production on Render: the ciphertext is public, the key is
 *      only in the Render Dashboard environment.
 * Product 2 uses the identical scheme with its own env vars
 * (EMAIL_DATASET_ZIP_PATH / EMAIL_DATASET_ENC_PATH default ./email.zip.enc /
 * EMAIL_DATASET_ENC_B64_DIR default ./data-email, chunks email.enc.b64.NNN)
 * and the SAME DATASET_KEY. Product 3 likewise (PROOFREADING_DATASET_*,
 * default ./proofreading.zip.enc / ./data-proofreading, chunks
 * proofreading.enc.b64.NNN), same key. Product 4 likewise
 * (REWRITE_DATASET_*, default ./rewrite.zip.enc / ./data-rewrite, chunks
 * rewrite.enc.b64.NNN), same key. Product 5 likewise
 * (MEETING_DATASET_*, default ./meeting.zip.enc / ./data-meeting, chunks
 * meeting.enc.b64.NNN), same key.
 * DATASET_KEY is base64 of 32 random bytes and must NEVER be committed.
 */

import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { createDecipheriv, scryptSync } from "node:crypto";
import sampleData from "./sample.js";
import emailSampleData from "./sample-email.js";
import proofreadingSampleData from "./sample-proofreading.js";
import rewriteSampleData from "./sample-rewrite.js";
import meetingSampleData from "./sample-meeting.js";

// ---------------------------------------------------------------------------
// Product / payment constants (single source of truth)
// ---------------------------------------------------------------------------

const PRODUCT = {
  name: "JP Business Register — Japanese Customer Support Dialogue Dataset v1",
  slug: "jp-business-register-v1",
  version: "v1",
  rows: 10000,
  license: "CC-BY-4.0",
  attribution: "JP Business Register v1",
  format:
    "ZIP containing jp_business_register_v1_full_10000.parquet (primary), jp_business_register_v1_full_10000.jsonl, and README_codebook.md",
  zipFilename: "jp_business_register_v1_full_10000.zip",
  zipKey: "jp_business_register_v1_full_10000.zip",
  // Short description for the x402 `resource.description` / accepts entries.
  // Kept well under 500 chars: some facilitators reject longer descriptions.
  shortDescription:
    "10,000 fully synthetic Japanese customer-support dialogues with keigo register labels and ideal/NG response pairs (Parquet + JSONL, ZIP). CC-BY-4.0.",
  description:
    "A fully synthetic dataset of 10,000 Japanese customer-support dialogues written in business keigo (honorific Japanese), built for fine-tuning (SFT) and evaluating Japanese-language support models. Each row is one complete exchange: a customer inquiry, a model response that correctly matches a specified politeness register, plus a deliberately inappropriate response for the same scene with a labeled reason — ready to use for SFT, preference/DPO pairs, and register-error evaluation. 10 fictional domains (e-commerce, telecom, hotels, municipal offices, SaaS support, clinic reception, banking, logistics, airlines, utilities), 12 intents, 4 register labels (teineigo / sonkeigo_heavy / kenjougo_heavy / business_standard), difficulty graded 1-3. No real conversations, no scraping, no personal data.",
  synthetic: true,
  syntheticMethod:
    "Qwen2.5-14B-Instruct (4-bit quantized, Apache 2.0) batch generation from programmatic scenario seeds (domain x intent x register x difficulty), followed by rule-based validation: format checks, keigo/register dictionary matching, casual-form rejection in model responses, and exact + near-duplicate removal. Generation acceptance rate 77.3% (10,000 accepted / 12,936 raw generations).",
  syntheticSource:
    "Fully fictional scenarios authored for this dataset. No real conversations, no web scraping, no personal data.",
  contactEmail: "yuito723@muse.ai",
};

// Column codebook (listing.md section 2)
const SCHEMA = [
  { column: "id", type: "string", description: "Unique row ID, e.g. jpbiz-000001" },
  { column: "domain", type: "string (enum)", description: "ecommerce / telecom / hotel / municipal / saas / clinic_reception / banking / logistics / airline / utility" },
  { column: "intent", type: "string (enum)", description: "delivery_delay / refund_request / plan_change / complaint / how_to / reservation_change / billing_question / cancellation / appointment_booking / account_issue / product_question / service_outage" },
  { column: "register_required", type: "string (enum)", description: "Politeness register the response must use: teineigo / sonkeigo_heavy / kenjougo_heavy / business_standard" },
  { column: "customer_text", type: "string", description: "Customer utterance (Japanese)" },
  { column: "ideal_response", type: "string", description: "Model response in Japanese, matching register_required" },
  { column: "ng_response", type: "string", description: "Inappropriate response for the same scene (keigo misuse / rudeness) — for evaluation and DPO use" },
  { column: "ng_reason", type: "string", description: "Short explanation (Japanese) of what is wrong with ng_response" },
  { column: "difficulty", type: "int (1-3)", description: "Complexity of the conditions (1 = simple, 3 = compound)" },
  { column: "char_count_response", type: "int", description: "Character count of ideal_response" },
];

// ---------------------------------------------------------------------------
// Product 2: JP Business Email Register v1 (added 2026-11-29)
// ---------------------------------------------------------------------------

const SCHEMA_EMAIL = [
  { column: "id", type: "string", description: "Unique row ID, e.g. jpmail-000001" },
  { column: "domain", type: "string (enum)", description: "manufacturing / it_services / trading / retail / finance / real_estate / logistics / construction / hospitality / education" },
  { column: "intent", type: "string (enum)", description: "request / apology / reminder / thanks / proposal / report / scheduling / quotation / complaint_handling / refusal / introduction / delivery_notice" },
  { column: "register_required", type: "string (enum)", description: "Politeness register the email must use: teineigo / sonkeigo_heavy / kenjougo_heavy / business_standard" },
  { column: "subject", type: "string", description: "Email subject line (Japanese)" },
  { column: "ideal_body", type: "string", description: "Model email body in Japanese, matching register_required" },
  { column: "ng_body", type: "string", description: "Inappropriate email body for the same scene (keigo misuse / missing formal elements) — for evaluation and DPO use" },
  { column: "ng_reason", type: "string", description: "Short explanation (Japanese) of what is wrong with ng_body" },
  { column: "difficulty", type: "int (1-3)", description: "Complexity of the conditions (1 = simple, 3 = compound)" },
  { column: "char_count_body", type: "int", description: "Character count of ideal_body" },
];

const PRODUCT_EMAIL = {
  name: "JP Business Email Register — Japanese Business Email Dataset v1",
  slug: "jp-business-email-register-v1",
  version: "v1",
  rows: 10000,
  license: "CC-BY-4.0",
  attribution: "JP Business Email Register v1",
  format:
    "ZIP containing jp_business_email_v1_full_10000.parquet (primary), jp_business_email_v1_full_10000.jsonl, and README_codebook.md",
  zipFilename: "jp_business_email_v1_full_10000.zip",
  shortDescription:
    "10,000 fully synthetic Japanese business emails (subject + body) with keigo register labels and ideal/NG body pairs (Parquet + JSONL, ZIP). CC-BY-4.0.",
  description:
    "A fully synthetic dataset of 10,000 Japanese business emails (subject + body) written in business keigo (honorific Japanese), built for fine-tuning (SFT) and evaluating Japanese-language business-writing models. Each row is one complete email: a subject line, a model body that correctly matches a specified politeness register, plus a deliberately inappropriate body for the same scene with a labeled reason — ready to use for SFT, preference/DPO pairs, and register-error evaluation. 10 fictional domains (manufacturing, IT services, trading, retail, finance, real estate, logistics, construction, hospitality, education), 12 intents (request, apology, reminder, thanks, proposal, report, scheduling, quotation, complaint handling, refusal, introduction, delivery notice), 4 register labels (teineigo / sonkeigo_heavy / kenjougo_heavy / business_standard), difficulty graded 1-3. Addressees are masked names (e.g. 株式会社△△ / 〇〇様). No real emails, no scraping, no personal data.",
  synthetic: true,
  syntheticMethod:
    "Qwen2.5-14B-Instruct (4-bit quantized, Apache 2.0) batch generation from programmatic scenario seeds (domain x intent x register x difficulty), followed by rule-based validation: format checks, greeting and keigo/register dictionary matching, casual-form rejection in model bodies, banned-content filtering (no real company/person names, no email addresses, URLs or phone numbers), and exact + near-duplicate removal. Generation acceptance rate 89.2% (10,000 accepted / 11,216 raw generations).",
  syntheticSource:
    "Fully fictional scenarios authored for this dataset. No real emails, no web scraping, no personal data.",
  contactEmail: "yuito723@muse.ai",
};

// ---------------------------------------------------------------------------
// Product 3: JP Business Proofreading Register v1 (added 2026-11-30)
// ---------------------------------------------------------------------------

const SCHEMA_PROOFREADING = [
  { column: "id", type: "string", description: "Unique row ID, e.g. jpproof-000001" },
  { column: "domain", type: "string (enum)", description: "sales / general_affairs / accounting / engineering / human_resources / customer_support / marketing / planning / procurement / legal" },
  { column: "source_text", type: "string", description: "Japanese business text containing 1-3 injected errors" },
  { column: "corrected_text", type: "string", description: "The corrected text" },
  { column: "error_types", type: "list[string]", description: "Error categories present: punctuation / particle / missing_char / okurigana / homophone / ranuki / typo / keigo_misuse / inuki / double_keigo" },
  { column: "error_spans", type: "list[object]", description: "{start, end, wrong, correct, type} — character offsets into source_text; applying all spans to source_text yields corrected_text exactly" },
  { column: "num_errors", type: "int (1-3)", description: "Number of error spans in the row" },
  { column: "difficulty", type: "int (1-3)", description: "Equals num_errors (1 = single error, 3 = three errors)" },
  { column: "char_count_source", type: "int", description: "Character count of source_text" },
];

const PRODUCT_PROOFREADING = {
  name: "JP Business Proofreading Register — Japanese Business Proofreading Dataset v1",
  slug: "jp-business-proofreading-register-v1",
  version: "v1",
  rows: 10000,
  license: "CC-BY-4.0",
  attribution: "JP Business Proofreading Register v1",
  format:
    "ZIP containing jp_business_proofreading_v1_full_10000.parquet (primary), jp_business_proofreading_v1_full_10000.jsonl, and README_codebook.md",
  zipFilename: "jp_business_proofreading_v1_full_10000.zip",
  shortDescription:
    "10,000 fully synthetic Japanese business proofreading pairs (erroneous text -> corrected text) with character-exact error span annotations (Parquet + JSONL, ZIP). CC-BY-4.0.",
  description:
    "A fully synthetic dataset of 10,000 Japanese business-writing proofreading pairs: an erroneous text and its corrected version, with character-exact error annotations. Built for training and evaluating Japanese grammatical error correction (GEC) models, proofreading assistants and error-detection benchmarks. Every row was built by generating a correct business text first and then injecting errors programmatically, so each error_spans entry is guaranteed to describe the true difference between the two texts — no noisy post-hoc labeling. Consistency was mechanically verified in both directions for all 10,000 rows. 10 error types (punctuation, particle, missing_char, okurigana, homophone, ranuki, typo, keigo_misuse, inuki, double_keigo; 18,119 spans total), 10 fictional business domains (sales, general affairs, accounting, engineering, human resources, customer support, marketing, planning, procurement, legal), difficulty graded 1-3 (= number of errors). Texts span email, chat, report, notice, proposal and minutes fragments. No real texts, no scraping, no personal data.",
  synthetic: true,
  syntheticMethod:
    "Correct base texts generated with Qwen2.5-14B-Instruct (4-bit quantized, Apache 2.0) on Google Colab from domain x genre x topic seeds, filtered by rule-based checks (final-segment acceptance 95.8%); errors then injected by a deterministic rule-based engine (curated phrase dictionaries, guarded regex rules, Janome morphological analysis for particle / ra-nuki / i-nuki transformations) with span offsets recorded at injection time. Independent validation re-checked every row: span consistency 10,000/10,000 in both directions, JSONL/Parquet cross-check 0 mismatches.",
  syntheticSource:
    "Fully fictional scenarios authored for this dataset. No real texts, no web scraping, no personal data.",
  contactEmail: "yuito723@muse.ai",
};

// ---------------------------------------------------------------------------
// Product 4: JP Business Rewrite Register v1 (added 2026-12-01)
// (Manufacturing track's "product 5"; the shop's fourth product.)
// ---------------------------------------------------------------------------

const SCHEMA_REWRITE = [
  { column: "id", type: "string", description: "Unique row ID, e.g. jprewrite-000001" },
  { column: "scene", type: "string (enum)", description: "Communicative scene: request / apology / reminder / thanks / proposal / report / scheduling / confirmation / refusal / greeting" },
  { column: "domain", type: "string (enum)", description: "manufacturing / it_services / trading / retail / finance / real_estate / logistics / construction / hospitality / education" },
  { column: "source_text", type: "string", description: "Casual Japanese sentence (internal-chat style, plain form, no keigo)" },
  { column: "target_register", type: "string (enum)", description: "Politeness register of the rewrite: teineigo / sonkeigo_heavy / kenjougo_heavy / business_standard" },
  { column: "rewritten_text", type: "string", description: "The same content rewritten in correct business keigo matching target_register" },
  { column: "change_points", type: "list[object]", description: "{from, to, type} labeled edits; from is an exact substring of source_text, to an exact substring of rewritten_text; type in sonkeigo / kenjougo / teineigo / hyougen / gobi" },
  { column: "ng_rewrite", type: "string or null", description: "Deliberately bad rewrite (double keigo / over-polite / mixed registers) on a subset of rows (33.9%); null when absent" },
  { column: "ng_reason", type: "string or null", description: "Short explanation (Japanese) of what is wrong with ng_rewrite; null when ng_rewrite is absent" },
  { column: "difficulty", type: "int (1-3)", description: "Complexity of the conditions (1 = simple, 3 = compound)" },
  { column: "char_count_rewritten", type: "int", description: "Character count of rewritten_text" },
];

const PRODUCT_REWRITE = {
  name: "JP Business Rewrite Register — Japanese Business Rewrite (Casual → Keigo) Dataset v1",
  slug: "jp-business-rewrite-register-v1",
  version: "v1",
  rows: 10000,
  license: "CC-BY-4.0",
  attribution: "JP Business Rewrite Register v1",
  format:
    "ZIP containing jp_business_rewrite_v1_full_10000.parquet (primary), jp_business_rewrite_v1_full_10000.jsonl, and README_codebook.md",
  zipFilename: "jp_business_rewrite_v1_full_10000.zip",
  shortDescription:
    "10,000 fully synthetic Japanese casual-to-keigo rewrite pairs with target register labels, verified change points and NG rewrite pairs (Parquet + JSONL, ZIP). CC-BY-4.0.",
  description:
    "A fully synthetic dataset of 10,000 Japanese rewrite pairs: casual, internal-chat-style sentences rewritten into correct business keigo (honorific Japanese), built for fine-tuning (SFT) and evaluating Japanese-language style-transfer and business-writing models. Each row pairs a casual source sentence with a faithful keigo rewrite that preserves the content, labeled with the target register and the individual change points (which span was changed into what, and the type of keigo applied). 33.9% of rows also include a deliberately bad rewrite — double keigo, over-politeness, mixed respectful/humble forms — with a labeled reason, ready to use for SFT, preference/DPO pairs, and register-error evaluation. 10 scenes (request, apology, reminder, thanks, proposal, report, scheduling, confirmation, refusal, greeting), 10 fictional domains (manufacturing, IT services, trading, retail, finance, real estate, logistics, construction, hospitality, education), 4 register labels (teineigo / sonkeigo_heavy / kenjougo_heavy / business_standard), difficulty graded 1-3. Change points are mechanically verified: every from is an exact substring of the source and every to an exact substring of the rewrite (23,025 change points, 0 fidelity failures). No real messages, no scraping, no personal data.",
  synthetic: true,
  syntheticMethod:
    "Qwen2.5-14B-Instruct (4-bit quantized, Apache 2.0) batch generation from programmatic scenario seeds (scene x domain x register x difficulty), followed by rule-based validation: format checks, casual-form detection in source sentences, keigo/register dictionary matching on rewrites (register-marker agreement 100%, 10,000/10,000), sentence-count fidelity limits, change-point substring verification, banned-content filtering (no real company/person names, no email addresses, URLs or phone numbers), and exact + near-duplicate removal. Generation acceptance rate 44-53% depending on phase (rejected candidates were discarded, never relaxed into the dataset).",
  syntheticSource:
    "Fully fictional scenarios authored for this dataset. No real messages, no web scraping, no personal data.",
  contactEmail: "yuito723@muse.ai",
};

// ---------------------------------------------------------------------------
// Product 5: JP Meeting Summary Register v1 (added 2026-12-19)
// (Manufacturing track's "product 4"; the shop's fifth product.)
// ---------------------------------------------------------------------------

const SCHEMA_MEETING = [
  { column: "id", type: "string", description: "Unique row ID, e.g. jpmeet-000001" },
  { column: "meeting_type", type: "string (enum)", description: "regular_progress / sales / planning / development / hr / executive / customer / kickoff" },
  { column: "domain", type: "string (enum)", description: "manufacturing / it_services / trading / retail / finance / real_estate / logistics / construction / hospitality / education" },
  { column: "participants", type: "list[object]", description: "{name, role} — meeting participants (invented common Japanese names)" },
  { column: "agenda", type: "string", description: "One-sentence agenda (Japanese)" },
  { column: "transcript", type: "list[object]", description: "{speaker, text} — utterance log in colloquial spoken Japanese (14-26 turns, mean 19.2); speaker is always a participant name" },
  { column: "summary", type: "string", description: "Meeting-minutes summary in written style (Japanese), 250-475 chars (mean 286.9; 99.86% within 250-450)" },
  { column: "decisions", type: "list[string]", description: "Decisions made in the meeting; every number in them appears in the transcript (mechanically verified)" },
  { column: "action_items", type: "list[object]", description: "{task, owner, due} — follow-up tasks; owner is always one of the participants" },
  { column: "difficulty", type: "int (1-3)", description: "Complexity of conditions (participants / topics / items)" },
  { column: "char_count_transcript", type: "int", description: "Sum of character counts of all utterance texts" },
];

const PRODUCT_MEETING = {
  name: "JP Meeting Summary Register — Japanese Meeting Minutes (Transcript → Summary) Dataset v1",
  slug: "jp-meeting-summary-register-v1",
  version: "v1",
  rows: 5000,
  license: "CC-BY-4.0",
  attribution: "JP Meeting Summary Register v1",
  format:
    "ZIP containing jp_meeting_summary_v1_full_5000.parquet (primary), jp_meeting_summary_v1_full_5000.jsonl, and README_codebook.md",
  zipFilename: "jp_meeting_summary_v1_full_5000.zip",
  shortDescription:
    "5,000 fully synthetic Japanese meeting-minutes pairs: multi-speaker transcript -> summary + decisions + action items, mechanically consistency-checked (Parquet + JSONL, ZIP). CC-BY-4.0.",
  description:
    "A fully synthetic dataset of 5,000 Japanese meeting-minutes pairs: a multi-speaker meeting transcript in colloquial spoken Japanese, paired with its minutes — a written-style summary, the decisions made, and the action items with owners and due dates. Built for fine-tuning (SFT) and evaluating Japanese meeting-summarization and minutes-generation models. Real meeting data cannot be supplied for training (privacy), so every row is fictional and mechanically consistency-checked: every number appearing in decisions and action_items is verified to appear in the transcript (measured 4,382/4,382 decision numbers and 790/790 action numbers, 100%), every action-item owner is one of the participants (0 violations), and no participant is silent. 8 meeting types (regular_progress, sales, planning, development, hr, executive, customer, kickoff), 10 fictional domains (manufacturing, IT services, trading, retail, finance, real estate, logistics, construction, hospitality, education), transcripts of 14-26 utterances (mean 19.2), summaries of 250-475 chars (mean 286.9), difficulty graded 1-3. No real meetings, no recordings, no personal data.",
  synthetic: true,
  syntheticMethod:
    "Qwen2.5-14B-Instruct (4-bit quantized, Apache 2.0) batch generation on Google Colab from programmatic scenario seeds (meeting_type x domain x difficulty), followed by rule-based validation: JSON format and column checks, speaker/participant consistency (every speaker is a participant, no silent participants, action-item owners drawn from participants), summary-length gates (250-450 chars; out-of-range candidates discarded and regenerated), numeric-fidelity checks (every number in decisions/action_items must appear in the transcript), banned-content filtering (no real company/service/person names), and exact + near-duplicate removal. Generation acceptance rate 34.5% in the main run (4,971 accepted / 14,400 attempts; the final 29 rows were topped up under the same gates). Final validation: ALL GATES PASS (2026-12-19).",
  syntheticSource:
    "Fully fictional scenarios authored for this dataset. No real meetings, no recordings, no web scraping, no personal data.",
  contactEmail: "yuito723@muse.ai",
};

/**
 * Per-product routing/storage descriptor. `price` references a PAYMENT_*
 * entry; all products are $5.00 today, but the amount is read per product
 * so a future price change touches one place.
 */
const PRODUCTS = {
  register: {
    product: PRODUCT,
    schema: SCHEMA,
    sampleData,
    samplePath: "/sample",
    downloadPath: "/download",
    priceKey: "PAYMENT",
    envPrefix: "DATASET",
    defaultEncPath: "./dataset.zip.enc",
    defaultEncDir: "./data",
    chunkPattern: /^dataset\.enc\.b64\.\d+$/,
  },
  email: {
    product: PRODUCT_EMAIL,
    schema: SCHEMA_EMAIL,
    sampleData: emailSampleData,
    samplePath: "/email/sample",
    downloadPath: "/email/download",
    priceKey: "PAYMENT_EMAIL",
    envPrefix: "EMAIL_DATASET",
    defaultEncPath: "./email.zip.enc",
    defaultEncDir: "./data-email",
    chunkPattern: /^email\.enc\.b64\.\d+$/,
  },
  proofreading: {
    product: PRODUCT_PROOFREADING,
    schema: SCHEMA_PROOFREADING,
    sampleData: proofreadingSampleData,
    samplePath: "/proofreading/sample",
    downloadPath: "/proofreading/download",
    priceKey: "PAYMENT_PROOFREADING",
    envPrefix: "PROOFREADING_DATASET",
    defaultEncPath: "./proofreading.zip.enc",
    defaultEncDir: "./data-proofreading",
    chunkPattern: /^proofreading\.enc\.b64\.\d+$/,
  },
  rewrite: {
    product: PRODUCT_REWRITE,
    schema: SCHEMA_REWRITE,
    sampleData: rewriteSampleData,
    samplePath: "/rewrite/sample",
    downloadPath: "/rewrite/download",
    priceKey: "PAYMENT_REWRITE",
    envPrefix: "REWRITE_DATASET",
    defaultEncPath: "./rewrite.zip.enc",
    defaultEncDir: "./data-rewrite",
    chunkPattern: /^rewrite\.enc\.b64\.\d+$/,
  },
  meeting: {
    product: PRODUCT_MEETING,
    schema: SCHEMA_MEETING,
    sampleData: meetingSampleData,
    samplePath: "/meeting/sample",
    downloadPath: "/meeting/download",
    priceKey: "PAYMENT_MEETING",
    envPrefix: "MEETING_DATASET",
    defaultEncPath: "./meeting.zip.enc",
    defaultEncDir: "./data-meeting",
    chunkPattern: /^meeting\.enc\.b64\.\d+$/,
  },
};

// Payment terms — x402 "exact" scheme, USDC on Base mainnet.
// USDC contract on Base: 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 (spec examples).
const PAYMENT = {
  scheme: "exact",
  networkV2: "eip155:8453", // CAIP-2 for Base mainnet (x402 v2)
  networkV1: "base", // x402 v1 network name for the same chain
  asset: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", // USDC on Base
  amountAtomic: "5000000", // $5.00 — USDC has 6 decimals
  priceUsd: "5.00",
  maxTimeoutSeconds: 300,
  // EIP-712 domain of USDC on Base, required in `extra` so clients can sign
  // the EIP-3009 authorization (x402 spec v1/v2 examples for Base USDC).
  extra: { name: "USD Coin", version: "2" },
};

// Product 2 payment terms: identical to product 1 ($5.00 USDC on Base).
const PAYMENT_EMAIL = { ...PAYMENT };

// Product 3 payment terms: identical to product 1 ($5.00 USDC on Base).
const PAYMENT_PROOFREADING = { ...PAYMENT };

// Product 4 payment terms: identical to product 1 ($5.00 USDC on Base).
const PAYMENT_REWRITE = { ...PAYMENT };

// Product 5 payment terms: identical to product 1 ($5.00 USDC on Base).
const PAYMENT_MEETING = { ...PAYMENT };

const PAYMENTS = { PAYMENT, PAYMENT_EMAIL, PAYMENT_PROOFREADING, PAYMENT_REWRITE, PAYMENT_MEETING };

/** Payment terms for one product descriptor. */
function priceOf(desc) {
  return PAYMENTS[desc.priceKey] || PAYMENT;
}

const DEFAULT_FACILITATOR_URL = "https://facilitator.payai.network";
const DEFAULT_PAY_TO = "0x9C0c91D1404d5028fCd9C7837951a662C7e47154";

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function b64encodeJson(obj) {
  const bytes = new TextEncoder().encode(JSON.stringify(obj));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function b64decodeJson(str) {
  const bin = atob(str.trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return JSON.parse(new TextDecoder().decode(bytes));
}

function jsonResponse(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-PAYMENT-RESPONSE",
      ...extraHeaders,
    },
  });
}

function config(env) {
  return {
    payTo: env.PAY_TO || DEFAULT_PAY_TO,
    facilitatorUrl: (env.FACILITATOR_URL || DEFAULT_FACILITATOR_URL).replace(/\/+$/, ""),
    facilitatorApiKey: env.FACILITATOR_API_KEY || null,
  };
}

function downloadUrl(request, desc) {
  return `${new URL(request.url).origin}${desc.downloadPath}`;
}

/** x402 v2 PaymentRequirements for one product's download resource. */
function requirementsV2(request, cfg, desc) {
  const price = priceOf(desc);
  return {
    scheme: price.scheme,
    network: price.networkV2,
    amount: price.amountAtomic,
    asset: price.asset,
    payTo: cfg.payTo,
    maxTimeoutSeconds: price.maxTimeoutSeconds,
    extra: { ...price.extra },
  };
}

/** x402 v1 PaymentRequirements (legacy field names) for the same resource. */
function requirementsV1(request, cfg, desc) {
  const price = priceOf(desc);
  return {
    scheme: price.scheme,
    network: price.networkV1,
    maxAmountRequired: price.amountAtomic,
    resource: downloadUrl(request, desc),
    description: desc.product.shortDescription,
    mimeType: "application/zip",
    payTo: cfg.payTo,
    maxTimeoutSeconds: price.maxTimeoutSeconds,
    asset: price.asset,
    extra: { ...price.extra },
  };
}

/** x402 v2 PaymentRequired object (spec section 5.1). */
function paymentRequiredV2(request, cfg, desc, error) {
  return {
    x402Version: 2,
    error: error || "PAYMENT-SIGNATURE header is required",
    resource: {
      url: downloadUrl(request, desc),
      description: desc.product.shortDescription,
      mimeType: "application/zip",
    },
    accepts: [requirementsV2(request, cfg, desc)],
  };
}

/** 402 response: v2 PaymentRequired in BOTH the PAYMENT-REQUIRED header and the JSON body. */
function paymentRequiredResponse(request, cfg, desc, error) {
  const body = paymentRequiredV2(request, cfg, desc, error);
  return jsonResponse(body, 402, {
    "PAYMENT-REQUIRED": b64encodeJson(body),
  });
}

// ---------------------------------------------------------------------------
// Catalog / sample / openapi (free routes)
// ---------------------------------------------------------------------------

/** One product's catalog entry (used for the top-level fields and `products`). */
function productEntry(request, cfg, desc) {
  const origin = new URL(request.url).origin;
  const p = desc.product;
  const price = priceOf(desc);
  return {
    name: p.name,
    slug: p.slug,
    version: p.version,
    description: p.description,
    rows: p.rows,
    format: p.format,
    license: p.license,
    attribution: p.attribution,
    synthetic: p.synthetic,
    synthetic_method: p.syntheticMethod,
    synthetic_source: p.syntheticSource,
    price: {
      amount_usd: price.priceUsd,
      amount_atomic: price.amountAtomic,
      asset: price.asset,
      asset_symbol: "USDC",
      network: price.networkV2,
      scheme: price.scheme,
      pay_to: cfg.payTo,
    },
    schema: desc.schema,
    endpoints: {
      sample: `${origin}${desc.samplePath}`,
      download: `${origin}${desc.downloadPath}`,
    },
  };
}

function catalog(request, cfg) {
  const origin = new URL(request.url).origin;
  // Top-level fields stay product 1 (backwards compatibility with the
  // original single-product catalog); `products` lists every product.
  const first = productEntry(request, cfg, PRODUCTS.register);
  return {
    ...first,
    shop: "JP Business Register x402 Shop",
    products: [
      first,
      productEntry(request, cfg, PRODUCTS.email),
      productEntry(request, cfg, PRODUCTS.proofreading),
      productEntry(request, cfg, PRODUCTS.rewrite),
      productEntry(request, cfg, PRODUCTS.meeting),
    ],
    endpoints: {
      catalog: `${origin}/`,
      sample: `${origin}/sample`,
      download: `${origin}/download`,
      email_sample: `${origin}/email/sample`,
      email_download: `${origin}/email/download`,
      proofreading_sample: `${origin}/proofreading/sample`,
      proofreading_download: `${origin}/proofreading/download`,
      rewrite_sample: `${origin}/rewrite/sample`,
      rewrite_download: `${origin}/rewrite/download`,
      meeting_sample: `${origin}/meeting/sample`,
      meeting_download: `${origin}/meeting/download`,
      openapi: `${origin}/openapi.json`,
    },
    x402: {
      x402Version: 2,
      facilitator: cfg.facilitatorUrl,
      payment_header: "PAYMENT-SIGNATURE (v2) or X-PAYMENT (v1)",
    },
    contact: PRODUCT.contactEmail,
  };
}

/** OpenAPI operation object for one product's paid download path. */
function downloadOperation(desc, operationId) {
  const price = priceOf(desc);
  return {
    get: {
      operationId,
      summary: `Download the full dataset ZIP — ${desc.product.name} (paid, x402)`,
      description:
        "Returns HTTP 402 with x402 payment requirements when unpaid. Pay $5.00 USDC on Base (exact scheme) and retry with the PAYMENT-SIGNATURE header to receive the ZIP.",
      "x-402": { priceUsd: 5.0, network: price.networkV2, asset: "USDC" },
      "x-payment-info": {
        price: { mode: "fixed", amount: price.priceUsd, currency: "USD" },
        protocols: [{ x402: {} }],
      },
      // Input schema (x402scan discovery): the download paths take no input
      // at all — no query parameters and no body. The empty-object
      // requestBody states that explicitly so agents/validators can see
      // there is nothing to send besides the payment header.
      requestBody: {
        required: false,
        description: "No input: this endpoint takes no parameters and no request body. The only input is the x402 payment header (PAYMENT-SIGNATURE) on the paid retry.",
        content: {
          "application/json": {
            schema: { type: "object", properties: {}, additionalProperties: false },
          },
        },
      },
      responses: {
        "200": {
          description: "The dataset ZIP file",
          content: { "application/zip": { schema: { type: "string", format: "binary" } } },
        },
        "402": { description: "Payment required (x402 PaymentRequired in PAYMENT-REQUIRED header and JSON body)" },
      },
    },
  };
}

function openApiDoc(request, cfg) {
  const origin = new URL(request.url).origin;
  return {
    openapi: "3.1.0",
    info: {
      title: "JP Business Register x402 Shop — Japanese business datasets",
      version: PRODUCT.version,
      description:
        "Five fully synthetic Japanese business datasets, $5.00 each via x402 (USDC on Base): JP Business Register v1 (customer-support dialogues) at GET /download, JP Business Email Register v1 (business emails) at GET /email/download, JP Business Proofreading Register v1 (proofreading pairs with exact error spans) at GET /proofreading/download, JP Business Rewrite Register v1 (casual-to-keigo rewrite pairs) at GET /rewrite/download, and JP Meeting Summary Register v1 (meeting transcript to minutes pairs) at GET /meeting/download.",
      "x-guidance":
        "This shop sells five datasets, each $5.00 USDC on Base via x402 (exact scheme). (1) JP Business Register v1: 10,000 fully synthetic Japanese customer-support dialogues (Parquet + JSONL in a ZIP, CC-BY-4.0); preview with GET /sample, buy via GET /download. (2) JP Business Email Register v1: 10,000 fully synthetic Japanese business emails, subject + body (Parquet + JSONL in a ZIP, CC-BY-4.0); preview with GET /email/sample, buy via GET /email/download. (3) JP Business Proofreading Register v1: 10,000 fully synthetic Japanese business proofreading pairs (erroneous text -> corrected text) with character-exact error span annotations (Parquet + JSONL in a ZIP, CC-BY-4.0); preview with GET /proofreading/sample, buy via GET /proofreading/download. (4) JP Business Rewrite Register v1: 10,000 fully synthetic Japanese casual-to-keigo rewrite pairs with target register labels and verified change points (Parquet + JSONL in a ZIP, CC-BY-4.0); preview with GET /rewrite/sample, buy via GET /rewrite/download. (5) JP Meeting Summary Register v1: 5,000 fully synthetic Japanese meeting-minutes pairs (multi-speaker transcript -> summary + decisions + action items, mechanically consistency-checked; Parquet + JSONL in a ZIP, CC-BY-4.0); preview with GET /meeting/sample, buy via GET /meeting/download. GET / returns the catalog for all products. The download endpoints take no input parameters and no request body: call one without payment to receive the x402 (HTTP 402) payment requirements, pay $5.00 USDC on Base, then retry the same GET with the PAYMENT-SIGNATURE header — on successful settlement the full dataset ZIP is returned.",
      license: { name: PRODUCT.license },
      contact: { email: PRODUCT.contactEmail },
    },
    servers: [{ url: origin }],
    paths: {
      "/": {
        get: {
          operationId: "getCatalog",
          summary: "Product catalog for all datasets (free)",
          responses: { "200": { description: "Product descriptions, prices and schemas as JSON" } },
        },
      },
      "/sample": {
        get: {
          operationId: "getSample",
          summary: "Free preview: 5 verbatim sample rows of JP Business Register v1 (free)",
          responses: { "200": { description: "Sample rows in the exact production schema" } },
        },
      },
      "/download": downloadOperation(PRODUCTS.register, "downloadDataset"),
      "/email/sample": {
        get: {
          operationId: "getEmailSample",
          summary: "Free preview: 5 verbatim sample rows of JP Business Email Register v1 (free)",
          responses: { "200": { description: "Sample rows in the exact production schema" } },
        },
      },
      "/email/download": downloadOperation(PRODUCTS.email, "downloadEmailDataset"),
      "/proofreading/sample": {
        get: {
          operationId: "getProofreadingSample",
          summary: "Free preview: 5 verbatim sample rows of JP Business Proofreading Register v1 (free)",
          responses: { "200": { description: "Sample rows in the exact production schema" } },
        },
      },
      "/proofreading/download": downloadOperation(PRODUCTS.proofreading, "downloadProofreadingDataset"),
      "/rewrite/sample": {
        get: {
          operationId: "getRewriteSample",
          summary: "Free preview: 5 verbatim sample rows of JP Business Rewrite Register v1 (free)",
          responses: { "200": { description: "Sample rows in the exact production schema" } },
        },
      },
      "/rewrite/download": downloadOperation(PRODUCTS.rewrite, "downloadRewriteDataset"),
      "/meeting/sample": {
        get: {
          operationId: "getMeetingSample",
          summary: "Free preview: 5 verbatim sample rows of JP Meeting Summary Register v1 (free)",
          responses: { "200": { description: "Sample rows in the exact production schema" } },
        },
      },
      "/meeting/download": downloadOperation(PRODUCTS.meeting, "downloadMeetingDataset"),
    },
  };
}

// ---------------------------------------------------------------------------
// Dataset storage — never a public URL. Sources in priority order:
//   1. DATASET_ZIP_PATH                    plaintext ZIP file
//   2. DATASET_ENC_PATH (./dataset.zip.enc) AES-256-GCM ciphertext file
//   3. DATASET_ENC_B64_DIR (./data)         ciphertext as base64 text chunks
// Sources 2 and 3 need DATASET_KEY (base64, 32 bytes) and are decrypted in
// memory. A configured-but-unreadable/undecryptable source falls through to
// the next one; if no source yields the ZIP the result is null (configured)
// or undefined (nothing configured), and the caller answers 503 either way —
// an undecryptable dataset is never served.
//
// Encrypted format (produced by scripts/encrypt-dataset.mjs):
//   salt(16) || iv(12) || authTag(16) || ciphertext
//   AES key = scrypt(DATASET_KEY bytes, salt, 32), AES-256-GCM.
// ---------------------------------------------------------------------------

const datasetCaches = new Map(); // desc.downloadPath -> { sourceId, body, size }

function decryptDataset(encBuf, keyB64) {
  const keyBytes = Buffer.from(keyB64, "base64");
  if (keyBytes.length !== 32) throw new Error("DATASET_KEY must decode to 32 bytes");
  const salt = encBuf.subarray(0, 16);
  const iv = encBuf.subarray(16, 28);
  const authTag = encBuf.subarray(28, 44);
  const data = encBuf.subarray(44);
  const aesKey = scryptSync(keyBytes, salt, 32);
  const decipher = createDecipheriv("aes-256-gcm", aesKey, iv);
  decipher.setAuthTag(authTag);
  return Buffer.concat([decipher.update(data), decipher.final()]);
}

async function readEncryptedParts(dir, pattern) {
  const names = (await readdir(dir))
    .filter((n) => pattern.test(n))
    .sort();
  if (names.length === 0) return null;
  let b64 = "";
  for (const name of names) {
    b64 += (await readFile(path.join(dir, name), "utf8")).replace(/\s+/g, "");
  }
  return Buffer.from(b64, "base64");
}

/**
 * Load one product's ZIP. Env vars are per product via desc.envPrefix:
 * product 1 uses DATASET_* (the original names), product 2 EMAIL_DATASET_*.
 * The decryption key is shared: DATASET_KEY for both products.
 * Returns { body, size }, null (configured but unloadable) or undefined
 * (nothing configured) — same contract as the original single-product loader.
 */
async function loadDataset(env, desc) {
  const zipPath = env[`${desc.envPrefix}_ZIP_PATH`] || null;
  const key = env.DATASET_KEY || null;
  const encPath = env[`${desc.envPrefix}_ENC_PATH`] || desc.defaultEncPath;
  const encDir = env[`${desc.envPrefix}_ENC_B64_DIR`] || desc.defaultEncDir;
  const sourceId = [zipPath, key ? "key" : "nokey", encPath, encDir].join("|");
  const cached = datasetCaches.get(desc.downloadPath);
  if (cached && cached.sourceId === sourceId) return cached;

  const configured = Boolean(zipPath || key);
  const attempts = [];

  if (zipPath) {
    attempts.push(async () => readFile(path.resolve(zipPath)));
  }
  if (key) {
    attempts.push(async () => {
      const enc = await readFile(path.resolve(encPath));
      return decryptDataset(enc, key);
    });
    attempts.push(async () => {
      const enc = await readEncryptedParts(path.resolve(encDir), desc.chunkPattern);
      if (!enc) throw new Error("no encrypted parts found");
      return decryptDataset(enc, key);
    });
  }

  for (const attempt of attempts) {
    try {
      const buf = await attempt();
      const entry = { sourceId, body: buf, size: buf.byteLength };
      datasetCaches.set(desc.downloadPath, entry);
      return entry;
    } catch {
      /* fall through to the next source */
    }
  }
  return configured ? null : undefined;
}

// ---------------------------------------------------------------------------
// Facilitator calls (PayAI: POST /verify, POST /settle)
// ---------------------------------------------------------------------------

async function facilitatorPost(cfg, path, payload) {
  const headers = { "Content-Type": "application/json" };
  // PayAI's public lane works without a key while free credits last;
  // a merchant API key (JWT) is only needed for authenticated lanes.
  if (cfg.facilitatorApiKey) headers["Authorization"] = `Bearer ${cfg.facilitatorApiKey}`;
  const res = await fetch(`${cfg.facilitatorUrl}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  try {
    return { status: res.status, json: JSON.parse(text) };
  } catch {
    return { status: res.status, json: null, raw: text };
  }
}

/**
 * Validate the client's chosen terms against ours BEFORE calling the
 * facilitator, and build the facilitator request in the client's version.
 * Returns { error } or { facilitatorBody, version }.
 */
function buildFacilitatorBody(request, cfg, desc, paymentPayload) {
  const price = priceOf(desc);
  if (!paymentPayload || typeof paymentPayload !== "object") {
    return { error: "payment payload is not a JSON object" };
  }
  const version = paymentPayload.x402Version;

  if (version === 2) {
    const a = paymentPayload.accepted;
    if (!a) return { error: "v2 payment payload is missing `accepted`" };
    if (a.scheme !== price.scheme) return { error: "unsupported scheme" };
    if (a.network !== price.networkV2) return { error: "unsupported network" };
    if (String(a.asset).toLowerCase() !== price.asset.toLowerCase()) return { error: "unsupported asset" };
    if (String(a.payTo).toLowerCase() !== cfg.payTo.toLowerCase()) return { error: "payTo mismatch" };
    if (String(a.amount) !== price.amountAtomic) return { error: "amount mismatch" };
    return {
      version,
      facilitatorBody: {
        x402Version: 2,
        paymentPayload,
        paymentRequirements: requirementsV2(request, cfg, desc),
      },
    };
  }

  if (version === 1) {
    if (paymentPayload.scheme !== price.scheme) return { error: "unsupported scheme" };
    if (paymentPayload.network !== price.networkV1) return { error: "unsupported network" };
    const auth = paymentPayload.payload && paymentPayload.payload.authorization;
    if (!auth) return { error: "v1 payment payload is missing EIP-3009 authorization" };
    if (String(auth.to).toLowerCase() !== cfg.payTo.toLowerCase()) return { error: "payTo mismatch" };
    if (String(auth.value) !== price.amountAtomic) return { error: "amount mismatch" };
    return {
      version,
      facilitatorBody: {
        x402Version: 1,
        paymentPayload,
        paymentRequirements: requirementsV1(request, cfg, desc),
      },
    };
  }

  return { error: `unsupported x402Version: ${version}` };
}

// ---------------------------------------------------------------------------
// Paid download flow: verify -> load -> settle -> deliver
// (x402 "authorization" flow, spec section 6.1: funds move only after the
// resource is ready; if settlement fails the file is NOT delivered.)
// ---------------------------------------------------------------------------

async function handleDownload(request, env, cfg, desc) {
  const price = priceOf(desc);
  const paymentHeader =
    request.headers.get("PAYMENT-SIGNATURE") || request.headers.get("X-PAYMENT");

  if (!paymentHeader) {
    return paymentRequiredResponse(request, cfg, desc);
  }

  // Never take money for a file we cannot deliver.
  const stored = await loadDataset(env, desc);
  if (stored === undefined) {
    return jsonResponse(
      { error: "dataset_not_configured", message: `No dataset source is configured on this deployment for ${desc.product.slug} (set ${desc.envPrefix}_ZIP_PATH, or DATASET_KEY for the encrypted dataset).` },
      503
    );
  }
  if (stored === null) {
    return jsonResponse(
      { error: "dataset_unavailable", message: "The dataset could not be loaded (file unreadable, or decryption failed — check DATASET_KEY)." },
      503
    );
  }

  let paymentPayload;
  try {
    paymentPayload = b64decodeJson(paymentHeader);
  } catch {
    return paymentRequiredResponse(request, cfg, desc, "payment header is not valid base64 JSON");
  }

  const built = buildFacilitatorBody(request, cfg, desc, paymentPayload);
  if (built.error) {
    return paymentRequiredResponse(request, cfg, desc, built.error);
  }

  // 1) Verify (read-only; does not move funds)
  let verify;
  try {
    verify = await facilitatorPost(cfg, "/verify", built.facilitatorBody);
  } catch (e) {
    return jsonResponse({ error: "facilitator_unreachable", message: String(e) }, 502);
  }
  if (!verify.json || verify.json.isValid !== true) {
    const reason =
      (verify.json && (verify.json.invalidReason || verify.json.invalidMessage)) ||
      "payment verification failed";
    return paymentRequiredResponse(request, cfg, desc, `invalid payment: ${reason}`);
  }

  // 2) Settle (moves the USDC on-chain via the facilitator)
  let settle;
  try {
    settle = await facilitatorPost(cfg, "/settle", built.facilitatorBody);
  } catch (e) {
    return jsonResponse({ error: "facilitator_unreachable", message: String(e) }, 502);
  }
  if (!settle.json || settle.json.success !== true) {
    const settleResponse = settle.json || { success: false, errorReason: "unknown", transaction: "", network: price.networkV2 };
    return jsonResponse(
      { error: "settlement_failed", settle: settleResponse },
      402,
      { "PAYMENT-RESPONSE": b64encodeJson(settleResponse), "X-PAYMENT-RESPONSE": b64encodeJson(settleResponse) }
    );
  }

  // 3) Deliver the ZIP, with the settlement receipt header (spec section 5.3)
  const settleResponse = {
    success: true,
    transaction: settle.json.transaction,
    network: settle.json.network,
    payer: settle.json.payer,
  };
  const receipt = b64encodeJson(settleResponse);
  return new Response(request.method === "HEAD" ? null : stored.body, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${desc.product.zipFilename}"`,
      "Content-Length": String(stored.size),
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-PAYMENT-RESPONSE",
      "PAYMENT-RESPONSE": receipt,
      "X-PAYMENT-RESPONSE": receipt,
    },
  });
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export default {
  async fetch(request, env) {
    const cfg = config(env);
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const isHead = request.method === "HEAD";

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
          "Access-Control-Allow-Headers": "PAYMENT-SIGNATURE, X-PAYMENT, Content-Type",
          "Access-Control-Expose-Headers": "PAYMENT-REQUIRED, PAYMENT-RESPONSE, X-PAYMENT-RESPONSE",
        },
      });
    }

    if (request.method !== "GET" && !isHead) {
      return jsonResponse({ error: "method_not_allowed" }, 405);
    }

    switch (path) {
      case "/healthz": {
        const res = jsonResponse({ status: "ok" });
        return isHead ? new Response(null, { status: res.status, headers: res.headers }) : res;
      }
      case "/":
      case "/.well-known/x402": {
        const res = jsonResponse(catalog(request, cfg));
        return isHead ? new Response(null, { status: res.status, headers: res.headers }) : res;
      }
      case "/sample":
      case "/email/sample":
      case "/proofreading/sample":
      case "/rewrite/sample":
      case "/meeting/sample": {
        const desc = Object.values(PRODUCTS).find((d) => d.samplePath === path);
        const body = {
          dataset: desc.product.name,
          license: desc.product.license,
          synthetic: desc.product.synthetic,
          note: desc.sampleData.note,
          schema: desc.schema,
          sample_rows: desc.sampleData.rows,
        };
        const res = jsonResponse(body);
        return isHead ? new Response(null, { status: res.status, headers: res.headers }) : res;
      }
      case "/openapi.json": {
        const res = jsonResponse(openApiDoc(request, cfg));
        return isHead ? new Response(null, { status: res.status, headers: res.headers }) : res;
      }
      case "/download":
        return handleDownload(request, env, cfg, PRODUCTS.register);
      case "/email/download":
        return handleDownload(request, env, cfg, PRODUCTS.email);
      case "/proofreading/download":
        return handleDownload(request, env, cfg, PRODUCTS.proofreading);
      case "/rewrite/download":
        return handleDownload(request, env, cfg, PRODUCTS.rewrite);
      case "/meeting/download":
        return handleDownload(request, env, cfg, PRODUCTS.meeting);
      default:
        return jsonResponse(
          { error: "not_found", catalog: `${url.origin}/` },
          404
        );
    }
  },
};
