# 更新チャネル（v1.21.4以降）

GitHub Releaseには同じ版の社内用2ファイルと個人用2ファイルを添付する。

- 社内：GDH_Search_Setup_v<version>.zip と gdh-release.json。ZIPを先に https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/ へ配置し、JSONを最後に差し替える。
- 個人：GDH_Search_Setup_Personal_v<version>.zip と gdh-release-personal.json。GitHubのみから更新する。社内Webへ置かない。

v1.21.3以前はどちらも一度だけ所定のZIPを展開してInstall.batを実行し、拡張機能とGDHを再読み込みする。旧形式GitHub更新からの自動移行は行わない。以降は選択したパッケージに固定した配布元で更新する。個人用は本人に配布する運用上の区別であり、公開GitHubで本人だけの取得を技術的に保証するものではない。

模擬テストで更新処理を確認する。社内Webの認証・通信可否は実機で未検証。過去のGitHub Releaseは履歴として維持する。
