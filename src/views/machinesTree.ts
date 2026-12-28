import * as vscode from 'vscode';
import type { HtbMachine, HtbProfile, HtbActiveMachine } from '../types/htb.js';

function escapeMd(s: string): string {
  return s.replace(/[\\`*_{}[\]()#+\-.!|<>]/g, '\\$&');
}

// ─── Tree Items ────────────────────────────────────────────────────────────────

class ProfileItem extends vscode.TreeItem {
  constructor(public readonly profile: HtbProfile) {
    super(profile.name, vscode.TreeItemCollapsibleState.None);
    this.description = profile.rank ?? profile.subscription.toUpperCase();
    this.iconPath = new vscode.ThemeIcon('account');
    const md = new vscode.MarkdownString();
    md.appendMarkdown(`**${escapeMd(profile.name)}**`);
    if (profile.rank) {
      md.appendMarkdown(` — ${escapeMd(profile.rank)}`);
    }
    md.appendMarkdown('\n\n');
    if (profile.ownership !== undefined || profile.points !== undefined) {
      md.appendMarkdown(
        `Ownership: ${profile.ownership ?? '?'}% | Points: ${profile.points ?? '?'}\n\n`,
      );
    }
    md.appendMarkdown(`Subscription: ${profile.subscription}`);
    this.tooltip = md;
    this.contextValue = 'htbProfile';
  }
}

class ActiveMachineItem extends vscode.TreeItem {
  constructor(
    public readonly machine: HtbActiveMachine,
    public readonly userOwned: boolean,
    public readonly rootOwned: boolean,
  ) {
    super(machine.name, vscode.TreeItemCollapsibleState.Expanded);
    this.description = machine.ip || 'IP pending…';
    this.iconPath = new vscode.ThemeIcon('target');
    this.tooltip = `${machine.name} — ${machine.ip || 'IP pending'}`;
    this.contextValue = 'htbActiveMachine';
  }
}

class FlagStatusItem extends vscode.TreeItem {
  constructor(type: 'user' | 'root', owned: boolean) {
    const label = type === 'user' ? 'User Flag' : 'Root Flag';
    super(label, vscode.TreeItemCollapsibleState.None);
    this.description = owned ? '✓ owned' : '✗ pending';
    this.iconPath = new vscode.ThemeIcon(
      owned ? 'pass-filled' : 'circle-outline',
      owned
        ? new vscode.ThemeColor('testing.iconPassed')
        : new vscode.ThemeColor('testing.iconQueued'),
    );
    this.contextValue = owned ? `htbFlag${type}Owned` : `htbFlag${type}Pending`;
    if (!owned) {
      this.command = { command: 'htb.submitFlag', title: 'Submit Flag', arguments: [type] };
    }
  }
}

class ExpiryItem extends vscode.TreeItem {
  constructor(expiresAt: string) {
    const expiry = new Date(expiresAt);
    const diffMs = expiry.getTime() - Date.now();
    const diffH = Math.floor(diffMs / 3_600_000);
    const diffM = Math.floor((diffMs % 3_600_000) / 60_000);
    const label = diffMs > 0 ? `Expires in ${diffH}h ${diffM}m` : `Expired ${Math.abs(diffH)}h ago`;
    super(label, vscode.TreeItemCollapsibleState.None);
    this.iconPath = new vscode.ThemeIcon('clock');
    this.contextValue = 'htbExpiry';
  }
}

class PlaceholderItem extends vscode.TreeItem {
  constructor(label: string, iconId = 'info', command?: string) {
    super(label, vscode.TreeItemCollapsibleState.None);
    this.iconPath = new vscode.ThemeIcon(iconId);
    this.contextValue = 'placeholder';
    if (command) {
      this.command = { command, title: label };
    }
  }
}

const signInItem = (what: string) =>
  new PlaceholderItem(`Sign in to view ${what}`, 'sign-in', 'htb.signIn');

class MachineListItem extends vscode.TreeItem {
  constructor(public readonly machine: HtbMachine) {
    super(machine.name, vscode.TreeItemCollapsibleState.None);
    const osIcon = machine.os === 'Windows' ? 'vm' : 'terminal-linux';
    const owned =
      machine.authUserInUserOwns && machine.authUserInRootOwns
        ? ' · ✓✓'
        : machine.authUserInUserOwns || machine.authUserInRootOwns
          ? ' · ✓'
          : '';
    this.description = `${machine.difficulty} · ${machine.os}${owned}`;
    this.iconPath = new vscode.ThemeIcon(osIcon);
    this.tooltip = new vscode.MarkdownString(
      `**${escapeMd(machine.name)}** (${escapeMd(machine.os)}, ${escapeMd(machine.difficulty)})\n\n` +
        `User: ${machine.authUserInUserOwns ? '✓' : '✗'} | Root: ${machine.authUserInRootOwns ? '✓' : '✗'}\n\n` +
        `Points: ${machine.points} | Rating: ${machine.star}★\n\n` +
        '_Right-click to spawn, open the workspace or open it on HTB._',
    );
    this.contextValue = machine.retired ? 'htbMachine.retired' : 'htbMachine';
  }
}

class LoadMoreItem extends vscode.TreeItem {
  constructor() {
    super('Load more…', vscode.TreeItemCollapsibleState.None);
    this.iconPath = new vscode.ThemeIcon('chevron-down');
    this.contextValue = 'loadMore';
    this.command = { command: 'htb.machines.loadMoreRetired', title: 'Load More' };
  }
}

class TierItem extends vscode.TreeItem {
  constructor(
    public readonly tier: 1 | 2 | 3,
    public readonly machines: HtbMachine[],
  ) {
    super(`Tier ${tier}`, vscode.TreeItemCollapsibleState.Collapsed);
    this.description = `(${machines.length})`;
    this.iconPath = new vscode.ThemeIcon('star');
    this.contextValue = 'spTier';
  }
}

class RecentBoxItem extends vscode.TreeItem {
  constructor(public readonly boxName: string) {
    super(boxName, vscode.TreeItemCollapsibleState.None);
    this.iconPath = new vscode.ThemeIcon('folder');
    this.contextValue = 'recentBox';
    this.tooltip = `Open the ${boxName} workspace`;
    this.command = { command: 'htb.openRecentBox', title: 'Open Workspace', arguments: [boxName] };
  }
}

// ─── Providers ────────────────────────────────────────────────────────────────

export class ProfileProvider implements vscode.TreeDataProvider<ProfileItem | PlaceholderItem> {
  private _onChange = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this._onChange.event;
  private _profile: HtbProfile | undefined;

  update(profile: HtbProfile | undefined): void {
    this._profile = profile;
    this._onChange.fire();
  }

  getTreeItem(el: ProfileItem | PlaceholderItem): vscode.TreeItem {
    return el;
  }

  getChildren(): Array<ProfileItem | PlaceholderItem> {
    if (!this._profile) {
      return [signInItem('your profile')];
    }
    return [new ProfileItem(this._profile)];
  }
}

type ActiveMachineTreeItem = ActiveMachineItem | FlagStatusItem | ExpiryItem | PlaceholderItem;

export class ActiveMachineProvider implements vscode.TreeDataProvider<ActiveMachineTreeItem> {
  private _onChange = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this._onChange.event;
  private _machine: HtbActiveMachine | null | undefined;
  private _userOwned = false;
  private _rootOwned = false;

  get activeMachine(): HtbActiveMachine | null | undefined {
    return this._machine;
  }

  update(machine: HtbActiveMachine | null | undefined, userOwned = false, rootOwned = false): void {
    this._machine = machine;
    this._userOwned = userOwned;
    this._rootOwned = rootOwned;
    this._onChange.fire();
  }

  getTreeItem(el: ActiveMachineTreeItem): vscode.TreeItem {
    return el;
  }

  getChildren(parent?: ActiveMachineTreeItem): ActiveMachineTreeItem[] {
    if (!parent) {
      if (!this._machine) {
        return [new PlaceholderItem('No active machine', 'circle-outline')];
      }
      return [new ActiveMachineItem(this._machine, this._userOwned, this._rootOwned)];
    }
    if (parent instanceof ActiveMachineItem) {
      const items: ActiveMachineTreeItem[] = [
        new FlagStatusItem('user', this._userOwned),
        new FlagStatusItem('root', this._rootOwned),
      ];
      if (parent.machine.expires_at) {
        items.push(new ExpiryItem(parent.machine.expires_at));
      }
      return items;
    }
    return [];
  }
}

export class MachinesListProvider implements vscode.TreeDataProvider<
  MachineListItem | PlaceholderItem
> {
  private _onChange = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this._onChange.event;
  private _machines: HtbMachine[] = [];
  private _loaded = false;

  get machines(): ReadonlyArray<HtbMachine> {
    return this._machines;
  }

  update(machines: HtbMachine[], loaded = true): void {
    this._machines = machines;
    this._loaded = loaded;
    this._onChange.fire();
  }

  getTreeItem(el: MachineListItem | PlaceholderItem): vscode.TreeItem {
    return el;
  }

  getChildren(): Array<MachineListItem | PlaceholderItem> {
    if (!this._loaded) {
      return [signInItem('machines')];
    }
    if (this._machines.length === 0) {
      return [new PlaceholderItem('No active machines found', 'circle-outline')];
    }
    return this._machines.map((m) => new MachineListItem(m));
  }
}

type RetiredTreeItem = MachineListItem | LoadMoreItem | PlaceholderItem;

export class RetiredMachinesProvider implements vscode.TreeDataProvider<RetiredTreeItem> {
  private _onChange = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this._onChange.event;
  private _machines: HtbMachine[] = [];
  private _page = 0;
  private _hasMore = true;
  private _loaded = false;

  loadPage(machines: HtbMachine[], page: number, hasMore: boolean): void {
    this._machines = page === 1 ? machines : [...this._machines, ...machines];
    this._page = page;
    this._hasMore = hasMore;
    this._loaded = true;
    this._onChange.fire();
  }

  get machines(): ReadonlyArray<HtbMachine> {
    return this._machines;
  }

  reset(): void {
    this._machines = [];
    this._page = 0;
    this._loaded = false;
    this._onChange.fire();
  }

  get currentPage(): number {
    return this._page;
  }

  getTreeItem(el: RetiredTreeItem): vscode.TreeItem {
    return el;
  }

  getChildren(): RetiredTreeItem[] {
    if (!this._loaded) {
      return [signInItem('retired machines')];
    }
    if (this._machines.length === 0) {
      return [new PlaceholderItem('No retired machines found', 'circle-outline')];
    }
    const items: RetiredTreeItem[] = this._machines.map((m) => new MachineListItem(m));
    if (this._hasMore) {
      items.push(new LoadMoreItem());
    }
    return items;
  }
}

type StartingPointTreeItem = TierItem | MachineListItem | PlaceholderItem;

export class StartingPointProvider implements vscode.TreeDataProvider<StartingPointTreeItem> {
  private _onChange = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this._onChange.event;
  private _tiers = new Map<1 | 2 | 3, HtbMachine[]>();
  private _loaded = false;

  reset(): void {
    this._tiers.clear();
    this._loaded = false;
    this._onChange.fire();
  }

  get machines(): HtbMachine[] {
    return [...this._tiers.values()].flat();
  }

  update(tier: 1 | 2 | 3, machines: HtbMachine[]): void {
    this._tiers.set(tier, machines);
    this._loaded = true;
    this._onChange.fire();
  }

  getTreeItem(el: StartingPointTreeItem): vscode.TreeItem {
    return el;
  }

  getChildren(parent?: StartingPointTreeItem): StartingPointTreeItem[] {
    if (!parent) {
      if (!this._loaded) {
        return [signInItem('Starting Point')];
      }
      return ([1, 2, 3] as const).map((t) => new TierItem(t, this._tiers.get(t) ?? []));
    }
    if (parent instanceof TierItem) {
      return parent.machines.map((m) => new MachineListItem(m));
    }
    return [];
  }
}

export class RecentBoxesProvider implements vscode.TreeDataProvider<
  RecentBoxItem | PlaceholderItem
> {
  private _onChange = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this._onChange.event;
  private _boxes: string[] = [];

  update(boxes: string[]): void {
    this._boxes = boxes.slice(0, 20);
    this._onChange.fire();
  }

  addBox(name: string): void {
    this._boxes = [name, ...this._boxes.filter((b) => b !== name)].slice(0, 20);
    this._onChange.fire();
  }

  get boxes(): ReadonlyArray<string> {
    return this._boxes;
  }

  getTreeItem(el: RecentBoxItem | PlaceholderItem): vscode.TreeItem {
    return el;
  }

  getChildren(): Array<RecentBoxItem | PlaceholderItem> {
    if (this._boxes.length === 0) {
      return [new PlaceholderItem('No recent boxes', 'history')];
    }
    return this._boxes.map((name) => new RecentBoxItem(name));
  }
}

/**
 * Commands can be invoked from a tree item (VS Code passes the TreeItem),
 * programmatically with an HtbMachine, or from the Command Palette with nothing.
 */
export function machineFromArg(arg: unknown): HtbMachine | undefined {
  if (arg instanceof MachineListItem) {
    return arg.machine;
  }
  if (arg instanceof ActiveMachineItem) {
    const m = arg.machine;
    return {
      id: m.id,
      name: m.name,
      os: 'Other',
      difficulty: 'Unknown',
      points: 0,
      ip: m.ip,
      active: true,
      retired: m.type === 'retired',
      authUserInUserOwns: arg.userOwned,
      authUserInRootOwns: arg.rootOwned,
      release: '',
      avatar: '',
      star: 0,
    };
  }
  if (
    typeof arg === 'object' &&
    arg !== null &&
    typeof (arg as HtbMachine).id === 'number' &&
    typeof (arg as HtbMachine).name === 'string'
  ) {
    return arg as HtbMachine;
  }
  return undefined;
}
