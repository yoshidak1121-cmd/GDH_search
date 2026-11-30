# 社内Web更新（v1.21.4以降）

GitHub Releaseは管理者が社内配布用ファイルを取得する場所とする。リリースの添付ファイルは版番号付きZIPとgdh-release.jsonの2個のみ。JSONのURLとSHA256は生成済みで、編集しない。

1. GitHub Releaseから2ファイルを取得する。
2. ZIPを https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/ に配置する。
3. ZIPの直接取得を確認後、gdh-release.jsonを同じ場所に差し替える。
4. v1.21.3以前は社内配布の最新版ZIPを一度だけ展開してInstall.batを実行し、拡張機能とGDHを再読み込みする。旧版のGitHub自動更新とは互換性がない。v1.21.4以降は社内Webのみで更新する。

自動テストは合成応答を使用する。社内Webの認証・通信可否は実機で未検証。実機試験はリリース後の確認項目とする。過去のGitHub Releaseは履歴として維持する。
