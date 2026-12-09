import type { User } from 'firebase/auth';
import type {
  AppNotification,
  AppSettings,
  AuditEvent,
  DemoUserProfile,
  GeocodeResult,
  LostFoundItemRecord,
  MatchSuggestion,
  PickupArrangement,
  PublicLostFoundItem,
  VerificationClaim,
} from '../shared/types.ts';
import {
  cancelCloudClaim,
  coordinatorCloudItemAction,
  createCloudReport,
  decideCloudMatch,
  fetchCloudBundle,
  fetchCloudSettings,
  getCloudCoordinatorOverview,
  getCloudItemDetail,
  markCloudNotificationRead,
  reviewCloudClaim,
  submitCloudClaim,
  updateCloudReport,
  updateCloudSettings,
  type CloudUserSession,
} from './firestoreStore.ts';

export const GUEST_USER: DemoUserProfile = {
  id: 'guest',
  name: 'Guest',
  role: 'visitor',
  affiliation: 'Sign in to report or claim items',
};

const API_BASE = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '');

export function apiUrl(path: string): string {
  if (!path.startsWith('/')) return `${API_BASE}/${path}`;
  return `${API_BASE}${path}`;
}

// Per security guidelines: keep Bearer token strictly in JS memory, never localStorage/sessionStorage
let sessionToken: string | null = null;
let currentActor: DemoUserProfile = GUEST_USER;

let activeCloudUser: User | null = null;
let activeCloudSession: CloudUserSession | null = null;
let lastCloudBundle: {
  items: PublicLostFoundItem[];
  matches: MatchSuggestion[];
  claims: VerificationClaim[];
  pickups: PickupArrangement[];
  notifications: AppNotification[];
  auditEvents: AuditEvent[];
} | null = null;
let lastKnownSettings: AppSettings | null = null;

export function setAuthToken(token: string | null): void {
  sessionToken = token;
}

export function hasAuthToken(): boolean {
  return Boolean(sessionToken);
}

export function setCloudAuthState(user: User | null, session: CloudUserSession | null): void {
  activeCloudUser = user;
  activeCloudSession = session;
  if (!user) {
    lastCloudBundle = null;
  }
}

export function isCloudBackendActive(): boolean {
  return Boolean(activeCloudUser && activeCloudSession);
}

export function setApiActor(actor: DemoUserProfile): void {
  currentActor = actor;
}

export function getApiActor(): DemoUserProfile {
  return currentActor;
}

async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (sessionToken) {
    headers.set('Authorization', `Bearer ${sessionToken}`);
  }

  const response = await fetch(apiUrl(path), {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.message || data.error || `Request failed (${response.status})`);
    (err as Error & { status?: number; details?: unknown }).status = response.status;
    (err as Error & { status?: number; details?: unknown }).details = data;
    throw err;
  }
  return data as T;
}

export interface BootstrapPayload {
  settings: AppSettings;
  coordinatorExists: boolean;
}

export interface ItemsBundlePayload {
  items: PublicLostFoundItem[];
  matches: MatchSuggestion[];
  claims: VerificationClaim[];
  pickups: PickupArrangement[];
  auditEvents: AuditEvent[];
}

async function ensureCloudBundle() {
  if (!activeCloudUser || !activeCloudSession) {
    throw new Error('Not signed in to Cloud Firestore');
  }
  const bundle = await fetchCloudBundle(activeCloudUser, activeCloudSession.isCoordinator);
  lastCloudBundle = bundle;
  return bundle;
}

export const foundlyApi = {
  getHealth: async () => {
    const res = await apiFetch<{
      ok: boolean;
      service: string;
      authMode: 'demo' | 'production';
      coordinatorExists?: boolean;
      persistence: string;
      realtime: string;
      aiConfigured: boolean;
      mapProvider: string;
    }>('/api/health');
    if (isCloudBackendActive()) {
      return {
        ...res,
        authMode: 'production' as const,
        persistence: 'firebase_firestore',
        realtime: 'firestore_snapshots',
      };
    }
    return res;
  },

  // Real Mobile/Email + Password Auth
  getMe: () =>
    apiFetch<{ user: DemoUserProfile | null; coordinatorExists: boolean }>('/api/auth/me'),

  register: async (payload: {
    displayName: string;
    identifier: string;
    password: string;
    affiliation?: string;
    claimCoordinator?: boolean;
    coordinatorPasscode?: string;
  }) => {
    const res = await apiFetch<{
      token: string;
      user: DemoUserProfile;
      coordinatorExists: boolean;
    }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token);
    setApiActor(res.user);
    return res;
  },

  login: async (payload: { identifier: string; password: string }) => {
    const res = await apiFetch<{
      token: string;
      user: DemoUserProfile;
      coordinatorExists: boolean;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token);
    setApiActor(res.user);
    return res;
  },

  logout: () => {
    setAuthToken(null);
    setApiActor(GUEST_USER);
  },

  claimCoordinator: async (passcode?: string) => {
    const res = await apiFetch<{
      token: string;
      user: DemoUserProfile;
      coordinatorExists: boolean;
    }>('/api/auth/claim-coordinator', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    });
    setAuthToken(res.token);
    setApiActor(res.user);
    return res;
  },

  changePassword: (currentPassword: string, newPassword: string) =>
    apiFetch<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),

  forgotPassword: (identifier: string) =>
    apiFetch<{ ok: boolean; message: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ identifier }),
    }),

  getSettings: async (): Promise<BootstrapPayload> => {
    const bootstrap = await apiFetch<BootstrapPayload>('/api/settings');
    if (isCloudBackendActive()) {
      const cloudSettings = await fetchCloudSettings(bootstrap.settings);
      lastKnownSettings = cloudSettings;
      return {
        settings: cloudSettings,
        coordinatorExists: bootstrap.coordinatorExists,
      };
    }
    lastKnownSettings = bootstrap.settings;
    return bootstrap;
  },

  updateSettings: async (payload: Partial<AppSettings>) => {
    if (isCloudBackendActive()) {
      if (!activeCloudSession?.isCoordinator) {
        throw new Error('Coordinator authorization required.');
      }
      const base = lastKnownSettings || (await apiFetch<BootstrapPayload>('/api/settings')).settings;
      const merged: AppSettings = { ...base, ...payload };
      await updateCloudSettings(merged);
      lastKnownSettings = merged;
      return { settings: merged };
    }
    return apiFetch<{ settings: AppSettings }>('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  getAllData: async (): Promise<ItemsBundlePayload> => {
    if (isCloudBackendActive()) {
      const b = await ensureCloudBundle();
      return {
        items: b.items,
        matches: b.matches,
        claims: b.claims,
        pickups: b.pickups,
        auditEvents: b.auditEvents,
      };
    }
    return apiFetch<ItemsBundlePayload>('/api/items');
  },

  getItemDetail: async (id: string) => {
    if (isCloudBackendActive() && activeCloudSession) {
      const b = lastCloudBundle || (await ensureCloudBundle());
      return getCloudItemDetail(
        id,
        b.items,
        b.matches,
        b.claims,
        b.pickups,
        b.auditEvents,
        activeCloudUser,
        activeCloudSession.isCoordinator
      );
    }
    return apiFetch<{
      item: PublicLostFoundItem;
      ownerPrivateDetails?: string;
      matches: MatchSuggestion[];
      claims: VerificationClaim[];
      pickups: PickupArrangement[];
      auditEvents: AuditEvent[];
    }>(`/api/items/${encodeURIComponent(id)}`);
  },

  createReport: async (payload: Partial<LostFoundItemRecord>) => {
    if (isCloudBackendActive() && activeCloudUser && activeCloudSession) {
      const b = lastCloudBundle || (await ensureCloudBundle());
      return createCloudReport(payload, b.items, activeCloudUser, activeCloudSession);
    }
    return apiFetch<{ item: PublicLostFoundItem; matches: MatchSuggestion[] }>('/api/items', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateReport: async (id: string, payload: Partial<LostFoundItemRecord>) => {
    if (isCloudBackendActive() && activeCloudSession) {
      await updateCloudReport(id, payload, activeCloudSession);
      const b = await ensureCloudBundle();
      const updated = b.items.find((i) => i.id === id);
      return { item: updated! };
    }
    return apiFetch<{ item: PublicLostFoundItem }>(`/api/items/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  submitClaim: async (payload: {
    itemId: string;
    linkedMatchId?: string;
    answers: string[];
    additionalNote?: string;
  }) => {
    if (isCloudBackendActive() && activeCloudUser && activeCloudSession) {
      const b = lastCloudBundle || (await ensureCloudBundle());
      const item = b.items.find((i) => i.id === payload.itemId);
      if (!item) throw new Error('Item not found');
      const claim = await submitCloudClaim(
        {
          item,
          linkedMatchId: payload.linkedMatchId,
          answers: payload.answers,
          additionalNote: payload.additionalNote,
        },
        activeCloudUser,
        activeCloudSession
      );
      return { claim };
    }
    return apiFetch<{ claim: VerificationClaim }>('/api/claims', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  cancelClaim: async (claimId: string) => {
    if (isCloudBackendActive() && activeCloudUser && activeCloudSession) {
      const b = lastCloudBundle || (await ensureCloudBundle());
      const claim = b.claims.find((c) => c.id === claimId);
      const item = claim ? b.items.find((i) => i.id === claim.itemId) : undefined;
      await cancelCloudClaim(claimId, item, activeCloudUser, activeCloudSession);
      return { ok: true };
    }
    return apiFetch<{ ok: boolean }>(`/api/claims/${encodeURIComponent(claimId)}/cancel`, {
      method: 'PATCH',
    });
  },

  getNotifications: async () => {
    if (isCloudBackendActive()) {
      const b = lastCloudBundle || (await ensureCloudBundle());
      return { notifications: b.notifications };
    }
    return apiFetch<{ notifications: AppNotification[] }>('/api/notifications');
  },

  markNotificationRead: async (id?: string) => {
    if (isCloudBackendActive()) {
      const b = lastCloudBundle || (await ensureCloudBundle());
      await markCloudNotificationRead(b.notifications, id);
      return { ok: true };
    }
    return apiFetch<{ ok: boolean }>('/api/notifications/read', {
      method: 'POST',
      body: JSON.stringify({ id }),
    });
  },

  getCoordinatorOverview: async () => {
    if (isCloudBackendActive() && activeCloudUser && activeCloudSession) {
      if (!activeCloudSession.isCoordinator) {
        throw new Error(
          'Access denied: This Google account does not have Coordinator privileges.'
        );
      }
      const settings =
        lastKnownSettings || (await fetchCloudSettings((await apiFetch<BootstrapPayload>('/api/settings')).settings));
      return getCloudCoordinatorOverview(settings, activeCloudUser);
    }
    return apiFetch<{
      items: LostFoundItemRecord[];
      matches: MatchSuggestion[];
      claims: VerificationClaim[];
      pickups: PickupArrangement[];
      auditEvents: AuditEvent[];
      settings: AppSettings;
    }>('/api/coordinator/overview');
  },

  decideMatch: async (matchId: string, decision: 'approved' | 'rejected', note?: string) => {
    if (isCloudBackendActive() && activeCloudSession) {
      if (!activeCloudSession.isCoordinator) {
        throw new Error('Coordinator authorization required.');
      }
      const b = lastCloudBundle || (await ensureCloudBundle());
      const match = b.matches.find((m) => m.id === matchId);
      if (!match) throw new Error('Match not found');
      await decideCloudMatch(match, b.items, decision, note, activeCloudSession);
      return { ok: true };
    }
    return apiFetch<{ ok: boolean }>(`/api/coordinator/matches/${encodeURIComponent(matchId)}/decide`, {
      method: 'POST',
      body: JSON.stringify({ decision, note }),
    });
  },

  reviewClaim: async (
    claimId: string,
    payload: {
      decision: 'verified' | 'answers_reviewed' | 'rejected';
      note?: string;
      pickupPointId?: string;
      windowLabel?: string;
      scheduledDate?: string;
      instructions?: string;
    }
  ) => {
    if (isCloudBackendActive() && activeCloudSession) {
      if (!activeCloudSession.isCoordinator) {
        throw new Error('Coordinator authorization required.');
      }
      const b = lastCloudBundle || (await ensureCloudBundle());
      const claim = b.claims.find((c) => c.id === claimId);
      if (!claim) throw new Error('Claim not found');
      const item = b.items.find((i) => i.id === claim.itemId);
      if (!item) throw new Error('Item not found');
      const settings =
        lastKnownSettings || (await fetchCloudSettings((await apiFetch<BootstrapPayload>('/api/settings')).settings));
      const pickup = await reviewCloudClaim(claim, item, settings, payload, activeCloudSession);
      return { ok: true, pickup };
    }
    return apiFetch<{ ok: boolean; pickup?: PickupArrangement }>(
      `/api/coordinator/claims/${encodeURIComponent(claimId)}/review`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  coordinatorItemAction: async (
    itemId: string,
    payload: {
      status?: LostFoundItemRecord['status'];
      custodyStatus?: LostFoundItemRecord['custodyStatus'];
      coordinatorNotes?: string;
      flagged?: boolean;
      flagReason?: string;
    }
  ) => {
    if (isCloudBackendActive() && activeCloudUser && activeCloudSession) {
      if (!activeCloudSession.isCoordinator) {
        throw new Error('Coordinator authorization required.');
      }
      const b = lastCloudBundle || (await ensureCloudBundle());
      const overview = await getCloudCoordinatorOverview(
        lastKnownSettings || (await apiFetch<BootstrapPayload>('/api/settings')).settings,
        activeCloudUser
      );
      const item = overview.items.find((i) => i.id === itemId);
      if (!item) throw new Error('Item not found');
      await coordinatorCloudItemAction(item, b.pickups, payload, activeCloudSession);
      return { ok: true };
    }
    return apiFetch<{ ok: boolean }>(`/api/coordinator/items/${encodeURIComponent(itemId)}/action`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  searchLocations: (q: string) =>
    apiFetch<{ results: GeocodeResult[]; providerStatus: 'live_nominatim' | 'local_fallback' }>(
      `/api/geocode/search?q=${encodeURIComponent(q)}`
    ),

  reverseGeocode: (lat: number, lng: number) =>
    apiFetch<{ result: GeocodeResult }>(
      `/api/geocode/reverse?lat=${encodeURIComponent(String(lat))}&lng=${encodeURIComponent(String(lng))}`
    ),

  askAssistant: (
    message: string,
    language: string,
    route?: string,
    history?: Array<{ sender: 'user' | 'assistant'; text: string }>
  ) =>
    apiFetch<{ mode: 'gemini_live' | 'built_in'; reply: string; errorNotice?: string }>(
      '/api/assistant/chat',
      {
        method: 'POST',
        body: JSON.stringify({ message, language, route, history }),
      }
    ),

  analyzeItemPhoto: (imageUrl: string, language: string) =>
    apiFetch<{
      category: LostFoundItemRecord['category'];
      title: string;
      description: string;
      visualTags: string[];
      privacyNote: string;
    }>('/api/assistant/analyze-photo', {
      method: 'POST',
      body: JSON.stringify({ imageUrl, language }),
    }),

  translateTexts: (texts: string[], targetLanguage: string) =>
    apiFetch<{ targetLanguage: string; translations: string[] }>('/api/assistant/translate', {
      method: 'POST',
      body: JSON.stringify({ texts, targetLanguage }),
    }),
};
