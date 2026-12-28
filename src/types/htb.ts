export interface HtbMachine {
  id: number;
  name: string;
  os: string;
  /** Human-readable difficulty, e.g. "Easy" (normalised from the API's difficultyText). */
  difficulty: string;
  difficultyText?: string;
  points: number;
  ip?: string;
  active: boolean;
  retired: boolean;
  authUserInUserOwns: boolean;
  authUserInRootOwns: boolean;
  release: string;
  avatar: string;
  star: number;
  playInfo?: {
    isSpawned: boolean;
    isSpawning: boolean;
    isActive: boolean;
    expiresAt: string | null;
  };
}

export interface HtbProfile {
  id: number;
  name: string;
  team?: { id: number; name: string };
  rank?: string;
  points?: number;
  ownership?: number;
  subscription: 'free' | 'vip' | 'vip+';
}

export interface HtbActiveMachine {
  id: number;
  name: string;
  ip: string;
  type?: string;
  lab_server?: string;
  expires_at?: string | null;
}

export interface HtbFlagSubmitResult {
  message: string;
  success: boolean;
}

export interface HtbPwnbox {
  hostname: string;
  username: string;
  status: 'running' | 'stopped' | 'unknown';
  location?: string;
}

export interface HtbSherlock {
  id: number;
  name: string;
  difficulty: string;
  category: string;
  isSolved: boolean;
  points: number;
  state?: 'active' | 'retired';
  description?: string;
  releaseAt?: string;
}
