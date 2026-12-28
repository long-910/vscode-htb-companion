import * as vscode from 'vscode';
import { AiService, buildContextPayload } from '../services/ai.js';
import type { BoxContext } from '../services/ai.js';
import type { EnumerationProvider } from '../views/enumPanel.js';
import type { ActiveMachineProvider } from '../views/machinesTree.js';
import type { CommandHistoryService } from '../services/commandHistory.js';
import type { HtbApiClient } from '../services/htbApi.js';
import type { Logger } from '../utils/logger.js';

export function registerAiCommands(
  context: vscode.ExtensionContext,
  aiService: AiService,
  enumProvider: EnumerationProvider,
  activeMachineProvider: ActiveMachineProvider,
  commandHistory: CommandHistoryService,
  apiClient: HtbApiClient,
  logger: Logger,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('htb.ai.suggestNext', async () => {
      const ctx = await buildBoxContext(
        activeMachineProvider,
        enumProvider,
        commandHistory,
        apiClient,
      );
      const prompt =
        'Based on the current enumeration findings and commands already run, ' +
        'what should I investigate next?';
      await runAiQuery(prompt, ctx, aiService, context, logger);
    }),

    vscode.commands.registerCommand('htb.ai.analyzeOutput', async () => {
      const editor = vscode.window.activeTextEditor;
      const selected = editor?.document.getText(editor.selection) ?? '';
      let clipText = '';
      try {
        clipText = await vscode.env.clipboard.readText();
      } catch {
        clipText = '';
      }
      const text = selected.trim() || clipText;
      if (!text.trim()) {
        void vscode.window.showWarningMessage(
          'Select text in the editor or copy tool output to clipboard first.',
        );
        return;
      }
      const ctx = await buildBoxContext(
        activeMachineProvider,
        enumProvider,
        commandHistory,
        apiClient,
      );
      const prompt = `Analyze the following tool output and describe any interesting findings:\n\n${text}`;
      await runAiQuery(prompt, ctx, aiService, context, logger);
    }),

    vscode.commands.registerCommand('htb.ai.askContext', async () => {
      const question = await vscode.window.showInputBox({
        title: 'Ask about current box',
        prompt: 'What do you want to know?',
        ignoreFocusOut: true,
      });
      if (!question) {
        return;
      }
      const ctx = await buildBoxContext(
        activeMachineProvider,
        enumProvider,
        commandHistory,
        apiClient,
      );
      await runAiQuery(question, ctx, aiService, context, logger);
    }),

    vscode.commands.registerCommand('htb.ai.setHintLevel', async () => {
      const levels = [
        { label: 'nudge', description: 'Guiding question only — no techniques revealed' },
        { label: 'tactic', description: 'High-level approach without specific exploits' },
        { label: 'ttp', description: 'MITRE ATT&CK techniques with brief reasoning' },
        { label: 'poc', description: 'Concrete PoC / command — may spoil the box' },
      ];
      const pick = await vscode.window.showQuickPick(levels, {
        title: 'Set AI Hint Level',
        placeHolder: 'Select how explicit AI hints should be',
      });
      if (!pick) {
        return;
      }
      await vscode.workspace
        .getConfiguration('htb.ai')
        .update('hintLevel', pick.label, vscode.ConfigurationTarget.Global);
      void vscode.window.showInformationMessage(`AI hint level set to: ${pick.label}`);
      logger.info(`AI hint level changed to: ${pick.label}`);
    }),
  );
}

// ─── Helpers ───────────────────────────────────────────────────────────────────

async function buildBoxContext(
  activeMachineProvider: ActiveMachineProvider,
  enumProvider: EnumerationProvider,
  commandHistory: CommandHistoryService,
  apiClient: HtbApiClient,
): Promise<BoxContext> {
  const machine = activeMachineProvider.activeMachine ?? null;
  const machineInfo = machine
    ? await apiClient.getMachineProfile(machine.id).catch(() => null)
    : null;

  return {
    machine,
    machineInfo,
    findings: enumProvider.findings,
    recentCommands: commandHistory.getRecent(30),
  };
}

async function runAiQuery(
  prompt: string,
  ctx: BoxContext,
  aiService: AiService,
  context: vscode.ExtensionContext,
  logger: Logger,
): Promise<void> {
  await vscode.window.withProgress(
    {
      location: vscode.ProgressLocation.Notification,
      title: 'HTB AI: thinking…',
      cancellable: true,
    },
    async (_progress, token) => {
      try {
        const result = await aiService.ask(prompt, ctx, context, token);
        if (result !== null) {
          await showAiResult(result);
          logger.info('AI response received');
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        void vscode.window.showErrorMessage(`AI request failed: ${msg}`);
        logger.error(`AI request failed: ${msg}`);
      }
    },
  );
}

async function showAiResult(result: string): Promise<void> {
  // Shown as an untitled Markdown document: renders code blocks, is easy to
  // copy into notes, and is never saved unless you choose to.
  const level = vscode.workspace.getConfiguration('htb.ai').get<string>('hintLevel', 'nudge');
  const doc = await vscode.workspace.openTextDocument({
    language: 'markdown',
    content: `# HTB AI Hint (${level})\n\n${result.trim()}\n`,
  });
  await vscode.window.showTextDocument(doc, {
    viewColumn: vscode.ViewColumn.Beside,
    preview: true,
  });
}

export { buildContextPayload };
