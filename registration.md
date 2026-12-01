# 発見索引への登録結果 — JP Business Register x402 Shop

- 実施日時: 2026-11-24 19:41〜19:56 JST
- 対象オリジン: `https://jpbiz-x402-shop.onrender.com`
- 課金リソース: `GET /download`（x402 v2、$5.00、USDC on Base `eip155:8453`、payTo `0x09Ca92BDba3da86B0253840285dbA66dce1A78D7`、ファシリテータ PayAI）
- 登録前の実測確認: `/healthz` 200、`/download` 未払いリクエストで 402 ＋
  `PAYMENT-REQUIRED` ヘッダー（x402Version 2 / scheme exact / amount `5000000` /
  asset USDC on Base / payTo 一致）を返すことを確認済み。

---

## 1. 402 Index — 登録完了（審査待ち）

公式 API ドキュメント（https://402index.io/api-docs）で仕様が
ランブック記載どおりであることを確認した上で実行。

```bash
curl -X POST https://402index.io/api/v1/register \
  -H 'Content-Type: application/json' \
  -d '{
    "url": "https://jpbiz-x402-shop.onrender.com/download",
    "name": "JP Business Register — Japanese Customer Support Dialogue Dataset v1",
    "protocol": "x402",
    "http_method": "GET",
    "description": "10,000 fully synthetic Japanese customer-support dialogues with keigo register labels and ideal/NG response pairs. ZIP download (Parquet + JSONL). CC-BY-4.0.",
    "price_usd": 5.00,
    "payment_asset": "USDC",
    "payment_network": "Base",
    "category": "data",
    "provider": "JP Business Register",
    "contact_email": "yuito723@muse.ai"
  }'
```

結果（実レスポンスに基づく）:

- **HTTP 201** — `"Service registered and pending review. Verify your domain for instant approval."`
- service id: `990b2a17-86ee-441a-88e6-b4837260043d`
- status: `pending`（審査待ち。掲載は審査通過後）
- health_status: `healthy`、source: `self-registered`、probe_status: `probeable`
- 402index 側の検証プローブ結果（レスポンス同梱の `verification`）:
  - httpStatus: 402
  - accepts: scheme `exact` / network `eip155:8453` / amount `5000000` /
    asset `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` / payTo 一致 /
    maxTimeoutSeconds 300 / extra `{name: "USD Coin", version: "2"}`
  - assetKnown: `true`、version: `2`

備考:

- ドメイン所有確認（claim: `.well-known/402index-verify.txt`）をすると即時承認になるが、
  ドメインが `onrender.com` のサブドメイン（自ドメインではない）ため今回は実施していない
  （ランブック §7 の方針どおり、独自ドメインを付けた場合のみ）。
- Render Free のスリープにより、402index の定期ヘルスプローブが
  コールドスタートに当たる場合がある。登録自体と初回プローブは通過済み。

## 2. x402scan — 未登録（自側 OpenAPI の入力スキーマ不足が原因・要修正）

### 登録方法の確認結果

- 登録は無料。**実決済は不要**で、検証は「/openapi.json の読み取り＋実物の
  402 チャレンジのライブプローブ」のみ（出典: x402scan 公式
  https://x402scan.com/discovery/spec、登録ページ
  https://www.x402scan.com/resources/register）。
- Web フォームが使うバックエンドは tRPC API として直接呼び出し可能で、
  この経路では認証・SIWX 署名は不要だった（実測）。
  - `GET /api/trpc/public.resources.checkDiscovery?input={"json":{"origin":"<ORIGIN>"}}`
  - `POST /api/trpc/public.resources.registerFromOrigin` body `{"json":{"origin":"<ORIGIN>"}}`
  - （別経路として SIWX 署名付き REST 登録も存在するが、サーバー側の
    バリデーションは同一のため結果は変わらない見込み）

### 実行結果（実レスポンスに基づく）

1. `checkDiscovery`（origin = `https://jpbiz-x402-shop.onrender.com`）:
   - `found: true`、source: openapi、3 リソース検出
     （`GET /`、`GET /sample`、有料 `GET /download` = 5.00 USD [x402]）、
     contactEmail `yuito723@muse.ai` も認識された。
2. `registerFromOrigin` を実行 → **HTTP 200 だが `success: false`**:
   - error type: `noValidResources`
     ("No valid x402 or free (SIWX) resources were found for this origin.")
   - registered: 0 / failed: 1 / skipped: 2 / total: 3
   - `/download` の失敗理由（原文）:
     **"validation: Missing input schema — add a requestBody or parameter schema to your OpenAPI spec so agents know what to send"**
   - `/` と `/sample` の skipped は仕様どおり（無料ルートは登録対象外）。
3. `checkRegistered` で確認: `/download` は **unregistered**。

参考: `npx @agentcash/discovery discover <ORIGIN>` のプリフライトでも
`L3_INPUT_SCHEMA_MISSING`（Paid endpoint is missing an input schema）が
警告として出ていた。

### 必要な修正（ショップ側・リポジトリ `yuito723/jpbiz-x402-shop`）

`/openapi.json` の `GET /download` オペレーションに**入力スキーマ**を追加する。
エンドポイント自体は入力を取らないため、空オブジェクトの requestBody が候補:

```json
"requestBody": {
  "required": false,
  "content": {
    "application/json": {
      "schema": { "type": "object", "properties": {}, "additionalProperties": false }
    }
  }
}
```

（エラー文は "requestBody or parameter schema" のいずれかを求めている）

ついでに推奨（任意）: `info.x-guidance` の追加（discovery spec の必須
トップレベル項目に挙げられている。現状は警告止まり）。

### 修正後の再登録手順（どちらか一方でよい）

- API（認証なし・推奨）:
  ```bash
  curl -X POST 'https://www.x402scan.com/api/trpc/public.resources.registerFromOrigin' \
    -H 'Content-Type: application/json' \
    -d '{"json": {"origin": "https://jpbiz-x402-shop.onrender.com"}}'
  ```
  成功時は `success: true, registered: 1` が返る想定。
- ブラウザフォーム: https://www.x402scan.com/resources/register を開き、
  入力項目は1つだけ — **Origin URL: `https://jpbiz-x402-shop.onrender.com`**
  （末尾スラッシュなし）を入力して discovery を実行し、Register を押す。

## 3. まとめ

| 索引 | 状態 | 備考 |
|------|------|------|
| 402 Index | ✅ 登録完了（HTTP 201、status: pending＝審査待ち） | service id `990b2a17-86ee-441a-88e6-b4837260043d`、プローブ検証PASS |
| x402scan | ❌ 未登録 | 原因は自側 `/openapi.json` の `/download` に入力スキーマがないこと。修正＋再デプロイ後に上記手順で再登録すれば完了見込み。ブラウザ提出は不要（APIで完結） |
| PayAI Bazaar / CDP Bazaar | 対象外（今回未実施） | ファシリテータ経由の初回実決済 settle 時に自動索引される仕組み。初回テスト決済が別途必要 |

## 追記（2026-11-24 20:00 JST、親エージェント）
- OpenAPI 修正（コミット c1c1855、手動デプロイ dep-dc2mrse7bikc7395a3f0）反映後、registerFromOrigin を再実行し **成功**: success: true、registered: 1（GET /download）、skipped: 2（無料ルート、仕様どおり）、failed: 0、originId: 9e862ac1-c09f-48ad-8a50-bbea7297692e。
- 402 Index は登録済み・審査待ち（service id 990b2a17-86ee-441a-88e6-b4837260043d、health: healthy）。

---

## 商品2追加（2026-11-29 18:04〜18:06 JST）

商品2「JP Business Email Register v1」を同じショップに追加した。

- 変更: `/email/sample`（無料5行）と `/email/download`（$5.00、x402 v2、USDC on Base、
  PayAI）を追加。カタログ `GET /` と `/openapi.json` に両商品を掲載。商品1の
  `/sample` `/download` は不変。
- コミット: 2e3befa（コード）＋ 1e3380e / 6ca6f26 / 0ce4c01（暗号文チャンク
  data-email/ ×9、push_files の 413 回避のため分割）。デプロイは Render API で
  トリガー（dep-dc5ul74ipgvc73b77lc0、commit 0ce4c01、live 確認済み）。
- ローカル検証: 既存2スイート全PASS ＋ 新規 `scripts/local-test-email.mjs`
  30項目全PASS（モック決済で商品2 ZIP のバイト一致、商品1との混線なし、
  誤鍵 503、鍵なし 503 を確認）。`test/verification.log` 参照。
- 本番確認: `GET /` に2商品表示、`/sample`・`/email/sample` 200、
  `/download`・`/email/download` とも 402（amount 5000000 / eip155:8453 /
  USDC / payTo 一致、resource URL も各パス一致）を確認。

### x402scan — 商品1・商品2とも登録済み

- checkDiscovery: 5リソース検出（有料2件とも $5.00 で認識）。
- registerFromOrigin 再実行: **success: true、registered: 2**（`/download` と
  `/email/download`）、skipped: 3（無料ルート）、failed: 0、originId は従来と同じ
  `9e862ac1-c09f-48ad-8a50-bbea7297692e`。
- checkRegistered で確認: registered = [`/download`, `/email/download`]、
  unregistered = []。**2026-11-28 に商品1が unregistered を返した件は解消**
  （今回の再登録で両方とも登録状態になった）。

### 402 Index — 商品2を新規登録（審査待ち）

- `POST https://402index.io/api/v1/register`（url = `.../email/download`、
  商品1と同じパラメータ構成）→ **HTTP 201**
- service id: `13759f71-9280-44eb-b584-16173284b1d5`、status: `pending`、
  health_status: `healthy`、検証プローブ PASS（httpStatus 402、accepts 一致、
  assetKnown: true）。
- 商品1分は従来どおり登録済み・審査待ち（service id
  `990b2a17-86ee-441a-88e6-b4837260043d`）。

| 索引 | 商品1 /download | 商品2 /email/download |
|------|------|------|
| x402scan | ✅ registered（2026-11-29 再確認） | ✅ registered |
| 402 Index | ✅ 登録済み・審査待ち | ✅ 登録済み・審査待ち（新規） |

---

## 商品3追加（2026-11-30 08:12〜08:14 JST）

商品3「JP Business Proofreading Register v1」を同じショップに追加した。

- 変更: `/proofreading/sample`（無料5行）と `/proofreading/download`（$5.00、x402 v2、
  USDC on Base、PayAI）を追加。カタログ `GET /` と `/openapi.json` に3商品を掲載。
  商品1・2の `/sample` `/download` `/email/sample` `/email/download` は不変。
- コミット: c24bcaf（コード）＋ ae1a19e / 4515de7 / 74d03a6（暗号文チャンク
  data-proofreading/ ×7、push_files の 413 回避のため分割）。デプロイは Render API で
  トリガー（dep-dc6b2je1egvs73ehomeg、commit 74d03a6、live 確認済み）。
- ローカル検証: 既存3スイート全PASS（商品2スイートの「カタログ2商品」アサーションは
  3商品化に合わせて更新）＋ 新規 `scripts/local-test-proofreading.mjs`
  35項目全PASS（モック決済で商品3 ZIP のバイト一致、商品1・2との混線なし、
  誤鍵 503、鍵なし 503 を確認）。`test/verification.log` 参照。
- 本番確認: `GET /` に3商品表示、`/sample`・`/email/sample`・`/proofreading/sample`
  200、3つの download とも 402（amount 5000000 / eip155:8453 /
  USDC / payTo 一致、resource URL も各パス一致）を確認。

### x402scan — 3商品とも登録済み

- checkDiscovery: 7リソース検出（有料3件とも $5.00 で認識）。
- registerFromOrigin 再実行: **success: true、registered: 3**（`/download`、
  `/email/download`、`/proofreading/download`）、skipped: 4（無料ルート）、
  failed: 0、originId は従来と同じ `9e862ac1-c09f-48ad-8a50-bbea7297692e`。
- checkRegistered で確認: registered = 3パスとも、unregistered = []。

### 402 Index — 商品3を新規登録（審査待ち）

- `POST https://402index.io/api/v1/register`（url = `.../proofreading/download`、
  商品1・2と同じパラメータ構成）→ **HTTP 201**
- service id: `5d2c60cc-832f-438b-b3bf-01a8d18a3c98`、status: `pending`、
  health_status: `healthy`、検証プローブ PASS（httpStatus 402、accepts 一致）。

| 索引 | 商品1 /download | 商品2 /email/download | 商品3 /proofreading/download |
|------|------|------|------|
| x402scan | ✅ registered | ✅ registered | ✅ registered |
| 402 Index | ✅ 登録済み・審査待ち | ✅ 登録済み・審査待ち | ✅ 登録済み・審査待ち（新規） |

---

## 商品5追加（2026-12-02 04:49〜04:57 JST）

商品5「JP Business Rewrite Register v1」を同じショップに追加した（ショップとしては4商品目）。

- 変更: `/rewrite/sample`（無料5行）と `/rewrite/download`（$5.00、x402 v2、
  USDC on Base、PayAI）を追加。カタログ `GET /` と `/openapi.json` に4商品を掲載。
  商品1〜3のルートは不変。
- コミット: 266714c（コード）＋ 5bc3eb4 / 05ef980（暗号文チャンク
  data-rewrite/ ×5、push_files の 413 回避のため分割）。デプロイは Render API で
  トリガー（dep-dc7i9lh7lnhs73a9nlng、commit 05ef980、live 確認済み）。
- ローカル検証: 既存スイート全PASS ＋ 新規 `scripts/local-test-rewrite.mjs`
  37項目全PASS（モック決済で商品5 ZIP のバイト一致、商品1〜3との混線なし、
  誤鍵 503、鍵なし 503 を確認）。`test/verification.log` 参照。
- 本番確認: `GET /` に4商品表示、`/sample`・`/email/sample`・`/proofreading/sample`・
  `/rewrite/sample` 200（rewrite のサンプルは jprewrite-003636 / 001686 / 004420 /
  007225 / 000912 の5行）、4つの download とも 402（amount 5000000 / eip155:8453 /
  USDC / payTo 一致、resource URL も各パス一致）を確認。
- Drive コピー: Muse フォルダ配下に `jp-business-rewrite/成果物` を新規作成し
  成果物5点をアップロード、サイズ一致を確認
  （https://drive.google.com/drive/folders/1G_De6X1XW5OgVvBtiE4gM0MuVXbAWRON）。

### x402scan — 4商品とも登録済み

- checkDiscovery: 9リソース検出（有料4件とも $5.00 で認識）。
- registerFromOrigin 再実行: **success: true、registered: 4**（`/download`、
  `/email/download`、`/proofreading/download`、`/rewrite/download`）、
  skipped: 5（無料ルート）、failed: 0。
- checkRegistered で確認: registered = 4パスとも、unregistered = []。

### 402 Index — 商品5は未登録（402index.io 側の障害で保留）

- `POST https://402index.io/api/v1/register`（url = `.../rewrite/download`、
  商品1〜3と同じパラメータ構成）を3回試行したが、いずれも
  **HTTP 502「Application failed to respond」**。402index.io のトップページ自体も
  応答せず、同サイト側の障害と判断した（2026-12-02 05:00 JST 時点）。
- 先方復旧後に同じパラメータで再登録すること。

| 索引 | 商品1 /download | 商品2 /email/download | 商品3 /proofreading/download | 商品5 /rewrite/download |
|------|------|------|------|------|
| x402scan | ✅ registered | ✅ registered | ✅ registered | ✅ registered |
| 402 Index | ✅ 登録済み・審査待ち | ✅ 登録済み・審査待ち | ✅ 登録済み・審査待ち | ⏳ 未登録（先方障害・要再試行） |
