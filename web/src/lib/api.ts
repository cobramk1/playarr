export interface Game {
  id: number;
  igdbId: number | null;
  steamAppId?: number | null;
  slug: string;
  title: string;
  releaseDate: string | null;
  summary: string;
  developer: string;
  genres: string[];
  platforms: string[];
  coverUrl: string | null;
  heroUrl: string | null;
  monitored: boolean;
  status: 'missing' | 'available' | 'update_available';
  qualityProfileId: number | null;
  rootFolder: string;
  latestKnownVersion: string | null;
  artifactCount?: number;
  totalSizeBytes?: number;
  unverifiedCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface GameAddon {
  id: number;
  gameId: number;
  kind: 'dlc' | 'expansion' | 'extra';
  title: string;
  monitored: boolean;
  installed: boolean;
}

export interface Artifact {
  id: number;
  gameId: number;
  gameTitle?: string;
  platform: string;
  artifactType: string;
  version: string | null;
  format: string;
  region: string;
  relativePath: string;
  sizeBytes: number;
  sha256: string;
  verified: boolean;
  sourceProvider: string;
  addedAt: string;
  lastVerifiedAt: string | null;
}

export interface GameDetail extends Game {
  artifacts: Artifact[];
  addons: GameAddon[];
}

export interface LookupGame {
  igdbId: number | null;
  steamAppId?: number | null;
  slug: string;
  title: string;
  releaseDate: string;
  summary: string;
  developer: string;
  genres: string[];
  platforms: string[];
  coverUrl: string | null;
  fallbackCoverUrl?: string | null;
  heroUrl: string | null;
  rating?: number;
  priceText?: string | null;
  addons: Array<{ kind: 'dlc' | 'expansion' | 'extra'; title: string }>;
  source: 'igdb' | 'steam' | 'wikipedia' | 'catalog';
}

export interface DiscoverItem extends LookupGame {
  inLibrary: boolean;
  gameId: number | null;
  libraryStatus: string | null;
  requestStatus: string | null;
  requestId: number | null;
}

export interface DiscoverSection {
  id: string;
  title: string;
  subtitle: string;
  browseSort?: 'popular' | 'rating' | 'newest' | 'title';
  browseGenre?: string;
  items: DiscoverItem[];
}

export interface DiscoverFeed {
  mode: 'igdb' | 'live' | 'catalog';
  totalCatalogCount?: number;
  featured: DiscoverItem[];
  sections: DiscoverSection[];
  genres: Array<{ name: string; count: number }>;
}

export interface GameRequest {
  id: number;
  igdbId: number | null;
  steamAppId?: number | null;
  slug: string;
  title: string;
  releaseDate: string | null;
  summary: string;
  developer: string;
  genres: string[];
  platforms: string[];
  requestedPlatforms: string[];
  coverUrl: string | null;
  heroUrl: string | null;
  qualityProfileId: number | null;
  requestedBy: string;
  note: string;
  status: 'pending' | 'approved' | 'available' | 'declined';
  declineReason: string | null;
  gameId: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface QualityProfile {
  id: number;
  name: string;
  platformPriority: string[];
  formatPriority: string[];
  preferCompleteEdition: boolean;
  autoTrackPatches: boolean;
  includeExtras: boolean;
  requireVerified: boolean;
  createdAt: string;
}

export interface Provider {
  id: number;
  type: string;
  name: string;
  enabled: boolean;
  priority: number;
  config: Record<string, unknown>;
  lastSyncAt: string | null;
}

export interface QueueJob {
  id: number;
  gameId: number | null;
  providerId: number | null;
  title: string;
  platform: string;
  version: string | null;
  status: 'queued' | 'downloading' | 'verifying' | 'importing' | 'completed' | 'failed';
  progress: number;
  sourcePath: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HistoryEvent {
  id: number;
  gameId: number | null;
  gameTitle: string | null;
  eventType: string;
  message: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface ProwlarrSettings {
  url: string;
  apiKey: string;
  hasApiKey: boolean;
  categories: string;
  enabled: boolean;
  searchOnAdd: boolean;
  autoGrabOnAdd: boolean;
}

export interface ProwlarrSearchSummary {
  searched: boolean;
  releaseCount: number;
  releases: ReleaseCandidate[];
  indexerErrors: Array<{ indexerId: number; name: string; error: string }>;
  autoGrabbed: { clientName: string; title: string; jobId: number } | null;
}

export interface GameCreateResponse extends Game {
  prowlarrSearch?: ProwlarrSearchSummary;
}

export interface CatalogResponse {
  mode: 'live' | 'catalog';
  page: number;
  pageSize: number;
  totalCount: number;
  hasMore: boolean;
  items: DiscoverItem[];
  genres: string[];
}

export interface SystemStatus {
  version: string;
  nodeVersion: string;
  igdbMode: 'live' | 'catalog';
  metadataMode?: 'igdb' | 'steam_live';
  prowlarrEnabled?: boolean;
  counts: {
    games: number;
    missing: number;
    updates: number;
    unverified: number;
    artifacts: number;
    activeQueue: number;
    wantedTotal: number;
    indexers?: number;
    downloadClients?: number;
    pendingRequests?: number;
    totalRequests?: number;
  };
  storage: {
    totalSizeBytes: number;
    configDir: string;
    dataDir: string;
    watchDir: string;
    libraryDir: string;
    datsDir: string;
  };
  watchFilesPending: number;
}

export interface Indexer {
  id: number;
  name: string;
  protocol: 'torrent' | 'usenet' | 'http';
  implementation: 'torznab' | 'newznab' | 'rss' | 'json_api';
  baseUrl: string;
  apiKey: string;
  hasApiKey: boolean;
  categories: string;
  enableRss: boolean;
  enableSearch: boolean;
  priority: number;
  minimumSeeders: number;
  downloadClientId: number | null;
  tags: string[];
  lastTestedAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DownloadClient {
  id: number;
  name: string;
  protocol: 'torrent' | 'usenet' | 'http';
  implementation: 'qbittorrent' | 'transmission' | 'sabnzbd' | 'nzbget' | 'aria2' | 'blackhole';
  host: string;
  port: number;
  useSsl: boolean;
  urlBase: string;
  username: string;
  password: string;
  hasPassword: boolean;
  apiKey: string;
  hasApiKey: boolean;
  category: string;
  downloadDir: string;
  enabled: boolean;
  priority: number;
  removeCompleted: boolean;
  lastTestedAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReleaseCandidate {
  guid: string;
  title: string;
  indexerId: number;
  indexerName: string;
  protocol: 'torrent' | 'usenet' | 'http';
  downloadUrl: string;
  infoUrl: string | null;
  sizeBytes: number;
  seeders: number | null;
  peers: number | null;
  publishDate: string | null;
  platform: string;
  version: string | null;
  format: string;
  artifactType: string;
  region: string;
  score: number;
  downloadClientId: number | null;
}

export const ALL_PLATFORMS = ['win64', 'linux', 'macos', 'switch', 'ps2', 'ps1', 'snes', 'gba', 'nds'];

export function formatBytes(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatPlatform(p: string): string {
  const map: Record<string, string> = {
    win64: 'Windows',
    linux: 'Linux',
    macos: 'macOS',
    switch: 'Switch',
    ps2: 'PS2',
    ps1: 'PS1',
    snes: 'SNES',
    gba: 'GBA',
    nds: 'NDS',
  };
  return map[p] || p.toUpperCase();
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api/v1${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error) msg = data.error;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  getSystemStatus: () => request<SystemStatus>('/system/status'),
  lookupGames: (q: string) =>
    request<{ mode: 'igdb' | 'live' | 'catalog'; results: LookupGame[]; note?: string }>(
      `/lookup?q=${encodeURIComponent(q)}`
    ),
  getMetadataDetails: (params: { steamAppId?: number | null; igdbId?: number | null; slug?: string; title?: string }) => {
    const qs = new URLSearchParams();
    if (params.steamAppId) qs.set('steamAppId', String(params.steamAppId));
    if (params.igdbId) qs.set('igdbId', String(params.igdbId));
    if (params.slug) qs.set('slug', params.slug);
    if (params.title) qs.set('title', params.title);
    return request<LookupGame>(`/metadata/details?${qs.toString()}`);
  },
  getGames: () => request<Game[]>('/games'),
  getGame: (id: number) => request<GameDetail>(`/games/${id}`),
  createGame: (payload: Record<string, unknown>) =>
    request<GameCreateResponse>('/games', { method: 'POST', body: JSON.stringify(payload) }),
  updateGame: (id: number, payload: Record<string, unknown>) =>
    request<Game>(`/games/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteGame: (id: number) => request<void>(`/games/${id}`, { method: 'DELETE' }),
  addAddon: (gameId: number, payload: { kind: string; title: string }) =>
    request<GameAddon>(`/games/${gameId}/addons`, { method: 'POST', body: JSON.stringify(payload) }),
  updateAddon: (gameId: number, addonId: number, payload: Partial<GameAddon>) =>
    request<GameAddon>(`/games/${gameId}/addons/${addonId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteAddon: (gameId: number, addonId: number) =>
    request<void>(`/games/${gameId}/addons/${addonId}`, { method: 'DELETE' }),
  verifyGame: (id: number) =>
    request<{ gameId: number; total: number; verifiedCount: number; failedCount: number }>(
      `/games/${id}/verify`,
      { method: 'POST' }
    ),
  scanGame: (id: number) =>
    request<{ watch: { imported: number; skipped: number }; library: { registered: number } }>(
      `/games/${id}/scan`,
      { method: 'POST' }
    ),
  scanLibrary: () =>
    request<{
      watch: { imported: number; skipped: number; errors: Array<{ file: string; error: string }> };
      library: { registered: number; missingMarked: number };
    }>('/library/scan', { method: 'POST' }),
  getProfiles: () => request<QualityProfile[]>('/profiles'),
  createProfile: (payload: Record<string, unknown>) =>
    request<QualityProfile>('/profiles', { method: 'POST', body: JSON.stringify(payload) }),
  updateProfile: (id: number, payload: Record<string, unknown>) =>
    request<QualityProfile>(`/profiles/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteProfile: (id: number) => request<void>(`/profiles/${id}`, { method: 'DELETE' }),
  getProviders: () => request<Provider[]>('/providers'),
  updateProvider: (id: number, payload: Record<string, unknown>) =>
    request<Provider>(`/providers/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  syncProvider: (id: number) =>
    request<{ ok: boolean; message?: string; imported?: number; skipped?: number }>(
      `/providers/${id}/sync`,
      { method: 'POST' }
    ),
  getQueue: () => request<QueueJob[]>('/queue'),
  importFile: (payload: Record<string, unknown>) =>
    request<{ jobId: number; relativePath: string; sha256: string }>('/queue/import', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  retryJob: (id: number) => request<unknown>(`/queue/${id}/retry`, { method: 'POST' }),
  deleteJob: (id: number) => request<void>(`/queue/${id}`, { method: 'DELETE' }),
  getWanted: (tab: 'missing' | 'updates' | 'unverified') =>
    request<{ tab: string; items: Array<Game | Artifact> }>(`/wanted?tab=${tab}`),
  getCalendar: () => request<Game[]>('/calendar'),
  getHistory: (limit = 100) => request<HistoryEvent[]>(`/history?limit=${limit}`),
  getSettings: () => request<Record<string, unknown>>('/settings'),
  updateSettings: (payload: Record<string, unknown>) =>
    request<Record<string, unknown>>('/settings', { method: 'PUT', body: JSON.stringify(payload) }),
  getIndexers: () => request<Indexer[]>('/indexers'),
  createIndexer: (payload: Record<string, unknown>) =>
    request<Indexer>('/indexers', { method: 'POST', body: JSON.stringify(payload) }),
  updateIndexer: (id: number, payload: Record<string, unknown>) =>
    request<Indexer>(`/indexers/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteIndexer: (id: number) => request<void>(`/indexers/${id}`, { method: 'DELETE' }),
  testIndexer: (payload: Record<string, unknown>) =>
    request<{ ok: boolean; message: string; latencyMs: number }>('/indexers/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  testSavedIndexer: (id: number) =>
    request<{ ok: boolean; message: string; latencyMs: number }>(`/indexers/${id}/test`, {
      method: 'POST',
    }),
  getDownloadClients: () => request<DownloadClient[]>('/download-clients'),
  createDownloadClient: (payload: Record<string, unknown>) =>
    request<DownloadClient>('/download-clients', { method: 'POST', body: JSON.stringify(payload) }),
  updateDownloadClient: (id: number, payload: Record<string, unknown>) =>
    request<DownloadClient>(`/download-clients/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  deleteDownloadClient: (id: number) =>
    request<void>(`/download-clients/${id}`, { method: 'DELETE' }),
  testDownloadClient: (payload: Record<string, unknown>) =>
    request<{ ok: boolean; message: string; version?: string }>('/download-clients/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  testSavedDownloadClient: (id: number) =>
    request<{ ok: boolean; message: string; version?: string }>(`/download-clients/${id}/test`, {
      method: 'POST',
    }),
  searchGameReleases: (gameId: number, q?: string) =>
    request<{
      gameId: number;
      query: string;
      releases: ReleaseCandidate[];
      indexerErrors: Array<{ indexerId: number; name: string; error: string }>;
    }>(`/games/${gameId}/releases${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  grabRelease: (payload: Record<string, unknown>) =>
    request<{ ok: boolean; jobId: number; clientId: number; clientName: string; externalId: string | null; savedPath?: string }>(
      '/releases/grab',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  getDiscover: () => request<DiscoverFeed>('/discover'),
  getRequests: (status = 'all') =>
    request<GameRequest[]>(`/requests${status && status !== 'all' ? `?status=${encodeURIComponent(status)}` : ''}`),
  createRequest: (payload: Record<string, unknown>) =>
    request<GameRequest>('/requests', { method: 'POST', body: JSON.stringify(payload) }),
  approveRequest: (id: number) =>
    request<GameRequest>(`/requests/${id}/approve`, { method: 'POST' }),
  declineRequest: (id: number, reason?: string) =>
    request<GameRequest>(`/requests/${id}/decline`, {
      method: 'POST',
      body: JSON.stringify({ reason: reason || '' }),
    }),
  deleteRequest: (id: number) => request<void>(`/requests/${id}`, { method: 'DELETE' }),
  browseCatalog: (params: {
    page?: number;
    pageSize?: number;
    sort?: 'popular' | 'rating' | 'newest' | 'title';
    genre?: string;
    platform?: string;
    q?: string;
  }) => {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.pageSize) qs.set('pageSize', String(params.pageSize));
    if (params.sort) qs.set('sort', params.sort);
    if (params.genre) qs.set('genre', params.genre);
    if (params.platform && params.platform !== 'all') qs.set('platform', params.platform);
    if (params.q) qs.set('q', params.q);
    return request<CatalogResponse>(`/catalog?${qs.toString()}`);
  },
  getProwlarr: () => request<ProwlarrSettings>('/prowlarr'),
  updateProwlarr: (payload: Record<string, unknown>) =>
    request<ProwlarrSettings>('/prowlarr', { method: 'PUT', body: JSON.stringify(payload) }),
  testProwlarr: (payload: Record<string, unknown>) =>
    request<{ ok: boolean; message: string; version?: string; appName?: string }>(
      '/prowlarr/test',
      { method: 'POST', body: JSON.stringify(payload) }
    ),
  syncProwlarr: () =>
    request<{ ok: boolean; synced: number; created: number; updated: number; total: number }>(
      '/prowlarr/sync',
      { method: 'POST' }
    ),
};

export interface WsEvent {
  type: string;
  payload: unknown;
  timestamp: string;
}

export function subscribeEvents(
  onEvent: (event: WsEvent) => void,
  onStatus: (connected: boolean) => void
): () => void {
  let ws: WebSocket | null = null;
  let closed = false;
  let retryTimer: number | null = null;

  const connect = () => {
    if (closed) return;
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    ws = new WebSocket(`${protocol}://${window.location.host}/ws/events`);
    ws.onopen = () => onStatus(true);
    ws.onclose = () => {
      onStatus(false);
      if (!closed) {
        retryTimer = window.setTimeout(connect, 3000);
      }
    };
    ws.onerror = () => {
      ws?.close();
    };
    ws.onmessage = (evt) => {
      try {
        onEvent(JSON.parse(evt.data) as WsEvent);
      } catch {
        // ignore
      }
    };
  };

  connect();
  return () => {
    closed = true;
    if (retryTimer !== null) window.clearTimeout(retryTimer);
    ws?.close();
  };
}
