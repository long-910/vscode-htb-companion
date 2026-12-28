import * as vscode from 'vscode';
import { mkdir, writeFile, readFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import type { HtbMachine } from '../types/htb.js';
import { getWorkspaceRoot, getWorkspaceTemplate } from '../utils/config.js';
import type { Logger } from '../utils/logger.js';

export interface BoxMeta {
  id: number;
  name: string;
  os: string;
  difficulty: string;
  ip: string;
  retired: boolean;
  spawnedAt: string;
}

/** Keep box names safe as a single path segment on every OS. */
export function safeBoxName(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/^\.+/, '_')
    .trim();
  return cleaned.length > 0 ? cleaned.slice(0, 64) : 'box';
}

function expandHome(p: string): string {
  return p.startsWith('~') ? join(homedir(), p.slice(1)) : p;
}

async function ensureDir(p: string): Promise<void> {
  await mkdir(p, { recursive: true });
}

async function writeIfAbsent(p: string, content: string): Promise<void> {
  try {
    await access(p);
  } catch {
    await writeFile(p, content, 'utf-8');
  }
}

/** Replace {{ KEY }} placeholders; unknown keys are left untouched for later passes. */
export function substituteTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, key: string) => vars[key] ?? m);
}

export class WorkspaceService {
  constructor(
    private readonly extensionRoot: string,
    private readonly logger: Logger,
  ) {}

  async loadTemplate(name: string): Promise<string> {
    try {
      return await readFile(join(this.extensionRoot, 'resources', 'templates', name), 'utf-8');
    } catch {
      return '';
    }
  }

  async scaffoldBoxWorkspace(machine: HtbMachine, ip: string): Promise<string> {
    const root = expandHome(getWorkspaceRoot());
    const boxDir = join(root, safeBoxName(machine.name));
    const template = getWorkspaceTemplate();
    const spawnedAt = new Date().toISOString();

    this.logger.info(`Scaffolding workspace for ${machine.name} at ${boxDir}`);

    for (const d of this.getDirs(boxDir, template)) {
      await ensureDir(d);
    }

    const meta: BoxMeta = {
      id: machine.id,
      name: machine.name,
      os: machine.os,
      difficulty: machine.difficulty,
      ip,
      retired: machine.retired,
      spawnedAt,
    };
    // Keep the original spawn time if the workspace already exists.
    try {
      const prev = JSON.parse(await readFile(join(boxDir, '.htb', 'box.json'), 'utf-8')) as BoxMeta;
      meta.spawnedAt = prev.spawnedAt ?? spawnedAt;
      if (!ip && prev.ip) {
        meta.ip = prev.ip;
      }
    } catch {
      /* new workspace */
    }
    await writeFile(join(boxDir, '.htb', 'box.json'), JSON.stringify(meta, null, 2), 'utf-8');
    await writeIfAbsent(join(boxDir, '.htb', 'commands.jsonl'), '');
    await writeIfAbsent(join(boxDir, '.htb', 'findings.json'), '[]');

    // Only box metadata is filled in here; the command-log placeholders in
    // writeup.md are filled by "HTB: Draft Writeup".
    const vars: Record<string, string> = {
      BOX_NAME: machine.name,
      TARGET_IP: meta.ip || '<target ip>',
      OS: machine.os,
      DIFFICULTY: machine.difficulty,
      SPAWN_TIME: meta.spawnedAt,
    };

    const notesTpl = await this.loadTemplate('notes.md');
    await writeIfAbsent(join(boxDir, 'notes.md'), substituteTemplate(notesTpl, vars));

    if (template !== 'minimal') {
      const writeupTpl = await this.loadTemplate('writeup.md');
      await writeIfAbsent(join(boxDir, 'writeup.md'), substituteTemplate(writeupTpl, vars));
    }

    await this.writeVscodeFiles(boxDir, meta.ip, template);
    this.logger.info(`Workspace ready: ${boxDir}`);
    return boxDir;
  }

  private getDirs(boxDir: string, template: string): string[] {
    const dirs = [join(boxDir, '.htb'), join(boxDir, '.vscode')];
    if (template === 'minimal') {
      return dirs;
    }
    dirs.push(
      join(boxDir, 'scans', 'nmap'),
      join(boxDir, 'scans', 'web'),
      join(boxDir, 'scans', 'smb'),
      join(boxDir, 'loot'),
    );
    if (template === 'full') {
      dirs.push(join(boxDir, 'exploits'), join(boxDir, 'screenshots'));
    }
    return dirs;
  }

  private async writeVscodeFiles(boxDir: string, ip: string, template: string): Promise<void> {
    const tasksTpl = await this.loadTemplate('tasks.json');
    await writeIfAbsent(join(boxDir, '.vscode', 'tasks.json'), tasksTpl);

    await this.writeTargetEnv(boxDir, ip);

    if (template === 'minimal') {
      return;
    }
    const credsMd =
      '# Credentials\n\n| Username | Password | Service | Notes |\n|----------|----------|---------|-------|\n|          |          |         |       |\n';
    await writeIfAbsent(join(boxDir, 'loot', 'credentials.md'), credsMd);
  }

  /**
   * Point $HTB_TARGET at the machine's current IP. The IP changes on every
   * spawn, so this file is rewritten (other keys in it are preserved).
   */
  async writeTargetEnv(boxDir: string, ip: string): Promise<void> {
    const path = join(boxDir, '.vscode', 'settings.json');
    let settings: Record<string, unknown> = {};
    try {
      settings = JSON.parse(await readFile(path, 'utf-8')) as Record<string, unknown>;
    } catch {
      /* new or hand-edited (JSONC) file: only write it when it's new */
      try {
        await access(path);
        return;
      } catch {
        /* does not exist */
      }
    }
    delete settings['htb.targetIp']; // written by versions ≤ 0.6.0, not a real setting
    if (ip) {
      for (const os of ['linux', 'osx', 'windows']) {
        const key = `terminal.integrated.env.${os}`;
        const env = (settings[key] as Record<string, string> | undefined) ?? {};
        settings[key] = { ...env, HTB_TARGET: ip };
      }
    }
    await writeFile(path, JSON.stringify(settings, null, 2) + '\n', 'utf-8');
  }

  getBoxDir(machineName: string): string {
    return join(expandHome(getWorkspaceRoot()), safeBoxName(machineName));
  }

  /** The box directory of the open workspace, if it is an HTB Companion workspace. */
  async detectOpenBoxDir(): Promise<string | undefined> {
    for (const folder of vscode.workspace.workspaceFolders ?? []) {
      if (folder.uri.scheme !== 'file') {
        continue;
      }
      try {
        await access(join(folder.uri.fsPath, '.htb', 'box.json'));
        return folder.uri.fsPath;
      } catch {
        /* not a box workspace */
      }
    }
    return undefined;
  }

  async readBoxMeta(boxDir: string): Promise<Partial<BoxMeta>> {
    try {
      return JSON.parse(await readFile(join(boxDir, '.htb', 'box.json'), 'utf-8')) as BoxMeta;
    } catch {
      return {};
    }
  }

  async openBoxWorkspace(boxDir: string): Promise<void> {
    const uri = vscode.Uri.file(boxDir);
    await vscode.commands.executeCommand('vscode.openFolder', uri, { forceNewWindow: false });
  }
}
