# GDH拡張ツールの更新（v1.21.9）

共通ZIPと環境別のリリースJSONを使用する。社内WebにはZIPを先に配置し、各環境のJSONを gdh-release.json の名前で最後に配置する。

| 配布元 | GitHub Releaseのメタデータ |
| --- | --- |
| 社内本番 https://global-service.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/ | gdh-release.json |
| 社内開発 https://global-service-dev.fa-cnc.idc-t.melco.co.jp/cncservice/extension-updates/ | gdh-release-development.json |
| GitHub | gdh-release-personal.json |

## 開発者用ボタン

初期状態は本番・GitHub更新。旧版の一般利用者は今回のみSetup ZIPを展開しInstall.batを実行。既存の社内本番更新設定をGitHubに移行します。導入後は「更新先」から社内サーバーまたはGitHubを選択できます。切替後すぐに最新版を確認し、選択は次回更新後も保持します。社内サーバー復旧時の一斉切替は行いません。設定ファイルを手で編集する必要はない。次のコードは公開ソースに記載する運用上の切替コードであり、認証情報ではない。

- AdminDev: 開発環境モードをON/OFF。開発・本番の該当GDHホームを新しいタブで開く。既存の画面や読み込み済みデータは自動変更しない。
- AdminGit: GitHub更新モードをON/OFF。GDHの開発環境モードは変更しない。
- 両方ON: 開発環境モード + GitHubモード。更新はGitHub。
- 同じコードを再入力すると該当モードだけ解除される。

ローカル設定は自動保存し更新後に保持する。サーバーへのアクセスはGDHの正規ログイン・アクセス権に従う。自動ダウングレードなし。

## 認証付き更新

社内JSONとZIPはブラウザの既存ログインセッションを利用して取得する。WindowsヘルパーにはZIPとリリース情報のみを転送し、Cookie、ID、GDH認証パスワードは渡さない。配布元URL・SHA256・ZIP構成・バージョンを検証してからインストールする。ログイン切れ・取得失敗では既存版を保持する。旧版の社内更新は今回のみ手動導入が必要な場合がある。社内実機での取得は未検証。

## v1.21.7 開発者専用機能
AdminDev ONのときのみ調査・巡回・テーブル調査・GetData検証を表示し、開発GDHを対象とする。通常モードではリンク非表示、直URLでも起動拒否。オンラインCSV取得は現在のGDH環境モードと一致するタブに限定する。AdminGitは配布元のみ変更する。切替コードは公開されているため、サーバー権限はGDH側で管理する。

### ZIPによる手動更新
自動取得に失敗した場合は「手動更新」→Setup ZIP選択→ZIP内の製品名と版を確認→更新確認。JSON・ネット接続・事前解凍は不要。配布元ハッシュとの照合はできないため信頼できるZIPのみ利用し、ブラウザ側SHA256と受信ファイルのSHA256は照合する。旧版・同じ版・不正なZIPは拒否。既存の設定保持、バックアップ、拡張機能の再読み込みは自動更新経路と共通。ヘルパー未導入の場合はZIPを解凍してInstall.batを実行する従来の復旧手順を案内する。
