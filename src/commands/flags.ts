import * as vscode from 'vscode';
import type { HtbApiClient } from '../services/htbApi.js';
import type { StatusBarManager } from '../views/statusBar.js';
import type { ActiveMachineProvider } from '../views/machinesTree.js';
import type { Logger } from '../utils/logger.js';
import { normalizeFlag, validateFlag } from '../utils/flag.js';

export function registerFlagCommands(
  context: vscode.ExtensionContext,
  apiClient: HtbApiClient,
  statusBar: StatusBarManager,
  activeMachineProvider: ActiveMachineProvider,
  logger: Logger,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('htb.submitFlag', async (flagType?: unknown) => {
      const kind = flagType === 'user' || flagType === 'root' ? flagType : undefined;
      const active = await apiClient.getActiveMachine().catch(() => null);
      if (!active) {
        void vscode.window.showWarningMessage('No active machine. Spawn a machine first.');
        return;
      }

      const input = await vscode.window.showInputBox({
        title: `Submit ${kind ?? 'user/root'} flag — ${active.name}`,
        prompt: 'Paste the contents of user.txt or root.txt',
        password: true,
        ignoreFocusOut: true,
        placeHolder: '32 hex characters',
        validateInput: validateFlag,
      });
      if (!input) {
        return;
      }

      const rating = await vscode.window.showQuickPick(
        Array.from({ length: 10 }, (_, i) => String(i + 1)).map((n) => ({
          label: n,
          description: n === '1' ? 'Piece of cake' : n === '10' ? 'Brainfuck' : undefined,
        })),
        {
          title: 'How hard was it? (difficulty rating sent with the flag)',
          placeHolder: 'Press Escape to send the default rating (5)',
        },
      );
      const ratingNum = parseInt(rating?.label ?? '5', 10);

      try {
        const result = await apiClient.submitFlag(active.id, normalizeFlag(input), ratingNum);
        if (!result.success) {
          void vscode.window.showWarningMessage(`Flag rejected: ${result.message}`);
          return;
        }
        void vscode.window.showInformationMessage(`🎉 ${result.message}`);
        logger.info(`Flag accepted for ${active.name}`);
        const info = await apiClient.getMachineProfile(active.id).catch(() => null);
        const userOwned = info?.authUserInUserOwns ?? kind === 'user';
        const rootOwned = info?.authUserInRootOwns ?? kind === 'root';
        activeMachineProvider.update(active, userOwned, rootOwned);
        statusBar.showFlagProgress(userOwned, rootOwned);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        void vscode.window.showErrorMessage(`Flag submission failed: ${msg}`);
        logger.error(`submitFlag: ${msg}`);
      }
    }),
  );
}
