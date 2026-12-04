# 個人家計のメール連携（設計・オフライン試験段階）

## 目的
iCloud+「メールを非公開」の仮アドレスをカード通知先に使用し、転送されたGmailから本人の個人家計へ取り込めるか検証する。仮アドレス自体は受信箱ではない。Gmail認可は別途必要。既存共通家計GASは変更しない。

公式: https://support.apple.com/ja-jp/guide/icloud/mme38e1602db/icloud
Gmail検索: https://support.google.com/mail/answer/7190?hl=ja
Gmail API: https://developers.google.com/workspace/gmail/api/guides/list-messages
OAuth: https://developers.google.com/workspace/gmail/api/auth/scopes

## 分離と確認
- 転送後の実通知を本人がGmailで確認。まず `to:仮アドレス` と `deliveredto:仮アドレス` を別々に試す。実アドレス・メール本文をGitHubや共有先へ登録しない。宛先保持・送信元書換えは未検証。
- 受信箱で専用ラベル、元宛先、送信元、件名、カード固有の識別を照合。共通カードを必ず除外し、カード識別不明・複数宛先・書換え・曖昧な場合は取込しない。件名やFrom/Toだけで真正性は保証できない。転送ヘッダーは無条件に信用しない。OTP等は対象外。
- Gmail OAuthの読み取り専用スコープでも受信箱全体を読む権限であり、検索やラベルは権限境界ではない。可能なら本人管理の専用受信箱へ対象通知だけ転送。個人メールは共通専用受信箱へ転送しない。
- 現行GASは管理権限のFirestore RESTで transactions に書く。当初は同じIAM権限を付与しない方針だったが、2026-12-04に利用者が管理権限方式を許容。下記の分離した個人用スクリプトに方針変更。現在の個人Rulesは source=manual のみ許可し、mailをそのまま書くと本人編集もできない。UIDを設定値にするだけでは本人性を保証しない。
- 次段階は本人認可でのプレビュー/手動確認、本人限定の書込経路・不変のownerUid・private既定・重複ID・撤回・異常終了の設計。自動取込方式は本人性と権限を実証してから採用。管理権限の付与、Rules変更、OAuth認可、トリガー作成、本番書込は未実施。
- 個人メールの実アドレス、本文、ヘッダー、トークンをログ出力しない。管理者IAMによるアクセスまで秘匿するものではない。

## 今回の実装
experiments/personal-mail-routing.mjs は架空ヘッダーによる純粋関数。単一のTo/Fromの完全一致、共通宛先除外、件名、既に解析済みのカード識別の完全一致だけでプレビュー候補を判定する。X-Original-To/Delivered-Toだけで採用しない。件名は設定した文字列との完全一致に限定する。既存GASの通知解析器を渡すプレビュー試験では、単一のカード識別と買物区分を照合し、認証・取消等の文字列や複数金額を拒否する。候補は日付・店舗・金額だけで、原文・ヘッダーを含めない。現行の共通GASの挙動は変更しない。実Gmail取得・送信者真正性・DB書込・自動同期は未実装。本番public/GASには含めない。実メールで条件を確認できなければ自動取込しない。

## 専用Gmailで直接受信する場合（2026-12-04）
利用者が個人専用Gmailを通知先に指定済み。仮アドレスの転送判定は必須ではない。実通知の到着・書式は未確認。専用受信箱は本人管理とし、既存ログイン・共通GASを変更しない。

試験用 `gas-personal/Code.gs` は、共通GASの金額解析と個人識別関数から生成する読み取り専用コード。共通用GASを置き換えない。Firestore、外部HTTP、トリガーの権限なし。セットアップは本人が実通知を確認してから行う。
1. 専用Gmailで利用通知のみに `personal-card` ラベルを付ける。OTP・本人確認等には付けない。
2. 専用Gmailで新規Apps Scriptを作り、gas-personal/Code.gs と gas-personal/appsscript.json を使用。Gmail Advanced Serviceを確認し、既存共通用スクリプトとは分離する。
3. スクリプトプロパティに PERSONAL_RECIPIENT（専用Gmail宛先）、SHARED_RECIPIENTS（共通宛先のカンマ区切り）、ALLOWED_SENDERS（実際の送信元）、SUBJECT_TEXT（実際の件名と完全一致）、CARD_TEXT（本文のカード識別と完全一致）を本人が設定。実値はGitHub・チャットに貼らない。
4. previewPersonalImport のみ手動実行。OAuthのGmail読み取り専用権限を確認する。この権限はラベル内だけに限定されない。直近30日・最大30件を調べ、件数だけをログ出力する。truncated=trueなら全件確認ではない。宛先不一致は本文を取得しない。正常候補があっても実明細との照合は別途必要。
5. 既存の共通連携には影響させない。自動同期、個人明細の保存、実メールでの検証、GAS認可は未実施。今後の本番連携はFirebaseの本人権限による保存経路を検証してから。Gmail読み取りの撤回はGoogleアカウントの連携管理から行う。

共通解析器や個人識別を変更した際は `node scripts/build-personal-mail-preview.mjs` を実行し生成結果を更新する。CIで生成物一致と架空メールでの動作を確認する。

## 個人通知の手動入力補助
個人家計の新規登録だけで、本人のカード通知本文を貼り付け、既存解析器で日付・店舗・金額を入力候補にする。送信元・カード所有者を認証する機能ではない。利用者が本人カードの原本を確認して明示保存する。未確定・未分類・本人のみを初期値とし、既存の重複候補確認と本人の保存権限を使う。生の通知本文は保存しない。専用Gmailの接続・自動同期とは別の入力補助であり、実通知での確認は未実施。

## 管理権限方式（実運用未開始）
`gas-personal-sync/Code.gs` と同ディレクトリのmanifestは専用Gmailの別GAS用。既存共通用を変更しない。読み取り試験の設定に加え、OWNER_UIDは既存家計簿ログインの本人UID、START_DATEは取込開始日、ENABLE_PERSONAL_SYNCは初回試験後にYESを設定。対象プロジェクト固定、実行Gmailアドレス一致、有効メンバー確認、共通宛先除外、件名・カードの一致を必須とする。最初はpreviewPersonalImportで候補件数を確認し、公開済みRules・IAM・本人UIDを確認してから手動syncPersonalMailを実行。正常結果を照合後、installPersonalTriggerで30分間隔。停止はstopPersonalTriggerとENABLE_PERSONAL_SYNCの解除。個人明細のみcreate-onlyで登録し、通知IDのハッシュで重複上書きを拒否。未確定・未分類・本人のみ。管理権限はFirestore Rulesを迂回するため、GAS設定と実行アカウントを本人が管理する。個人通知の受信書式、認可、IAM付与、実データ、トリガー、本番Rulesは未確認・未変更。手入力と別通知の重複は従来通り候補確認。変更後は生成スクリプトを実行する。

## 専用受信箱方式への変更（2026-12-04）
個人用 `gas-personal-sync` は PERSONAL_RECIPIENT、OWNER_UID、START_DATE、ENABLE_PERSONAL_SYNC の4項目のみ。旧設定は不要、共用GASと旧read-only試作は変更しない。Gmail実行アカウントと単一Toを照合し、既知のVpass送信元ドメイン・利用通知件名のパターン・既存の厳格な本文解析を組み合わせる。カード名は本文の単一値を利用し設定固定しない。ラベル不要。From/Toは真正性を保証せず、実通知の検証が必要。銀行の公式送信元からの通知は件数(bankReview)のみで本文を読まず、明細を作成しない。入金・出金・引落予定と実績の区別は実通知の書式を確認後に別途対応。公式: https://faq-mem.smbc-card.com/--69969bafe82cffc80f61ff40 および https://qa.smbc.co.jp/faq/show/5490 。初回は ENABLE_PERSONAL_SYNC=NO のまま previewPersonalImport を実行し、件数を確認する。旧カード通知IDと同じIDで作成し重複を上書きしない。カーソルのみ新方式に分離。銀行取込は未実装、共用は既存方式維持。実GAS・認可・通知は未検証。

## 共用専用受信箱（追加方式）
既存の共用GASは SHARED_RECIPIENT が未設定なら従来方式のまま。専用方式は SHARED_RECIPIENT と START_DATE を使用し、実行アカウントと単一Toを照合する。既存の LAST_SUCCESS_MS と mail_ ID は維持。切替前に既存設定を控え、previewImport で件数を確認する。銀行通知は件数のみ、明細登録なし。実メール・GAS認可は未検証。既存トリガーが稼働中の場合は本人が停止してから切り替えること。

## 銀行通知の確認試験（2026-12-05）
公式見本（https://www.smbc.co.jp/kojin/mailannai/mailinfo/sample_1.html 、sample_3.html、sample_5.html、https://www.smbc.co.jp/kojin/direct/securi/mail_sample.html）と公式送信元（https://qa.smbc.co.jp/faq/show/5490）を基に、振込入金・口座出金・引落予定・引落未済・振込受付を別分類する。受付は金額確定を表さず、引落予定・未済は支出に計上しない。出金は現金・振替・デビット等があり、入金も収入とは限らない。共用/個人の専用GASに同じ `previewBankNotices` を追加。開始日から公式2送信元を最大100件、Toと件名を確認し、対応通知のみ本文から日付と円金額を抽出。口座番号・依頼人名・内容・原文は返さない。種類別件数、詳細有無だけをログ表示。複数引落額は別個の候補のまま、合算しない。詳細設定なし・曖昧な金額・不正日付は詳細なし。Gmail実行アカウント照合必須、DB/IAM/Rules/カーソル/既存カード同期は変更なし。受信メールの真正性は別問題。実通知、認可、銀行候補の保存と家計簿確認UIは未実装・未検証。

## 銀行候補の独立管理（第1段階）
銀行通知は取引と分けて bankCandidates / personalSettings/{uid}/bankCandidates に隔離する設計。今回 public/bank-candidates.mjs に候補の形式検証、同額±2日の同一スコープ照合、明示確認済みの入出金だけの登録下書きを追加。引落予定・未済・受付は変換不可。取引区分は本人が選び、個人はprivate固定。候補IDを取引IDに再利用する前提だが、今回の関数だけでは重複登録防止を保証しない。次段階で存在確認と状態遷移を同一Firestoreトランザクションで実装し、候補の消費・登録の原子性を検証する。Rulesは候補の読み取りだけ許可し、一般クライアントの書込みは全拒否。管理GASによる候補保存、UI、原子的な登録処理、本番Rules公開、実メール検証は未実施。既存同期と既存集計は変更しない。候補の個人権限は既存の本人所有パスに限定。管理IAMからの秘匿は保証しない。

### 第2段階：原子的な候補確定
resolveBankCandidate は候補の最新状態をトランザクション内で確認し、同じIDの取引作成と確認済み状態への遷移を一括実行する。Rulesも両方向から getAfter で照合し、登録時点の金額・日付・取引区分・本人/共用の一致、未確認状態、登録者・時刻、作成前に取引がないことを検証する。却下は取引を作らず終端状態へ。候補は一般クライアントから作成・削除不可。bank_と64桁16進数のIDはこの経路に予約。既存の手入力・カード同期IDは変更しない。別通知・別IDの同額取引が同一かどうかは自動確定せず、UIの候補照合で本人判断とする。GAS候補の保存、UI、本番Rules公開、実データ検証はまだ行わない。
