import * as vscode from 'vscode';
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { access, readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join, extname, basename } from 'node:path';
import { homedir, platform } from 'node:os';
import { getConfig } from '../utils/config.js';
import type { Logger } from '../utils/logger.js';

export type VpnState = 'disconnected' | 'connecting' | 'connected' | 'error';
/**
 * - none: run OpenVPN directly (VS Code already runs as root/admin)
 * - pkexec: Linux polkit GUI prompt
 * - sudo: run `sudo openvpn …` in an integrated terminal so you can type your password
 * - osascript: macOS administrator dialog
 * - windows-uac: Windows UAC prompt via PowerShell Start-Process -Verb RunAs
 */
export type ElevationStrategy = 'none' | 'sudo' | 'pkexec' | 'osascript' | 'windows-uac';

const PID_FILE = join(homedir(), '.htb-companion-openvpn.pid');
const LOG_FILE = join(homedir(), '.htb-companion-openvpn.log');
const STATE_FILE = join(homedir(), '.htb-companion-vpn.json');
const TERMINAL_NAME = 'HTB VPN';
const CONNECT_TIMEOUT_MS = 180_000; // HTB can be slow under load
const CONNECTED = /Initialization Sequence Completed/i;
const PASSWORD_MASK = /(?:password|passwd|key)\s*[:=]\s*\S+/gi;

interface PersistedState {
  strategy: ElevationStrategy;
  server: string;
  ovpnPath: string;
}

function expandHome(p: string): string {
  return p.startsWith('~') ? join(homedir(), p.slice(1)) : p;
}

async function fileExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function which(bin: string): Promise<string | null> {
  const cmd = platform() === 'win32' ? 'where' : 'which';
  return new Promise((resolve) => {
    execFile(cmd, [bin], (_err, stdout) => {
      const p = (stdout ?? '').trim().split(/\r?\n/)[0]?.trim() ?? '';
      resolve(p.length > 0 ? p : null);
    });
  });
}

export async function findOpenvpnBinary(): Promise<string | null> {
  const fromConfig = expandHome(getConfig().get<string>('vpn.openvpnPath', ''));
  if (fromConfig && (await fileExists(fromConfig))) {
    return fromConfig;
  }

  const candidates: Record<string, string[]> = {
    linux: ['/usr/sbin/openvpn', '/usr/bin/openvpn'],
    darwin: ['/opt/homebrew/sbin/openvpn', '/usr/local/sbin/openvpn', '/opt/local/sbin/openvpn'],
    win32: [
      'C:\\Program Files\\OpenVPN\\bin\\openvpn.exe',
      'C:\\Program Files (x86)\\OpenVPN\\bin\\openvpn.exe',
    ],
  };

  for (const p of candidates[platform()] ?? []) {
    if (await fileExists(p)) {
      return p;
    }
  }
  return which('openvpn');
}

export function detectElevationStrategy(os: NodeJS.Platform = platform()): ElevationStrategy {
  const cfg = getConfig().get<string>('vpn.elevationStrategy', 'auto');
  if (cfg === 'runas') {
    return 'windows-uac'; // legacy value
  }
  if (cfg && cfg !== 'auto') {
    return cfg as ElevationStrategy;
  }
  if (os === 'win32') {
    return 'windows-uac';
  }
  if (os === 'darwin') {
    return 'osascript';
  }
  const uid = typeof process.getuid === 'function' ? process.getuid() : 1;
  if (uid === 0) {
    return 'none';
  }
  return existsSync('/usr/bin/pkexec') ? 'pkexec' : 'sudo';
}

/** POSIX single-quote escaping. */
export function shellEsc(s: string): string {
  return `'${s.replace(/'/g, `'"'"'`)}'`;
}

/** PowerShell single-quoted string literal. */
export function psEsc(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}

export function openvpnArgs(ovpnPath: string, logToFile: boolean): string[] {
  const args = ['--config', ovpnPath, '--writepid', PID_FILE, '--verb', '3'];
  return logToFile ? [...args, '--log', LOG_FILE] : args;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // EPERM: the process exists but belongs to root/admin.
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

async function readPid(): Promise<number | undefined> {
  try {
    const n = parseInt((await readFile(PID_FILE, 'utf-8')).trim(), 10);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  } catch {
    return undefined;
  }
}

function runQuiet(cmd: string, args: string[]): Promise<number | null> {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: 'ignore' });
    p.on('exit', (code) => resolve(code));
    p.on('error', () => resolve(null));
  });
}

export class VpnService {
  private _state: VpnState = 'disconnected';
  private _server: string | undefined;
  private _strategy: ElevationStrategy = 'none';
  private _child: ChildProcess | undefined;
  private _healthTimer: ReturnType<typeof setInterval> | undefined;
  private _pollTimer: ReturnType<typeof setTimeout> | undefined;

  private readonly _onStateChange = new vscode.EventEmitter<VpnState>();
  readonly onStateChange = this._onStateChange.event;

  constructor(private readonly logger: Logger) {}

  get state(): VpnState {
    return this._state;
  }

  get currentServer(): string | undefined {
    return this._server;
  }

  /**
   * Re-attach to a tunnel started before a window reload (opening a box
   * workspace reloads the window, which should not drop the VPN).
   */
  async restore(): Promise<void> {
    try {
      const saved = JSON.parse(await readFile(STATE_FILE, 'utf-8')) as PersistedState;
      const pid = await readPid();
      const log = await readFile(LOG_FILE, 'utf-8').catch(() => '');
      if (pid && isAlive(pid) && CONNECTED.test(log)) {
        this._strategy = saved.strategy;
        this._server = saved.server;
        this.setState('connected');
        this.startHealthCheck();
        this.logger.info(`Re-attached to running VPN (${saved.server}, PID ${pid})`);
      }
    } catch {
      /* nothing to restore */
    }
  }

  async selectAndConnect(): Promise<void> {
    if (this._state === 'connected' || this._state === 'connecting') {
      const confirm = await vscode.window.showWarningMessage(
        `VPN is already ${this._state === 'connected' ? 'connected' : 'connecting'}. Disconnect first?`,
        'Disconnect',
        'Cancel',
      );
      if (confirm !== 'Disconnect') {
        return;
      }
      await this.disconnect();
    }
    const ovpnPath = await this.pickOvpnFile();
    if (ovpnPath) {
      await this.connect(ovpnPath);
    }
  }

  private async pickOvpnFile(): Promise<string | undefined> {
    const defaultCfg = getConfig().get<string>('vpn.defaultConfig', '');
    if (defaultCfg) {
      const expanded = expandHome(defaultCfg);
      if (await fileExists(expanded)) {
        return expanded;
      }
      void vscode.window.showWarningMessage(`htb.vpn.defaultConfig not found: ${expanded}`);
    }

    const cfgDir = expandHome(getConfig().get<string>('vpn.configDirectory', '~/htb/vpn'));
    let files: string[] = [];
    try {
      const entries = await readdir(cfgDir);
      files = entries.filter((f) => extname(f) === '.ovpn').map((f) => join(cfgDir, f));
    } catch {
      /* dir may not exist */
    }

    const items: Array<vscode.QuickPickItem & { path?: string }> = [
      ...files.map((f) => ({ label: basename(f), description: f, path: f })),
      { label: '$(folder-opened) Browse…', description: 'Pick a .ovpn file' },
      {
        label: '$(link-external) Download a VPN pack from HTB…',
        description: 'app.hackthebox.com',
      },
    ];

    const pick = await vscode.window.showQuickPick(items, {
      title: 'Select VPN Configuration',
      placeHolder: files.length
        ? 'Choose a .ovpn file'
        : `No .ovpn files in ${cfgDir} — browse or download one`,
    });
    if (!pick) {
      return undefined;
    }
    if (pick.path) {
      return pick.path;
    }
    if (pick.label.includes('Download')) {
      await vscode.env.openExternal(vscode.Uri.parse('https://app.hackthebox.com/'));
      return undefined;
    }
    const uris = await vscode.window.showOpenDialog({
      filters: { 'OpenVPN Config': ['ovpn'] },
      canSelectMany: false,
    });
    return uris?.[0]?.fsPath;
  }

  async connect(ovpnPath: string): Promise<void> {
    const bin = await findOpenvpnBinary();
    if (!bin) {
      void vscode.window.showErrorMessage(
        'OpenVPN not found. Install OpenVPN Community and set htb.vpn.openvpnPath if needed.',
      );
      return;
    }

    const content = await readFile(ovpnPath, 'utf-8').catch(() => '');
    if (
      /^\s*(?:up|down|route-up|ipchange|client-connect|learn-address)\s/im.test(content) ||
      /\bscript-security\s+[2-9]\b/i.test(content)
    ) {
      const ok = await vscode.window.showWarningMessage(
        'This .ovpn file can run scripts on your machine (script-security / up / down). Only continue if you trust where it came from.',
        { modal: true },
        'Connect Anyway',
      );
      if (ok !== 'Connect Anyway') {
        return;
      }
    }

    this._strategy = detectElevationStrategy();
    this._server = basename(ovpnPath).replace(/\.ovpn$/i, '') || 'VPN';
    this.setState('connecting');
    this.logger.info(`Connecting VPN: ${this._server} (strategy: ${this._strategy})`);

    // Pre-create both files as the current user so a root-run OpenVPN can write
    // to them while the extension keeps read access. Unlink first in case an old
    // root-owned copy exists (users can always remove files in their home dir).
    await unlink(LOG_FILE).catch(() => undefined);
    await unlink(PID_FILE).catch(() => undefined);
    await writeFile(LOG_FILE, '', { mode: 0o644 });
    await writeFile(PID_FILE, '', { mode: 0o644 });
    const persisted: PersistedState = {
      strategy: this._strategy,
      server: this._server,
      ovpnPath,
    };
    await writeFile(STATE_FILE, JSON.stringify(persisted), { mode: 0o600 });

    try {
      switch (this._strategy) {
        case 'none':
          this.launchDirect(bin, ovpnPath);
          break;
        case 'pkexec':
          this.launchDetached('pkexec', [bin, ...openvpnArgs(ovpnPath, true)]);
          break;
        case 'osascript': {
          const vpnCmd = [bin, ...openvpnArgs(ovpnPath, true)].map(shellEsc).join(' ');
          const script = `${vpnCmd} > /dev/null 2>&1 &`;
          this.launchDetached('osascript', [
            '-e',
            `do shell script ${JSON.stringify(script)} with administrator privileges`,
          ]);
          break;
        }
        case 'windows-uac': {
          const argLine = openvpnArgs(ovpnPath, true)
            .map((a) => (a.startsWith('--') ? a : `"${a}"`))
            .join(' ');
          const ps =
            `Start-Process -FilePath ${psEsc(bin)} -ArgumentList ${psEsc(argLine)} ` +
            '-Verb RunAs -WindowStyle Hidden';
          this.launchDetached('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps]);
          break;
        }
        case 'sudo':
          this.launchInTerminal(bin, ovpnPath);
          break;
      }
    } catch (e) {
      this.fail(`VPN launch error: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  // ── Launchers ───────────────────────────────────────────────────────────────

  /** OpenVPN as a direct child (VS Code already has the privileges it needs). */
  private launchDirect(bin: string, ovpnPath: string): void {
    const proc = spawn(bin, openvpnArgs(ovpnPath, false), { stdio: ['ignore', 'pipe', 'pipe'] });
    this._child = proc;
    proc.stdout?.on('data', (chunk: Buffer) => this.handleOutput(chunk.toString()));
    proc.stderr?.on('data', (chunk: Buffer) => this.handleOutput(chunk.toString()));
    proc.on('exit', (code) => {
      this._child = undefined;
      this.stopHealthCheck();
      this.logger.info(`OpenVPN exited (code ${code})`);
      if (this._state === 'connecting') {
        this.fail('OpenVPN exited before the tunnel came up. See the "HTB Companion" output.');
      } else if (this._state !== 'error') {
        this.setState('disconnected');
      }
    });
    proc.on('error', (e) => this.fail(`VPN launch error: ${e.message}`));
    this.startLogFilePoll(false);
  }

  /** An elevation helper starts OpenVPN; we follow it through the log file. */
  private launchDetached(cmd: string, args: string[]): void {
    const proc = spawn(cmd, args, { stdio: 'ignore' });
    proc.on('error', (e) => this.fail(`VPN launch error: ${e.message}`));
    proc.on('exit', (code) => {
      // pkexec keeps running as OpenVPN; osascript/PowerShell exit once it started.
      if (code !== 0 && code !== null && this._state === 'connecting') {
        this.fail(
          code === 126 || code === 1
            ? 'VPN: authentication was cancelled or denied.'
            : `VPN launch failed (${cmd} exit code ${code}).`,
        );
      }
    });
    this.startLogFilePoll(true);
  }

  /** `sudo openvpn …` in a terminal, so the password prompt is visible. */
  private launchInTerminal(bin: string, ovpnPath: string): void {
    for (const t of vscode.window.terminals) {
      if (t.name === TERMINAL_NAME) {
        t.dispose();
      }
    }
    const terminal = vscode.window.createTerminal({ name: TERMINAL_NAME, isTransient: false });
    terminal.show();
    terminal.sendText(['sudo', bin, ...openvpnArgs(ovpnPath, true)].map(shellEsc).join(' '));
    void vscode.window.showInformationMessage(
      'Enter your sudo password in the "HTB VPN" terminal to start OpenVPN.',
    );
    this.startLogFilePoll(true);
  }

  // ── Log polling ────────────────────────────────────────────────────────────

  private startLogFilePoll(readLog: boolean): void {
    const startTime = Date.now();
    let lastSize = 0;

    const poll = async () => {
      if (this._state !== 'connecting') {
        return;
      }
      if (readLog) {
        try {
          const content = await readFile(LOG_FILE, 'utf-8');
          if (content.length > lastSize) {
            this.handleOutput(content.slice(lastSize));
            lastSize = content.length;
          }
        } catch (e) {
          this.logger.debug(`[vpn poll] log read error: ${(e as Error).message}`);
        }
      }
      if (this._state !== 'connecting') {
        return;
      }
      if (Date.now() - startTime > CONNECT_TIMEOUT_MS) {
        this.fail('VPN connection timed out after 3 minutes. See the "HTB Companion" output.');
        return;
      }
      this._pollTimer = setTimeout(() => void poll(), 500);
    };

    void poll();
  }

  private stopLogFilePoll(): void {
    if (this._pollTimer !== undefined) {
      clearTimeout(this._pollTimer);
      this._pollTimer = undefined;
    }
  }

  private handleOutput(raw: string): void {
    const masked = raw.replace(PASSWORD_MASK, (m) => m.replace(/[:=]\s*\S+/, '=***'));
    for (const line of masked.split(/\r?\n/).filter(Boolean)) {
      this.logger.debug(`[ovpn] ${line}`);
    }

    if (CONNECTED.test(raw) && this._state === 'connecting') {
      this.stopLogFilePoll();
      this.setState('connected');
      void vscode.window.showInformationMessage(`HTB VPN connected: ${this._server ?? 'VPN'}`);
      this.startHealthCheck();
    } else if (/AUTH_FAILED/i.test(raw)) {
      this.fail('VPN authentication failed. Download a fresh .ovpn file from HTB.');
    }
    // "TLS Error" / "Cannot open TUN" can be transient (OpenVPN retries); keep polling.
  }

  private fail(message: string): void {
    this.stopLogFilePoll();
    this.stopHealthCheck();
    this.setState('error');
    void vscode.window
      .showErrorMessage(message, 'Show Log')
      .then((c) => c && vscode.commands.executeCommand('htb.showLog'));
  }

  // ── Disconnect ───────────────────────────────────────────────────────────────

  async disconnect(): Promise<void> {
    if (this._state === 'disconnected') {
      return;
    }
    this.stopHealthCheck();
    this.stopLogFilePoll();

    const pid = await readPid();
    switch (this._strategy) {
      case 'none':
        if (this._child) {
          const proc = this._child;
          proc.kill('SIGTERM');
          await new Promise<void>((resolve) => {
            const t = setTimeout(() => {
              proc.kill('SIGKILL');
              resolve();
            }, 10_000);
            proc.once('exit', () => {
              clearTimeout(t);
              resolve();
            });
          });
        } else if (pid) {
          try {
            process.kill(pid, 'SIGTERM');
          } catch {
            /* already gone */
          }
        }
        break;
      case 'pkexec':
        if (pid) {
          await runQuiet('pkexec', ['kill', String(pid)]);
        }
        break;
      case 'osascript':
        if (pid) {
          await runQuiet('osascript', [
            '-e',
            `do shell script "kill ${pid}" with administrator privileges`,
          ]);
        }
        break;
      case 'windows-uac':
        if (pid) {
          await runQuiet('powershell.exe', [
            '-NoProfile',
            '-NonInteractive',
            '-Command',
            `Start-Process -FilePath 'taskkill.exe' -ArgumentList '/PID ${pid} /F' -Verb RunAs -WindowStyle Hidden`,
          ]);
        }
        break;
      case 'sudo': {
        const terminal = vscode.window.terminals.find((t) => t.name === TERMINAL_NAME);
        if (terminal) {
          terminal.sendText('\u0003', false); // Ctrl+C: sudo forwards SIGINT to OpenVPN
          setTimeout(() => terminal.dispose(), 3_000);
        }
        break;
      }
    }

    this._child = undefined;
    await unlink(STATE_FILE).catch(() => undefined);
    this.setState('disconnected');
    this.logger.info('VPN disconnected');
  }

  // ── Health check ─────────────────────────────────────────────────────────────

  private startHealthCheck(): void {
    this.stopHealthCheck();
    const sec = Math.max(2, getConfig().get<number>('vpn.healthCheckIntervalSec', 10));
    this._healthTimer = setInterval(() => void this.runHealthCheck(), sec * 1_000);
  }

  private stopHealthCheck(): void {
    if (this._healthTimer !== undefined) {
      clearInterval(this._healthTimer);
      this._healthTimer = undefined;
    }
  }

  private async runHealthCheck(): Promise<void> {
    const pid = this._child?.pid ?? (await readPid());
    if (!pid || isAlive(pid)) {
      return;
    }
    this.logger.warn('VPN health check: OpenVPN is no longer running');
    this.stopHealthCheck();
    await unlink(STATE_FILE).catch(() => undefined);
    this.setState('disconnected');
    void vscode.window.showWarningMessage('HTB VPN disconnected.');
  }

  // ── Lifecycle ────────────────────────────────────────────────────────────────

  private setState(state: VpnState): void {
    this._state = state;
    this._onStateChange.fire(state);
  }

  dispose(): void {
    // Only a direct child dies with the extension host. Elevated tunnels keep
    // running across window reloads and are re-attached by restore().
    if (this._child) {
      this._child.kill('SIGTERM');
    }
    this.stopHealthCheck();
    this.stopLogFilePoll();
    this._onStateChange.dispose();
  }
}
