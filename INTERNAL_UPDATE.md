# 社内Web更新 (v1.21.4)

GitHub ActionsのPackage releaseのartifact `internal-extension-updates` を展開し、ZIPとgdh-release.jsonを https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/ に配置する。ZIPを先に置き、JSONは最後に差し替える。GitHubの旧形式の3ファイルは移行用に保持する。v1.21.3以前はGitHub経由でv1.21.4に移行し、以降は社内Webのみを確認する。社内Webの認証なし直接取得、PowerShellでの取得、SHA256一致、実機更新を確認してからマージ・公開する。社内配布用JSONをGitHubの旧形式JSONと混同しないこと。
