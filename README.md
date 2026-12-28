English | [日本語](./README.ja.md) | [简体中文](./README.zh-CN.md)

# HTB Companion

[![CI](https://github.com/long-910/vscode-htb-companion/actions/workflows/ci.yml/badge.svg)](https://github.com/long-910/vscode-htb-companion/actions/workflows/ci.yml)
[![VS Code Marketplace](https://img.shields.io/badge/VS%20Code-Marketplace-blue?logo=visualstudiocode)](https://marketplace.visualstudio.com/items?itemName=long-kudo.vscode-htb-companion)
[![Open VSX](https://img.shields.io/badge/Open%20VSX-Registry-purple)](https://open-vsx.org/extension/long-kudo/vscode-htb-companion)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Hack The Box integration for VS Code** — manage machines, track findings, get AI hints, and export writeups without leaving your editor.

> HTB Companion is an unofficial, community-built extension. It is not affiliated with, endorsed by, or sponsored by Hack The Box. "Hack The Box" and "HTB" are trademarks of their respective owner.

---

## Concept

HTB Companion is a **companion tool**, not an attack tool.

It does **not** execute nmap, gobuster, ffuf, or any other security tool on your behalf. It does **not** send exploit payloads, perform automated scanning, or interact with target machines directly.

What it does is organize your workflow:

- It **reads** output that you produced by running tools yourself — from files, or from the integrated terminal when shell integration is on.
- It **manages** your HTB session (VPN, machine spawn/terminate, flag submission) via the official HTB API.
- It **scaffolds** a structured workspace so notes, scan results, and credentials stay organized.
- It **assists** with AI hints using context you explicitly provide — with sensitive values masked before transmission.

All active interaction with a target machine happens in **your terminal**, under **your control**.

---

## Features

| Area | What you get |
|---|---|
| **Auth & Profile** | Sign in with your HTB App Token; profile and rank shown in sidebar |
| **Machine Management** | Browse Active / Retired (paginated) / Starting Point (Tier 1-3); spawn, terminate, reset from the tree's right-click menu or the Command Palette |
| **VPN** | Launch and monitor OpenVPN from within VS Code; auto-detects binary and elevation strategy; survives window reloads |
| **Workspace Scaffold** | One command creates a structured box directory with pre-filled `notes.md`, scan folders, VS Code tasks, and an `HTB_TARGET` env var that follows the machine's IP |
| **Enumeration Panel** | nmap / gobuster / ffuf output from the terminal or from files → findings grouped by category (ports, directories, subdomains, users, CVEs, notes), saved per box |
| **Enumeration Map** | Webview map of all findings with auto-generated Mermaid graph syntax and MITRE ATT&CK tactic mapping |
| **Command History** | Capture terminal commands with section tags (recon / foothold / privesc / loot); persisted to `.htb/commands.jsonl`; optional screenshot auto-capture |
| **AI Assistant** | Suggest next step, analyze output, ask context questions — powered by VS Code Language Model API (GitHub Copilot or Claude extension); configurable hint levels |
| **Writeup Export** | Draft `writeup.md` populated from captured commands, findings, box metadata, and notes; export to any path via save dialog |
| **Sherlocks (DFIR)** | Browse HTB Sherlocks challenges grouped by category with difficulty icons and solved status |
| **Pwnbox SSH** | Fetch Pwnbox SSH info from HTB API and auto-configure `~/.ssh/config` for one-click Remote-SSH connect |
| **Recent Boxes** | Sidebar list of recently opened workspaces with one-click re-open |
| **Status Bar** | Live VPN status, active machine name + IP, flag progress |

---

## Requirements

| Dependency | Notes |
|---|---|
| **VS Code** ≥ 1.95 | |
| **HTB App Token** | Generate at [app.hackthebox.com/account-settings](https://app.hackthebox.com/account-settings) → *App Tokens* |
| **OpenVPN** | Required for VPN features. Install via your OS package manager or from [openvpn.net](https://openvpn.net/community-downloads/). OpenVPN Connect (GUI) is **not** supported. |
| **.ovpn file** | Download from HTB → *Labs* → *Access* |
| **AI extension** *(optional)* | Any extension that provides chat models through the VS Code Language Model API, such as [GitHub Copilot Chat](https://marketplace.visualstudio.com/items?itemName=GitHub.copilot-chat) |

---

## Quick Start

### 1. Install

Search **"HTB Companion"** in the VS Code Extensions panel, or install from the command line:

```sh
code --install-extension long-kudo.vscode-htb-companion
```

### 2. Sign In

Open the Command Palette (`Ctrl+Shift+P`) and run:

```
HTB: Sign In
```

Choose **Open HTB Account Settings**, create an App Token under *App Tokens*, paste it into the prompt, and press **Enter**. Your profile appears in the HTB sidebar. The token is kept in VS Code Secret Storage.

### 3. Connect VPN

1. Place your `.ovpn` file in `~/htb/vpn/` (or set `htb.vpn.configDirectory` in settings).
2. Run **HTB: Connect VPN** from the Command Palette.
3. Approve the password prompt (UAC on Windows, the admin dialog on macOS, polkit on Linux — or type your sudo password in the **HTB VPN** terminal if polkit isn't installed).
4. The status bar shows `VPN: <server>` when the tunnel is up.

### 4. Spawn a Machine and Open its Workspace

1. Pick a machine from the **Machines**, **Retired Machines** or **Starting Point** tree in the HTB sidebar.
2. Click the ▶ button, or right-click → **Spawn Machine** (or run `HTB: Spawn Machine` and search by name). VIP users get their own instance; free users play on the shared free servers.
3. Wait for the IP, then choose **Open Workspace** (or right-click the machine → **Open Box Workspace**).

A workspace directory is created at `~/htb/<box-name>/` and opened in VS Code:

```
~/htb/<box-name>/
├── .htb/
│   ├── box.json          ← metadata (id, name, os, difficulty, ip)
│   ├── commands.jsonl    ← captured command log
│   └── findings.json     ← structured findings
├── .vscode/
│   ├── settings.json     ← HTB_TARGET env var pre-set to the machine IP
│   └── tasks.json        ← nmap / gobuster task shortcuts
├── notes.md              ← pre-filled recon template
├── writeup.md            ← writeup draft template
├── scans/
│   ├── nmap/
│   ├── web/
│   └── smb/
├── screenshots/          ← auto-saved screenshots (Capture Command)
└── loot/
    └── credentials.md
```

**Workspace templates** — choose via `htb.workspaceTemplate`:

| Template | Contents |
|---|---|
| `minimal` | `notes.md` + VS Code tasks |
| `standard` *(default)* | notes + `writeup.md` + `scans/{nmap,web,smb}` + `loot/` + VS Code tasks |
| `full` | standard + `exploits/` + `screenshots/` |

---

## Typical Session Flow

Here is how the features fit together in a real HTB session:

```
Sign In → Connect VPN → Spawn Machine → Open Box Workspace
    ↓
Run nmap/gobuster/ffuf in the terminal → findings auto-imported (or Import Scan Output)
    ↓
Capture other commands (Ctrl+Alt+C) → logged to .htb/commands.jsonl
    ↓
Show Enumeration Map → MITRE ATT&CK Mapping → Copy Mermaid graph
    ↓
AI: Suggest Next Step (Ctrl+Alt+N) → Analyze Output → iterate
    ↓
Submit Flag (Ctrl+Alt+F) → Draft Writeup → Export Writeup
```

---

## Core Workflows

### Importing Scan Results

**From the terminal (automatic):** run `nmap`, `gobuster` or `ffuf` in the VS Code integrated terminal. With [shell integration](https://code.visualstudio.com/docs/terminal/shell-integration) (bash, zsh, fish, PowerShell) the output is parsed when the command finishes, and the command is logged for your writeup. Turn this off with `htb.enum.autoImportFromTerminal`. It is disabled in untrusted workspaces.

**From a file:**

1. Run **HTB: Import Scan Output** from the Command Palette.
2. Select the output file (`.txt`, `.xml`, `.json`, `.gnmap`).
3. The extension auto-detects the tool and populates the Enumeration tree with grouped findings.

**Supported formats:**

| Tool | Format |
|---|---|
| nmap | Text (`-oN`) and XML (`-oX`) |
| gobuster | `dir`, `dns`, and `vhost` text output |
| ffuf | JSON (`-of json`) and plain text |

You can also add findings manually with the **+** button on the Enumeration panel. Findings are saved in the box's `.htb/findings.json`, so they survive reloads.

### Enumeration Map

1. Run **HTB: Show Enumeration Map** (or the map button on the Enumeration panel).
2. The Webview panel shows:
   - **Ports & Services** table — protocol, service name, version
   - **Directories, Subdomains, Users, CVEs, Notes** grouped by type
   - **MITRE ATT&CK Mapping** — tactics and techniques inferred from your findings (verify manually before using)
   - **Mermaid Syntax** — click **Copy** to paste the graph into Mermaid Live Editor or Obsidian

### Capturing Commands for Your Writeup

Press `Ctrl+Alt+C` (or run **HTB: Capture Command for Writeup**) to log any command with a section tag; with shell integration the box is prefilled with the last terminal command. Set `htb.writeup.captureScreenshots` to also take a region screenshot. Entries are appended to `.htb/commands.jsonl`.

### AI Assistant

With a chat model available through the VS Code Language Model API (for example GitHub Copilot Chat). VS Code asks you once to allow HTB Companion to use it. Answers open in a Markdown editor next to your work.

| Command | Shortcut | When to use |
|---|---|---|
| **Suggest Next Step** | `Ctrl+Alt+N` | Stuck and not sure what to investigate next |
| **Analyze Selected Output** | — | Select tool output in the editor (or copy it), then run this |
| **Ask About Current Box** | — | Free-form question about the active machine |
| **Set Hint Level** | — | Change how explicit hints should be |

**Hint levels** (`htb.ai.hintLevel`):

| Level | What you get |
|---|---|
| `nudge` *(default)* | A single guiding question, no techniques revealed |
| `tactic` | A high-level approach without specific exploits |
| `ttp` | Relevant MITRE ATT&CK techniques with brief reasoning |
| `poc` | A concrete approach or command — may spoil the box |

What is sent: the box name, IP, OS and difficulty, plus your findings (`current-box`, the default) and your last 30 captured commands (`full-history`). HTB-style flags, `password=` values and private keys are masked first, but masking is pattern-based, so enable `htb.ai.confirmBeforeSend` to review the exact text before anything leaves your machine.

### Exporting Your Writeup

1. Run **HTB: Draft Writeup** — fills the placeholders left in `writeup.md` with your captured commands grouped by phase, a port table, box metadata, and notes. Text you already wrote is kept; if nothing is left to fill you can save a fresh draft as `writeup-draft.md`.
2. Review and edit `writeup.md`.
3. Run **HTB: Export Writeup (Markdown)** to save to any path via a save dialog.

> Hack The Box only allows solutions for **retired** content to be published ([writeup guidelines](https://help.hackthebox.com/en/articles/5188925-streaming-writeups-walkthrough-guidelines)). The export warns you when the box isn't marked retired.

### Sherlocks (DFIR)

The **Sherlocks** panel lists active and retired HTB Sherlocks grouped by category, with solved status. Click a Sherlock to open it in your browser or download the case files (the download opens in your browser).

### Submitting Flags

Press `Ctrl+Alt+F` (or click a pending flag in the Active Machine view), paste the contents of `user.txt` / `root.txt`, and rate the difficulty from 1 to 10. The Active Machine view and status bar update to show which flags are owned.

### Pwnbox SSH

Start your Pwnbox on the HTB website, then run **HTB: Configure Pwnbox SSH**. It fetches the connection details and writes a marked `Host htb-pwnbox` block to `~/.ssh/config` (other entries are left alone). Connect with one click if the Remote - SSH extension is installed.

---

## Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+Alt+F` | Submit Flag (while a machine is active) |
| `Ctrl+Alt+I` | Copy Target IP (while a machine is active) |
| `Ctrl+Alt+C` | Capture Command for Writeup |
| `Ctrl+Alt+N` | AI: Suggest Next Step |

---

## Commands Reference

| Command | Description |
|---|---|
| `HTB: Sign In` / `HTB: Sign Out` | Store or remove your HTB App Token |
| `HTB: Refresh` | Reload profile, machine lists, and status bar |
| `HTB: Spawn Machine` | Spawn a machine (from the tree, or pick one by name) |
| `HTB: Terminate Machine` | Terminate the active machine |
| `HTB: Reset Machine` | Reset the active machine to its initial state |
| `HTB: Open Box Workspace` | Scaffold and open the workspace for a machine (defaults to the active one) |
| `HTB: Submit Flag…` | Submit a user or root flag with a difficulty rating |
| `HTB: Copy Target IP` | Copy the active machine's IP |
| `HTB: Open on Hack The Box` | Open the machine page in your browser |
| `HTB: Connect VPN` / `HTB: Disconnect VPN` | Start or stop OpenVPN |
| `HTB: Select VPN Configuration…` | Choose a different `.ovpn` file |
| `HTB: Import Scan Output (nmap / gobuster / ffuf)` | Parse an output file into the Enumeration panel |
| `HTB: Add Finding` / `HTB: Clear All Findings` | Manage findings by hand |
| `HTB: Show Enumeration Map` | Webview with the findings map and MITRE ATT&CK table |
| `HTB: Capture Command for Writeup` | Log a command with a section tag (+ optional screenshot) |
| `HTB AI: Suggest Next Step` | Next-step hint at your chosen hint level (`Ctrl+Alt+N`) |
| `HTB AI: Analyze Selected Output` | Send the selection (or clipboard) for analysis |
| `HTB AI: Ask About Current Box` | Free-form question about the active box |
| `HTB AI: Set Hint Level` | nudge / tactic / ttp / poc |
| `HTB: Draft Writeup` | Fill `writeup.md` from commands, findings, and notes |
| `HTB: Export Writeup (Markdown)` | Save the writeup to a chosen path |
| `HTB: Configure Pwnbox SSH` | Write the `htb-pwnbox` entry in `~/.ssh/config` |
| `HTB: Refresh Sherlocks` | Reload the Sherlocks list |
| `HTB: Show Log` | Open the HTB Companion output channel |

---

## Settings

| Setting | Default | Description |
|---|---|---|
| `htb.workspaceRoot` | `~/htb` | Root directory where box workspaces are created |
| `htb.workspaceTemplate` | `standard` | `minimal` (notes only), `standard` (notes, writeup, scans, loot), `full` (adds exploits, screenshots) |
| `htb.vpn.openvpnPath` | *(auto)* | Path to the `openvpn` binary; auto-detected if empty |
| `htb.vpn.configDirectory` | `~/htb/vpn` | Directory containing `.ovpn` files |
| `htb.vpn.defaultConfig` | *(none)* | `.ovpn` file used by Connect VPN without a prompt |
| `htb.vpn.elevationStrategy` | `auto` | `auto`, `pkexec`, `sudo` (terminal), `osascript`, `windows-uac`, `none` |
| `htb.vpn.autoDisconnectOnTerminate` | `false` | Disconnect the VPN after terminating a machine |
| `htb.vpn.healthCheckIntervalSec` | `10` | How often to check that OpenVPN is still running |
| `htb.ai.provider` | `auto` | `auto`, `copilot`, `claude` (any Claude model offered to VS Code), `off` |
| `htb.ai.hintLevel` | `nudge` | `nudge`, `tactic`, `ttp`, `poc` |
| `htb.ai.contextMode` | `current-box` | `minimal`, `current-box`, `full-history` |
| `htb.ai.confirmBeforeSend` | `false` | Review the exact text before it is sent to the model |
| `htb.enum.autoImportFromTerminal` | `true` | Parse nmap / gobuster / ffuf output from the integrated terminal |
| `htb.writeup.captureScreenshots` | `false` | Take a region screenshot on Capture Command |

---

## VPN Notes

- **Linux**: polkit (`pkexec`) password dialog when available; otherwise `sudo openvpn` runs in an **HTB VPN** terminal where you type your password.
- **macOS**: administrator password dialog (`osascript`). Install OpenVPN with Homebrew (`brew install openvpn`).
- **Windows**: UAC prompt. Requires [OpenVPN Community](https://openvpn.net/community-downloads/), not OpenVPN Connect.
- The tunnel keeps running when the window reloads (for example when a box workspace opens) and the status bar re-attaches to it.
- `.ovpn` files that can run scripts (`script-security 2`, `up`, `down`, …) show a warning before connecting.

---

## Security & Privacy

- Your HTB App Token is stored in **VS Code Secret Storage** (OS keychain) — never in settings or plain files.
- The extension talks only to `labs.hackthebox.com` and, for AI features you invoke, to the chat model you allowed in VS Code. It collects no telemetry.
- Flags, `password=` values and private keys are masked in logs and in AI prompts. Masking is pattern-based; use `htb.ai.confirmBeforeSend` if in doubt.
- Scan output shown in the Enumeration Map is HTML-escaped, so banners from a target can't run script in VS Code.
- Follow the [Hack The Box platform rules](https://help.hackthebox.com/en/articles/12325897-hack-the-box-platform-rules) and the [writeup guidelines](https://help.hackthebox.com/en/articles/5188925-streaming-writeups-walkthrough-guidelines): only attack machines you reach through the platform, and publish solutions only for retired content.

See [SECURITY.md](SECURITY.md) for the vulnerability disclosure policy.

---

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

```sh
git clone https://github.com/long-910/vscode-htb-companion.git
cd vscode-htb-companion
npm install
npm run watch       # build in watch mode
# Press F5 in VS Code to launch the Extension Development Host
```

---

## Support

If you find this extension useful, consider supporting development:

- [GitHub Sponsors](https://github.com/sponsors/long-910)
- [Ko-fi](https://ko-fi.com/long910)

---

## License

[MIT](LICENSE) © long-910
