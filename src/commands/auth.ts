import * as vscode from 'vscode';
import type { AuthService } from '../services/auth.js';
import type { HtbApiClient } from '../services/htbApi.js';
import type { VpnService } from '../services/vpn.js';
import type { StatusBarManager } from '../views/statusBar.js';
import type { Logger } from '../utils/logger.js';

export interface SessionHooks {
  /** Reload profile, machines and Sherlocks after sign-in / on refresh. */
  refreshAll: () => Promise<void>;
  /** Clear every view after sign-out. */
  clearAll: () => void;
}

export function registerAuthCommands(
  context: vscode.ExtensionContext,
  auth: AuthService,
  apiClient: HtbApiClient,
  vpn: VpnService,
  statusBar: StatusBarManager,
  hooks: SessionHooks,
  logger: Logger,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('htb.signIn', async () => {
      try {
        const profile = await auth.signIn(apiClient);
        if (!profile) {
          return; // cancelled
        }
        void vscode.window.showInformationMessage(`Signed in to Hack The Box as ${profile.name}.`);
        await hooks.refreshAll();
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        void vscode.window.showErrorMessage(msg);
        logger.error(`Sign in error: ${msg}`);
      }
    }),

    vscode.commands.registerCommand('htb.signOut', async () => {
      const confirm = await vscode.window.showWarningMessage(
        'Sign out of Hack The Box? Your App Token will be removed from VS Code.',
        { modal: true },
        'Sign Out',
      );
      if (confirm !== 'Sign Out') {
        return;
      }
      if (vpn.state === 'connected' || vpn.state === 'connecting') {
        await vpn.disconnect();
      }
      await auth.signOut();
      hooks.clearAll();
    }),

    vscode.commands.registerCommand('htb.refresh', async () => {
      if (!(await auth.isAuthenticated())) {
        void vscode.commands.executeCommand('htb.signIn');
        return;
      }
      await vscode.window.withProgress(
        { location: { viewId: 'htbCompanion.machines' }, title: 'Refreshing…' },
        () => hooks.refreshAll(),
      );
    }),

    vscode.commands.registerCommand('htb.vpn.connect', () => vpn.selectAndConnect()),
    vscode.commands.registerCommand('htb.vpn.disconnect', () => vpn.disconnect()),
    vscode.commands.registerCommand('htb.vpn.selectServer', () => vpn.selectAndConnect()),
  );

  vpn.onStateChange((state) => {
    if (state === 'connected' && vpn.currentServer) {
      statusBar.setVpnConnected(vpn.currentServer);
    } else if (state === 'connecting') {
      statusBar.setVpnConnecting();
    } else {
      statusBar.setVpnDisconnected(state === 'error');
    }
  });
}
