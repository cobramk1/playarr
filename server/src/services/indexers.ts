import type { AppConfig } from '../config.js';
import type { PlayarrDB } from '../db.js';
import { formatFetchError, normalizeHttpUrl } from './netError.js';
import { getProwlarrConfig, searchProwlarrDirect } from './prowlarr.js';
import { parseFilename, type ParsedFilename } from './storage.js';

export type IndexerImplementation = 'torznab' | 'newznab' | 'rss' | 'json_api';
export type ReleaseProtocol = 'torrent' | 'usenet' | 'http';

export interface IndexerConfig {
  id?: number;
  name: string;
  protocol: ReleaseProtocol;
  implementation: IndexerImplementation;
  baseUrl: string;
  apiKey: string;
  categories: string;
  enableRss: boolean;
  enableSearch: boolean;
  priority: number;
  minimumSeeders: number;
  downloadClientId: number | null;
  tags: string[];
}

export interface ReleaseCandidate {
  guid: string;
  title: string;
  indexerId: number;
  indexerName: string;
  protocol: ReleaseProtocol;
  downloadUrl: string;
  infoUrl: string | null;
  sizeBytes: number;
  seeders: number | null;
  peers: number | null;
  publishDate: string | null;
  platform: string;
  version: string | null;
  format: string;
  artifactType: ParsedFilename['artifactType'];
  region: string;
  score: number;
  downloadClientId: number | null;
}

export interface IndexerTestResult {
  ok: boolean;
  message: string;
  latencyMs: number;
}

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, h) => String.fromCharCode(Number.parseInt(h, 16)))
    .trim();
}

function extractTag(block: string, tag: string): string | null {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]) : null;
}

function extractAttr(block: string, tag: string, attr: string): string | null {
  const re = new RegExp(`<${tag}\\b[^>]*\\b${attr}=["']([^"']*)["'][^>]*\\/?>`, 'i');
  const m = block.match(re);
  return m ? decodeXmlEntities(m[1]) : null;
}

function extractNabAttrs(block: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /<(?:torznab|newznab):attr\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(block)) !== null) {
    const tag = match[0];
    const nameMatch = tag.match(/\bname=["']([^"']+)["']/i);
    const valMatch = tag.match(/\bvalue=["']([^"']*)["']/i);
    if (nameMatch && valMatch) {
      attrs[nameMatch[1].toLowerCase()] = decodeXmlEntities(valMatch[1]);
    }
  }
  return attrs;
}

interface RawReleaseItem {
  guid: string;
  title: string;
  downloadUrl: string;
  infoUrl: string | null;
  sizeBytes: number;
  seeders: number | null;
  peers: number | null;
  publishDate: string | null;
}

function parseRssXml(xml: string): RawReleaseItem[] {
  const items: RawReleaseItem[] = [];
  const blockRe = /<(item|entry)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let match: RegExpExecArray | null;

  while ((match = blockRe.exec(xml)) !== null) {
    const block = match[2];
    const title = extractTag(block, 'title');
    if (!title) continue;

    const enclosureUrl = extractAttr(block, 'enclosure', 'url');
    const enclosureLen = extractAttr(block, 'enclosure', 'length');
    const atomLinkHref = extractAttr(block, 'link', 'href');
    const linkTag = extractTag(block, 'link');
    const guid = extractTag(block, 'guid') || extractTag(block, 'id') || linkTag || title;
    const downloadUrl = enclosureUrl || linkTag || atomLinkHref || '';
    if (!downloadUrl) continue;

    const infoUrl = extractTag(block, 'comments') || (linkTag && linkTag !== downloadUrl ? linkTag : null);
    const publishDate = extractTag(block, 'pubDate') || extractTag(block, 'published') || extractTag(block, 'updated');
    const nabAttrs = extractNabAttrs(block);

    const rawSize = nabAttrs.size || extractTag(block, 'size') || enclosureLen || '0';
    const sizeBytes = Number.parseInt(rawSize, 10);
    const seeders = nabAttrs.seeders !== undefined ? Number.parseInt(nabAttrs.seeders, 10) : null;
    const peers = nabAttrs.peers !== undefined ? Number.parseInt(nabAttrs.peers, 10) : null;

    items.push({
      guid,
      title,
      downloadUrl,
      infoUrl,
      sizeBytes: Number.isFinite(sizeBytes) && sizeBytes >= 0 ? sizeBytes : 0,
      seeders: seeders !== null && Number.isFinite(seeders) ? seeders : null,
      peers: peers !== null && Number.isFinite(peers) ? peers : null,
      publishDate: publishDate || null,
    });
  }

  return items;
}

function buildApiUrl(baseUrl: string, params: Record<string, string | undefined>): string {
  const url = new URL(normalizeHttpUrl(baseUrl));
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      url.searchParams.set(k, v);
    }
  }
  return url.toString();
}

export async function testIndexer(indexer: IndexerConfig): Promise<IndexerTestResult> {
  const started = Date.now();
  let testUrl = normalizeHttpUrl(indexer.baseUrl);
  try {
    if (!testUrl) {
      return { ok: false, message: 'Base URL is required', latencyMs: 0 };
    }
    const headers: Record<string, string> = {};

    if (indexer.implementation === 'torznab' || indexer.implementation === 'newznab') {
      testUrl = buildApiUrl(testUrl, {
        t: 'caps',
        apikey: indexer.apiKey || undefined,
      });
    } else if (indexer.implementation === 'json_api' && indexer.apiKey) {
      headers['X-Api-Key'] = indexer.apiKey;
    }

    const res = await fetch(testUrl, {
      headers,
      signal: AbortSignal.timeout(12000),
    });
    const latencyMs = Date.now() - started;

    if (!res.ok) {
      return {
        ok: false,
        message: `HTTP ${res.status} ${res.statusText || ''}`.trim(),
        latencyMs,
      };
    }

    const text = await res.text();
    if (indexer.implementation === 'torznab' || indexer.implementation === 'newznab') {
      const errorDesc = text.match(/<error[^>]*description=["']([^"']+)["']/i)?.[1];
      if (errorDesc) {
        return { ok: false, message: `Indexer error: ${decodeXmlEntities(errorDesc)}`, latencyMs };
      }
      if (!/<caps\b|<rss\b/i.test(text)) {
        return { ok: false, message: 'Response did not contain valid Torznab/Newznab XML', latencyMs };
      }
      return { ok: true, message: `Connected (${latencyMs} ms)`, latencyMs };
    }

    if (indexer.implementation === 'rss') {
      if (!/<rss\b|<feed\b/i.test(text)) {
        return { ok: false, message: 'Response did not contain a valid RSS or Atom feed', latencyMs };
      }
      const count = parseRssXml(text).length;
      return { ok: true, message: `Valid feed (${count} items, ${latencyMs} ms)`, latencyMs };
    }

    // json_api
    try {
      JSON.parse(text);
    } catch {
      return { ok: false, message: 'Response was not valid JSON', latencyMs };
    }
    return { ok: true, message: `Valid JSON API (${latencyMs} ms)`, latencyMs };
  } catch (err) {
    return {
      ok: false,
      message: formatFetchError(err, testUrl),
      latencyMs: Date.now() - started,
    };
  }
}

export interface QualityProfileRow {
  platform_priority_json: string;
  format_priority_json: string;
}

export function scoreRelease(
  parsed: ParsedFilename,
  seeders: number | null,
  indexerPriority: number,
  profile: QualityProfileRow | null
): number {
  let score = 0;

  if (profile) {
    const platforms = JSON.parse(profile.platform_priority_json || '[]') as string[];
    const formats = JSON.parse(profile.format_priority_json || '[]') as string[];
    const pIdx = platforms.indexOf(parsed.platform);
    if (pIdx >= 0) score += (platforms.length - pIdx) * 100;
    const fIdx = formats.indexOf(parsed.format);
    if (fIdx >= 0) score += (formats.length - fIdx) * 25;
  }

  if (parsed.version) score += 15;
  if (parsed.format === 'gog' || parsed.format === 'itch') score += 10;
  if (seeders !== null && seeders > 0) {
    score += Math.min(50, Math.round(Math.log2(seeders + 1) * 10));
  }
  score += Math.max(0, 50 - indexerPriority);

  return score;
}

function parseJsonResults(data: unknown): RawReleaseItem[] {
  const list = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as Record<string, unknown>).results)
      ? ((data as Record<string, unknown>).results as unknown[])
      : [];

  const items: RawReleaseItem[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const title = String(obj.title || obj.name || '').trim();
    const downloadUrl = String(obj.downloadUrl || obj.download_url || obj.url || obj.magnet || '').trim();
    if (!title || !downloadUrl) continue;
    items.push({
      guid: String(obj.guid || obj.id || downloadUrl),
      title,
      downloadUrl,
      infoUrl: obj.infoUrl ? String(obj.infoUrl) : null,
      sizeBytes: Number(obj.sizeBytes || obj.size || 0) || 0,
      seeders: obj.seeders !== undefined && obj.seeders !== null ? Number(obj.seeders) : null,
      peers: obj.peers !== undefined && obj.peers !== null ? Number(obj.peers) : null,
      publishDate: obj.publishDate ? String(obj.publishDate) : null,
    });
  }
  return items;
}

interface IndexerRow {
  id: number;
  name: string;
  protocol: ReleaseProtocol;
  implementation: IndexerImplementation;
  base_url: string;
  api_key: string;
  categories: string;
  enable_rss: number;
  enable_search: number;
  priority: number;
  minimum_seeders: number;
  download_client_id: number | null;
}

export function hasSearchableSources(db: PlayarrDB, config: AppConfig): boolean {
  const prow = getProwlarrConfig(db, config);
  if (prow.enabled) return true;
  const count = (
    db.prepare('SELECT COUNT(*) AS c FROM indexers WHERE enable_search = 1').get() as { c: number }
  ).c;
  return count > 0;
}

export async function searchIndexers(
  db: PlayarrDB,
  query: string,
  game?: { qualityProfileId?: number | null },
  config?: AppConfig
): Promise<{
  releases: ReleaseCandidate[];
  indexerErrors: Array<{ indexerId: number; name: string; error: string }>;
}> {
  const rows = db
    .prepare('SELECT * FROM indexers WHERE enable_search = 1 ORDER BY priority ASC, id ASC')
    .all() as unknown as IndexerRow[];

  const profile = game?.qualityProfileId
    ? ((db
        .prepare('SELECT platform_priority_json, format_priority_json FROM quality_profiles WHERE id = ?')
        .get(game.qualityProfileId) as unknown as QualityProfileRow) || null)
    : null;

  const prowEnabled = config ? getProwlarrConfig(db, config).enabled : false;
  if (rows.length === 0 && !prowEnabled) {
    return { releases: [], indexerErrors: [] };
  }

  const queryTokens = query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  const releases: ReleaseCandidate[] = [];
  const indexerErrors: Array<{ indexerId: number; name: string; error: string }> = [];

  // Query native Prowlarr direct search in parallel with individual indexers
  const prowlarrPromise =
    config && prowEnabled
      ? searchProwlarrDirect(db, config, query, profile)
          .then((items) => releases.push(...items))
          .catch((err) => {
            indexerErrors.push({
              indexerId: 0,
              name: 'Prowlarr',
              error: err instanceof Error ? err.message : String(err),
            });
          })
      : Promise.resolve();

  const settledPromise = Promise.allSettled(
    rows.map(async (row) => {
      let url = normalizeHttpUrl(row.base_url);
      const headers: Record<string, string> = {};

      if (row.implementation === 'torznab' || row.implementation === 'newznab') {
        url = buildApiUrl(url, {
          t: 'search',
          q: query,
          cat: row.categories || undefined,
          apikey: row.api_key || undefined,
        });
      } else if (row.implementation === 'json_api') {
        url = buildApiUrl(url, {
          q: query,
          apikey: row.api_key || undefined,
        });
        if (row.api_key) headers['X-Api-Key'] = row.api_key;
      }

      let res: Response;
      try {
        res = await fetch(url, {
          headers,
          signal: AbortSignal.timeout(20000),
        });
      } catch (err) {
        throw new Error(formatFetchError(err, normalizeHttpUrl(row.base_url)));
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }

      let rawItems: RawReleaseItem[];
      if (row.implementation === 'json_api') {
        rawItems = parseJsonResults(await res.json());
      } else {
        const xml = await res.text();
        const errorDesc = xml.match(/<error[^>]*description=["']([^"']+)["']/i)?.[1];
        if (errorDesc) {
          throw new Error(decodeXmlEntities(errorDesc));
        }
        rawItems = parseRssXml(xml);
      }

      if (row.implementation === 'rss' && queryTokens.length > 0) {
        rawItems = rawItems.filter((item) => {
          const lower = item.title.toLowerCase();
          return queryTokens.every((t) => lower.includes(t));
        });
      }

      const candidates: ReleaseCandidate[] = [];
      for (const item of rawItems) {
        if (
          row.protocol === 'torrent' &&
          item.seeders !== null &&
          item.seeders < row.minimum_seeders
        ) {
          continue;
        }
        const parsed = parseFilename(item.title);
        candidates.push({
          guid: item.guid,
          title: item.title,
          indexerId: row.id,
          indexerName: row.name,
          protocol: row.protocol,
          downloadUrl: item.downloadUrl,
          infoUrl: item.infoUrl,
          sizeBytes: item.sizeBytes,
          seeders: item.seeders,
          peers: item.peers,
          publishDate: item.publishDate,
          platform: parsed.platform,
          version: parsed.version,
          format: parsed.format,
          artifactType: parsed.artifactType,
          region: parsed.region,
          score: scoreRelease(parsed, item.seeders, row.priority, profile),
          downloadClientId: row.download_client_id,
        });
      }
      return candidates;
    })
  );

  const [, settled] = await Promise.all([prowlarrPromise, settledPromise]);

  settled.forEach((result, i) => {
    const row = rows[i];
    if (result.status === 'fulfilled') {
      releases.push(...result.value);
    } else {
      indexerErrors.push({
        indexerId: row.id,
        name: row.name,
        error: result.reason instanceof Error ? result.reason.message : String(result.reason),
      });
    }
  });

  // Deduplicate releases (e.g. if both Prowlarr direct & synced Torznab are active)
  const deduped = new Map<string, ReleaseCandidate>();
  for (const rel of releases) {
    const key = `${rel.guid || ''}|${rel.title.toLowerCase()}`;
    const existing = deduped.get(key);
    if (!existing || rel.score > existing.score) {
      deduped.set(key, rel);
    }
  }

  const sorted = Array.from(deduped.values()).sort((a, b) => b.score - a.score);
  return { releases: sorted, indexerErrors };
}
