import * as vscode from 'vscode';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { HtbApiClient } from '../services/htbApi.js';
import type { Logger } from '../utils/logger.js';

const SSH_CONFIG_PATH = join(homedir(), '.ssh', 'config');
const HOST_ALIAS = 'htb-pwnbox';

export function registerPwnboxCommands(
  context: vscode.ExtensionContext,
  apiClient: HtbApiClient,
  logger: Logger,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand(
      'htb.pwnbox.configSsh',
      () => void configurePwnboxSsh(apiClient, logger),
    ),
  );
}

async function configurePwnboxSsh(apiClient: HtbApiClient, logger: Logger): Promise<void> {
  let pwnbox: Awaited<ReturnType<HtbApiClient['getPwnboxStatus']>>;
  try {
    pwnbox = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Notification, title: 'HTB: Fetching Pwnbox info…' },
      () => apiClient.getPwnboxStatus(),
    );
  } catch (e) {
    void vscode.window.showErrorMessage(
      `Failed to get Pwnbox status: ${e instanceof Error ? e.message : String(e)}`,
    );
    return;
  }

  if (pwnbox.status !== 'running') {
    void vscode.window.showWarningMessage(
      `Pwnbox is not running (status: ${pwnbox.status}). Start it on HTB and try again.`,
    );
    return;
  }

  const block = buildSshBlock(pwnbox.hostname, pwnbox.username);
  await upsertSshConfig(block);
  logger.info(`Pwnbox SSH config written: ${HOST_ALIAS} → ${pwnbox.hostname}`);

  const choice = await vscode.window.showInformationMessage(
    `Pwnbox SSH config saved (Host: ${HOST_ALIAS}, User: ${pwnbox.username}, ${pwnbox.hostname}). Open with Remote-SSH?`,
    'Connect',
    'Copy SSH Command',
    'Dismiss',
  );

  if (choice === 'Connect') {
    if (!vscode.extensions.getExtension('ms-vscode-remote.remote-ssh')) {
      void vscode.window.showWarningMessage(
        'Install the "Remote - SSH" extension to connect from VS Code, or run "ssh htb-pwnbox" in a terminal.',
      );
      return;
    }
    await vscode.commands.executeCommand('opensshremotes.openEmptyWindow', {
      hostName: HOST_ALIAS,
    });
  } else if (choice === 'Copy SSH Command') {
    await vscode.env.clipboard.writeText(`ssh ${HOST_ALIAS}`);
    void vscode.window.showInformationMessage('SSH command copied to clipboard.');
  }
}

const BEGIN = '# >>> htb-pwnbox (managed by HTB Companion) >>>';
const END = '# <<< htb-pwnbox <<<';

function buildSshBlock(hostname: string, username: string): string {
  return [
    BEGIN,
    `Host ${HOST_ALIAS}`,
    `    HostName ${hostname}`,
    `    User ${username}`,
    // Pwnbox instances are recreated with new host keys; don't pollute known_hosts.
    `    StrictHostKeyChecking no`,
    `    UserKnownHostsFile /dev/null`,
    END,
  ].join('\n');
}

/** Replace (or add) the managed block, leaving the rest of ~/.ssh/config untouched. */
export function mergeSshConfig(existing: string, block: string): string {
  const lines = existing.split(/\r?\n/);
  const out: string[] = [];
  let skipping = false;
  let legacy = false;
  for (const line of lines) {
    if (line === BEGIN) {
      skipping = true;
      continue;
    }
    if (skipping) {
      if (line === END) {
        skipping = false;
      }
      continue;
    }
    // Blocks written by v0.6.0 and earlier had no end marker.
    if (line === '# HTB Pwnbox — managed by HTB Companion') {
      continue;
    }
    if (/^Host\s+htb-pwnbox\s*$/.test(line)) {
      legacy = true;
      continue;
    }
    if (legacy) {
      if (/^\s+\S/.test(line) || line.trim() === '') {
        continue;
      }
      legacy = false;
    }
    out.push(line);
  }
  const cleaned = out.join('\n').trimEnd();
  return (cleaned ? cleaned + '\n\n' : '') + block + '\n';
}

async function upsertSshConfig(block: string): Promise<void> {
  let existing = '';
  try {
    existing = await readFile(SSH_CONFIG_PATH, 'utf-8');
  } catch {
    /* file may not exist */
  }
  await mkdir(join(homedir(), '.ssh'), { recursive: true, mode: 0o700 });
  await writeFile(SSH_CONFIG_PATH, mergeSshConfig(existing, block), {
    encoding: 'utf-8',
    mode: 0o600,
  });
}
