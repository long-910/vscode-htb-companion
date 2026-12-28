import * as vscode from 'vscode';
import type { EnumerationProvider } from '../views/enumPanel.js';
import { importOutputToFindings } from '../views/enumPanel.js';
import type { CommandHistoryService } from './commandHistory.js';
import type { Logger } from '../utils/logger.js';

/** Tools whose output the enumeration parsers understand. */
const WATCHED_TOOL = /^\s*(?:sudo\s+)?(nmap|gobuster|ffuf)\b/;
const MAX_CAPTURE_CHARS = 2_000_000;

function sectionFor(tool: string): string {
  return tool === 'nmap' ? 'recon' : 'enumeration';
}

/**
 * Uses VS Code terminal shell integration to pick up nmap / gobuster / ffuf
 * runs automatically: the command is logged for the writeup and its output
 * is parsed into the Enumeration view.
 *
 * Requires shell integration (bash, zsh, fish, pwsh) and a trusted workspace.
 */
export function registerTerminalWatcher(
  context: vscode.ExtensionContext,
  enumProvider: EnumerationProvider,
  commandHistory: CommandHistoryService,
  logger: Logger,
): void {
  const buffers = new Map<vscode.TerminalShellExecution, Promise<string>>();

  const enabled = () =>
    vscode.workspace.isTrusted &&
    vscode.workspace.getConfiguration('htb').get<boolean>('enum.autoImportFromTerminal', true);

  context.subscriptions.push(
    vscode.window.onDidStartTerminalShellExecution((e) => {
      if (!enabled() || !WATCHED_TOOL.test(e.execution.commandLine.value)) {
        return;
      }
      const stream = e.execution.read();
      buffers.set(
        e.execution,
        (async () => {
          let out = '';
          for await (const chunk of stream) {
            if (out.length < MAX_CAPTURE_CHARS) {
              out += chunk;
            }
          }
          return out;
        })(),
      );
    }),

    vscode.window.onDidEndTerminalShellExecution(async (e) => {
      const line = e.execution.commandLine.value.trim();
      if (line) {
        commandHistory.noteTerminalCommand(line);
      }
      const pending = buffers.get(e.execution);
      if (!pending) {
        return;
      }
      buffers.delete(e.execution);
      const commandLine = e.execution.commandLine.value.trim();
      const tool = WATCHED_TOOL.exec(commandLine)?.[1] ?? 'other';
      try {
        const output = await pending;
        const cwd = e.execution.cwd?.fsPath ?? '';
        await commandHistory.capture(commandLine, cwd, undefined, e.exitCode, sectionFor(tool));
        const added = await importOutputToFindings(output, enumProvider);
        if (added > 0) {
          void vscode.window.setStatusBarMessage(
            `$(check) HTB: ${added} new finding(s) from ${tool}`,
            5_000,
          );
        }
        logger.info(`Auto-imported ${added} finding(s) from terminal (${tool})`);
      } catch (err) {
        logger.warn(
          `Terminal auto-import failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }),
  );
}
