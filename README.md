# ふたりの家計簿 v0.1 — 導入・運用手順

## 0. この版の範囲

スマホ用のホーム、明細、登録、確認・設定、月別・年間集計、予算、初期費用の分離、費目分割、修正・除外、CSV、Google認証、Firestoreの2人限定ルール、GASでのOlive/三井住友カードの通知メール取込（仮明細）を実装しています。無料のSparkプランを維持してください。Cloud Functions、Cloud Storage、外部AI、銀行のログイン情報、画像アップロードは使用しません。アプリはオンライン専用（ホーム画面に追加可能）。レシートはiPhoneの標準テキスト認識→貼り付けで日付・合計候補を抽出し、費目別金額は確認入力します。アプリ内カメラ・商品単位の自動OCR/分類、銀行API連携、明細CSV取込、完全自動照合、家賃補助の実績管理、詳細な監査履歴・定期バックアップ・通知は未実装。利用通知は未確定として計上し、重複候補を提示するだけで自動削除しません。家賃補助は参考額で、支出から自動控除しません。

ローカルテスト: `node --test tests/core.test.mjs`（9項目）、`node --check public/app.mjs`。ブラウザのデモ操作を確認済み。実Firebaseへのデプロイ、Firestoreルールのエミュレータ検証、Google実アカウント認証、実メールの解析・GAS認可・トリガー動作は未検証です。実データ投入前に必ず下記の確認を行ってください。

## 1. Firebaseを作成する（管理者が1回）

1. 家計簿専用のGoogleアカウントを作る（個人Gmailと分離、パスキーまたは2段階認証、復旧手段を設定）。管理者が管理し、相手とはパスワードを共有しない。2人の日常ログインにはそれぞれの既存Googleアカウントを使う。
2. 専用アカウントで https://console.firebase.google.com/ を開き、「プロジェクトを作成」。名前は FutariKakeibo 等。Google Analytics は不要なのでオフ。プロジェクトID（名前とは別）を控える。料金プランをSparkのままにする。クレジットカード登録・Blazeへのアップグレードは不要。
3. Build → Authentication → 始める → Sign-in method → Google → 有効化 → プロジェクトのサポートメールを選び保存。認証ドメインに `PROJECT_ID.web.app` があることを確認。なければ追加。
4. Build → Firestore Database → データベースを作成 → Standard / Native（表示に応じる）→ 本番環境モード → リージョンは東京（asia-northeast1）が選べれば選択。データベースIDは `(default)`。テストモードを使わない。リージョンは後から容易に変更できない。
5. Project settings → General → アプリを追加 → Web（`</>`）→ 名前を登録（Hostingは後述）。Hostingの自動設定 `/__/firebase/init.json` を使うため、このファイルにはAPIキーなどを貼る必要はない。

## 2. アプリを公開する（管理者が1回）

**今回の優先方式は GitHub Actions / WIF です。下記旧手順で直接公開せず、先に `DEPLOYMENT.md` の確認を行ってください。**

PCが使えるならPC推奨。ブラウザの Cloud Shell（https://shell.cloud.google.com/）ならPCへのCLIインストールは不要。iPhoneでは画面が狭く入力が難しい可能性があります。専用Googleアカウントで開きます。ZIPをダウンロードし、Cloud Shellのメニュー（︙）→ Upload file で `futari-kakeibo.zip` をホームディレクトリへアップロード。ファイル名が違う場合は実ファイル名に合わせてください。

```sh
cd ~
unzip futari-kakeibo.zip
cd futari-kakeibo
firebase projects:list
# 下の YOUR_PROJECT_ID を実際のプロジェクトIDに置き換える
firebase deploy --only firestore:rules,hosting --project YOUR_PROJECT_ID
```

Cloud Shellの認証で一覧が出ない場合は `firebase login --no-localhost` を実行して案内に従います。既存プロジェクトにはデプロイしないでください（ルールやHostingを上書きするため）。公開URLはCLI出力の `https://YOUR_PROJECT_ID.web.app`。公開されるのは `public/` の画面コードだけで、家計データやGASコードは公開されません。デモは `?demo=1`。本番はクエリなし。Googleのログインリダイレクトが失敗する場合は、Authenticationの認証ドメイン、Cloud ConsoleのOAuth Web clientの許可済みリダイレクトURIに `https://YOUR_PROJECT_ID.web.app/__/auth/handler` があるか確認。公式: https://firebase.google.com/docs/auth/web/redirect-best-practices?hl=ja 。

## 3. 2人だけを利用登録する

1. 2人がそれぞれ自分のGoogleアカウントで公開URLを開き、Googleでログイン。初回は「未承認」と表示されるのが正常です（ここでは家計データは読み書きできません）。
2. Firebase管理コンソールの Authentication → Users で2人のメールアドレスを確認し、各UIDをコピー。本人であることを確認。第三者のUIDは登録しない。
3. Firestore Database → Data → Start collection → Collection ID `members` → Document IDに1人目のUIDを貼る → フィールド `enabled`（boolean）= true を追加 → 保存。2人目も `members` 内の別文書で同様に登録。利用停止時は enabled=false に設定するか文書を削除します。
4. 2人がブラウザを再読み込み。ホーム画面が表示されることを確認。Safariの共有 → ホーム画面に追加。端末のセッション保存を使用するため、ログインが必要になる場合があります。共有端末ではログアウト。
5. 3人目（必要ならテストアカウント）でログインしても未承認のままになることを確認。Firestoreのルールが公開読み書きになっていないことを確認。許可済み2人は共通費の全明細を閲覧・修正できるが、members、同期設定の変更は不可。除外は行えるが、明細の物理削除は不可。管理者はFirebaseコンソール経由で全情報にアクセスできるためアカウント管理が重要。

## 4. Gmail自動取込（管理者が1回）

**必ず最初に実メールを確認**。通知の送信元・件名・カード識別文字はカードの契約や通知方法によって異なります。共通カードと個人カードを区別できないなら自動転送しないこと。OTP、パスワードリセット、請求額確定、本人確認、カード番号を含むメールを転送対象にしないこと。カードの名義や利用規約に従い本人のカードのみ利用すること。

1. Vpass または SMBC アプリのご利用通知をメールに設定。公式 https://www.smbc-card.com/mem/service/sec/selfcontrol/usage_notice.jsp 。メールを確認し、専用Gmailに直接届くように設定できる場合はそうする（会員情報・全通知の転送はしない）。難しい場合は個人Gmailの設定→転送とPOP/IMAPで専用Gmailへの転送先を追加・確認し、全転送は無効にしたまま、フィルタで送信元・件名・共通カード固有の本文条件が揃った通知だけ転送。Gmail公式 https://support.google.com/mail/answer/10957?hl=ja 。
2. 家計簿専用Gmailで到着した通知だけに `household-card` ラベルを付けるフィルタを作る。まず受信した実際の通知を目視する。別のカード通知・不審メールは除外。
3. 専用Gmailで https://script.google.com/ → 新しいプロジェクト（FutariKakeiboImporter）→ ZIPの `gas/Code.gs` の内容を貼り付ける。プロジェクト設定 → 「appsscript.json マニフェスト ファイルをエディタで表示する」をON → マニフェストを `gas/appsscript.json` の内容に置き換える。Gmail advanced service が「サービス」に表示されることを確認。標準Cloudプロジェクトを使用する場合、Cloud ConsoleでGmail APIとCloud Firestore APIを有効化する。デフォルトCloudプロジェクトでFirestore APIの呼び出しが拒否される場合は、Apps Scriptプロジェクト設定からFirebaseと同じ標準Cloudプロジェクトに関連付け、必要なAPI・OAuth同意画面を設定する（外部アプリのテストモード等の認可期限に注意し、継続動作は実機で確認）。
4. Apps Scriptの「プロジェクトの設定」→「スクリプト プロパティ」を追加。下記の値を**実通知に合わせて**設定。サンプル値をそのまま使わない。

| プロパティ | 設定値 |
|---|---|
| PROJECT_ID | Firebaseの実プロジェクトID |
| MAIL_QUERY | `label:household-card` |
| ALLOWED_SENDERS | 実際の正規送信元アドレス（カンマ区切り、完全一致） |
| SUBJECT_TEXT | 実際の利用通知件名に固有の文字列（部分一致） |
| CARD_TEXT | 本文の「ご利用カード」行にある共通カード固有の文字列（部分一致）。区別不能なら停止 |
| START_DATE | 取込開始日 `YYYY-MM-DD`（例ではなく実際の開始日） |

5. エディタの関数選択で `previewImport` を実行し、OAuth権限（Gmail読み取り専用・Firestore・外部HTTP・トリガー管理）を確認して認可。専用受信箱からの読取のみ。知らないスクリプト・広すぎる権限を許可しない。実行ログは件数のみ表示。正常な通知が1件以上「登録候補」となっているか確認。0件の場合はフィルタ、文字列、テキスト形式を確認。HTMLのみ・形式違い・複数金額などは取り込み対象外になります。実メール本文を他人に送る必要はありません。調整が必要なら個人情報を除去した見本で解析器を修正します。
6. `syncMail` を実行 → 公開アプリで仮明細が入ることを確認 → 同じ関数を再度実行し増えないことを確認。メールのMessage-ID（なければGmail ID）のハッシュをFirestore文書IDに使うので同じIDは重複しません。修正通知など別IDの同一取引は手動で確認・除外します。確認後に `installTrigger` を実行。30分間隔のトリガーを1つ作成します（実行時刻は厳密ではありません）。停止は `stopTrigger`。同期状況は確認タブ。処理が500件を超える場合は開始日を絞る。長期間停止した場合や設定を変更する場合は `LAST_SUCCESS_MS` を消して再実行（既存のIDは重複登録されない）。
7. Firestore RESTは管理GoogleアカウントのOAuth/IAM権限を使うため、クライアントのFirestore Security Rulesをバイパスします。管理用GoogleアカウントとApps Scriptの編集権限は共有しない。APIキー/サービスアカウント鍵をコードに書かない。より厳密にする場合は別管理者から専用受信箱の実行者に Cloud Datastore User だけを付与する（それでもFirestore内の全データを操作できる権限なので専用プロジェクトに限定する）。

## 5. 最初の運用確認（テストデータで実施）

- 2人が別々の端末から同時に手動入力。両方の画面に表示される。
- 4,200円の明細を食費3,000円＋日用品1,200円に変更。支出合計は4,200円のまま。合計が合わない場合は保存できない。
- 同じ明細を2端末で開いて片方が更新し、古い編集内容が競合で拒否されることを確認。
- 通知メール取込を2回実行して、同じメッセージの支出が増えないことを確認。
- 同額の別取引や手入力の重複候補は自動削除されないことを確認。カード引落し、口座入金・振替は支出として入力しない。
- 返金を負数で入力し、内訳も負数で合計を一致させる。誤登録は除外（集計対象外）。
- 未承認Googleアカウントで読み書きできないことを確認。FirestoreのSecurity RulesをRules Playground/Emulatorで別途検証してから本番データを入れる。テスト取引は管理者がコンソールで削除するか、除外にする。
- 月別・年間表示、CSV出力、予算、端末ホーム画面からの起動を確認。

## 6. 毎日の運用

通常はメール取込を待つだけ。スーパーなど混合費目は明細タブから該当する支出を開き内訳を入力。iPhoneの写真アプリでレシートを撮影してテキスト認識→コピー→家計簿の「レシートの文字認識」欄へ貼り付け、日付・合計候補を確認。OCRをアプリ内で自動実行する機能ではない。レシート画像・OCRテキストはFirestoreに保存しない。メール通知にない家賃、公共料金、カード以外の支出は銀行や確定明細を見て手入力。カード通知は承認照会で確定請求ではなく、訂正・欠落があり得る。月末に確定明細と照合して金額・日付を修正し確認済へ。重複は片方を除外。銀行へのカード代金引落しや生活費の入金は支出として登録しない。全期間CSVを毎月出力して非公開の場所に保存。自動取込の対象外や失敗が増えていないか確認。

## 7. 無料・セキュリティ・保守

- Spark無料枠内で利用。Firestore 1 GiB、日次読み取り5万件、書き込み2万件、削除2万件などの無料枠（公式で最新条件確認: https://firebase.google.com/docs/firestore/pricing ）。本構成は2人の小規模利用向け。全履歴購読を行うため長年の運用でデータが増えた場合は年単位の取得へ変更する。無料枠超過時は停止等が起こり得る。Blazeへ変更しない。GASにも無料枠・認可期限・トリガー制限あり。
- 2人のGoogleアカウントと管理専用アカウントにパスキー/2段階認証。FireStoreはデフォルト拒否、Googleサインイン+メール確認+UID allowlist。管理コンソールのIAMとFirestore Rulesは別。
- GitHubは必須ではない。利用する場合はソースのみPrivateリポジトリで管理。実明細・メール・認証トークン・CSV・鍵を登録しない。専用アカウントのGmail転送フィルタを厳格に管理。
- クライアントのFirestoreキャッシュはメモリのみ、ログインはセッション。アプリのデータはオンラインで取得し、オフライン閲覧は提供しない。サービスワーカーは導入せず、家計データをキャッシュしない。端末のスクリーンショットやCSVは各自で管理する。
- OAuthや外部ライブラリは完全な安全を保証しない。Firebase SDKはGoogle配信のバージョン固定。依存更新は公式のセキュリティ情報を確認後、デモ・テストで検証してから行う。
- 相手のアクセスを止める場合は `members/{UID}` の `enabled` を false にするか文書を削除。必要に応じてAuthenticationで当該ユーザーを無効化・セッション失効。すでに閲覧・保存したデータは取り消せない。
- 公式: https://firebase.google.com/docs/projects/billing/firebase-pricing-plans?hl=ja / https://firebase.google.com/docs/hosting/quickstart?hl=ja / https://firebase.google.com/docs/firestore/use-rest-api?hl=ja / https://developers.google.com/apps-script/guides/services/advanced

## 個人家計（段階改修）
共通家計・個人家計・相手の共有明細を切替可能。新規個人明細は本人のみが既定、明示した明細だけ相手が読み取り可能。相手の共有明細は共通家計・自分の個人家計に集計せず、編集も不可。個人予算は本人専用。個人の店舗分類を共有ルールに保存しない。既存共通明細とGASの取込先は変更しない。Firestoreの管理者（IAM）はRulesを迂回できるため管理者からの秘匿を保証しない。共有解除後、以前保存されたコピーは回収できない。個人メール連携・振替/収入・個人データの完全なバックアップ復元は後続工程。

## 取引区分
支出・返金のみ費目別支出・通常予算に含める。収入、振替、共用費拠出、カード精算は別集計（いずれも正の金額、返金は負の金額）。支払い方法を任意指定。旧明細とGAS取込の区分未設定は従来の符号から推定し、チャージ等は確認時に振替へ手動変更する。電子マネーの実際の支払いを別途記録する運用が必要。資金移動は金額の総量であり、口座残高・移動方向・精算・元取引の自動突合はまだ扱わない。個人・共通の入出金通知自動分類は未実装。古い画面が取引区分を消さないよう既存の新フィールド省略更新をルールで拒否する。公開後は開き直すこと。
