[English](./README.md) | 日本語 | [简体中文](./README.zh-CN.md)

# HTB Companion

[![CI](https://github.com/long-910/vscode-htb-companion/actions/workflows/ci.yml/badge.svg)](https://github.com/long-910/vscode-htb-companion/actions/workflows/ci.yml)
[![VS Code Marketplace](https://img.shields.io/badge/VS%20Code-Marketplace-blue?logo=visualstudiocode)](https://marketplace.visualstudio.com/items?itemName=long-kudo.vscode-htb-companion)
[![Open VSX](https://img.shields.io/badge/Open%20VSX-Registry-purple)](https://open-vsx.org/extension/long-kudo/vscode-htb-companion)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Hack The Box を VS Code から操作する拡張機能** — マシンの管理、発見事項のトラッキング、AI ヒントの取得、ライトアップのエクスポートをエディタから離れずに行えます。

> HTB Companion は非公式のコミュニティ製拡張機能で、Hack The Box とは提携・承認・後援の関係にありません。「Hack The Box」「HTB」は各権利者の商標です。

> Hack The Box が公開を認めているのは**リタイア済み**コンテンツの解法だけです（[ライトアップのガイドライン](https://help.hackthebox.com/en/articles/5188925-streaming-writeups-walkthrough-guidelines)）。

---

## コンセプト

HTB Companion は**攻撃ツールではなく、コンパニオン（補助）ツール**です。

nmap・gobuster・ffuf などのセキュリティツールをこの拡張機能が代わりに実行することはありません。エクスプロイトの送信、自動スキャン、ターゲットマシンへの直接通信も一切行いません。

この拡張機能が行うのはワークフローの整理です：

- ターミナルで自分が実行したツールの**出力ファイルを読み込み**、発見事項を整理する
- 公式 HTB API を通じて VPN 接続・マシンのスポーン／終了・フラグ提出など**HTB セッションを管理**する
- ノート・スキャン結果・認証情報が整理された**ワークスペースを自動生成**する
- 機密情報をマスクしたうえで**AI ヒントを取得**する（送信前に内容を確認可能）

ターゲットマシンへの能動的な操作はすべて**あなたのターミナル**で**あなた自身の操作**により行われます。

---

## 機能一覧

| 機能 | 概要 |
|---|---|
| **認証・プロフィール** | HTB App Token でサインイン。サイドバーにプロフィールとランクを表示 |
| **マシン管理** | Active / Retired（ページネーション）/ Starting Point（Tier 1-3）を一覧表示。スポーン・終了・リセット |
| **VPN** | VS Code 内から OpenVPN を起動・監視。バイナリと昇格方法を自動検出 |
| **ワークスペース自動生成** | コマンド1つで `notes.md`・スキャンフォルダ・VS Code タスク・`HTB_TARGET` 環境変数を含むボックスディレクトリを作成 |
| **列挙パネル** | nmap / gobuster / ffuf の出力をインポート → ツールを自動判定してカテゴリ別（ポート・ディレクトリ・サブドメイン・ユーザー・CVE・メモ）に整理 |
| **Enumeration Map** | すべての発見事項を Webview マップで表示。Mermaid グラフ構文の自動生成と MITRE ATT&CK タクティクスマッピング付き |
| **コマンド履歴** | ターミナルのコマンドをセクションタグ（recon / foothold / privesc / loot）付きで記録。`.htb/commands.jsonl` に永続化。nmap・gobuster・ffuf はターミナルから自動記録。スクリーンショットは任意 |
| **AI アシスタント** | 次のステップの提案・出力解析・コンテキスト質問 — VS Code Language Model API で使えるチャットモデル（GitHub Copilot Chat など）を使用。ヒントレベル設定可能 |
| **ライトアップエクスポート** | キャプチャしたコマンド・発見事項・メタデータ・ノートから `writeup.md` を自動生成。任意のパスに保存可能 |
| **Sherlocks（DFIR）** | HTB Sherlocks チャレンジをカテゴリ別に一覧表示。難易度アイコンと解答状況を表示 |
| **Pwnbox SSH** | HTB API から Pwnbox SSH 情報を取得し、`~/.ssh/config` を自動設定。ワンクリックで Remote-SSH 接続 |
| **Recent Boxes** | 最近開いたワークスペースをサイドバーに表示。ワンクリックで再オープン |
| **ステータスバー** | VPN 接続状態・アクティブマシン名と IP・フラグ取得状況をリアルタイム表示 |

---

## 必要な環境

| 依存 | 備考 |
|---|---|
| **VS Code** ≥ 1.95 | |
| **HTB App Token** | [app.hackthebox.com/account-settings](https://app.hackthebox.com/account-settings) → *App Tokens* で生成 |
| **OpenVPN** | VPN 機能に必要。OS のパッケージマネージャーまたは [openvpn.net](https://openvpn.net/community-downloads/) からインストール。OpenVPN Connect（GUI 版）は**非対応** |
| **.ovpn ファイル** | HTB → *Labs* → *Access* からダウンロード |
| **AI 拡張機能** *(任意)* | AI ヒント機能には VS Code の Language Model API でチャットモデルを提供する拡張機能（[GitHub Copilot Chat](https://marketplace.visualstudio.com/items?itemName=GitHub.copilot-chat) など）が必要 |

---

## クイックスタート

### 1. インストール

VS Code の拡張機能パネルで **"HTB Companion"** を検索するか、コマンドラインからインストール：

```sh
code --install-extension long-kudo.vscode-htb-companion
```

### 2. サインイン

1. コマンドパレット（`Ctrl+Shift+P`）から **HTB: Sign In** を実行。
2. **Open HTB Account Settings** を選ぶと HTB のアカウント設定ページが開く → **App Tokens** で新しいトークンを作成。
3. トークンをコピーして VS Code のプロンプトに貼り付け、**Enter** を押す。
4. HTB サイドバーにプロフィールが表示される。トークンは VS Code の Secret Storage に保存される。

### 3. VPN 接続

1. HTB の **Labs** → **Access** から `.ovpn` ファイルをダウンロード。
2. `~/htb/vpn/`（デフォルト）または任意のディレクトリに置く。別のディレクトリを使う場合は VS Code の設定で `htb.vpn.configDirectory` を変更する。
3. コマンドパレットから **HTB: Connect VPN** を実行し、`.ovpn` ファイルを選択。
4. パスワード入力を求められたら承認する（Windows は UAC、macOS は管理者ダイアログ、Linux は polkit。polkit がなければ「HTB VPN」ターミナルで sudo のパスワードを入力）。
5. ステータスバーに `VPN: <サーバー名>` が表示されれば接続完了。接続に失敗する場合は [VPN について](#vpn-について) を参照。

> **ヒント：** `htb.vpn.defaultConfig` に `.ovpn` のパスを設定しておくと、毎回ファイル選択のプロンプトをスキップできます。

### 4. マシンのスポーンとワークスペースの起動

1. HTB サイドバーの **Machines**・**Retired Machines**・**Starting Point** からマシンを選ぶ。
2. ▶ ボタン、または右クリック → **Spawn Machine**（`HTB: Spawn Machine` なら名前で検索）。VIP は専用インスタンス、無料アカウントは共有サーバーで起動する。
3. IP が出たら通知の **Open Workspace** を選ぶ（または右クリック → **Open Box Workspace**）。

`~/htb/<box-name>/` にディレクトリが作成され、VS Code でワークスペースとして開きます：

```
~/htb/<box-name>/
├── .htb/
│   ├── box.json          ← メタデータ（id, name, os, difficulty, ip）
│   ├── commands.jsonl    ← キャプチャしたコマンドログ
│   └── findings.json     ← 構造化された発見事項
├── .vscode/
│   ├── settings.json     ← HTB_TARGET 環境変数がマシン IP に設定済み
│   └── tasks.json        ← nmap / gobuster タスクショートカット
├── notes.md              ← 偵察テンプレートが事前入力済み
├── writeup.md            ← ライトアップ下書きテンプレート
├── scans/
│   ├── nmap/
│   ├── web/
│   └── smb/
├── screenshots/          ← キャプチャ時のスクリーンショット（full テンプレート）
└── loot/
    └── credentials.md
```

**ワークスペーステンプレート** — `htb.workspaceTemplate` で選択：

| テンプレート | 内容 |
|---|---|
| `minimal` | `notes.md` のみ |
| `standard` *（デフォルト）* | notes + `scans/` + `loot/` + VS Code タスク |
| `full` | standard + `exploits/` + `screenshots/` |

---

## 典型的なセッションの流れ

各機能がどのように連携するかを示します：

```
サインイン → VPN 接続 → マシンスポーン → ワークスペースを開く
    ↓
ターミナルで nmap/gobuster/ffuf を実行 → スキャン結果をインポート → 列挙パネルに表示
    ↓
nmap・gobuster・ffuf の出力は自動取り込み／その他のコマンドは Ctrl+Alt+C で記録
    ↓
Enumeration Map を開く → MITRE ATT&CK マッピング → Mermaid グラフをコピー
    ↓
AI: 次のステップを提案（Ctrl+Alt+N） → 出力を解析 → 繰り返す
    ↓
フラグを提出（Ctrl+Alt+F） → ライトアップを下書き → エクスポート
```

---

## 主なワークフロー

### スキャン結果のインポート

**ターミナルから自動で：** VS Code の統合ターミナルで `nmap`・`gobuster`・`ffuf` を実行すると、シェル統合（bash・zsh・fish・PowerShell）が有効なら終了時に出力が解析され、コマンドもライトアップ用に記録されます。`htb.enum.autoImportFromTerminal` でオフにでき、信頼されていないワークスペースでは動きません。

**ファイルから：**

1. コマンドパレットから **HTB: Import Scan Output** を実行。
2. 出力ファイル（`.txt`・`.xml`・`.json`・`.gnmap`）を選択。
3. ツールを自動判定し、発見事項がカテゴリ別に整理される。
4. 手動で追加するときは列挙パネルの **+** ボタン。発見事項はボックスの `.htb/findings.json` に保存され、再読み込み後も残る。

**対応フォーマット：**

| ツール | フォーマット |
|---|---|
| nmap | テキスト（`-oN`）および XML（`-oX`） |
| gobuster | `dir`・`dns`・`vhost` のテキスト出力 |
| ffuf | JSON（`-of json`）およびプレーンテキスト |

### Enumeration Map

**HTB: Show Enumeration Map** を実行すると Webview パネルが開きます：

1. コマンドパレットから **HTB: Show Enumeration Map** を実行。
2. Webview パネルに以下が表示される：
   - **ポート＆サービス**テーブル（プロトコル・サービス名・バージョン）
   - ディレクトリ・サブドメイン・ユーザー・CVE・メモのグループ表示
   - **MITRE ATT&CK マッピング** — 発見事項から自動推論（使用前に手動確認を推奨）
   - **Mermaid 構文** — **Copy** をクリックして Mermaid Live Editor や Obsidian に貼り付け可能

### ライトアップ用コマンドのキャプチャ

記録しておきたいコマンドをワンキーで保存できます：

1. ターミナルでコマンドを実行する。
2. `Ctrl+Alt+C`（または **HTB: Capture Command for Writeup**）を押す。
3. プロンプトで以下を入力：
   - **コマンド**（シェル統合があれば直前のコマンドが入力済み）
   - **セクションタグ**：`recon`・`enumeration`・`foothold`・`privesc`・`loot` から選択
4. `htb.writeup.captureScreenshots` を `true` にすると、範囲スクリーンショットも撮ってボックスの `screenshots/` に保存する（既定はオフ）。
5. エントリが `.htb/commands.jsonl` に追記され、ライトアップ下書き時に使用される。

### AI アシスタント

VS Code の Language Model API でチャットモデルが使える場合（GitHub Copilot Chat など）。初回は VS Code が利用許可を確認し、回答はエディタ横に Markdown で開きます：

1. コマンドパレットまたは以下のショートカットで AI コマンドを実行：

| コマンド | ショートカット | 使いどき |
|---|---|---|
| **Suggest Next Step** | `Ctrl+Alt+N` | 行き詰まって次に何を調べるべきか分からないとき |
| **Analyze Selected Output** | — | エディタで出力を選択（またはコピー）してから実行 |
| **Ask About Current Box** | — | アクティブマシンについて自由に質問したいとき |
| **Set Hint Level** | — | ヒントの詳細度を変更したいとき |

2. 送信するのは、マシン名・IP・OS・難易度、発見事項（既定の `current-box`）、直近 30 件のキャプチャ済みコマンド（`full-history`）。最大 12,000 文字。

**ヒントレベル** — AI の回答の詳細度を制御：

| レベル | 内容 |
|---|---|
| `nudge`（既定） | 方向を示す質問を 1 つだけ。手法は明かさない |
| `tactic` | 適用すべき一般的なアプローチや戦術 |
| `ttp` | 具体的なツール・技術・手順（TTP） |
| `poc` | コマンドや PoC ステップを含む、ほぼ完全なガイダンス |

> **プライバシー：** HTB 形式のフラグ・`password=` の値・秘密鍵は送信前にマスクされますが、パターンによる処理です。`htb.ai.confirmBeforeSend` を有効にすると、VS Code を離れる前にプレビューパネルでペイロード全体を確認できます。

### ライトアップのエクスポート

1. **HTB: Draft Writeup** を実行 — `writeup.md` に残っているプレースホルダに以下を入れる（自分で書いた文は残る。埋める所がなければ `writeup-draft.md` に新しい下書きを保存できる）：
   - ボックスのメタデータ（名前・OS・難易度・IP）
   - フェーズ別（recon → foothold → privesc → loot）のキャプチャしたコマンド
   - インポートした発見事項のサマリー
   - `notes.md` の内容
2. エディタで `writeup.md` を確認・編集。
3. **HTB: Export Writeup (Markdown)** を実行し、保存ダイアログで任意のパスに保存。リタイアしていないボックスでは公開ルールの警告が出る。

### フラグの提出

1. `Ctrl+Alt+F`（またはアクティブマシンビューの未取得フラグをクリック）。
2. `user.txt` / `root.txt` の中身（32 桁の 16 進）を貼り付ける。
3. 難易度を 1〜10 で評価。
4. アクティブマシンのビューとステータスバーに取得状況が表示される。

### Sherlocks（DFIR）

**Sherlocks** パネルで HTB の DFIR チャレンジを VS Code 内から閲覧できます：

1. HTB サイドバーの **Sherlocks** パネルを展開。サインイン後に自動でロードされる。
2. 公開中とリタイア済みのチャレンジがカテゴリ別に表示され、解答済みかどうかが分かる。
3. チャレンジをクリックして操作を選択（ダウンロードボタンからも直接取得できる）：
   - **Open in Browser** — hackthebox.com のチャレンジページを開く
   - **Download Files** — ケースのファイルをブラウザでダウンロード
   - **Copy Name** — チャレンジ名をクリップボードにコピー
4. 一覧を更新するには、Sherlocks パネルヘッダーの更新アイコンをクリックするか **HTB: Refresh Sherlocks** を実行。

### Pwnbox SSH

ローカル VM の代わりに HTB のクラウド Pwnbox を使う場合、ワンクリックで SSH 接続できます：

1. HTB ウェブサイトから Pwnbox セッションを開始する。
2. コマンドパレットから **HTB: Configure Pwnbox SSH** を実行。
3. 拡張機能が HTB API から Pwnbox のホスト名とユーザー名を取得し、`~/.ssh/config` に目印付きの `Host htb-pwnbox` ブロックを書き込む（ほかの設定には触れない）。
4. 通知に2つの選択肢が表示される：
   - **Connect** — Remote-SSH 拡張機能を直接 `htb-pwnbox` に接続して開く
   - **Copy SSH Command** — `ssh htb-pwnbox` をクリップボードにコピー

> 直接接続オプションを使うには [Remote - SSH](https://marketplace.visualstudio.com/items?itemName=ms-vscode-remote.remote-ssh) 拡張機能が必要です。

---

## キーボードショートカット

| ショートカット | アクション |
|---|---|
| `Ctrl+Alt+F` | フラグを提出 |
| `Ctrl+Alt+I` | ターゲット IP をクリップボードにコピー |
| `Ctrl+Alt+C` | ライトアップ用コマンドをキャプチャ |
| `Ctrl+Alt+N` | AI: 次のステップを提案 |

---

## コマンドリファレンス

| コマンド | 説明 |
|---|---|
| `HTB: Sign In` | HTB App Token で認証 |
| `HTB: Sign Out` | 保存されたトークンを削除 |
| `HTB: Refresh` | プロフィール・マシン一覧・ステータスバーを更新 |
| `HTB: Spawn Machine` | 選択したマシンをスポーン |
| `HTB: Terminate Machine` | アクティブマシンを終了 |
| `HTB: Reset Machine` | アクティブマシンを初期状態にリセット |
| `HTB: Open Box Workspace` | マシンのワークスペースを生成して開く |
| `HTB: Submit Flag` | ユーザー／ルートフラグを難易度評価とともに提出 |
| `HTB: Copy Target IP` | アクティブマシンの IP をクリップボードにコピー |
| `HTB: Open on Hack The Box` | hackthebox.com のマシンページを開く |
| `HTB: Connect VPN` | 選択した `.ovpn` ファイルで OpenVPN を起動 |
| `HTB: Disconnect VPN` | VPN トンネルを停止 |
| `HTB: Select VPN Server` | 別の `.ovpn` ファイルを選択 |
| `HTB: Import Scan Output` | nmap / gobuster / ffuf ファイルを列挙パネルに取り込む |
| `HTB: Add Finding` | 列挙パネルに発見事項を手動追加 |
| `HTB: Show Enumeration Map` | 発見事項マップと MITRE ATT&CK テーブルの Webview を開く |
| `HTB: Capture Command for Writeup` | セクションタグ付きでコマンドを記録（任意でスクリーンショット） |
| `HTB AI: Suggest Next Step` | AI による次のステップ提案（`Ctrl+Alt+N`） |
| `HTB AI: Analyze Output` | 選択テキスト／クリップボードを AI で解析 |
| `HTB AI: Ask About Current Box` | アクティブボックスについて AI に自由質問 |
| `HTB AI: Set AI Hint Level` | ヒントの詳細度を切替 |
| `HTB: Draft Writeup` | コマンド・発見事項・ノートから `writeup.md` を自動生成 |
| `HTB: Export Writeup (Markdown)` | 任意のパスにライトアップを保存 |
| `HTB: Configure Pwnbox SSH` | Pwnbox 用の `~/.ssh/config` エントリを書き込んで接続 |
| `HTB: Refresh Sherlocks` | HTB API から Sherlocks チャレンジ一覧を更新 |

---

## 設定

| 設定 | デフォルト | 説明 |
|---|---|---|
| `htb.workspaceRoot` | `~/htb` | ボックスワークスペースを作成するルートディレクトリ |
| `htb.workspaceTemplate` | `standard` | スキャフォールドテンプレート：`minimal`・`standard`・`full` |
| `htb.vpn.openvpnPath` | *(自動)* | `openvpn` バイナリのパス。空の場合は PATH から自動検出 |
| `htb.vpn.configDirectory` | `~/htb/vpn` | `.ovpn` ファイルを置くディレクトリ |
| `htb.vpn.defaultConfig` | *(なし)* | Connect VPN でプロンプトなしに使用するデフォルト `.ovpn` |
| `htb.vpn.elevationStrategy` | `auto` | 昇格方法：`auto`・`pkexec`・`sudo`（ターミナルで入力）・`osascript`・`windows-uac`・`none` |
| `htb.vpn.autoDisconnectOnTerminate` | `false` | マシン終了時に VPN を自動切断 |
| `htb.vpn.healthCheckIntervalSec` | `10` | VPN ヘルスチェックの間隔（秒） |
| `htb.ai.provider` | `auto` | AI プロバイダ：`auto`・`copilot`・`claude`・`off` |
| `htb.ai.hintLevel` | `nudge` | ヒントの詳細度：`nudge`・`tactic`・`ttp`・`poc` |
| `htb.ai.contextMode` | `current-box` | AI に送るコンテキスト量：`minimal`・`current-box`・`full-history` |
| `htb.ai.confirmBeforeSend` | `false` | AI への送信前にコンテキストレビューパネルを表示 |
| `htb.enum.autoImportFromTerminal` | `true` | ターミナルで検出したスキャン出力を自動インポート |
| `htb.writeup.captureScreenshots` | `false` | コマンドキャプチャ時に範囲スクリーンショットを撮影 |

---

## VPN について

- **Linux**：`sudo` または `pkexec` で昇格（自動検出）。
- **macOS**：`osascript` で昇格（GUI パスワードダイアログ）。接続タイムアウトは 180 秒。
- **Windows**：`runas` で昇格（UAC プロンプト）。[OpenVPN Community](https://openvpn.net/community-downloads/) が必要。OpenVPN Connect は非対応。
- `script-security 2` 以上を含む `.ovpn` ファイルは警告が表示されますが、HTB の設定ファイルでは正常な動作です。

---

## セキュリティ

- HTB App Token は **VS Code の Secret Storage**（OS キーチェーン）に保存。設定ファイルや平文ファイルには書き込みません。
- パスワードとフラグはすべてのログと出力パネルでマスクされます。
- AI コンテキストはフラグ・パスワード・SSH キーを送信前に自動マスクします。
- テレメトリは収集しません。

詳しくは [SECURITY.md](SECURITY.md) をご覧ください。

---

## コントリビューション

コントリビューションを歓迎します！ガイドラインは [CONTRIBUTING.md](CONTRIBUTING.md) を参照してください。

```sh
git clone https://github.com/long-910/vscode-htb-companion.git
cd vscode-htb-companion
npm install
npm run watch
# VS Code で F5 → Extension Development Host を起動
```

---

## サポート

- [GitHub Sponsors](https://github.com/sponsors/long-910)
- [Ko-fi](https://ko-fi.com/long910)

---

## ライセンス

[MIT](LICENSE) © long-910
