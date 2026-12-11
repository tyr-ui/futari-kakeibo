# 公開準備 v0.1.1（未デプロイ）
対象は `tyr-ui/futari-kakeibo` / Firebase `futarikakeibo-f281b` のみ。他アプリの変更は不要。

1. Privateリポジトリを作成し、ソースのみ登録する。実明細・CSV・Gmail本文・鍵は登録しない。CIの成功を確認し、依存関係のlockfileを生成してレビューする。
2. Firebase管理画面で既存プロジェクトの所有権、Spark、Webアプリ、Google認証、既定Standard Firestore、既存データ・Rules・Hostingの有無を確認する。既存データやRulesがある場合は公開を停止して確認する。OAuthの承認済みURIは `https://futarikakeibo-f281b.web.app/__/auth/handler`、Firebase承認済みドメインは `futarikakeibo-f281b.web.app`。新規作成・削除・課金有効化は無断で行わない。
3. GitHubの実リポジトリ数値IDを確認してから、管理者のCloud Shellで `bash scripts/setup-github-wif.sh <verified repository ID>` を実行する。専用サービスアカウントと限定OIDC信頼を設定する。秘密鍵を発行しない。課金有効/不明時は中止する。Rules管理権限は間接的にデータアクセスを変更し得るため、マージ権限を厳格に管理する。
4. 出力されたFirebase project numberをGitHub Actionsの `FIREBASE_PROJECT_NUMBER` repository variableまたは手動起動入力へ設定。最初は deploy を未選択にし、テストと認証・設定確認を実施。既存本番Rules/Hostingとの差分を確認し、公開を明示的に了承した後のみ deploy を選択する。
5. 公開後にGoogleログイン、2人のmembers登録（enabled=true）、第三者拒否、2端末間同期、ホーム画面起動をテストデータで確認する。
6. Gmail取込は別工程。家計専用受信箱に対象カードの通知だけを届け、実メールの送信元・件名・カード識別条件を確認し、プレビュー→仮明細→重複防止→トリガーの順で検証。銀行認証情報や個人メールを渡さない。実メール・GAS認可は未検証。手入力版の公開を妨げない。

既存単体テストと構文検査はローカル実施。追加したFirestoreエミュレーター試験、実環境のWIFと公開、iPhone実機は未検証。CI依存のlockfileは未生成。初回成功後に手動起動から安全な継続公開へ移行する。既存2アプリの設定は変更しない。

## 画像OCR資材の準備
手動CLIでHosting公開する前に、リポジトリ直下で `npm run prepare:ocr` を成功させること。Node/npm・tar・npmレジストリへの通信が必要。生成先 `public/ocr/` はGit管理しない。GitHub Actionsの手動公開は同じ準備を認証前に実行する。資材がない場合は画像OCRを利用できないが、従来のテキスト貼付は利用可能。実機で日本語認識・通信先・容量を確認する。本番公開はまだ実施しない。

## レビュー用デモの公開確認（2026-12-11）
- 残高デモは `https://futarikakeibo-f281b.web.app/?demo=1&balance=1`。架空データのみを使い、実明細・認証・本番への保存は行わない。
- `npm run prepare:ocr` はOCR資材の準備後、実際の `public/app.mjs` にチェックアウトの短縮SHAを埋め込む。ソース変更や未追跡の公開ファイルがあるときは識別子なしとする。生成したスタンプはコミットしない。公開前には作業ツリーを確認する。
- 既存のHosting限定公開ゲートでは、レビュー済みPRの最新headのCI成功と公開済み基準からの累積差分を確認し、非CSS変更の承認refを公開対象と同一のソースtreeに合わせてからmainへ統合する。公開前のmain CI・承認ref再確認は維持する。公開成功が確認できるまでは `hosting-approved-base` を進めない。
- 公開後はデモで表示中のビルド元を実際の公開SHAと照合する。個人/共通の残高、残り固定費候補と推定残高が分離されることを確認する。残り固定費候補は未払い確定額ではなく、カード引落予定・月末残高予測は未対応。実機確認をCI成功と区別する。

## 支払予定の本番保存に向けた契約（2026-12-11）
- 現在の残高デモの予定追加・取消は架空データのみ。実際の請求書・口座・支払済み照合を保存していない。
- `public/payment-schedule-contract.mjs` は保存候補の厳格な形式、個人/共用・口座の分離、重複、revision、支払済み明細の照合を検証する純粋処理。現段階で本番画面・Firestoreに接続しない。
- カード利用明細ではなく、明示的に確認した同一口座の銀行カード精算（確定・同額・同日・最新fingerprint）にのみ紐付ける。日付ずれ・分割引落・不一致は要確認。支払予定そのものは残高を変更しない。基準残高の更新や明細編集後は要再確認とし、自動的に未払へ戻さない。
- 本番導入前に既存の単一口座基準と安定した口座識別子の関係、サーバ取得の完全性、重複確認の証拠、Firestoreトランザクション・Rulesの本人/共用アクセス制約を確定する。旧端末の競合を検証し、権限変更・Rules公開は別途承認。追加の本番DB読み書きなし。CI未確認。

### 支払予定のエミュレーター検証（段階1）
- `experiments/payment-schedule.rules.fragment` と `experiments/payment-schedule-transaction.mjs` は試験専用。通常Rules・公開UIに接続しない。
- 現行単一口座の架空識別子、基準残高revision、登録revision、家計・利用者の切替を確認し、同一IDの競合と取消をFirestoreトランザクションで検証。支払済みへの更新・削除・金額変更は拒否する。
- 同じ請求が異なるIDで登録される場合の一意性、実口座の安定ID、明細照合と逆方向ロック、日付ずれ、訂正履歴、サーバ側の全日付検証は未解決。試験断片を本番Rulesとして公開しない。CI未確認。
