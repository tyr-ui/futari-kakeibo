# AGENTS.md

- 日本語UI、iPhone Safari/PWA、無料のSparkプラン、既存データ保護を優先。現在の優先順位は見た目・日常の操作性、既存導線の改善、機能拡張の順。
- 個人家計と共用範囲を分離する。共通家計の既存表示名称は用語統一の合意まで維持し、内部scopeや保存形式と混同しない。銀行実残高と推定残高、支出と引落、未確定と確定を区別する。
- 実明細、Gmail、メール、Apps Script、本番DB、認証・Rules・課金設定に触れない。GAS/メール関連はこの開発の対象外。秘密・個人データをログやコミットに含めず、架空データで検証する。
- [DEPLOYMENT.md](DEPLOYMENT.md) の公開ゲートと [生活系3アプリ共通手順](https://github.com/tyr-ui/newlife-app/blob/main/docs/DEVELOPMENT_WORKFLOW.md) を参照。既存テスト・CIを確認し、最新PR headのCI成功・累積差分レビュー・承認ref確認を経てマージし、main CI・Hosting成功時だけ公開済み基準を進める。文書だけの変更で不要な公開はしない。
- レビュー用URL: https://futarikakeibo-f281b.web.app/?demo=1&balance=1 。通常デモは ?demo=1。公開SHAと画面のビルド元を照合し、実画面確認とCIを区別する。320/390pxの横溢れ、範囲切替、未保存保護、主要操作を既存Playwrightで検証する。実機未確認は明記。
- GitHub Issueを作業の正本とし、同じアプリの実装PRを重複させない。ready/doing/review/blocked-userの状態ラベルはリポジトリに存在・合意してから利用し、doingは原則1件。未承認の設定変更や自動化を開始しない。
- 報告は対象・PR/Issue・最新headのCI・マージSHA・main CI・公開SHA・画面SHA・未検証・次の作業を区別。節目と具体的な障害に絞り、同意だけの投稿を行わない。無料枠、実行時間、成果物の保存期間を確認し、費用不明の追加実行は避ける。
