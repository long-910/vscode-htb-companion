import type {
  HtbMachine,
  HtbProfile,
  HtbActiveMachine,
  HtbFlagSubmitResult,
  HtbPwnbox,
  HtbSherlock,
} from '../types/htb.js';
import type { Logger } from '../utils/logger.js';

const HTB_API_BASE = 'https://labs.hackthebox.com/api/v4';
const REQUEST_TIMEOUT_MS = 30_000;

export const ENDPOINTS = {
  userInfo: '/user/info',
  profile: (id: number) => `/user/profile/basic/${id}`,
  machinesActive: '/machine/paginated?per_page=100',
  machinesRetiredPaginated: (page: number) =>
    `/machine/list/retired/paginated?per_page=20&page=${page}`,
  machineProfile: (idOrName: string | number) =>
    `/machine/profile/${encodeURIComponent(String(idOrName))}`,
  startingPoint: (tier: number) => `/sp/tiers/${tier}`,
  /** VIP / VIP+ users spawn their own instance. */
  vmSpawn: '/vm/spawn',
  vmTerminate: '/vm/terminate',
  vmReset: '/vm/reset',
  /** Free users "play" a machine on the shared free-lab servers. */
  machinePlay: (id: number) => `/machine/play/${id}`,
  machineStop: '/machine/stop',
  activeMachine: '/machine/active',
  machineOwn: '/machine/own',
  pwnboxStatus: '/pwnbox/status',
  sherlocks: (state: 'active' | 'retired') => `/sherlocks?state=${state}`,
  sherlockDownloadLink: (id: number) => `/sherlocks/${id}/download_link`,
} as const;

export class HtbAuthError extends Error {
  override name = 'HtbAuthError';
}
export class HtbRateLimitError extends Error {
  override name = 'HtbRateLimitError';
}
export class HtbApiError extends Error {
  override name = 'HtbApiError';
  constructor(
    message: string,
    public readonly statusCode?: number,
    public readonly apiMessage?: string,
  ) {
    super(message);
  }
}

type Json = Record<string, unknown>;

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : typeof v === 'number' ? String(v) : fallback;
}
function num(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
}
function bool(v: unknown): boolean {
  return v === true || v === 1 || v === '1';
}

/** Pull the human-readable `message` out of an HTB error body, if there is one. */
export function extractApiMessage(body: string): string | undefined {
  try {
    const parsed = JSON.parse(body) as Json;
    const msg = parsed['message'];
    return typeof msg === 'string' && msg.length > 0 ? msg : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The HTB API is inconsistent between endpoints (difficulty is sometimes a
 * number and sometimes a string; `difficultyText` vs `difficulty_text`, ...).
 * Normalise everything the extension relies on into one shape.
 */
export function normalizeMachine(raw: Json): HtbMachine {
  const difficultyText = str(raw['difficultyText'] ?? raw['difficulty_text']);
  const rawDifficulty = raw['difficulty'];
  const difficulty =
    difficultyText || (typeof rawDifficulty === 'string' ? rawDifficulty : '') || 'Unknown';
  const playInfo = raw['playInfo'] as HtbMachine['playInfo'] | undefined;
  return {
    id: num(raw['id']),
    name: str(raw['name'], 'Unknown'),
    os: str(raw['os'], 'Other'),
    difficulty,
    difficultyText: difficultyText || undefined,
    points: num(raw['points'] ?? raw['static_points']),
    ip: str(raw['ip']) || undefined,
    active: bool(raw['active']),
    retired: bool(raw['retired']),
    authUserInUserOwns: bool(raw['authUserInUserOwns']),
    authUserInRootOwns: bool(raw['authUserInRootOwns']),
    release: str(raw['release']),
    avatar: str(raw['avatar']),
    star: num(raw['star'] ?? raw['stars']),
    playInfo,
  };
}

export function normalizeSherlock(raw: Json, state?: 'active' | 'retired'): HtbSherlock {
  return {
    id: num(raw['id']),
    name: str(raw['name'], 'Unknown'),
    difficulty: str(raw['difficulty'], 'Unknown'),
    category: str(raw['category_name'] ?? raw['category'], 'Uncategorized'),
    isSolved: bool(raw['is_owned'] ?? raw['isSolved'] ?? raw['solved']),
    points: num(raw['points']),
    state,
    description: str(raw['description']) || undefined,
    releaseAt: str(raw['release_date'] ?? raw['releaseAt']) || undefined,
  };
}

export function normalizeProfile(info: Json, basic?: Json): HtbProfile {
  const canAccessVip = bool(info['canAccessVIP']) || bool(info['isVip']);
  const dedicated = bool(info['isDedicatedVip']);
  const legacy = str(info['subscription']);
  const subscription: HtbProfile['subscription'] =
    legacy === 'vip' || legacy === 'vip+' || legacy === 'free'
      ? legacy
      : canAccessVip
        ? dedicated
          ? 'vip+'
          : 'vip'
        : 'free';
  const src = basic ?? info;
  const rankRaw = src['rank'] ?? info['rank'];
  const rank =
    typeof rankRaw === 'string'
      ? rankRaw
      : typeof rankRaw === 'object' && rankRaw !== null
        ? str((rankRaw as Json)['name'])
        : undefined;
  const points = src['points'] ?? info['points'];
  const ownership = src['rank_ownership'] ?? src['ownership'] ?? info['ownership'];
  return {
    id: num(info['id']),
    name: str(info['name'], 'Unknown'),
    rank: rank || undefined,
    points: points === undefined ? undefined : num(points),
    ownership: ownership === undefined ? undefined : num(ownership),
    subscription,
  };
}

export class HtbApiClient {
  private _subscription: HtbProfile['subscription'] = 'free';

  constructor(
    private readonly tokenProvider: () => Promise<string | undefined>,
    private readonly logger: Logger,
    private readonly userAgent = 'vscode-htb-companion',
  ) {}

  get isVip(): boolean {
    return this._subscription !== 'free';
  }

  private async request<T>(endpoint: string, init: RequestInit = {}): Promise<T> {
    const token = await this.tokenProvider();
    if (!token) {
      throw new HtbAuthError('No API token configured. Run "HTB: Sign In" first.');
    }

    const url = `${HTB_API_BASE}${endpoint}`;
    const headers = new Headers(init.headers as Record<string, string> | undefined);
    headers.set('Authorization', `Bearer ${token}`);
    headers.set('Accept', 'application/json');
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    headers.set('User-Agent', this.userAgent);

    this.logger.debug(`HTB API ${(init.method ?? 'GET').toUpperCase()} ${endpoint}`);

    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers,
        signal: init.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      throw new HtbApiError(`Could not reach the HTB API (${msg}). Check your connection.`);
    }

    if (res.status === 401) {
      throw new HtbAuthError('Invalid or expired token. Run "HTB: Sign In" again.');
    }
    if (res.status === 429) {
      throw new HtbRateLimitError('Rate limited by the HTB API. Please wait and try again.');
    }
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      const apiMessage = extractApiMessage(body);
      throw new HtbApiError(apiMessage ?? `HTB API error ${res.status}`, res.status, apiMessage);
    }

    return res.json() as Promise<T>;
  }

  async verifyToken(): Promise<HtbProfile> {
    const data = await this.request<{ info?: Json }>(ENDPOINTS.userInfo);
    const info = data.info ?? {};
    let basic: Json | undefined;
    const id = num(info['id']);
    if (id > 0 && info['rank'] === undefined) {
      basic = await this.request<{ profile?: Json }>(ENDPOINTS.profile(id))
        .then((r) => r.profile)
        .catch(() => undefined);
    }
    const profile = normalizeProfile(info, basic);
    this._subscription = profile.subscription;
    return profile;
  }

  async listActiveMachines(): Promise<HtbMachine[]> {
    const data = await this.request<{ data?: Json[] }>(ENDPOINTS.machinesActive);
    return (data.data ?? []).map(normalizeMachine);
  }

  async listRetiredMachines(page = 1): Promise<HtbMachine[]> {
    const data = await this.request<{ data?: Json[] }>(ENDPOINTS.machinesRetiredPaginated(page));
    return (data.data ?? []).map(normalizeMachine);
  }

  async getMachineProfile(idOrName: string | number): Promise<HtbMachine> {
    const data = await this.request<{ info?: Json }>(ENDPOINTS.machineProfile(idOrName));
    return normalizeMachine(data.info ?? {});
  }

  async spawnMachine(id: number): Promise<string | undefined> {
    const res = this.isVip
      ? await this.request<{ message?: string }>(ENDPOINTS.vmSpawn, {
          method: 'POST',
          body: JSON.stringify({ machine_id: id }),
        })
      : await this.request<{ message?: string }>(ENDPOINTS.machinePlay(id), {
          method: 'POST',
          body: '{}',
        });
    return res.message;
  }

  async terminateMachine(id: number): Promise<string | undefined> {
    const res = await this.request<{ message?: string }>(
      this.isVip ? ENDPOINTS.vmTerminate : ENDPOINTS.machineStop,
      { method: 'POST', body: JSON.stringify({ machine_id: id }) },
    );
    return res.message;
  }

  async resetMachine(id: number): Promise<string | undefined> {
    const res = await this.request<{ message?: string }>(ENDPOINTS.vmReset, {
      method: 'POST',
      body: JSON.stringify({ machine_id: id }),
    });
    return res.message;
  }

  /**
   * Submit a user/root flag.
   * @param rating difficulty rating 1–10 (the API expects 10–100).
   */
  async submitFlag(id: number, flag: string, rating: number): Promise<HtbFlagSubmitResult> {
    const difficulty = Math.min(10, Math.max(1, Math.round(rating))) * 10;
    try {
      const res = await this.request<{ message?: string; success?: boolean | number }>(
        ENDPOINTS.machineOwn,
        { method: 'POST', body: JSON.stringify({ id, flag, difficulty }) },
      );
      const message = res.message ?? 'Flag submitted.';
      const success =
        res.success !== undefined ? bool(res.success) : !/incorrect|invalid|wrong/i.test(message);
      return { message, success };
    } catch (e) {
      // HTB answers a wrong flag with a 4xx and {"message":"Incorrect flag!"}.
      if (e instanceof HtbApiError && e.statusCode && e.statusCode >= 400 && e.statusCode < 500) {
        return { message: e.apiMessage ?? e.message, success: false };
      }
      throw e;
    }
  }

  async getActiveMachine(): Promise<HtbActiveMachine | null> {
    try {
      const data = await this.request<{ info?: HtbActiveMachine | null }>(ENDPOINTS.activeMachine);
      const info = data.info;
      if (!info || !info.id) {
        return null;
      }
      return { ...info, ip: info.ip ?? '' };
    } catch (e) {
      if (e instanceof HtbApiError && e.statusCode === 404) {
        return null;
      }
      throw e;
    }
  }

  async getStartingPoint(tier: 1 | 2 | 3): Promise<HtbMachine[]> {
    const data = await this.request<{ data?: Json | Json[] }>(ENDPOINTS.startingPoint(tier));
    const raw = data.data;
    // /sp/tiers/{n} returns { data: { machines: [...] } }; accept a bare array too.
    const list = Array.isArray(raw)
      ? raw
      : Array.isArray((raw as Json | undefined)?.['machines'])
        ? ((raw as Json)['machines'] as Json[])
        : [];
    return list.map(normalizeMachine);
  }

  async getPwnboxStatus(): Promise<HtbPwnbox> {
    const data = await this.request<{ data: HtbPwnbox }>(ENDPOINTS.pwnboxStatus);
    return data.data;
  }

  async listSherlocks(): Promise<HtbSherlock[]> {
    const [active, retired] = await Promise.all([
      this.request<{ data?: Json[] }>(ENDPOINTS.sherlocks('active')),
      this.request<{ data?: Json[] }>(ENDPOINTS.sherlocks('retired')).catch(() => ({
        data: [] as Json[],
      })),
    ]);
    return [
      ...(active.data ?? []).map((s) => normalizeSherlock(s, 'active')),
      ...(retired.data ?? []).map((s) => normalizeSherlock(s, 'retired')),
    ];
  }

  async getSherlockDownloadLink(id: number): Promise<string | undefined> {
    const data = await this.request<{ url?: string }>(ENDPOINTS.sherlockDownloadLink(id));
    return typeof data.url === 'string' && data.url.startsWith('https://') ? data.url : undefined;
  }
}
