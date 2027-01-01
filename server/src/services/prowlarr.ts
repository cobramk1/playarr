import type { AppConfig } from '../config.js';
import { getSetting, logHistory, type PlayarrDB } from '../db.js';
import { scoreRelease, type QualityProfileRow, type ReleaseCandidate, type ReleaseProtocol } from './indexers.js';
import { formatFetchError, normalizeHttpUrl } from './netError.js';
import { parseFilename } from './storage.js';

export interface ProwlarrConfig {
  url: string;
  apiKey: string;
  categories: string;
  enabled: boolean;
  searchOnAdd: boolean;
  autoGrabOnAdd: boolean;
}

export function cleanBaseUrl(rawUrl: string): string {
  return normalizeHttpUrl(rawUrl, /\/api\/v1$/i);
}

export function getProwlarrConfig(db: PlayarrDB, config: AppConfig): ProwlarrConfig {
  const url = cleanBaseUrl(getSetting(db, 'prowlarr_url') || config.prowlarrUrl || '');
  const apiKey = (getSetting(db, 'prowlarr_api_key') || config.prowlarrApiKey || '').trim();
  const categories = (getSetting(db, 'prowlarr_categories', '1000,4050') || '1000,4050').trim();
  const enabledSetting = getSetting(db, 'prowlarr_enabled', url && apiKey ? 'true' : 'false');
  const searchOnAdd = getSetting(db, 'search_on_add', 'true') === 'true';
  const autoGrabOnAdd = getSetting(db, 'auto_grab_on_add', 'false') === 'true';
  return {
    url,
    apiKey,
    categories,
    enabled: enabledSetting === 'true' && Boolean(url && apiKey),
    searchOnAdd,
    autoGrabOnAdd,
  };
}

export async function testProwlarr(
  rawUrl: string,
  apiKey: string
): Promise<{ ok: boolean; message: string; version?: string; appName?: string }> {
  const baseUrl = cleanBaseUrl(rawUrl);
  if (!baseUrl) {
    return { ok: false, message: 'Prowlarr URL is required' };
  }
  if (!apiKey.trim()) {
    return { ok: false, message: 'Prowlarr API Key is required' };
  }

  const testUrl = `${baseUrl}/api/v1/system/status`;
  try {
    const res = await fetch(testUrl, {
      headers: { 'X-Api-Key': apiKey.trim() },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      return { ok: false, message: `Prowlarr returned HTTP ${res.status} (${testUrl})` };
    }
    const data = (await res.json()) as { appName?: string; version?: string };
    const appName = data.appName || 'Prowlarr';
    const version = data.version || '';
    return {
      ok: true,
      appName,
      version,
      message: `Connected to ${appName}${version ? ` v${version}` : ''}`,
    };
  } catch (err) {
    return {
      ok: false,
      message: formatFetchError(err, testUrl),
    };
  }
}

interface ProwlarrIndexerItem {
  id: number;
  name: string;
  enable?: boolean;
  protocol?: string;
  priority?: number;
}

export async function syncProwlarrIndexers(
  db: PlayarrDB,
  rawUrl: string,
  apiKey: string,
  defaultCategories = '1000,4050'
): Promise<{ synced: number; created: number; updated: number; total: number }> {
  const baseUrl = cleanBaseUrl(rawUrl);
  const indexerUrl = `${baseUrl}/api/v1/indexer`;
  let res: Response;
  try {
    res = await fetch(indexerUrl, {
      headers: { 'X-Api-Key': apiKey.trim() },
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    throw new Error(formatFetchError(err, indexerUrl));
  }
  if (!res.ok) {
    throw new Error(`Prowlarr /api/v1/indexer returned HTTP ${res.status}`);
  }
  const items = (await res.json()) as ProwlarrIndexerItem[];
  const enabledItems = items.filter((i) => i.enable !== false && i.id && i.name);

  let created = 0;
  let updated = 0;
  const now = new Date().toISOString();

  for (const item of enabledItems) {
    const protocol: ReleaseProtocol =
      String(item.protocol || '').toLowerCase() === 'usenet' ? 'usenet' : 'torrent';
    const implementation = protocol === 'usenet' ? 'newznab' : 'torznab';
    const torznabUrl = `${baseUrl}/${item.id}/api`;
    const priority = typeof item.priority === 'number' && item.priority > 0 ? item.priority : 25;

    const existing = db
      .prepare('SELECT id FROM indexers WHERE base_url = ?')
      .get(torznabUrl) as { id: number } | undefined;

    if (existing) {
      db.prepare(`
        UPDATE indexers
        SET name = ?, protocol = ?, implementation = ?, api_key = ?, categories = ?,
            enable_search = 1, enable_rss = 1, priority = ?, updated_at = ?
        WHERE id = ?
      `).run(item.name, protocol, implementation, apiKey.trim(), defaultCategories, priority, now, existing.id);
      updated++;
    } else {
      db.prepare(`
        INSERT INTO indexers
          (name, protocol, implementation, base_url, api_key, categories, enable_rss, enable_search, priority, minimum_seeders, download_client_id, tags_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, 1, ?, 1, NULL, '["prowlarr"]', ?, ?)
      `).run(item.name, protocol, implementation, torznabUrl, apiKey.trim(), defaultCategories, priority, now, now);
      created++;
    }
  }

  logHistory(
    db,
    'prowlarr_sync',
    `Synced ${enabledItems.length} indexer(s) from Prowlarr (${created} added, ${updated} updated)`,
    null,
    { total: items.length, created, updated }
  );

  return { synced: enabledItems.length, created, updated, total: items.length };
}

interface ProwlarrSearchItem {
  guid?: string;
  title?: string;
  indexerId?: number;
  indexer?: string;
  protocol?: string;
  downloadUrl?: string;
  magnetUrl?: string;
  infoUrl?: string;
  size?: number;
  seeders?: number;
  leechers?: number;
  publishDate?: string;
}

export async function searchProwlarrDirect(
  db: PlayarrDB,
  config: AppConfig,
  query: string,
  profile: QualityProfileRow | null
): Promise<ReleaseCandidate[]> {
  const prow = getProwlarrConfig(db, config);
  if (!prow.enabled || !prow.url || !prow.apiKey) {
    return [];
  }

  const url = new URL(`${prow.url}/api/v1/search`);
  url.searchParams.set('query', query);
  url.searchParams.set('type', 'search');
  const cats = prow.categories
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const cat of cats) {
    url.searchParams.append('categories', cat);
  }

  let res: Response;
  try {
    res = await fetch(url, {
      headers: { 'X-Api-Key': prow.apiKey },
      signal: AbortSignal.timeout(25000),
    });
  } catch (err) {
    throw new Error(formatFetchError(err, `${prow.url}/api/v1/search`));
  }
  if (!res.ok) {
    throw new Error(`Prowlarr search returned HTTP ${res.status}`);
  }

  const items = (await res.json()) as ProwlarrSearchItem[];
  const out: ReleaseCandidate[] = [];

  for (const item of items) {
    const title = String(item.title || '').trim();
    const downloadUrl = String(item.magnetUrl || item.downloadUrl || '').trim();
    if (!title || !downloadUrl) continue;

    const protocol: ReleaseProtocol =
      String(item.protocol || '').toLowerCase() === 'usenet'
        ? 'usenet'
        : downloadUrl.startsWith('magnet:') || String(item.protocol || '').toLowerCase() === 'torrent'
          ? 'torrent'
          : 'http';

    const parsed = parseFilename(title);
    const seeders = typeof item.seeders === 'number' ? item.seeders : null;
    const peers = typeof item.leechers === 'number' ? item.leechers : null;

    out.push({
      guid: String(item.guid || downloadUrl),
      title,
      indexerId: Number(item.indexerId || 0),
      indexerName: item.indexer ? `${item.indexer} (Prowlarr)` : 'Prowlarr',
      protocol,
      downloadUrl,
      infoUrl: item.infoUrl || null,
      sizeBytes: Number(item.size || 0) || 0,
      seeders,
      peers,
      publishDate: item.publishDate || null,
      platform: parsed.platform,
      version: parsed.version,
      format: parsed.format,
      artifactType: parsed.artifactType,
      region: parsed.region,
      score: scoreRelease(parsed, seeders, 10, profile),
      downloadClientId: null,
    });
  }

  return out;
}
