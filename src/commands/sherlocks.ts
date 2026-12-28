import * as vscode from 'vscode';
import type { HtbApiClient } from '../services/htbApi.js';
import type { SherlocksProvider } from '../views/sherlocksTree.js';
import type { HtbSherlock } from '../types/htb.js';
import type { Logger } from '../utils/logger.js';

function sherlockFromArg(arg: unknown): HtbSherlock | undefined {
  if (typeof arg !== 'object' || arg === null) {
    return undefined;
  }
  const inner = (arg as { sherlock?: unknown }).sherlock;
  const candidate = (inner ?? arg) as HtbSherlock;
  return typeof candidate.id === 'number' && typeof candidate.name === 'string'
    ? candidate
    : undefined;
}

export function registerSherlocksCommands(
  context: vscode.ExtensionContext,
  apiClient: HtbApiClient,
  sherlocksProvider: SherlocksProvider,
  logger: Logger,
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('htb.sherlocks.refresh', () =>
      loadSherlocks(apiClient, sherlocksProvider, logger),
    ),

    vscode.commands.registerCommand('htb.sherlocks.open', async (arg?: unknown) => {
      const sherlock = sherlockFromArg(arg);
      if (sherlock) {
        await openSherlock(apiClient, sherlock, logger);
      }
    }),

    vscode.commands.registerCommand('htb.sherlocks.downloadFiles', async (arg?: unknown) => {
      const sherlock = sherlockFromArg(arg);
      if (sherlock) {
        await downloadSherlockFiles(apiClient, sherlock, logger);
      }
    }),
  );
}

export async function loadSherlocks(
  apiClient: HtbApiClient,
  provider: SherlocksProvider,
  logger: Logger,
): Promise<void> {
  provider.setLoading(true);
  try {
    const sherlocks = await apiClient.listSherlocks();
    provider.update(sherlocks);
    logger.info(`Loaded ${sherlocks.length} Sherlocks`);
  } catch (e) {
    provider.setLoading(false);
    logger.warn(`Failed to load Sherlocks: ${e instanceof Error ? e.message : String(e)}`);
  }
}

async function openSherlock(
  apiClient: HtbApiClient,
  sherlock: HtbSherlock,
  logger: Logger,
): Promise<void> {
  const pick = await vscode.window.showQuickPick(
    ['Download Files', 'Open in Browser', 'Copy Name'],
    {
      title: `${sherlock.name} — ${sherlock.difficulty} · ${sherlock.category}`,
      placeHolder: 'Select an action',
    },
  );

  if (pick === 'Download Files') {
    await downloadSherlockFiles(apiClient, sherlock, logger);
  } else if (pick === 'Open in Browser') {
    await vscode.env.openExternal(
      vscode.Uri.parse(`https://app.hackthebox.com/sherlocks/${encodeURIComponent(sherlock.name)}`),
    );
  } else if (pick === 'Copy Name') {
    await vscode.env.clipboard.writeText(sherlock.name);
    void vscode.window.showInformationMessage(`Copied: ${sherlock.name}`);
  }
}

async function downloadSherlockFiles(
  apiClient: HtbApiClient,
  sherlock: HtbSherlock,
  logger: Logger,
): Promise<void> {
  try {
    const url = await apiClient.getSherlockDownloadLink(sherlock.id);
    if (!url) {
      void vscode.window.showWarningMessage(`No download is available for ${sherlock.name}.`);
      return;
    }
    // The link is short-lived; hand it to the browser so the user chooses
    // where the (often large) archive goes.
    await vscode.env.openExternal(vscode.Uri.parse(url));
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    void vscode.window.showErrorMessage(`Could not get the download link: ${msg}`);
    logger.error(`downloadSherlockFiles: ${msg}`);
  }
}
