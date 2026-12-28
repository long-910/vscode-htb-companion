import * as vscode from 'vscode';
import type { HtbApiClient } from '../services/htbApi.js';
import type { WorkspaceService } from '../services/workspace.js';
import type { VpnService } from '../services/vpn.js';
import type { StatusBarManager } from '../views/statusBar.js';
import {
  machineFromArg,
  type ActiveMachineProvider,
  type MachinesListProvider,
  type RecentBoxesProvider,
  type RetiredMachinesProvider,
  type StartingPointProvider,
} from '../views/machinesTree.js';
import type { Logger } from '../utils/logger.js';
import type { HtbMachine } from '../types/htb.js';
import { getConfig } from '../utils/config.js';

export interface MachineViews {
  active: ActiveMachineProvider;
  list: MachinesListProvider;
  retired: RetiredMachinesProvider;
  startingPoint: StartingPointProvider;
  recent: RecentBoxesProvider;
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

async function pickMachine(views: MachineViews, title: string): Promise<HtbMachine | undefined> {
  const all = [...views.list.machines, ...views.retired.machines, ...views.startingPoint.machines];
  const seen = new Set<number>();
  const unique = all.filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true)));
  if (unique.length === 0) {
    void vscode.window.showInformationMessage('Sign in first so the machine list can load.');
    return undefined;
  }
  const pick = await vscode.window.showQuickPick(
    unique.map((m) => ({
      label: m.name,
      description: `${m.difficulty} · ${m.os}${m.retired ? ' · retired' : ''}`,
      machine: m,
    })),
    { title, placeHolder: 'Type to search machines', matchOnDescription: true },
  );
  return pick?.machine;
}

/** Polls /machine/active until the instance has an IP (spawning takes ~30–90 s). */
async function waitForIp(
  apiClient: HtbApiClient,
  token: vscode.CancellationToken,
): Promise<Awaited<ReturnType<HtbApiClient['getActiveMachine']>>> {
  for (let i = 0; i < 40 && !token.isCancellationRequested; i++) {
    const active = await apiClient.getActiveMachine().catch(() => null);
    if (active?.ip) {
      return active;
    }
    await new Promise((r) => setTimeout(r, 5_000));
  }
  return apiClient.getActiveMachine().catch(() => null);
}

export function registerMachineCommands(
  context: vscode.ExtensionContext,
  apiClient: HtbApiClient,
  workspaceService: WorkspaceService,
  vpn: VpnService,
  statusBar: StatusBarManager,
  views: MachineViews,
  logger: Logger,
): void {
  const openWorkspaceFor = async (machine: HtbMachine) => {
    const active = await apiClient.getActiveMachine().catch(() => null);
    const ip = active && active.id === machine.id ? active.ip : (machine.ip ?? '');
    const boxDir = await workspaceService.scaffoldBoxWorkspace(machine, ip);
    views.recent.addBox(machine.name);
    await context.globalState.update('htb.recentBoxes', [...views.recent.boxes]);
    await workspaceService.openBoxWorkspace(boxDir);
  };

  context.subscriptions.push(
    vscode.commands.registerCommand('htb.spawnMachine', async (arg?: unknown) => {
      const machine = machineFromArg(arg) ?? (await pickMachine(views, 'Spawn which machine?'));
      if (!machine) {
        return;
      }
      const current = await apiClient.getActiveMachine().catch(() => null);
      if (current && current.id !== machine.id) {
        const replace = await vscode.window.showWarningMessage(
          `${current.name} is already running. HTB allows one active machine — terminate it and spawn ${machine.name}?`,
          { modal: true },
          'Terminate & Spawn',
        );
        if (replace !== 'Terminate & Spawn') {
          return;
        }
        try {
          await apiClient.terminateMachine(current.id);
        } catch (e) {
          void vscode.window.showErrorMessage(`Terminate failed: ${errMsg(e)}`);
          return;
        }
      } else {
        const confirm = await vscode.window.showInformationMessage(
          `Spawn ${machine.name} (${machine.difficulty}, ${machine.os})?`,
          { modal: true },
          'Spawn',
        );
        if (confirm !== 'Spawn') {
          return;
        }
      }

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `Spawning ${machine.name}…`,
          cancellable: true,
        },
        async (progress, token) => {
          try {
            const message = await apiClient.spawnMachine(machine.id);
            if (message) {
              progress.report({ message });
            }
            progress.report({ message: 'Waiting for an IP address…' });
            const active = await waitForIp(apiClient, token);
            views.active.update(active);
            if (active) {
              statusBar.showActiveMachine(active);
              statusBar.showFlagProgress(machine.authUserInUserOwns, machine.authUserInRootOwns);
              views.active.update(active, machine.authUserInUserOwns, machine.authUserInRootOwns);
            }
            const choice = await vscode.window.showInformationMessage(
              active?.ip
                ? `${machine.name} is up at ${active.ip}.`
                : `${machine.name} is spawning; the IP will appear in the Active Machine view.`,
              'Open Workspace',
              'Copy IP',
            );
            if (choice === 'Open Workspace') {
              await openWorkspaceFor({ ...machine, ip: active?.ip });
            } else if (choice === 'Copy IP' && active?.ip) {
              await vscode.env.clipboard.writeText(active.ip);
            }
          } catch (e) {
            void vscode.window.showErrorMessage(`Spawn failed: ${errMsg(e)}`);
            logger.error(`spawnMachine: ${errMsg(e)}`);
          }
        },
      );
    }),

    vscode.commands.registerCommand('htb.terminateMachine', async () => {
      const active = await apiClient.getActiveMachine().catch(() => null);
      if (!active) {
        void vscode.window.showInformationMessage('No active machine to terminate.');
        return;
      }
      const confirm = await vscode.window.showWarningMessage(
        `Terminate ${active.name}?`,
        { modal: true },
        'Terminate',
      );
      if (confirm !== 'Terminate') {
        return;
      }
      try {
        const message = await apiClient.terminateMachine(active.id);
        views.active.update(null);
        statusBar.hideActiveMachine();
        void vscode.window.showInformationMessage(message ?? `${active.name} terminated.`);
        if (getConfig().get<boolean>('vpn.autoDisconnectOnTerminate', false)) {
          await vpn.disconnect();
        }
      } catch (e) {
        void vscode.window.showErrorMessage(`Terminate failed: ${errMsg(e)}`);
      }
    }),

    vscode.commands.registerCommand('htb.resetMachine', async () => {
      const active = await apiClient.getActiveMachine().catch(() => null);
      if (!active) {
        void vscode.window.showInformationMessage('No active machine to reset.');
        return;
      }
      const confirm = await vscode.window.showWarningMessage(
        `Reset ${active.name}? This reverts the machine to its initial state.`,
        { modal: true },
        'Reset',
      );
      if (confirm !== 'Reset') {
        return;
      }
      try {
        const message = await apiClient.resetMachine(active.id);
        void vscode.window.showInformationMessage(message ?? `${active.name} reset requested.`);
      } catch (e) {
        void vscode.window.showErrorMessage(`Reset failed: ${errMsg(e)}`);
      }
    }),

    vscode.commands.registerCommand('htb.openBoxWorkspace', async (arg?: unknown) => {
      let machine = machineFromArg(arg);
      if (!machine) {
        const active = await apiClient.getActiveMachine().catch(() => null);
        machine = active
          ? (views.list.machines.find((m) => m.id === active.id) ??
            (await apiClient.getMachineProfile(active.id).catch(() => undefined)))
          : await pickMachine(views, 'Open the workspace for which machine?');
      }
      if (!machine) {
        return;
      }
      try {
        await openWorkspaceFor(machine);
      } catch (e) {
        void vscode.window.showErrorMessage(`Failed to open workspace: ${errMsg(e)}`);
        logger.error(`openBoxWorkspace: ${errMsg(e)}`);
      }
    }),

    vscode.commands.registerCommand('htb.openRecentBox', async (name?: unknown) => {
      if (typeof name !== 'string') {
        return;
      }
      const dir = workspaceService.getBoxDir(name);
      try {
        await vscode.workspace.fs.stat(vscode.Uri.file(dir));
      } catch {
        void vscode.window.showWarningMessage(`Workspace folder not found: ${dir}`);
        return;
      }
      await workspaceService.openBoxWorkspace(dir);
    }),

    vscode.commands.registerCommand('htb.copyTargetIp', async () => {
      const active = await apiClient.getActiveMachine().catch(() => null);
      if (!active?.ip) {
        void vscode.window.showWarningMessage('No active machine with an IP address.');
        return;
      }
      await vscode.env.clipboard.writeText(active.ip);
      void vscode.window.showInformationMessage(`Copied ${active.ip} to clipboard.`);
    }),

    vscode.commands.registerCommand('htb.openMachineInBrowser', async (arg?: unknown) => {
      const machine = machineFromArg(arg) ?? (await pickMachine(views, 'Open which machine?'));
      if (!machine) {
        return;
      }
      const url = `https://app.hackthebox.com/machines/${encodeURIComponent(machine.name)}`;
      void vscode.env.openExternal(vscode.Uri.parse(url));
    }),

    vscode.commands.registerCommand('htb.machines.loadMoreRetired', async () => {
      try {
        const nextPage = views.retired.currentPage + 1;
        const machines = await apiClient.listRetiredMachines(nextPage);
        views.retired.loadPage(machines, nextPage, machines.length >= 20);
      } catch (e) {
        void vscode.window.showErrorMessage(`Failed to load more: ${errMsg(e)}`);
      }
    }),
  );
}
