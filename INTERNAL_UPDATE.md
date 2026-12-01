# 3環境の更新（v1.21.4予定）
共通ZIP: GDH_Search_Setup_v<version>.zip。初回は production。Extension/gdh-config.json の environment のみで配布元を選択し、更新時に保持する。

| 環境 | 配布元 | GitHub Releaseのメタデータ |
| --- | --- | --- |
| production | https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/ | gdh-release.json |
| development | https://global-service-dev.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/ | gdh-release-development.json |
| personal | GitHub | gdh-release-personal.json |

社内Webには共通ZIPを先に置き、各環境のJSONを gdh-release.json の名前で最後に置く。個人用JSONはGitHub上に保持。旧版は一度だけ手動導入。本番は環境名を非表示。管理者QB49526の画面切替はログインコード取得元の特定まで未実装。任意URLは認めない。社内接続は未検証。実機のGDHログイン情報を使わない合成試験を行う。
