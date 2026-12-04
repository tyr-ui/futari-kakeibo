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
- 現行GASは管理権限のFirestore RESTで transactions に書く。個人用に同じIAM権限を付与しない。現在の個人Rulesは source=manual のみ許可し、mailをそのまま書くと本人編集もできない。UIDを設定値にするだけでは本人性を保証しない。
- 次段階は本人認可でのプレビュー/手動確認、本人限定の書込経路・不変のownerUid・private既定・重複ID・撤回・異常終了の設計。自動取込方式は本人性と権限を実証してから採用。管理権限の付与、Rules変更、OAuth認可、トリガー作成、本番書込は未実施。
- 個人メールの実アドレス、本文、ヘッダー、トークンをログ出力しない。管理者IAMによるアクセスまで秘匿するものではない。

## 今回の実装
experiments/personal-mail-routing.mjs は架空ヘッダーによる純粋関数。単一のTo/Fromの完全一致、共通宛先除外、件名、既に解析済みのカード識別の完全一致だけでプレビュー候補を判定する。X-Original-To/Delivered-Toだけで採用しない。件名は設定した文字列との完全一致に限定する。既存GASの通知解析器を渡すプレビュー試験では、単一のカード識別と買物区分を照合し、認証・取消等の文字列や複数金額を拒否する。候補は日付・店舗・金額だけで、原文・ヘッダーを含めない。現行の共通GASの挙動は変更しない。実Gmail取得・送信者真正性・DB書込・自動同期は未実装。本番public/GASには含めない。実メールで条件を確認できなければ自動取込しない。
