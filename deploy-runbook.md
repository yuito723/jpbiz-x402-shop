# Deploy Runbook — JP Business Register v1 x402 Shop (Render)

対象: Render Web Service（Node、Free プラン）に販売窓口を公開する。
コードは GitHub 公開リポジトリ `yuito723/jpbiz-x402-shop` にある。
このリポジトリにデータセット ZIP 本体は含まれない。ZIP は Render の
Secret File として別途アップロードする（手順 3）。

前提（完了済み）:

- Render アカウント作成済み（yuito723@muse.ai、Free）
- ローカル検証 PASS（`npm run test:local`、test/verification.log）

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
   - `DATASET_ZIP_PATH` = `/etc/secrets/dataset.zip`
6. **Create Web Service**（この時点では ZIP 未投入なので /download の
   支払い付きリクエストは 503 になるのが正常。先に手順 2・3 を済ませて
   から動作確認する）

   ※ Blueprint（render.yaml）で作る場合は New → **Blueprint** →
   同リポジトリを指定すると上記設定が自動で入る。その場合も Secret File
   だけは手順 2 で別途追加する。

## 手順 2: データセット ZIP を Secret File としてアップロードする

ファイル: `jp_business_register_v1_full_10000.zip`（3,212,089 bytes）
（手元の原本: jp-business-register/full_output/ 配下）

1. 作成した Web Service の画面 → **Environment** → **Secret Files**
2. **Add Secret File**
   - Filename: `dataset.zip`
   - Contents: ZIP ファイルをアップロード
3. 保存すると再デプロイが走る。Secret File は `/etc/secrets/dataset.zip`
   にマウントされ、`DATASET_ZIP_PATH` がそれを指す。

注意:

- Secret File は Git に一切残らない。リポジトリに ZIP を push しないこと。
- ファイル名を変えるとマウントパスが変わる。変えた場合は
  `DATASET_ZIP_PATH` も合わせて変更する。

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

## 障害時の切り分け

- `/healthz` が返らない → Render のデプロイログ／サービスログを確認。
- `/download` 未払いで 402 にならない → 環境変数と最新デプロイを確認。
- 支払い付きで 503 `dataset_not_configured` → `DATASET_ZIP_PATH` 未設定。
- 支払い付きで 503 `dataset_unavailable` → Secret File 未アップロード、
  または Filename が `dataset.zip` でない。
- 支払い付きで 402 `invalid payment: ...` → ファシリテータ（PayAI）の
  verify 結果。署名・金額・宛先の不一致が主な原因。
- 502 `facilitator_unreachable` → PayAI 側の一時障害。時間を置いて再試行。
