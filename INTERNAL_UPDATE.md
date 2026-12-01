# 3環境の更新（v1.21.4予定）
共通ZIP: GDH_Search_Setup_v<version>.zip。初回は production。Extension/gdh-config.jsonc の role と environment で更新先を選択し、コメントを含めて更新時に保持する。

| 環境 | 配布元 | GitHub Releaseのメタデータ |
| --- | --- | --- |
| production | https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/ | gdh-release.json |
| development | https://global-service-dev.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/ | gdh-release-development.json |
| personal | GitHub | gdh-release-personal.json |

社内Webには共通ZIPを先に置き、各環境のJSONを gdh-release.json の名前で最後に置く。個人用JSONはGitHub上に保持。旧版は一度だけ手動導入。本番は環境名を非表示。role=1 は一般（本番のみ）、2 は管理者（本番・開発）、3 は開発者（全環境）。管理者・開発者は %LOCALAPPDATA%\GDH_Search\Extension\gdh-config.jsonc の role を手動で変更し、拡張ツールを開き直す。以降は画面で環境を変更できる。ログインIDには依存しない。これは運用上の区分でありアクセス制御ではない。環境を変更しても旧版への自動ダウングレードは行わない。任意URLは認めない。社内接続は未検証。実機のGDHログイン情報を使わない合成試験を行う。

## v1.21.6 認証付き社内更新と開発者用ボタン
社内更新はブラウザのセッションを利用してJSONとZIPを取得し、ローカルヘルパーにファイルだけを転送する。Cookie・GDHのIDやパスワードはヘルパーに渡さない。個人用GitHub更新は従来方式。社内の旧版は今回のみ手動導入が必要な場合がある。
開発者・管理者は初回のみ管理者から受領した tools/Set-GdhAccess.ps1 を実行してローカルパスワードを設定する。role=2/3の設定はスクリプトが行う。以後は開発者用ボタンでパスワードと更新先を選ぶ。一般配布ZIPにこの設定スクリプトは含めない。検証用パスワードは各PCにソルト付きハッシュとして保存し、公開GitHubに秘密情報を含めない。ローカル運用上の区分であってGDHサーバーのアクセス制御ではない。既存の選択環境を保持し、切替時にパスワードを要求する。
