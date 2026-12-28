import * as vscode from 'vscode';
import { join } from 'node:path';
import { HtbApiClient } from './services/htbApi.js';
import { AuthService } from './services/auth.js';
import { WorkspaceService } from './services/workspace.js';
import { VpnService } from './services/vpn.js';
import { CommandHistoryService } from './services/commandHistory.js';
import { registerTerminalWatcher } from './services/terminalWatcher.js';
import { StatusBarManager } from './views/statusBar.js';
import {
  ProfileProvider,
  ActiveMachineProvider,
  MachinesListProvider,
  RetiredMachinesProvider,
  StartingPointProvider,
  RecentBoxesProvider,
} from './views/machinesTree.js';
import { EnumerationProvider } from './views/enumPanel.js';
import { registerAuthCommands } from './commands/auth.js';
import { registerMachineCommands, type MachineViews } from './commands/machines.js';
import { registerFlagCommands } from './commands/flags.js';
import { registerEnumCommands } from './commands/enum.js';
import { registerAiCommands } from './commands/ai.js';
import { registerWriteupCommands } from './commands/writeup.js';
import { registerPwnboxCommands } from './commands/pwnbox.js';
import { registerSherlocksCommands, loadSherlocks } from './commands/sherlocks.js';
import { SherlocksProvider } from './views/sherlocksTree.js';
import { AiService } from './services/ai.js';
import { createLogger } from './utils/logger.js';
import type { HtbActiveMachine } from './types/htb.js';

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const logger = createLogger('HTB Companion');
  context.subscriptions.push({ dispose: () => logger.dispose() });
  const version = String(
    (context.extension.packageJSON as { version?: string }).version ?? '0.0.0',
  );
  logger.info(`HTB Companion ${version} activating…`);

  // ── Services ──────────────────────────────────────────────────────────────
  const auth = new AuthService(context.secrets, logger);
  const apiClient = new HtbApiClient(
    () => auth.getToken(),
    logger,
    `vscode-htb-companion/${version}`,
  );
  const workspaceService = new WorkspaceService(context.extensionPath, logger);
  const vpn = new VpnService(logger);
  context.subscriptions.push({ dispose: () => vpn.dispose() });

  const commandHistory = new CommandHistoryService(logger);
  commandHistory.registerCaptureCommand(context);

  // ── Views ─────────────────────────────────────────────────────────────────
  const statusBar = new StatusBarManager(context);
  const profileProvider = new ProfileProvider();
  const views: MachineViews = {
    active: new ActiveMachineProvider(),
    list: new MachinesListProvider(),
    retired: new RetiredMachinesProvider(),
    startingPoint: new StartingPointProvider(),
    recent: new RecentBoxesProvider(),
  };
  const enumProvider = new EnumerationProvider();
  const sherlocksProvider = new SherlocksProvider();

  views.recent.update(context.globalState.get<string[]>('htb.recentBoxes', []));

  context.subscriptions.push(
    vscode.window.registerTreeDataProvider('htbCompanion.profile', profileProvider),
    vscode.window.registerTreeDataProvider('htbCompanion.activeMachine', views.active),
    vscode.window.registerTreeDataProvider('htbCompanion.machines', views.list),
    vscode.window.registerTreeDataProvider('htbCompanion.retired', views.retired),
    vscode.window.registerTreeDataProvider('htbCompanion.startingPoint', views.startingPoint),
    vscode.window.registerTreeDataProvider('htbCompanion.recentBoxes', views.recent),
    vscode.window.registerTreeDataProvider('htbCompanion.enumeration', enumProvider),
    vscode.window.registerTreeDataProvider('htbCompanion.sherlocks', sherlocksProvider),
    vscode.commands.registerCommand('htb.showLog', () => logger.show()),
  );

  const setSignedIn = (v: boolean) =>
    void vscode.commands.executeCommand('setContext', 'htb.signedIn', v);
  const setHasActive = (m: HtbActiveMachine | null) =>
    void vscode.commands.executeCommand('setContext', 'htb.hasActiveMachine', !!m);

  /** Bind command history + findings to the open box workspace (or the active box). */
  const bindBoxWorkspace = async (active: HtbActiveMachine | null) => {
    const openDir = await workspaceService.detectOpenBoxDir();
    const boxDir = openDir ?? (active ? workspaceService.getBoxDir(active.name) : undefined);
    if (!boxDir) {
      return;
    }
    if (commandHistory.currentBoxDir !== boxDir) {
      commandHistory.setWorkspace(boxDir);
      await enumProvider.attach(join(boxDir, '.htb', 'findings.json'));
    }
    // A respawned machine gets a new IP: keep $HTB_TARGET in the workspace current.
    if (openDir && active?.ip) {
      const meta = await workspaceService.readBoxMeta(openDir);
      if (meta.id === active.id && meta.ip !== active.ip) {
        await workspaceService.writeTargetEnv(openDir, active.ip);
        logger.info(`Updated HTB_TARGET for ${active.name} to ${active.ip}`);
      }
    }
  };

  const refreshAll = async () => {
    const profile = await apiClient.verifyToken();
    setSignedIn(true);
    statusBar.showProfile(profile);
    profileProvider.update(profile);

    const [active, machines, retiredPage1, sp1, sp2, sp3] = await Promise.all([
      apiClient.getActiveMachine().catch(() => null),
      apiClient.listActiveMachines().catch(() => []),
      apiClient.listRetiredMachines(1).catch(() => []),
      apiClient.getStartingPoint(1).catch(() => []),
      apiClient.getStartingPoint(2).catch(() => []),
      apiClient.getStartingPoint(3).catch(() => []),
    ]);

    views.list.update(machines);
    views.retired.loadPage(retiredPage1, 1, retiredPage1.length >= 20);
    views.startingPoint.update(1, sp1);
    views.startingPoint.update(2, sp2);
    views.startingPoint.update(3, sp3);
    setHasActive(active);

    if (active) {
      const info = await apiClient.getMachineProfile(active.id).catch(() => null);
      const userOwned = info?.authUserInUserOwns ?? false;
      const rootOwned = info?.authUserInRootOwns ?? false;
      views.active.update(active, userOwned, rootOwned);
      statusBar.showActiveMachine(active);
      statusBar.showFlagProgress(userOwned, rootOwned);
    } else {
      views.active.update(null);
      statusBar.hideActiveMachine();
    }
    await bindBoxWorkspace(active);
    void loadSherlocks(apiClient, sherlocksProvider, logger);
  };

  const clearAll = () => {
    setSignedIn(false);
    setHasActive(null);
    statusBar.showSignedOut();
    profileProvider.update(undefined);
    views.active.update(null);
    views.list.update([], false);
    views.retired.reset();
    views.startingPoint.reset();
    sherlocksProvider.clear();
  };

  // ── Commands ──────────────────────────────────────────────────────────────
  registerAuthCommands(context, auth, apiClient, vpn, statusBar, { refreshAll, clearAll }, logger);
  registerMachineCommands(context, apiClient, workspaceService, vpn, statusBar, views, logger);
  registerFlagCommands(context, apiClient, statusBar, views.active, logger);
  registerEnumCommands(
    context,
    enumProvider,
    logger,
    () => views.active.activeMachine?.ip,
    () => views.active.activeMachine?.name,
  );
  registerAiCommands(
    context,
    new AiService(),
    enumProvider,
    views.active,
    commandHistory,
    apiClient,
    logger,
  );
  registerWriteupCommands(context, commandHistory, enumProvider, workspaceService, logger);
  registerPwnboxCommands(context, apiClient, logger);
  registerSherlocksCommands(context, apiClient, sherlocksProvider, logger);
  registerTerminalWatcher(context, enumProvider, commandHistory, logger);

  // ── Restore session (in the background so activation stays fast) ─────────
  setSignedIn(false);
  void (async () => {
    await vpn.restore();
    await bindBoxWorkspace(null);
    const profile = await auth.restoreSession(apiClient);
    if (profile) {
      try {
        await refreshAll();
      } catch (e) {
        logger.warn(`Initial refresh failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    logger.info('HTB Companion ready.');
  })();
}

export function deactivate(): void {
  // Cleanup is handled via context.subscriptions
}
