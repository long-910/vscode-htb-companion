import * as vscode from 'vscode';
import { readFile, writeFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import type { CommandHistoryService } from '../services/commandHistory.js';
import type { WorkspaceService } from '../services/workspace.js';
import { substituteTemplate } from '../services/workspace.js';
import type { EnumerationProvider } from '../views/enumPanel.js';
import type { CommandLogEntry } from '../types/findings.js';
import type { Logger } from '../utils/logger.js';

const PLACEHOLDER = /\{\{\s*\w+\s*\}\}/;

export function registerWriteupCommands(
  context: vscode.ExtensionContext,
  commandHistory: CommandHistoryService,
  enumProvider: EnumerationProvider,
  workspaceService: WorkspaceService,
  logger: Logger,
): void {
  const deps = { commandHistory, enumProvider, workspaceService, logger };
  context.subscriptions.push(
    vscode.commands.registerCommand('htb.writeup.draft', () => draftWriteup(deps)),
    vscode.commands.registerCommand('htb.writeup.exportMarkdown', () => exportMarkdown(deps)),
  );
}

interface Deps {
  commandHistory: CommandHistoryService;
  enumProvider: EnumerationProvider;
  workspaceService: WorkspaceService;
  logger: Logger;
}

async function resolveBoxDir(deps: Deps): Promise<string | undefined> {
  const dir = deps.commandHistory.currentBoxDir ?? (await deps.workspaceService.detectOpenBoxDir());
  if (!dir) {
    void vscode.window.showWarningMessage(
      'Open a box workspace first (right-click a machine → Open Box Workspace).',
    );
  }
  return dir;
}

export function formatCommands(entries: ReadonlyArray<CommandLogEntry>): string {
  if (entries.length === 0) {
    return '_No commands captured for this section._';
  }
  return entries
    .map((e) => `\`\`\`bash\n$ ${e.command}${e.output ? '\n' + e.output.trim() : ''}\n\`\`\``)
    .join('\n\n');
}

export async function buildWriteupVars(
  boxDir: string,
  deps: Deps,
): Promise<{ vars: Record<string, string>; retired: boolean | undefined; name: string }> {
  const meta = await deps.workspaceService.readBoxMeta(boxDir);

  let notes = '';
  try {
    notes = (await readFile(join(boxDir, 'notes.md'), 'utf-8')).trim();
  } catch {
    /* no notes */
  }

  const entries = [...deps.commandHistory.entries];
  const known = new Set(['recon', 'enumeration', 'foothold', 'privesc', 'loot']);
  const bySection = (tag: string) =>
    entries.filter((e) =>
      tag === 'other' ? !known.has(e.section ?? 'other') : (e.section ?? 'other') === tag,
    );

  const ports = deps.enumProvider.findings.filter((f) => f.type === 'port');
  const portTable =
    ports.length > 0
      ? [
          '| Port | Service | Version |',
          '|------|---------|---------|',
          ...ports.map((p) => {
            const svc = String(p.metadata?.['service'] ?? '');
            const ver = String(p.metadata?.['version'] ?? '');
            const cell = (s: string) => s.replace(/\|/g, '\\|');
            return `| ${cell(p.value)} | ${cell(svc)} | ${cell(ver)} |`;
          }),
        ].join('\n')
      : '_No port findings imported._';

  const vars: Record<string, string> = {
    BOX_NAME: meta.name ?? 'Unknown',
    OS: meta.os ?? 'Unknown',
    DIFFICULTY: meta.difficulty ?? 'Unknown',
    TARGET_IP: meta.ip ?? 'Unknown',
    SPAWN_TIME: meta.spawnedAt ?? '',
    OWN_DATE: new Date().toISOString().split('T')[0] ?? '',
    AI_SUMMARY: '_Summarise the attack path in two or three sentences._',
    NMAP_OUTPUT_FORMATTED: portTable,
    NMAP_COMMAND: formatCommands(bySection('recon')),
    COMMAND_LOG_RECON: formatCommands(bySection('recon')),
    COMMAND_LOG_ENUM: formatCommands(bySection('enumeration')),
    COMMAND_LOG_FOOTHOLD: formatCommands(bySection('foothold')),
    COMMAND_LOG_PRIVESC: formatCommands(bySection('privesc')),
    COMMAND_LOG_LOOT: formatCommands(bySection('loot')),
    COMMAND_LOG_OTHER: formatCommands(bySection('other')),
    USER_NOTES: notes || '_No notes captured yet._',
    USER_FLAG: '',
    ROOT_FLAG: '',
  };
  return { vars, retired: meta.retired, name: meta.name ?? 'writeup' };
}

async function exists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function draftWriteup(deps: Deps): Promise<void> {
  const boxDir = await resolveBoxDir(deps);
  if (!boxDir) {
    return;
  }
  const { vars } = await buildWriteupVars(boxDir, deps);
  const target = join(boxDir, 'writeup.md');
  const fresh = substituteTemplate(await deps.workspaceService.loadTemplate('writeup.md'), vars);

  let outPath = target;
  let content = fresh;
  if (await exists(target)) {
    const current = await readFile(target, 'utf-8');
    if (PLACEHOLDER.test(current)) {
      // Fill the remaining placeholders in place; everything you wrote stays.
      content = substituteTemplate(current, vars);
    } else {
      const choice = await vscode.window.showWarningMessage(
        'writeup.md has no placeholders left to fill. Write a fresh draft?',
        { modal: true },
        'Save as writeup-draft.md',
        'Overwrite writeup.md',
      );
      if (!choice) {
        return;
      }
      if (choice.startsWith('Save as')) {
        outPath = join(boxDir, 'writeup-draft.md');
      }
    }
  }

  await writeFile(outPath, content, 'utf-8');
  deps.logger.info(`Writeup drafted: ${outPath}`);
  const doc = await vscode.workspace.openTextDocument(outPath);
  await vscode.window.showTextDocument(doc, { preview: false });
}

async function exportMarkdown(deps: Deps): Promise<void> {
  const boxDir = await resolveBoxDir(deps);
  if (!boxDir) {
    return;
  }
  const { vars, retired, name } = await buildWriteupVars(boxDir, deps);

  if (retired !== true) {
    const ok = await vscode.window.showWarningMessage(
      `${name} is not marked as retired. Hack The Box does not allow publishing writeups for active machines — keep this export private until the machine retires.`,
      { modal: true },
      'Export for Private Use',
    );
    if (!ok) {
      return;
    }
  }

  const source = (await exists(join(boxDir, 'writeup.md')))
    ? await readFile(join(boxDir, 'writeup.md'), 'utf-8')
    : await deps.workspaceService.loadTemplate('writeup.md');
  const populated = substituteTemplate(source, vars);

  const uri = await vscode.window.showSaveDialog({
    defaultUri: vscode.Uri.file(join(boxDir, `${name}-writeup.md`)),
    filters: { Markdown: ['md'] },
    title: 'Export Writeup',
  });
  if (!uri) {
    return;
  }

  await writeFile(uri.fsPath, populated, 'utf-8');
  deps.logger.info(`Writeup exported: ${uri.fsPath}`);
  const doc = await vscode.workspace.openTextDocument(uri);
  await vscode.window.showTextDocument(doc, { preview: false });
}
