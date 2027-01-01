import fs from 'node:fs';
import path from 'node:path';
import type { AppConfig } from '../config.js';
import type { PlayarrDB } from '../db.js';
import type { ReleaseProtocol } from './indexers.js';
import { formatFetchError } from './netError.js';
import { sanitizeSegment } from './storage.js';

export type DownloadClientImplementation =
  | 'qbittorrent'
  | 'transmission'
  | 'sabnzbd'
  | 'nzbget'
  | 'aria2'
  | 'blackhole';

export interface DownloadClientConfig {
  id?: number;
  name: string;
  protocol: ReleaseProtocol;
  implementation: DownloadClientImplementation;
  host: string;
  port: number;
  useSsl: boolean;
  urlBase: string;
  username: string;
  password: string;
  apiKey: string;
  category: string;
  downloadDir: string;
  enabled: boolean;
  priority: number;
  removeCompleted: boolean;
}

export interface DownloadClientTestResult {
  ok: boolean;
  message: string;
  version?: string;
}

export interface GrabRequest {
  title: string;
  downloadUrl: string;
  protocol: ReleaseProtocol;
}

export interface GrabResult {
  externalId: string | null;
  savedPath?: string;
}

function buildClientBaseUrl(client: DownloadClientConfig): string {
  let scheme = client.useSsl ? 'https' : 'http';
  let rawHost = (client.host || '').trim();
  let port = client.port;

  // Handle users accidentally pasting a full URL (e.g. http://192.168.1.10:8080/path) into Host
  const schemeMatch = rawHost.match(/^(https?):\/\//i);
  if (schemeMatch) {
    scheme = schemeMatch[1].toLowerCase();
    rawHost = rawHost.replace(/^https?:\/\//i, '');
  }
  rawHost = rawHost.split('/')[0].trim();

  // Strip embedded :port if present
  const colonIdx = rawHost.lastIndexOf(':');
  if (colonIdx > 0 && !rawHost.includes(']')) {
    const maybePort = Number.parseInt(rawHost.slice(colonIdx + 1), 10);
    if (Number.isFinite(maybePort) && maybePort > 0 && maybePort <= 65535) {
      if (!port) port = maybePort;
      rawHost = rawHost.slice(0, colonIdx);
    }
  }

  const base = (client.urlBase || '').trim().replace(/^\/+|\/+$/g, '');
  const prefix = base ? `/${base}` : '';
  return `${scheme}://${rawHost}:${port}${prefix}`;
}

function basicAuthHeader(username: string, password: string): Record<string, string> {
  if (!username && !password) return {};
  const token = Buffer.from(`${username}:${password}`).toString('base64');
  return { Authorization: `Basic ${token}` };
}

async function qbittorrentLogin(baseUrl: string, username: string, password: string): Promise<string | null> {
  if (!username && !password) return null;
  const body = new URLSearchParams({ username, password });
  const res = await fetch(`${baseUrl}/api/v2/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    throw new Error(`qBittorrent login HTTP ${res.status}`);
  }
  const text = await res.text();
  if (text.trim().toLowerCase() === 'fails.') {
    throw new Error('qBittorrent rejected username/password');
  }
  const setCookie = res.headers.get('set-cookie');
  if (!setCookie) return null;
  return setCookie.split(';')[0];
}

async function transmissionRpc(
  baseUrl: string,
  client: DownloadClientConfig,
  method: string,
  args: Record<string, unknown> = {}
): Promise<Record<string, unknown>> {
  const url = `${baseUrl}/transmission/rpc`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...basicAuthHeader(client.username, client.password),
  };
  const body = JSON.stringify({ method, arguments: args });

  let res = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(10000) });
  if (res.status === 409) {
    const sessionId = res.headers.get('x-transmission-session-id');
    if (sessionId) {
      headers['X-Transmission-Session-Id'] = sessionId;
      res = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(10000) });
    }
  }
  if (!res.ok) {
    throw new Error(`Transmission HTTP ${res.status}`);
  }
  const data = (await res.json()) as { result: string; arguments?: Record<string, unknown> };
  if (data.result !== 'success') {
    throw new Error(`Transmission error: ${data.result}`);
  }
  return data.arguments || {};
}

export async function testDownloadClient(
  client: DownloadClientConfig,
  config: AppConfig
): Promise<DownloadClientTestResult> {
  try {
    if (client.implementation === 'blackhole') {
      const targetDir = path.resolve(client.downloadDir.trim() || config.watchDir);
      fs.mkdirSync(targetDir, { recursive: true });
      fs.accessSync(targetDir, fs.constants.W_OK);
      return { ok: true, message: `Writable folder ready: ${targetDir}` };
    }

    const baseUrl = buildClientBaseUrl(client);

    if (client.implementation === 'qbittorrent') {
      const cookie = await qbittorrentLogin(baseUrl, client.username, client.password);
      const res = await fetch(`${baseUrl}/api/v2/app/version`, {
        headers: cookie ? { Cookie: cookie } : {},
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return { ok: false, message: `HTTP ${res.status}` };
      const version = (await res.text()).trim();
      return { ok: true, message: `Connected to qBittorrent ${version}`, version };
    }

    if (client.implementation === 'transmission') {
      const args = await transmissionRpc(baseUrl, client, 'session-get');
      const version = String(args.version || 'unknown');
      return { ok: true, message: `Connected to Transmission ${version}`, version };
    }

    if (client.implementation === 'sabnzbd') {
      const url = new URL(`${baseUrl}/api`);
      url.searchParams.set('mode', 'version');
      url.searchParams.set('output', 'json');
      if (client.apiKey) url.searchParams.set('apikey', client.apiKey);
      const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
      if (!res.ok) return { ok: false, message: `HTTP ${res.status}` };
      const data = (await res.json()) as { version?: string; error?: string };
      if (data.error) return { ok: false, message: `SABnzbd: ${data.error}` };
      return { ok: true, message: `Connected to SABnzbd ${data.version || ''}`.trim(), version: data.version };
    }

    if (client.implementation === 'nzbget') {
      const res = await fetch(`${baseUrl}/jsonrpc`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...basicAuthHeader(client.username, client.password),
        },
        body: JSON.stringify({ method: 'version', params: [] }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return { ok: false, message: `HTTP ${res.status}` };
      const data = (await res.json()) as { result?: string; error?: { message?: string } };
      if (data.error) return { ok: false, message: `NZBGet: ${data.error.message || 'RPC error'}` };
      return { ok: true, message: `Connected to NZBGet ${data.result || ''}`.trim(), version: data.result };
    }

    if (client.implementation === 'aria2') {
      const params = client.apiKey ? [`token:${client.apiKey}`] : [];
      const res = await fetch(`${baseUrl}/jsonrpc`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 'playarr', method: 'aria2.getVersion', params }),
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return { ok: false, message: `HTTP ${res.status}` };
      const data = (await res.json()) as {
        result?: { version?: string };
        error?: { message?: string };
      };
      if (data.error) return { ok: false, message: `Aria2: ${data.error.message || 'RPC error'}` };
      const version = data.result?.version;
      return { ok: true, message: `Connected to Aria2 ${version || ''}`.trim(), version };
    }

    return { ok: false, message: `Unsupported client implementation: ${client.implementation}` };
  } catch (err) {
    return {
      ok: false,
      message: formatFetchError(err, client.implementation === 'blackhole' ? client.downloadDir : buildClientBaseUrl(client)),
    };
  }
}

export async function sendToDownloadClient(
  client: DownloadClientConfig,
  config: AppConfig,
  req: GrabRequest
): Promise<GrabResult> {
  if (client.implementation === 'blackhole') {
    const targetDir = path.resolve(client.downloadDir.trim() || config.watchDir);
    fs.mkdirSync(targetDir, { recursive: true });
    const safeName = sanitizeSegment(req.title).slice(0, 120);

    if (req.downloadUrl.startsWith('magnet:')) {
      const savedPath = path.join(targetDir, `${safeName}.magnet`);
      fs.writeFileSync(savedPath, req.downloadUrl + '\n', 'utf8');
      return { externalId: path.basename(savedPath), savedPath };
    }

    try {
      const res = await fetch(req.downloadUrl, { signal: AbortSignal.timeout(15000) });
      if (res.ok) {
        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        const ext = contentType.includes('bittorrent')
          ? '.torrent'
          : contentType.includes('nzb')
            ? '.nzb'
            : path.extname(new URL(req.downloadUrl).pathname) || '.bin';
        const savedPath = path.join(targetDir, `${safeName}${ext}`);
        const buf = Buffer.from(await res.arrayBuffer());
        fs.writeFileSync(savedPath, buf);
        return { externalId: path.basename(savedPath), savedPath };
      }
    } catch {
      // Fall through to writing a .url pointer file
    }

    const savedPath = path.join(targetDir, `${safeName}.url`);
    fs.writeFileSync(savedPath, `[InternetShortcut]\nURL=${req.downloadUrl}\n`, 'utf8');
    return { externalId: path.basename(savedPath), savedPath };
  }

  const baseUrl = buildClientBaseUrl(client);
  try {
    return await dispatchToHttpClient(client, baseUrl, req);
  } catch (err) {
    throw new Error(formatFetchError(err, baseUrl));
  }
}

async function dispatchToHttpClient(
  client: DownloadClientConfig,
  baseUrl: string,
  req: GrabRequest
): Promise<GrabResult> {

  if (client.implementation === 'qbittorrent') {
    const cookie = await qbittorrentLogin(baseUrl, client.username, client.password);
    const body = new URLSearchParams({ urls: req.downloadUrl });
    if (client.category) body.set('category', client.category);
    if (client.downloadDir) body.set('savepath', client.downloadDir);
    const headers: Record<string, string> = {
      'Content-Type': 'application/x-www-form-urlencoded',
      ...(cookie ? { Cookie: cookie } : {}),
    };
    const res = await fetch(`${baseUrl}/api/v2/torrents/add`, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`qBittorrent add HTTP ${res.status}`);
    return { externalId: null };
  }

  if (client.implementation === 'transmission') {
    const args: Record<string, unknown> = { filename: req.downloadUrl };
    if (client.downloadDir) args['download-dir'] = client.downloadDir;
    const result = await transmissionRpc(baseUrl, client, 'torrent-add', args);
    const added = (result['torrent-added'] || result['torrent-duplicate']) as
      | { hashString?: string; id?: number }
      | undefined;
    return { externalId: added?.hashString || (added?.id ? String(added.id) : null) };
  }

  if (client.implementation === 'sabnzbd') {
    const url = new URL(`${baseUrl}/api`);
    url.searchParams.set('mode', 'addurl');
    url.searchParams.set('name', req.downloadUrl);
    url.searchParams.set('nzbname', req.title);
    url.searchParams.set('output', 'json');
    if (client.category) url.searchParams.set('cat', client.category);
    if (client.apiKey) url.searchParams.set('apikey', client.apiKey);
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`SABnzbd add HTTP ${res.status}`);
    const data = (await res.json()) as { status?: boolean; nzo_ids?: string[]; error?: string };
    if (data.status === false || data.error) {
      throw new Error(`SABnzbd: ${data.error || 'Failed to queue NZB'}`);
    }
    return { externalId: data.nzo_ids?.[0] || null };
  }

  if (client.implementation === 'nzbget') {
    const res = await fetch(`${baseUrl}/jsonrpc`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...basicAuthHeader(client.username, client.password),
      },
      body: JSON.stringify({
        method: 'append',
        params: [req.title, req.downloadUrl, client.category || '', 0, false, false, '', 0, 'SCORE', []],
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`NZBGet append HTTP ${res.status}`);
    const data = (await res.json()) as { result?: number; error?: { message?: string } };
    if (data.error) throw new Error(`NZBGet: ${data.error.message || 'RPC error'}`);
    return { externalId: data.result ? String(data.result) : null };
  }

  if (client.implementation === 'aria2') {
    const options: Record<string, string> = {};
    if (client.downloadDir) options.dir = client.downloadDir;
    const params: unknown[] = [];
    if (client.apiKey) params.push(`token:${client.apiKey}`);
    params.push([req.downloadUrl], options);
    const res = await fetch(`${baseUrl}/jsonrpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 'playarr', method: 'aria2.addUri', params }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) throw new Error(`Aria2 addUri HTTP ${res.status}`);
    const data = (await res.json()) as { result?: string; error?: { message?: string } };
    if (data.error) throw new Error(`Aria2: ${data.error.message || 'RPC error'}`);
    return { externalId: data.result || null };
  }

  throw new Error(`Unsupported download client implementation: ${client.implementation}`);
}

export interface DownloadClientRow {
  id: number;
  name: string;
  protocol: ReleaseProtocol;
  implementation: DownloadClientImplementation;
  host: string;
  port: number;
  use_ssl: number;
  url_base: string;
  username: string;
  password: string;
  api_key: string;
  category: string;
  download_dir: string;
  enabled: number;
  priority: number;
  remove_completed: number;
  last_tested_at: string | null;
  last_test_ok: number | null;
  last_test_message: string | null;
  created_at: string;
  updated_at: string;
}

export function rowToClientConfig(row: DownloadClientRow): DownloadClientConfig {
  return {
    id: row.id,
    name: row.name,
    protocol: row.protocol,
    implementation: row.implementation,
    host: row.host,
    port: row.port,
    useSsl: Boolean(row.use_ssl),
    urlBase: row.url_base,
    username: row.username,
    password: row.password,
    apiKey: row.api_key,
    category: row.category,
    downloadDir: row.download_dir,
    enabled: Boolean(row.enabled),
    priority: row.priority,
    removeCompleted: Boolean(row.remove_completed),
  };
}

export function selectDownloadClient(
  db: PlayarrDB,
  protocol: ReleaseProtocol,
  explicitClientId?: number | null,
  indexerClientId?: number | null
): DownloadClientRow | null {
  const tryId = (id: number | null | undefined) => {
    if (!id) return null;
    const row = db
      .prepare('SELECT * FROM download_clients WHERE id = ? AND enabled = 1')
      .get(id) as unknown as DownloadClientRow | undefined;
    return row || null;
  };

  const explicit = tryId(explicitClientId);
  if (explicit) return explicit;

  const pinned = tryId(indexerClientId);
  if (pinned) return pinned;

  const byProtocol = db
    .prepare('SELECT * FROM download_clients WHERE enabled = 1 AND protocol = ? ORDER BY priority ASC, id ASC LIMIT 1')
    .get(protocol) as unknown as DownloadClientRow | undefined;
  if (byProtocol) return byProtocol;

  const fallbackBlackhole = db
    .prepare("SELECT * FROM download_clients WHERE enabled = 1 AND implementation = 'blackhole' ORDER BY priority ASC, id ASC LIMIT 1")
    .get() as unknown as DownloadClientRow | undefined;
  return fallbackBlackhole || null;
}
