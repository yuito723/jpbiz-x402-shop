# Deploy Runbook — JP Business Register v1 x402 Shop (Render)

対象: Render Web Service（Node、Free プラン）に販売窓口を公開する。
コードは GitHub 公開リポジトリ `yuito723/jpbiz-x402-shop` にある。

データセット ZIP の配布方式（2026-11-24 変更）:

- 当初案の Render Secret File は、プレーンテキストのみ・合計 1MB 上限の
  ため 3.2MB の ZIP を置けず不採用。
- 現行方式: **ZIP を AES-256-GCM で暗号化し、暗号文（base64 分割）を
  公開リポジトリの `data/` に同梱**。サーバーは起動時に環境変数
  `DATASET_KEY` で復号してメモリに保持する。暗号文は公開されても安全。
- 実運用で使われるデータソースは **暗号化版（`data/` のチャンク +
  `DATASET_KEY`）**。優先順位は `DATASET_ZIP_PATH`（平文ファイルが
  実在すれば最優先）→ `DATASET_ENC_PATH` → `data/` チャンクだが、
  Render 上には平文ファイルも `dataset.zip.enc` も存在しないため、
  チャンク方式が使われる。`DATASET_ZIP_PATH=/etc/secrets/dataset.zip`
  が環境変数に残っていても、ファイルが無ければ自動で暗号化版に
  フォールスルーする。
- **鍵（`DATASET_KEY`）は Git に絶対に入れない。** ローカルでは
  `x402-shop-render/.dataset-key.local`（gitignore 済み）に保管し、
  Render へはダッシュボードで設定する（手順 2）。

前提（完了済み）:

- Render アカウント作成済み（yuito723@muse.ai、Free）
- ローカル検証 PASS（`npm run test:local` ＋ `node scripts/local-test-enc.mjs`、test/verification.log）

---

## 手順 1: Web Service を作成する（Render ダッシュボード）

1. Render Dashboard → **New** → **Web Service**
2. **Build and deploy from a Git repository** を選び、**Next**
3. **Public Git Repository** 欄に次の URL を貼って **Connect**

   ```
   https://github.com/yuito723/jpbiz-x402-shop
   ```

   （GitHub アカウント連携は不要。公開リポジトリなので URL 指定でよい）
4. 設定値（render.yaml を使わない場合は手入力）:
   - Name: `jpbiz-x402-shop`
   - Runtime: Node
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance Type: **Free**
   - Health Check Path: `/healthz`
5. Environment Variables:
   - `PAY_TO` = `0x09Ca92BDba3da86B0253840285dbA66dce1A78D7`
   - `FACILITATOR_URL` = `https://facilitator.payai.network`
   - `DATASET_ENC_PATH` = `./dataset.zip.enc`
   - `DATASET_ENC_B64_DIR` = `./data`
   - `DATASET_KEY` = 手順 2 で設定する（この時点では未設定でよい）
   - `DATASET_ZIP_PATH` = `/etc/secrets/dataset.zip`（残してよい。
     ファイルが実在しないため実運用では使われない）
6. **Create Web Service**（この時点では `DATASET_KEY` 未設定なので
   /download の支払い付きリクエストは 503 `dataset_not_configured`
   になるのが正常。手順 2 を済ませてから動作確認する）

   ※ Blueprint（render.yaml）で作る場合は New → **Blueprint** →
   同リポジトリを指定すると上記設定が自動で入る（`DATASET_KEY` は
   `sync: false` のため、値だけ手順 2 で別途設定する）。

## 手順 2: 復号鍵 DATASET_KEY を Render に設定する

鍵の原本: ローカル `~/workspace/crypto-side/x402-shop-render/.dataset-key.local`
（base64、32バイト。gitignore 済みで Git には入っていない）

1. 対象 Web Service の画面 → **Environment** → **Environment Variables**
2. `DATASET_KEY` を追加（または編集）し、値に `.dataset-key.local` の
   中身（1行の base64 文字列）を貼る
3. 保存すると再デプロイが走る。再デプロイ後、サーバーは `data/` の
   暗号文チャンクを復号して保持し、支払い付き /download が有効になる

注意:

- 鍵をチャット・メール・Git などに貼らないこと。Render ダッシュボード
  の環境変数欄に直接入力する。
- 鍵を変える場合は `scripts/encrypt-dataset.mjs` で暗号文を作り直して
  push し直す必要がある（鍵と暗号文はペア）。
- 暗号文の作り直し手順: `.dataset-key.local` に新しい鍵を置き、
  `node scripts/encrypt-dataset.mjs` を実行すると `dataset.zip.enc` と
  `data/` チャンクが再生成される。

## 手順 3: デプロイ後の確認

サービス URL を `<BASE>` とする（例: `https://jpbiz-x402-shop.onrender.com`）。
Free プランはスリープしていることがあるため、最初のリクエストは
コールドスタート分（後述）待つこと。

```sh
# ヘルスチェック
curl -s <BASE>/healthz
# -> {"status":"ok"}

# カタログ（無料）
curl -s <BASE>/ | head -c 400

# サンプル（無料、5行）
curl -s <BASE>/sample | head -c 400

# 未払いダウンロード -> 402 + PAYMENT-REQUIRED ヘッダー
curl -si <BASE>/download | head -20
# -> HTTP/2 402, PAYMENT-REQUIRED: <base64 JSON>
#    ヘッダーを base64 デコードすると accepts[0] が
#    scheme=exact / network=eip155:8453 / amount="5000000" /
#    asset=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913 /
#    payTo=0x09Ca92BDba3da86B0253840285dbA66dce1A78D7 のはず
```

支払い付きの実決済テスト（$5 が自分の payTo に戻る自己購入）は、
使い捨てウォレット＋Base 上 USDC を用意してから別途行う
（x402scan 登録と初回 settle の種まきを兼ねる。手順は x402-shop 版
deploy-runbook.md の該当節を参照）。

## 注意: 無料枠のスリープとコールドスタート

- Render Free の Web Service は **15分間アクセスがないとスピンダウン
  （休止）** する。次のリクエストで再起動するが、**コールドスタートに
  50秒前後**かかることがある。
- x402 の買い手エージェントがタイムアウトする可能性はある。ただし
  402 応答自体は再起動後すぐ返るため、リトライで購入は成立する。
- スピンダウン中も料金はかからない。常時起動が必要になったら
  Starter プラン（有料）への変更を検討する（現時点では Free で運用）。
- Free プランの月間稼働時間上限（750時間/ワークスペース）にも注意。
  1サービス常時起動相当でほぼ上限になるため、複数サービスを
  常時起動させないこと。

## 商品2（JP Business Email Register v1）の追加（2026-11-29）

- ルート: `GET /email/sample`（無料5行）と `GET /email/download`（$5.00、x402）。
  商品1の `/sample` `/download` は不変。カタログ `GET /` と `/openapi.json` に両商品を掲載。
- 暗号化は商品1と同一方式・**同一の `DATASET_KEY`**。暗号文チャンクは
  リポジトリの `data-email/email.enc.b64.NNN`（生成: `scripts/encrypt-email-dataset.mjs`）。
- 環境変数は `EMAIL_DATASET_ZIP_PATH` / `EMAIL_DATASET_ENC_PATH`（既定
  `./email.zip.enc`）/ `EMAIL_DATASET_ENC_B64_DIR`（既定 `./data-email`）。
  既定値で本番構成になるため、Render 側の追加設定は不要（render.yaml にも記載済み）。
- ローカル検証: `node scripts/local-test-email.mjs`（モック決済で ZIP バイト一致まで確認）。

## 商品3（JP Business Proofreading Register v1）の追加（2026-11-30）

- ルート: `GET /proofreading/sample`（無料5行）と `GET /proofreading/download`（$5.00、x402）。
  商品1・2のルートは不変。カタログ `GET /` と `/openapi.json` に3商品を掲載。
- 暗号化は商品1・2と同一方式・**同一の `DATASET_KEY`**。暗号文チャンクは
  リポジトリの `data-proofreading/proofreading.enc.b64.NNN`（生成: `scripts/encrypt-proofreading-dataset.mjs`）。
- 環境変数は `PROOFREADING_DATASET_ZIP_PATH` / `PROOFREADING_DATASET_ENC_PATH`（既定
  `./proofreading.zip.enc`）/ `PROOFREADING_DATASET_ENC_B64_DIR`（既定 `./data-proofreading`）。
  既定値で本番構成になるため、Render 側の追加設定は不要（render.yaml にも記載済み）。
- ローカル検証: `node scripts/local-test-proofreading.mjs`（モック決済で ZIP バイト一致まで確認）。

## 商品4（JP Business Rewrite Register v1）の追加（2026-12-01）

- ルート: `GET /rewrite/sample`（無料5行）と `GET /rewrite/download`（$5.00、x402）。
  商品1〜3のルートは不変。カタログ `GET /` と `/openapi.json` に4商品を掲載。
- 暗号化は商品1〜3と同一方式・**同一の `DATASET_KEY`**。暗号文チャンクは
  リポジトリの `data-rewrite/rewrite.enc.b64.NNN`（生成: `scripts/encrypt-rewrite-dataset.mjs`）。
- 環境変数は `REWRITE_DATASET_ZIP_PATH` / `REWRITE_DATASET_ENC_PATH`（既定
  `./rewrite.zip.enc`）/ `REWRITE_DATASET_ENC_B64_DIR`（既定 `./data-rewrite`）。
  既定値で本番構成になるため、Render 側の追加設定は不要（render.yaml にも記載済み）。
- ローカル検証: `node scripts/local-test-rewrite.mjs`（モック決済で ZIP バイト一致まで確認）。

## 商品5（JP Meeting Summary Register v1）の追加（2026-12-19）

- ルート: `GET /meeting/sample`（無料5行）と `GET /meeting/download`（$5.00、x402）。
  商品1〜4のルートは不変。カタログ `GET /` と `/openapi.json` に5商品を掲載。
  製造トラックの「商品4」（5,000行、2026-12-19に CU 回復で完成・検証 ALL GATES PASS）。
- 暗号化は商品1〜4と同一方式・**同一の `DATASET_KEY`**。暗号文チャンクは
  リポジトリの `data-meeting/meeting.enc.b64.NNN`（生成: `scripts/encrypt-meeting-dataset.mjs`）。
- 環境変数は `MEETING_DATASET_ZIP_PATH` / `MEETING_DATASET_ENC_PATH`（既定
  `./meeting.zip.enc`）/ `MEETING_DATASET_ENC_B64_DIR`（既定 `./data-meeting`）。
  既定値で本番構成になるため、Render 側の追加設定は不要（render.yaml にも記載済み）。
- ローカル検証: `node scripts/local-test-meeting.mjs`（モック決済で ZIP バイト一致まで確認、2026-12-19 全項目PASS）。
- 注意: 追加時点（2026-12-19）は Render 無料枠枯渇で両ショップ停止中。コードは push 済みで、
  2027-01-01 の自動再開時にデプロイして本番確認し、x402scan（registered: 5）と 402 Index へ登録する
  （再開確認ジョブ render-reopen-check-2027-01-01 に手順を組み込み済み）。

## 障害時の切り分け

- `/healthz` が返らない → Render のデプロイログ／サービスログを確認。
- `/download` 未払いで 402 にならない → 環境変数と最新デプロイを確認。
- 支払い付きで 503 `dataset_not_configured` → データソース未設定
  （`DATASET_KEY` が Render の環境変数に入っていない）。
- 支払い付きで 503 `dataset_unavailable` → データの読み込み／復号失敗。
  `DATASET_KEY` の値が暗号文とペアでない（鍵違い・貼り間違い）可能性が
  最も高い。`.dataset-key.local` の値と完全一致しているか確認する。
- 支払い付きで 402 `invalid payment: ...` → ファシリテータ（PayAI）の
  verify 結果。署名・金額・宛先の不一致が主な原因。
- 502 `facilitator_unreachable` → PayAI 側の一時障害。時間を置いて再試行。
