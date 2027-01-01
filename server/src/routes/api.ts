import crypto from 'node:crypto';
import fs from 'node:fs';
import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import { getSetting, getSettingsMap, logHistory, setSetting, type PlayarrDB } from '../db.js';
import { broadcast } from '../events.js';
import {
  browseCatalog,
  getDiscoverFeed,
  getGameMetadataDetails,
  isIgdbConfigured,
  lookupGames,
  slugify,
} from '../services/metadata.js';
import {
  hasSearchableSources,
  searchIndexers,
  testIndexer,
  type IndexerConfig,
  type IndexerImplementation,
  type ReleaseProtocol,
} from '../services/indexers.js';
import {
  getProwlarrConfig,
  syncProwlarrIndexers,
  testProwlarr,
} from '../services/prowlarr.js';
import {
  rowToClientConfig,
  selectDownloadClient,
  sendToDownloadClient,
  testDownloadClient,
  type DownloadClientConfig,
  type DownloadClientImplementation,
  type DownloadClientRow,
} from '../services/downloadClients.js';
import {
  importFileIntoLibrary,
  parseFilename,
  recalculateGameStatus,
  scanLibraryDisk,
  scanWatchFolder,
  verifyGameArtifacts,
} from '../services/storage.js';

function mapGame(row: Record<string, unknown>) {
  return {
    id: row.id,
    igdbId: row.igdb_id ?? null,
    steamAppId: row.steam_app_id ?? null,
    slug: row.slug,
    title: row.title,
    releaseDate: row.release_date,
    summary: row.summary || '',
    developer: row.developer || '',
    genres: JSON.parse((row.genres_json as string) || '[]'),
    platforms: JSON.parse((row.platforms_json as string) || '[]'),
    coverUrl: row.cover_url || null,
    heroUrl: row.hero_url || null,
    monitored: Boolean(row.monitored),
    status: row.status,
    qualityProfileId: row.quality_profile_id,
    rootFolder: row.root_folder,
    latestKnownVersion: row.latest_known_version || null,
    artifactCount: row.artifact_count ?? undefined,
    totalSizeBytes: row.total_size_bytes ?? undefined,
    unverifiedCount: row.unverified_count ?? undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapArtifact(row: Record<string, unknown>) {
  return {
    id: row.id,
    gameId: row.game_id,
    platform: row.platform,
    artifactType: row.artifact_type,
    version: row.version,
    format: row.format,
    region: row.region || 'Global',
    relativePath: row.relative_path,
    sizeBytes: row.size_bytes,
    sha256: row.sha256,
    verified: Boolean(row.verified),
    sourceProvider: row.source_provider,
    addedAt: row.added_at,
    lastVerifiedAt: row.last_verified_at,
  };
}

function mapProfile(row: Record<string, unknown>) {
  return {
    id: row.id,
    name: row.name,
    platformPriority: JSON.parse((row.platform_priority_json as string) || '[]'),
    formatPriority: JSON.parse((row.format_priority_json as string) || '[]'),
    preferCompleteEdition: Boolean(row.prefer_complete_edition),
    autoTrackPatches: Boolean(row.auto_track_patches),
    includeExtras: Boolean(row.include_extras),
    requireVerified: Boolean(row.require_verified),
    createdAt: row.created_at,
  };
}

function mapProvider(row: Record<string, unknown>) {
  return {
    id: row.id,
    type: row.type,
    name: row.name,
    enabled: Boolean(row.enabled),
    priority: row.priority,
    config: JSON.parse((row.config_json as string) || '{}'),
    lastSyncAt: row.last_sync_at,
  };
}

function mapQueueJob(row: Record<string, unknown>) {
  return {
    id: row.id,
    gameId: row.game_id,
    providerId: row.provider_id,
    title: row.title,
    platform: row.platform,
    version: row.version,
    status: row.status,
    progress: row.progress,
    sourcePath: row.source_path,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapHistory(row: Record<string, unknown>) {
  return {
    id: row.id,
    gameId: row.game_id,
    gameTitle: row.game_title || null,
    eventType: row.event_type,
    message: row.message,
    details: JSON.parse((row.details_json as string) || '{}'),
    createdAt: row.created_at,
  };
}

const MASK = '••••••••';

function mapIndexer(row: Record<string, unknown>) {
  const apiKey = String(row.api_key || '');
  return {
    id: row.id,
    name: row.name,
    protocol: row.protocol,
    implementation: row.implementation,
    baseUrl: row.base_url,
    apiKey: apiKey ? MASK : '',
    hasApiKey: Boolean(apiKey),
    categories: row.categories || '',
    enableRss: Boolean(row.enable_rss),
    enableSearch: Boolean(row.enable_search),
    priority: row.priority,
    minimumSeeders: row.minimum_seeders,
    downloadClientId: row.download_client_id ?? null,
    tags: JSON.parse((row.tags_json as string) || '[]'),
    lastTestedAt: row.last_tested_at || null,
    lastTestOk: row.last_test_ok === null || row.last_test_ok === undefined ? null : Boolean(row.last_test_ok),
    lastTestMessage: row.last_test_message || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapDownloadClient(row: Record<string, unknown>) {
  const password = String(row.password || '');
  const apiKey = String(row.api_key || '');
  return {
    id: row.id,
    name: row.name,
    protocol: row.protocol,
    implementation: row.implementation,
    host: row.host,
    port: row.port,
    useSsl: Boolean(row.use_ssl),
    urlBase: row.url_base || '',
    username: row.username || '',
    password: password ? MASK : '',
    hasPassword: Boolean(password),
    apiKey: apiKey ? MASK : '',
    hasApiKey: Boolean(apiKey),
    category: row.category || '',
    downloadDir: row.download_dir || '',
    enabled: Boolean(row.enabled),
    priority: row.priority,
    removeCompleted: Boolean(row.remove_completed),
    lastTestedAt: row.last_tested_at || null,
    lastTestOk: row.last_test_ok === null || row.last_test_ok === undefined ? null : Boolean(row.last_test_ok),
    lastTestMessage: row.last_test_message || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function escapeIcs(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

export function createApiRouter(db: PlayarrDB, config: AppConfig): Router {
  const router = Router();

  // Optional API key middleware (skips /health)
  router.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path === '/health') {
      next();
      return;
    }
    const authEnabled = getSetting(db, 'auth_enabled', 'false') === 'true';
    if (!authEnabled) {
      next();
      return;
    }
    const expected = getSetting(db, 'api_key', '');
    const provided =
      (req.headers['x-api-key'] as string | undefined) ||
      (typeof req.query.apikey === 'string' ? req.query.apikey : '');
    if (expected && provided === expected) {
      next();
      return;
    }
    res.status(401).json({ error: 'Invalid or missing API key' });
  });

  // Health & Status
  router.get('/health', (_req, res) => {
    try {
      db.prepare('SELECT 1').get();
      res.json({ status: 'ok', service: 'playarr', version: config.version });
    } catch (err) {
      res.status(500).json({ status: 'error', error: err instanceof Error ? err.message : 'DB error' });
    }
  });

  router.get('/system/status', (_req, res) => {
    const gamesCount = (db.prepare('SELECT COUNT(*) AS c FROM games').get() as { c: number }).c;
    const missingCount = (
      db.prepare("SELECT COUNT(*) AS c FROM games WHERE monitored = 1 AND status = 'missing'").get() as { c: number }
    ).c;
    const updatesCount = (
      db.prepare("SELECT COUNT(*) AS c FROM games WHERE monitored = 1 AND status = 'update_available'").get() as { c: number }
    ).c;
    const unverifiedCount = (
      db.prepare('SELECT COUNT(*) AS c FROM artifacts WHERE verified = 0').get() as { c: number }
    ).c;
    const artifactsCount = (db.prepare('SELECT COUNT(*) AS c FROM artifacts').get() as { c: number }).c;
    const activeQueueCount = (
      db.prepare("SELECT COUNT(*) AS c FROM queue_jobs WHERE status IN ('queued','downloading','verifying','importing')").get() as { c: number }
    ).c;
    const totalSizeBytes = (
      db.prepare('SELECT COALESCE(SUM(size_bytes), 0) AS s FROM artifacts').get() as { s: number }
    ).s;
    const indexersCount = (db.prepare('SELECT COUNT(*) AS c FROM indexers').get() as { c: number }).c;
    const downloadClientsCount = (
      db.prepare('SELECT COUNT(*) AS c FROM download_clients').get() as { c: number }
    ).c;
    const pendingRequestsCount = (
      db.prepare("SELECT COUNT(*) AS c FROM game_requests WHERE status = 'pending'").get() as { c: number }
    ).c;
    const totalRequestsCount = (
      db.prepare('SELECT COUNT(*) AS c FROM game_requests').get() as { c: number }
    ).c;

    res.json({
      version: config.version,
      nodeVersion: process.version,
      igdbMode: isIgdbConfigured(db, config) ? 'live' : 'catalog',
      metadataMode: isIgdbConfigured(db, config) ? 'igdb' : 'steam_live',
      prowlarrEnabled: getProwlarrConfig(db, config).enabled,
      counts: {
        games: gamesCount,
        missing: missingCount,
        updates: updatesCount,
        unverified: unverifiedCount,
        artifacts: artifactsCount,
        activeQueue: activeQueueCount,
        wantedTotal: missingCount + updatesCount + unverifiedCount,
        indexers: indexersCount,
        downloadClients: downloadClientsCount,
        pendingRequests: pendingRequestsCount,
        totalRequests: totalRequestsCount,
      },
      storage: {
        totalSizeBytes,
        configDir: config.configDir,
        dataDir: config.dataDir,
        watchDir: config.watchDir,
        libraryDir: config.libraryDir,
        datsDir: config.datsDir,
      },
      watchFilesPending: fs.existsSync(config.watchDir)
        ? fs.readdirSync(config.watchDir).filter((f) => !f.startsWith('.')).length
        : 0,
    });
  });

  // Lookup
  router.get('/lookup', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const result = await lookupGames(db, config, q);
    res.json(result);
  });

  // Games CRUD
  router.get('/games', (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : '';
    const platform = typeof req.query.platform === 'string' ? req.query.platform : '';
    const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const rows = db
      .prepare(`
        SELECT g.*,
               COUNT(DISTINCT a.id) AS artifact_count,
               COALESCE(SUM(a.size_bytes), 0) AS total_size_bytes,
               SUM(CASE WHEN a.verified = 0 THEN 1 ELSE 0 END) AS unverified_count
        FROM games g
        LEFT JOIN artifacts a ON a.game_id = g.id
        GROUP BY g.id
        ORDER BY g.title COLLATE NOCASE ASC
      `)
      .all() as Array<Record<string, unknown>>;

    let games = rows.map(mapGame);
    if (status && status !== 'all') {
      games = games.filter((g) => g.status === status);
    }
    if (platform && platform !== 'all') {
      games = games.filter((g) => g.platforms.includes(platform));
    }
    if (search) {
      games = games.filter(
        (g) =>
          String(g.title).toLowerCase().includes(search) ||
          String(g.developer).toLowerCase().includes(search)
      );
    }
    res.json(games);
  });

  const createGameSchema = z.object({
    igdbId: z.number().int().positive().nullable().optional(),
    steamAppId: z.number().int().positive().nullable().optional(),
    title: z.string().min(1).max(200),
    slug: z.string().optional(),
    releaseDate: z.string().nullable().optional(),
    summary: z.string().optional(),
    developer: z.string().optional(),
    genres: z.array(z.string()).optional(),
    platforms: z.array(z.string()).min(1).optional(),
    coverUrl: z.string().nullable().optional(),
    heroUrl: z.string().nullable().optional(),
    monitored: z.boolean().optional(),
    qualityProfileId: z.number().int().positive().nullable().optional(),
    latestKnownVersion: z.string().nullable().optional(),
    searchOnAdd: z.boolean().optional(),
    autoGrab: z.boolean().optional(),
    addons: z
      .array(
        z.object({
          kind: z.enum(['dlc', 'expansion', 'extra']),
          title: z.string().min(1),
        })
      )
      .optional(),
  });

  router.post('/games', async (req, res) => {
    const parsed = createGameSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid game payload', details: parsed.error.flatten() });
      return;
    }
    const data = parsed.data;
    const now = new Date().toISOString();
    const defaultProfile = db
      .prepare('SELECT id FROM quality_profiles ORDER BY id ASC LIMIT 1')
      .get() as { id: number } | undefined;

    try {
      const result = db
        .prepare(`
          INSERT INTO games
            (igdb_id, steam_app_id, slug, title, release_date, summary, developer, genres_json, platforms_json, cover_url, hero_url, monitored, status, quality_profile_id, root_folder, latest_known_version, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'missing', ?, ?, ?, ?, ?)
        `)
        .run(
          data.igdbId ?? null,
          data.steamAppId ?? null,
          data.slug || slugify(data.title),
          data.title.trim(),
          data.releaseDate ?? null,
          data.summary || '',
          data.developer || '',
          JSON.stringify(data.genres || []),
          JSON.stringify(data.platforms || ['win64']),
          data.coverUrl ?? null,
          data.heroUrl ?? null,
          data.monitored === false ? 0 : 1,
          data.qualityProfileId ?? defaultProfile?.id ?? null,
          config.libraryDir,
          data.latestKnownVersion ?? null,
          now,
          now
        );
      const gameId = Number(result.lastInsertRowid);

      if (data.addons && data.addons.length > 0) {
        const insertAddon = db.prepare(
          'INSERT INTO game_addons (game_id, kind, title, monitored, installed) VALUES (?, ?, ?, 1, 0)'
        );
        for (const addon of data.addons) {
          insertAddon.run(gameId, addon.kind, addon.title);
        }
      }

      logHistory(db, 'game_added', `Added "${data.title}" to library`, gameId, {
        platforms: data.platforms || ['win64'],
      });
      broadcast('library_updated', { gameId, action: 'created' });

      // Optional automatic Prowlarr / indexer search on Add
      const prowCfg = getProwlarrConfig(db, config);
      const shouldSearch = data.searchOnAdd ?? prowCfg.searchOnAdd;
      const shouldAutoGrab = data.autoGrab ?? prowCfg.autoGrabOnAdd;
      let prowlarrSearch: {
        searched: boolean;
        releaseCount: number;
        releases: unknown[];
        indexerErrors: Array<{ indexerId: number; name: string; error: string }>;
        autoGrabbed: { clientName: string; title: string; jobId: number } | null;
      } = {
        searched: false,
        releaseCount: 0,
        releases: [],
        indexerErrors: [],
        autoGrabbed: null,
      };

      if (shouldSearch && hasSearchableSources(db, config)) {
        const searchRes = await searchIndexers(
          db,
          data.title.trim(),
          { qualityProfileId: data.qualityProfileId ?? defaultProfile?.id ?? null },
          config
        );
        logHistory(
          db,
          'prowlarr_search',
          `Searched Prowlarr/indexers for "${data.title.trim()}": ${searchRes.releases.length} release(s) found`,
          gameId,
          { releaseCount: searchRes.releases.length, errors: searchRes.indexerErrors.length }
        );

        let autoGrabbed: { clientName: string; title: string; jobId: number } | null = null;
        if (shouldAutoGrab && searchRes.releases.length > 0) {
          const best = searchRes.releases[0];
          const clientRow = selectDownloadClient(db, best.protocol, null, best.downloadClientId);
          if (clientRow) {
            try {
              const clientCfg = rowToClientConfig(clientRow);
              const grabRes = await sendToDownloadClient(clientCfg, config, {
                title: best.title,
                downloadUrl: best.downloadUrl,
                protocol: best.protocol,
              });
              const jobStatus = clientCfg.implementation === 'blackhole' ? 'queued' : 'downloading';
              const gNow = new Date().toISOString();
              const localIndexerId =
                best.indexerId &&
                db.prepare('SELECT id FROM indexers WHERE id = ?').get(best.indexerId)
                  ? best.indexerId
                  : null;
              const jobInsert = db
                .prepare(`
                  INSERT INTO queue_jobs
                    (game_id, provider_id, indexer_id, download_client_id, title, platform, version, status, progress, source_path, download_url, external_id, error_message, created_at, updated_at)
                  VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, NULL, ?, ?)
                `)
                .run(
                  gameId,
                  localIndexerId,
                  clientRow.id,
                  best.title,
                  best.platform,
                  best.version ?? null,
                  jobStatus,
                  grabRes.savedPath || null,
                  best.downloadUrl,
                  grabRes.externalId || null,
                  gNow,
                  gNow
                );
              const jobId = Number(jobInsert.lastInsertRowid);
              logHistory(
                db,
                'release_grabbed',
                `Auto-grabbed "${best.title}" via ${clientRow.name}`,
                gameId,
                { clientName: clientRow.name, externalId: grabRes.externalId, savedPath: grabRes.savedPath }
              );
              broadcast('queue_updated', { jobId, status: jobStatus, progress: 0, title: best.title });
              autoGrabbed = { clientName: clientRow.name, title: best.title, jobId };
            } catch {
              // Keep search results available even if auto-grab fails
            }
          }
        }

        prowlarrSearch = {
          searched: true,
          releaseCount: searchRes.releases.length,
          releases: searchRes.releases,
          indexerErrors: searchRes.indexerErrors,
          autoGrabbed,
        };
      }

      const row = db.prepare('SELECT * FROM games WHERE id = ?').get(gameId) as Record<string, unknown>;
      res.status(201).json({ ...mapGame(row), prowlarrSearch });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create game';
      if (msg.includes('UNIQUE constraint')) {
        res.status(409).json({ error: 'This game is already in your library' });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  router.get('/games/:id', (req, res) => {
    const id = Number(req.params.id);
    const row = db.prepare('SELECT * FROM games WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Game not found' });
      return;
    }
    const artifacts = (
      db.prepare('SELECT * FROM artifacts WHERE game_id = ? ORDER BY added_at DESC').all(id) as Array<
        Record<string, unknown>
      >
    ).map(mapArtifact);
    const addons = (
      db.prepare('SELECT * FROM game_addons WHERE game_id = ? ORDER BY id ASC').all(id) as Array<
        Record<string, unknown>
      >
    ).map((a) => ({
      id: a.id,
      gameId: a.game_id,
      kind: a.kind,
      title: a.title,
      monitored: Boolean(a.monitored),
      installed: Boolean(a.installed),
    }));

    res.json({
      ...mapGame(row),
      artifacts,
      addons,
    });
  });

  const updateGameSchema = z.object({
    title: z.string().min(1).max(200).optional(),
    monitored: z.boolean().optional(),
    qualityProfileId: z.number().int().positive().nullable().optional(),
    platforms: z.array(z.string()).min(1).optional(),
    latestKnownVersion: z.string().nullable().optional(),
    summary: z.string().optional(),
    releaseDate: z.string().nullable().optional(),
  });

  router.put('/games/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM games WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Game not found' });
      return;
    }
    const parsed = updateGameSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    db.prepare(`
      UPDATE games
      SET title = ?, monitored = ?, quality_profile_id = ?, platforms_json = ?,
          latest_known_version = ?, summary = ?, release_date = ?, updated_at = ?
      WHERE id = ?
    `).run(
      d.title ?? (existing.title as string),
      d.monitored === undefined ? (existing.monitored as number) : d.monitored ? 1 : 0,
      d.qualityProfileId === undefined ? (existing.quality_profile_id as number | null) : d.qualityProfileId,
      d.platforms ? JSON.stringify(d.platforms) : (existing.platforms_json as string),
      d.latestKnownVersion === undefined ? (existing.latest_known_version as string | null) : d.latestKnownVersion,
      d.summary ?? (existing.summary as string),
      d.releaseDate === undefined ? (existing.release_date as string | null) : d.releaseDate,
      new Date().toISOString(),
      id
    );
    recalculateGameStatus(db, id);
    broadcast('library_updated', { gameId: id, action: 'updated' });
    const updated = db.prepare('SELECT * FROM games WHERE id = ?').get(id) as Record<string, unknown>;
    res.json(mapGame(updated));
  });

  router.delete('/games/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT title FROM games WHERE id = ?').get(id) as { title: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Game not found' });
      return;
    }
    db.prepare('DELETE FROM games WHERE id = ?').run(id);
    logHistory(db, 'game_deleted', `Removed "${existing.title}" from library`, null);
    broadcast('library_updated', { gameId: id, action: 'deleted' });
    res.status(204).send();
  });

  // Addons
  router.post('/games/:id/addons', (req, res) => {
    const gameId = Number(req.params.id);
    const schema = z.object({
      kind: z.enum(['dlc', 'expansion', 'extra']),
      title: z.string().min(1).max(200),
      monitored: z.boolean().optional(),
      installed: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid addon payload' });
      return;
    }
    const r = db
      .prepare('INSERT INTO game_addons (game_id, kind, title, monitored, installed) VALUES (?, ?, ?, ?, ?)')
      .run(gameId, parsed.data.kind, parsed.data.title, parsed.data.monitored === false ? 0 : 1, parsed.data.installed ? 1 : 0);
    res.status(201).json({
      id: Number(r.lastInsertRowid),
      gameId,
      kind: parsed.data.kind,
      title: parsed.data.title,
      monitored: parsed.data.monitored !== false,
      installed: Boolean(parsed.data.installed),
    });
  });

  router.patch('/games/:id/addons/:addonId', (req, res) => {
    const gameId = Number(req.params.id);
    const addonId = Number(req.params.addonId);
    const existing = db
      .prepare('SELECT * FROM game_addons WHERE id = ? AND game_id = ?')
      .get(addonId, gameId) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Addon not found' });
      return;
    }
    const monitored =
      typeof req.body.monitored === 'boolean' ? (req.body.monitored ? 1 : 0) : (existing.monitored as number);
    const installed =
      typeof req.body.installed === 'boolean' ? (req.body.installed ? 1 : 0) : (existing.installed as number);
    db.prepare('UPDATE game_addons SET monitored = ?, installed = ? WHERE id = ?').run(monitored, installed, addonId);
    res.json({
      id: addonId,
      gameId,
      kind: existing.kind,
      title: existing.title,
      monitored: Boolean(monitored),
      installed: Boolean(installed),
    });
  });

  router.delete('/games/:id/addons/:addonId', (req, res) => {
    const gameId = Number(req.params.id);
    const addonId = Number(req.params.addonId);
    db.prepare('DELETE FROM game_addons WHERE id = ? AND game_id = ?').run(addonId, gameId);
    res.status(204).send();
  });

  // Verify & Scan
  router.post('/games/:id/verify', async (req, res) => {
    try {
      const result = await verifyGameArtifacts(db, config, Number(req.params.id));
      res.json(result);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Verification failed' });
    }
  });

  router.post('/games/:id/scan', async (_req, res) => {
    const watch = await scanWatchFolder(db, config);
    const library = await scanLibraryDisk(db, config);
    res.json({ watch, library });
  });

  router.post('/library/scan', async (_req, res) => {
    const watch = await scanWatchFolder(db, config);
    const library = await scanLibraryDisk(db, config);
    res.json({ watch, library });
  });

  // Quality Profiles
  router.get('/profiles', (_req, res) => {
    const rows = db.prepare('SELECT * FROM quality_profiles ORDER BY id ASC').all() as Array<Record<string, unknown>>;
    res.json(rows.map(mapProfile));
  });

  const profileSchema = z.object({
    name: z.string().min(1).max(100),
    platformPriority: z.array(z.string()).min(1),
    formatPriority: z.array(z.string()).min(1),
    preferCompleteEdition: z.boolean().optional(),
    autoTrackPatches: z.boolean().optional(),
    includeExtras: z.boolean().optional(),
    requireVerified: z.boolean().optional(),
  });

  router.post('/profiles', (req, res) => {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile payload', details: parsed.error.flatten() });
      return;
    }
    const p = parsed.data;
    try {
      const r = db
        .prepare(`
          INSERT INTO quality_profiles
            (name, platform_priority_json, format_priority_json, prefer_complete_edition, auto_track_patches, include_extras, require_verified, created_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `)
        .run(
          p.name,
          JSON.stringify(p.platformPriority),
          JSON.stringify(p.formatPriority),
          p.preferCompleteEdition ? 1 : 0,
          p.autoTrackPatches === false ? 0 : 1,
          p.includeExtras ? 1 : 0,
          p.requireVerified ? 1 : 0,
          new Date().toISOString()
        );
      const row = db
        .prepare('SELECT * FROM quality_profiles WHERE id = ?')
        .get(Number(r.lastInsertRowid)) as Record<string, unknown>;
      res.status(201).json(mapProfile(row));
    } catch (err) {
      res.status(409).json({ error: err instanceof Error ? err.message : 'Profile name already exists' });
    }
  });

  router.put('/profiles/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM quality_profiles WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Profile not found' });
      return;
    }
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid profile payload' });
      return;
    }
    const p = parsed.data;
    db.prepare(`
      UPDATE quality_profiles
      SET name = ?, platform_priority_json = ?, format_priority_json = ?,
          prefer_complete_edition = ?, auto_track_patches = ?, include_extras = ?, require_verified = ?
      WHERE id = ?
    `).run(
      p.name,
      JSON.stringify(p.platformPriority),
      JSON.stringify(p.formatPriority),
      p.preferCompleteEdition ? 1 : 0,
      p.autoTrackPatches === false ? 0 : 1,
      p.includeExtras ? 1 : 0,
      p.requireVerified ? 1 : 0,
      id
    );
    const row = db.prepare('SELECT * FROM quality_profiles WHERE id = ?').get(id) as Record<string, unknown>;
    res.json(mapProfile(row));
  });

  router.delete('/profiles/:id', (req, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM quality_profiles WHERE id = ?').run(id);
    res.status(204).send();
  });

  // Providers
  router.get('/providers', (_req, res) => {
    const rows = db.prepare('SELECT * FROM providers ORDER BY priority ASC, id ASC').all() as Array<
      Record<string, unknown>
    >;
    res.json(rows.map(mapProvider));
  });

  router.put('/providers/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM providers WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Provider not found' });
      return;
    }
    const enabled =
      typeof req.body.enabled === 'boolean' ? (req.body.enabled ? 1 : 0) : (existing.enabled as number);
    const priority =
      typeof req.body.priority === 'number' ? req.body.priority : (existing.priority as number);
    const configJson =
      req.body.config && typeof req.body.config === 'object'
        ? JSON.stringify(req.body.config)
        : (existing.config_json as string);
    db.prepare('UPDATE providers SET enabled = ?, priority = ?, config_json = ? WHERE id = ?').run(
      enabled,
      priority,
      configJson,
      id
    );
    const updated = db.prepare('SELECT * FROM providers WHERE id = ?').get(id) as Record<string, unknown>;
    res.json(mapProvider(updated));
  });

  router.post('/providers/:id/sync', async (req, res) => {
    const id = Number(req.params.id);
    const provider = db.prepare('SELECT * FROM providers WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!provider) {
      res.status(404).json({ error: 'Provider not found' });
      return;
    }

    if (provider.type === 'local_watch') {
      const result = await scanWatchFolder(db, config);
      res.json({ ok: true, type: 'local_watch', ...result });
      return;
    }

    const now = new Date().toISOString();
    db.prepare('UPDATE providers SET last_sync_at = ? WHERE id = ?').run(now, id);
    logHistory(db, 'provider_sync', `Synced provider "${provider.name}" (connector stub ready)`, null, {
      providerType: provider.type,
    });
    res.json({
      ok: true,
      type: provider.type,
      message: `${provider.name} sync queued (configure credentials to enable live storefront polling).`,
      syncedAt: now,
    });
  });

  // Queue
  router.get('/queue', (_req, res) => {
    const rows = db.prepare('SELECT * FROM queue_jobs ORDER BY id DESC LIMIT 100').all() as Array<
      Record<string, unknown>
    >;
    res.json(rows.map(mapQueueJob));
  });

  router.post('/queue/import', async (req, res) => {
    const schema = z.object({
      filePath: z.string().min(1),
      gameId: z.number().int().positive().optional(),
      platform: z.string().optional(),
      artifactType: z.enum(['patch', 'dlc', 'extra', 'rom', 'iso', 'portable', 'installer']).optional(),
      version: z.string().optional(),
      autoCreate: z.boolean().optional(),
      keepSource: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid import payload', details: parsed.error.flatten() });
      return;
    }
    try {
      const result = await importFileIntoLibrary(db, config, parsed.data.filePath, {
        gameId: parsed.data.gameId,
        platform: parsed.data.platform,
        artifactType: parsed.data.artifactType,
        version: parsed.data.version,
        autoCreate: parsed.data.autoCreate,
        keepSource: parsed.data.keepSource,
        sourceProvider: 'manual_import',
      });
      res.status(201).json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Import failed' });
    }
  });

  router.post('/queue/:id/retry', async (req, res) => {
    const id = Number(req.params.id);
    const job = db.prepare('SELECT * FROM queue_jobs WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!job || !job.source_path) {
      res.status(404).json({ error: 'Queue job or source path not found' });
      return;
    }
    try {
      const result = await importFileIntoLibrary(db, config, job.source_path as string, {
        gameId: (job.game_id as number) || undefined,
        platform: job.platform as string,
        version: (job.version as string) || undefined,
        sourceProvider: 'retry',
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Retry failed' });
    }
  });

  router.delete('/queue/:id', (req, res) => {
    db.prepare('DELETE FROM queue_jobs WHERE id = ?').run(Number(req.params.id));
    res.status(204).send();
  });

  // Wanted
  router.get('/wanted', (req, res) => {
    const tab = typeof req.query.tab === 'string' ? req.query.tab : 'missing';
    if (tab === 'updates') {
      const rows = db
        .prepare("SELECT * FROM games WHERE monitored = 1 AND status = 'update_available' ORDER BY title ASC")
        .all() as Array<Record<string, unknown>>;
      res.json({ tab, items: rows.map(mapGame) });
      return;
    }
    if (tab === 'unverified') {
      const rows = db
        .prepare(`
          SELECT a.*, g.title AS game_title
          FROM artifacts a
          JOIN games g ON g.id = a.game_id
          WHERE a.verified = 0
          ORDER BY a.last_verified_at DESC
        `)
        .all() as Array<Record<string, unknown>>;
      res.json({
        tab,
        items: rows.map((r) => ({ ...mapArtifact(r), gameTitle: r.game_title })),
      });
      return;
    }
    const rows = db
      .prepare("SELECT * FROM games WHERE monitored = 1 AND status = 'missing' ORDER BY title ASC")
      .all() as Array<Record<string, unknown>>;
    res.json({ tab: 'missing', items: rows.map(mapGame) });
  });

  // Calendar
  router.get('/calendar', (_req, res) => {
    const rows = db
      .prepare("SELECT * FROM games WHERE release_date IS NOT NULL AND release_date != '' ORDER BY release_date DESC")
      .all() as Array<Record<string, unknown>>;
    res.json(rows.map(mapGame));
  });

  router.get('/calendar.ics', (_req, res) => {
    const rows = db
      .prepare("SELECT id, title, release_date, summary, status FROM games WHERE release_date IS NOT NULL AND release_date != '' ORDER BY release_date ASC")
      .all() as Array<{ id: number; title: string; release_date: string; summary: string; status: string }>;

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Playarr//Game Release Calendar//EN',
      'CALSCALE:GREGORIAN',
      'X-WR-CALNAME:Playarr Releases',
    ];
    for (const row of rows) {
      const compact = row.release_date.replace(/-/g, '').slice(0, 8);
      if (compact.length !== 8) continue;
      lines.push(
        'BEGIN:VEVENT',
        `UID:playarr-game-${row.id}@playarr.local`,
        `DTSTART;VALUE=DATE:${compact}`,
        `SUMMARY:${escapeIcs(`${row.title} (${row.status})`)}`,
        `DESCRIPTION:${escapeIcs(row.summary || 'Tracked in Playarr')}`,
        'END:VEVENT'
      );
    }
    lines.push('END:VCALENDAR');
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.send(lines.join('\r\n') + '\r\n');
  });

  // History
  router.get('/history', (req, res) => {
    const limit = Math.min(200, Math.max(1, Number(req.query.limit || 50)));
    const rows = db
      .prepare(`
        SELECT h.*, g.title AS game_title
        FROM history_events h
        LEFT JOIN games g ON g.id = h.game_id
        ORDER BY h.id DESC
        LIMIT ?
      `)
      .all(limit) as Array<Record<string, unknown>>;
    res.json(rows.map(mapHistory));
  });

  // Settings
  router.get('/settings', (_req, res) => {
    const map = getSettingsMap(db);
    res.json({
      ...map,
      igdb_client_secret_set: Boolean(map.igdb_client_secret),
      igdb_client_secret: map.igdb_client_secret ? '••••••••' : '',
      steamgriddb_api_key_set: Boolean(map.steamgriddb_api_key),
      steamgriddb_api_key: map.steamgriddb_api_key ? '••••••••' : '',
    });
  });

  router.put('/settings', (req, res) => {
    const allowed = new Set([
      'naming_template',
      'watch_scan_interval_sec',
      'auth_enabled',
      'igdb_client_id',
      'igdb_client_secret',
      'steamgriddb_api_key',
      'auto_create_on_watch',
      'auto_approve_requests',
      'regenerate_api_key',
    ]);
    const body = req.body as Record<string, unknown>;
    for (const [key, value] of Object.entries(body)) {
      if (!allowed.has(key)) continue;
      if (key === 'regenerate_api_key' && value === true) {
        setSetting(db, 'api_key', crypto.randomBytes(16).toString('hex'));
        continue;
      }
      if ((key === 'igdb_client_secret' || key === 'steamgriddb_api_key') && value === '••••••••') {
        continue;
      }
      setSetting(db, key, String(value ?? ''));
    }
    const map = getSettingsMap(db);
    res.json({
      ...map,
      igdb_client_secret_set: Boolean(map.igdb_client_secret),
      igdb_client_secret: map.igdb_client_secret ? '••••••••' : '',
      steamgriddb_api_key_set: Boolean(map.steamgriddb_api_key),
      steamgriddb_api_key: map.steamgriddb_api_key ? '••••••••' : '',
    });
  });

  // Indexers
  const indexerSchema = z.object({
    name: z.string().min(1).max(120),
    protocol: z.enum(['torrent', 'usenet', 'http']),
    implementation: z.enum(['torznab', 'newznab', 'rss', 'json_api']),
    baseUrl: z.string().url().or(z.string().min(1)),
    apiKey: z.string().optional().default(''),
    categories: z.string().optional().default('1000,4050'),
    enableRss: z.boolean().optional().default(true),
    enableSearch: z.boolean().optional().default(true),
    priority: z.number().int().min(1).max(500).optional().default(25),
    minimumSeeders: z.number().int().min(0).max(10000).optional().default(1),
    downloadClientId: z.number().int().positive().nullable().optional().default(null),
    tags: z.array(z.string()).optional().default([]),
  });

  router.get('/indexers', (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM indexers ORDER BY priority ASC, id ASC')
      .all() as Array<Record<string, unknown>>;
    res.json(rows.map(mapIndexer));
  });

  router.get('/indexers/search', async (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (!q) {
      res.status(400).json({ error: 'Query parameter q is required' });
      return;
    }
    const result = await searchIndexers(db, q, undefined, config);
    res.json(result);
  });

  // Prowlarr Native Integration
  router.get('/prowlarr', (_req, res) => {
    const cfg = getProwlarrConfig(db, config);
    res.json({
      url: cfg.url,
      apiKey: cfg.apiKey ? MASK : '',
      hasApiKey: Boolean(cfg.apiKey),
      categories: cfg.categories,
      enabled: cfg.enabled,
      searchOnAdd: cfg.searchOnAdd,
      autoGrabOnAdd: cfg.autoGrabOnAdd,
    });
  });

  router.put('/prowlarr', (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    if (typeof body.url === 'string') setSetting(db, 'prowlarr_url', body.url.trim().replace(/\/+$/, ''));
    if (typeof body.apiKey === 'string' && body.apiKey !== MASK) {
      setSetting(db, 'prowlarr_api_key', body.apiKey.trim());
    }
    if (typeof body.categories === 'string') setSetting(db, 'prowlarr_categories', body.categories.trim() || '1000,4050');
    if (typeof body.enabled === 'boolean') setSetting(db, 'prowlarr_enabled', body.enabled ? 'true' : 'false');
    if (typeof body.searchOnAdd === 'boolean') setSetting(db, 'search_on_add', body.searchOnAdd ? 'true' : 'false');
    if (typeof body.autoGrabOnAdd === 'boolean') setSetting(db, 'auto_grab_on_add', body.autoGrabOnAdd ? 'true' : 'false');

    const cfg = getProwlarrConfig(db, config);
    res.json({
      url: cfg.url,
      apiKey: cfg.apiKey ? MASK : '',
      hasApiKey: Boolean(cfg.apiKey),
      categories: cfg.categories,
      enabled: cfg.enabled,
      searchOnAdd: cfg.searchOnAdd,
      autoGrabOnAdd: cfg.autoGrabOnAdd,
    });
  });

  router.post('/prowlarr/test', async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const saved = getProwlarrConfig(db, config);
    const url = typeof body.url === 'string' && body.url.trim() ? body.url.trim() : saved.url;
    const rawKey = typeof body.apiKey === 'string' ? body.apiKey : MASK;
    const apiKey = rawKey === MASK || !rawKey ? saved.apiKey : rawKey.trim();
    const result = await testProwlarr(url, apiKey);
    res.json(result);
  });

  router.post('/prowlarr/sync', async (_req, res) => {
    const cfg = getProwlarrConfig(db, config);
    if (!cfg.url || !cfg.apiKey) {
      res.status(400).json({ error: 'Configure Prowlarr URL and API key first' });
      return;
    }
    try {
      const result = await syncProwlarrIndexers(db, cfg.url, cfg.apiKey, cfg.categories);
      res.json({ ok: true, ...result });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Prowlarr sync failed' });
    }
  });

  router.post('/indexers/test', async (req, res) => {
    const parsed = indexerSchema.extend({ id: z.number().int().positive().optional() }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid indexer configuration', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    let apiKey = d.apiKey || '';
    if (d.id && apiKey === MASK) {
      const existing = db.prepare('SELECT api_key FROM indexers WHERE id = ?').get(d.id) as
        | { api_key: string }
        | undefined;
      apiKey = existing?.api_key || '';
    }
    const cfg: IndexerConfig = {
      id: d.id,
      name: d.name,
      protocol: d.protocol,
      implementation: d.implementation,
      baseUrl: d.baseUrl,
      apiKey,
      categories: d.categories,
      enableRss: d.enableRss,
      enableSearch: d.enableSearch,
      priority: d.priority,
      minimumSeeders: d.minimumSeeders,
      downloadClientId: d.downloadClientId,
      tags: d.tags,
    };
    const result = await testIndexer(cfg);
    res.json(result);
  });

  router.post('/indexers', (req, res) => {
    const parsed = indexerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid indexer payload', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const now = new Date().toISOString();
    const r = db
      .prepare(`
        INSERT INTO indexers
          (name, protocol, implementation, base_url, api_key, categories, enable_rss, enable_search, priority, minimum_seeders, download_client_id, tags_json, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        d.name.trim(),
        d.protocol,
        d.implementation,
        d.baseUrl.trim(),
        d.apiKey || '',
        d.categories || '',
        d.enableRss ? 1 : 0,
        d.enableSearch ? 1 : 0,
        d.priority,
        d.minimumSeeders,
        d.downloadClientId ?? null,
        JSON.stringify(d.tags || []),
        now,
        now
      );
    const created = db
      .prepare('SELECT * FROM indexers WHERE id = ?')
      .get(Number(r.lastInsertRowid)) as Record<string, unknown>;
    logHistory(db, 'indexer_added', `Added indexer "${d.name.trim()}" (${d.implementation})`, null);
    res.status(201).json(mapIndexer(created));
  });

  router.put('/indexers/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM indexers WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Indexer not found' });
      return;
    }
    const parsed = indexerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid indexer payload', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const apiKey = d.apiKey === MASK ? String(existing.api_key || '') : d.apiKey || '';
    db.prepare(`
      UPDATE indexers
      SET name = ?, protocol = ?, implementation = ?, base_url = ?, api_key = ?, categories = ?,
          enable_rss = ?, enable_search = ?, priority = ?, minimum_seeders = ?, download_client_id = ?,
          tags_json = ?, updated_at = ?
      WHERE id = ?
    `).run(
      d.name.trim(),
      d.protocol,
      d.implementation,
      d.baseUrl.trim(),
      apiKey,
      d.categories || '',
      d.enableRss ? 1 : 0,
      d.enableSearch ? 1 : 0,
      d.priority,
      d.minimumSeeders,
      d.downloadClientId ?? null,
      JSON.stringify(d.tags || []),
      new Date().toISOString(),
      id
    );
    const updated = db.prepare('SELECT * FROM indexers WHERE id = ?').get(id) as Record<string, unknown>;
    res.json(mapIndexer(updated));
  });

  router.delete('/indexers/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT name FROM indexers WHERE id = ?').get(id) as { name: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Indexer not found' });
      return;
    }
    db.prepare('DELETE FROM indexers WHERE id = ?').run(id);
    logHistory(db, 'indexer_deleted', `Deleted indexer "${existing.name}"`, null);
    res.status(204).send();
  });

  router.post('/indexers/:id/test', async (req, res) => {
    const id = Number(req.params.id);
    const row = db.prepare('SELECT * FROM indexers WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ error: 'Indexer not found' });
      return;
    }
    const cfg: IndexerConfig = {
      id,
      name: String(row.name),
      protocol: row.protocol as ReleaseProtocol,
      implementation: row.implementation as IndexerImplementation,
      baseUrl: String(row.base_url),
      apiKey: String(row.api_key || ''),
      categories: String(row.categories || ''),
      enableRss: Boolean(row.enable_rss),
      enableSearch: Boolean(row.enable_search),
      priority: Number(row.priority),
      minimumSeeders: Number(row.minimum_seeders),
      downloadClientId: (row.download_client_id as number | null) ?? null,
      tags: JSON.parse(String(row.tags_json || '[]')),
    };
    const result = await testIndexer(cfg);
    db.prepare(
      'UPDATE indexers SET last_tested_at = ?, last_test_ok = ?, last_test_message = ?, updated_at = ? WHERE id = ?'
    ).run(new Date().toISOString(), result.ok ? 1 : 0, result.message, new Date().toISOString(), id);
    res.json(result);
  });

  // Download Clients
  const downloadClientSchema = z.object({
    name: z.string().min(1).max(120),
    protocol: z.enum(['torrent', 'usenet', 'http']),
    implementation: z.enum(['qbittorrent', 'transmission', 'sabnzbd', 'nzbget', 'aria2', 'blackhole']),
    host: z.string().optional().default('localhost'),
    port: z.number().int().min(0).max(65535).optional().default(8080),
    useSsl: z.boolean().optional().default(false),
    urlBase: z.string().optional().default(''),
    username: z.string().optional().default(''),
    password: z.string().optional().default(''),
    apiKey: z.string().optional().default(''),
    category: z.string().optional().default('playarr'),
    downloadDir: z.string().optional().default(''),
    enabled: z.boolean().optional().default(true),
    priority: z.number().int().min(1).max(500).optional().default(1),
    removeCompleted: z.boolean().optional().default(false),
  });

  router.get('/download-clients', (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM download_clients ORDER BY priority ASC, id ASC')
      .all() as Array<Record<string, unknown>>;
    res.json(rows.map(mapDownloadClient));
  });

  router.post('/download-clients/test', async (req, res) => {
    const parsed = downloadClientSchema
      .extend({ id: z.number().int().positive().optional() })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid download client configuration', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    let password = d.password || '';
    let apiKey = d.apiKey || '';
    if (d.id && (password === MASK || apiKey === MASK)) {
      const existing = db
        .prepare('SELECT password, api_key FROM download_clients WHERE id = ?')
        .get(d.id) as { password: string; api_key: string } | undefined;
      if (password === MASK) password = existing?.password || '';
      if (apiKey === MASK) apiKey = existing?.api_key || '';
    }
    const cfg: DownloadClientConfig = {
      id: d.id,
      name: d.name,
      protocol: d.protocol,
      implementation: d.implementation,
      host: d.host,
      port: d.port,
      useSsl: d.useSsl,
      urlBase: d.urlBase,
      username: d.username,
      password,
      apiKey,
      category: d.category,
      downloadDir: d.downloadDir,
      enabled: d.enabled,
      priority: d.priority,
      removeCompleted: d.removeCompleted,
    };
    const result = await testDownloadClient(cfg, config);
    res.json(result);
  });

  router.post('/download-clients', (req, res) => {
    const parsed = downloadClientSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid download client payload', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const now = new Date().toISOString();
    const r = db
      .prepare(`
        INSERT INTO download_clients
          (name, protocol, implementation, host, port, use_ssl, url_base, username, password, api_key, category, download_dir, enabled, priority, remove_completed, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        d.name.trim(),
        d.protocol,
        d.implementation,
        d.host.trim(),
        d.port,
        d.useSsl ? 1 : 0,
        d.urlBase.trim(),
        d.username.trim(),
        d.password || '',
        d.apiKey || '',
        d.category.trim(),
        d.downloadDir.trim(),
        d.enabled ? 1 : 0,
        d.priority,
        d.removeCompleted ? 1 : 0,
        now,
        now
      );
    const created = db
      .prepare('SELECT * FROM download_clients WHERE id = ?')
      .get(Number(r.lastInsertRowid)) as Record<string, unknown>;
    logHistory(
      db,
      'download_client_added',
      `Added download client "${d.name.trim()}" (${d.implementation})`,
      null
    );
    res.status(201).json(mapDownloadClient(created));
  });

  router.put('/download-clients/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT * FROM download_clients WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Download client not found' });
      return;
    }
    const parsed = downloadClientSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid download client payload', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const password = d.password === MASK ? String(existing.password || '') : d.password || '';
    const apiKey = d.apiKey === MASK ? String(existing.api_key || '') : d.apiKey || '';
    db.prepare(`
      UPDATE download_clients
      SET name = ?, protocol = ?, implementation = ?, host = ?, port = ?, use_ssl = ?, url_base = ?,
          username = ?, password = ?, api_key = ?, category = ?, download_dir = ?, enabled = ?,
          priority = ?, remove_completed = ?, updated_at = ?
      WHERE id = ?
    `).run(
      d.name.trim(),
      d.protocol,
      d.implementation,
      d.host.trim(),
      d.port,
      d.useSsl ? 1 : 0,
      d.urlBase.trim(),
      d.username.trim(),
      password,
      apiKey,
      d.category.trim(),
      d.downloadDir.trim(),
      d.enabled ? 1 : 0,
      d.priority,
      d.removeCompleted ? 1 : 0,
      new Date().toISOString(),
      id
    );
    const updated = db
      .prepare('SELECT * FROM download_clients WHERE id = ?')
      .get(id) as Record<string, unknown>;
    res.json(mapDownloadClient(updated));
  });

  router.delete('/download-clients/:id', (req, res) => {
    const id = Number(req.params.id);
    const existing = db.prepare('SELECT name FROM download_clients WHERE id = ?').get(id) as
      | { name: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Download client not found' });
      return;
    }
    db.prepare('DELETE FROM download_clients WHERE id = ?').run(id);
    logHistory(db, 'download_client_deleted', `Deleted download client "${existing.name}"`, null);
    res.status(204).send();
  });

  router.post('/download-clients/:id/test', async (req, res) => {
    const id = Number(req.params.id);
    const row = db
      .prepare('SELECT * FROM download_clients WHERE id = ?')
      .get(id) as unknown as DownloadClientRow | undefined;
    if (!row) {
      res.status(404).json({ error: 'Download client not found' });
      return;
    }
    const result = await testDownloadClient(rowToClientConfig(row), config);
    const now = new Date().toISOString();
    db.prepare(
      'UPDATE download_clients SET last_tested_at = ?, last_test_ok = ?, last_test_message = ?, updated_at = ? WHERE id = ?'
    ).run(now, result.ok ? 1 : 0, result.message, now, id);
    res.json(result);
  });

  // Interactive Release Search & Grab
  router.get('/games/:id/releases', async (req, res) => {
    const id = Number(req.params.id);
    const game = db
      .prepare('SELECT id, title, quality_profile_id FROM games WHERE id = ?')
      .get(id) as { id: number; title: string; quality_profile_id: number | null } | undefined;
    if (!game) {
      res.status(404).json({ error: 'Game not found' });
      return;
    }
    const query = typeof req.query.q === 'string' && req.query.q.trim() ? req.query.q.trim() : game.title;
    const result = await searchIndexers(db, query, { qualityProfileId: game.quality_profile_id }, config);
    res.json({ gameId: game.id, query, ...result });
  });

  const grabSchema = z.object({
    gameId: z.number().int().positive().nullable().optional(),
    indexerId: z.number().int().min(0).nullable().optional(),
    downloadClientId: z.number().int().positive().nullable().optional(),
    title: z.string().min(1),
    downloadUrl: z.string().min(1),
    protocol: z.enum(['torrent', 'usenet', 'http']),
    platform: z.string().optional(),
    version: z.string().nullable().optional(),
    sizeBytes: z.number().optional(),
  });

  router.post('/releases/grab', async (req, res) => {
    const parsed = grabSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid grab payload', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    let indexerClientId: number | null = null;
    if (d.indexerId) {
      const idxRow = db
        .prepare('SELECT download_client_id FROM indexers WHERE id = ?')
        .get(d.indexerId) as { download_client_id: number | null } | undefined;
      indexerClientId = idxRow?.download_client_id ?? null;
    }

    const clientRow = selectDownloadClient(db, d.protocol, d.downloadClientId, indexerClientId);
    if (!clientRow) {
      res.status(400).json({
        error: `No enabled download client found for protocol "${d.protocol}". Add one in Settings → Download Clients.`,
      });
      return;
    }

    try {
      const clientCfg = rowToClientConfig(clientRow);
      const grabRes = await sendToDownloadClient(clientCfg, config, {
        title: d.title,
        downloadUrl: d.downloadUrl,
        protocol: d.protocol,
      });

      const meta = parseFilename(d.title);
      const platform = d.platform || meta.platform;
      const version = d.version ?? meta.version;
      const now = new Date().toISOString();
      const jobStatus = clientCfg.implementation === 'blackhole' ? 'queued' : 'downloading';

      const localIndexerId =
        d.indexerId && db.prepare('SELECT id FROM indexers WHERE id = ?').get(d.indexerId)
          ? d.indexerId
          : null;
      const jobInsert = db
        .prepare(`
          INSERT INTO queue_jobs
            (game_id, provider_id, indexer_id, download_client_id, title, platform, version, status, progress, source_path, download_url, external_id, error_message, created_at, updated_at)
          VALUES (?, NULL, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, NULL, ?, ?)
        `)
        .run(
          d.gameId ?? null,
          localIndexerId,
          clientRow.id,
          d.title,
          platform,
          version,
          jobStatus,
          grabRes.savedPath || null,
          d.downloadUrl,
          grabRes.externalId || null,
          now,
          now
        );
      const jobId = Number(jobInsert.lastInsertRowid);

      logHistory(
        db,
        'release_grabbed',
        `Grabbed "${d.title}" via ${clientRow.name}`,
        d.gameId ?? null,
        {
          clientName: clientRow.name,
          implementation: clientRow.implementation,
          protocol: d.protocol,
          externalId: grabRes.externalId,
          savedPath: grabRes.savedPath,
        }
      );
      broadcast('queue_updated', { jobId, status: jobStatus, progress: 0, title: d.title });

      res.status(201).json({
        ok: true,
        jobId,
        clientId: clientRow.id,
        clientName: clientRow.name,
        externalId: grabRes.externalId,
        savedPath: grabRes.savedPath,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to send release to download client';
      res.status(502).json({ error: msg });
    }
  });

  // Discover Feed & Game Requests (Seerr-style)
  function mapRequest(row: Record<string, unknown>) {
    return {
      id: row.id,
      igdbId: row.igdb_id ?? null,
      steamAppId: row.steam_app_id ?? null,
      slug: row.slug,
      title: row.title,
      releaseDate: row.release_date || null,
      summary: row.summary || '',
      developer: row.developer || '',
      genres: JSON.parse((row.genres_json as string) || '[]'),
      platforms: JSON.parse((row.platforms_json as string) || '[]'),
      requestedPlatforms: JSON.parse((row.requested_platforms_json as string) || '[]'),
      coverUrl: row.cover_url || null,
      heroUrl: row.hero_url || null,
      qualityProfileId: row.quality_profile_id ?? null,
      requestedBy: row.requested_by || 'Admin',
      note: row.note || '',
      status: row.status,
      declineReason: row.decline_reason || null,
      gameId: row.game_id ?? null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  function ensureGameForRequest(reqRow: Record<string, unknown>): { gameId: number; status: string } {
    const igdbId = (reqRow.igdb_id as number | null) ?? null;
    const steamAppId = (reqRow.steam_app_id as number | null) ?? null;
    const slug = String(reqRow.slug || slugify(String(reqRow.title)));
    let existing: { id: number; status: string } | undefined;
    if (igdbId !== null) {
      existing = db
        .prepare('SELECT id, status FROM games WHERE igdb_id = ?')
        .get(igdbId) as { id: number; status: string } | undefined;
    }
    if (!existing && steamAppId !== null) {
      existing = db
        .prepare('SELECT id, status FROM games WHERE steam_app_id = ?')
        .get(steamAppId) as { id: number; status: string } | undefined;
    }
    if (!existing) {
      existing = db
        .prepare('SELECT id, status FROM games WHERE slug = ?')
        .get(slug) as { id: number; status: string } | undefined;
    }
    if (existing) {
      db.prepare('UPDATE games SET monitored = 1, updated_at = ? WHERE id = ?').run(
        new Date().toISOString(),
        existing.id
      );
      return { gameId: existing.id, status: existing.status };
    }

    const now = new Date().toISOString();
    const defaultProfile = db
      .prepare('SELECT id FROM quality_profiles ORDER BY id ASC LIMIT 1')
      .get() as { id: number } | undefined;
    const reqPlatforms = JSON.parse(String(reqRow.requested_platforms_json || '[]')) as string[];
    const allPlatforms = JSON.parse(String(reqRow.platforms_json || '[]')) as string[];
    const platforms = reqPlatforms.length > 0 ? reqPlatforms : allPlatforms.length > 0 ? allPlatforms : ['win64'];

    const resInsert = db
      .prepare(`
        INSERT INTO games
          (igdb_id, steam_app_id, slug, title, release_date, summary, developer, genres_json, platforms_json, cover_url, hero_url, monitored, status, quality_profile_id, root_folder, latest_known_version, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'missing', ?, ?, NULL, ?, ?)
      `)
      .run(
        igdbId,
        steamAppId,
        slug,
        String(reqRow.title),
        (reqRow.release_date as string | null) ?? null,
        String(reqRow.summary || ''),
        String(reqRow.developer || ''),
        String(reqRow.genres_json || '[]'),
        JSON.stringify(platforms),
        (reqRow.cover_url as string | null) ?? null,
        (reqRow.hero_url as string | null) ?? null,
        (reqRow.quality_profile_id as number | null) ?? defaultProfile?.id ?? null,
        config.libraryDir,
        now,
        now
      );
    const gameId = Number(resInsert.lastInsertRowid);
    logHistory(db, 'game_added', `Added "${reqRow.title}" from approved request`, gameId, {
      requestedBy: reqRow.requested_by,
    });
    return { gameId, status: 'missing' };
  }

  router.get('/discover', async (_req, res) => {
    const feed = await getDiscoverFeed(db, config);
    res.json(feed);
  });

  router.get('/catalog', async (req, res) => {
    const page = Number(req.query.page || 1) || 1;
    const pageSize = Number(req.query.pageSize || 24) || 24;
    const sortRaw = typeof req.query.sort === 'string' ? req.query.sort : 'popular';
    const sort = (['popular', 'rating', 'newest', 'title'].includes(sortRaw) ? sortRaw : 'popular') as
      | 'popular'
      | 'rating'
      | 'newest'
      | 'title';
    const genre = typeof req.query.genre === 'string' ? req.query.genre : '';
    const platform = typeof req.query.platform === 'string' ? req.query.platform : '';
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const result = await browseCatalog(db, config, { page, pageSize, sort, genre, platform, q });
    res.json(result);
  });

  router.get('/metadata/details', async (req, res) => {
    const steamAppId = req.query.steamAppId ? Number(req.query.steamAppId) : null;
    const igdbId = req.query.igdbId ? Number(req.query.igdbId) : null;
    const slug = typeof req.query.slug === 'string' ? req.query.slug : undefined;
    const title = typeof req.query.title === 'string' ? req.query.title : undefined;
    const details = await getGameMetadataDetails(db, config, {
      steamAppId: steamAppId && Number.isFinite(steamAppId) ? steamAppId : null,
      igdbId: igdbId && Number.isFinite(igdbId) ? igdbId : null,
      slug,
      title,
    });
    if (!details) {
      res.status(404).json({ error: 'Metadata details not found' });
      return;
    }
    res.json(details);
  });

  router.get('/requests', (req, res) => {
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const rows =
      status && status !== 'all'
        ? (db
            .prepare('SELECT * FROM game_requests WHERE status = ? ORDER BY id DESC')
            .all(status) as Array<Record<string, unknown>>)
        : (db
            .prepare('SELECT * FROM game_requests ORDER BY id DESC')
            .all() as Array<Record<string, unknown>>);
    res.json(rows.map(mapRequest));
  });

  const createRequestSchema = z.object({
    igdbId: z.number().int().positive().nullable().optional(),
    steamAppId: z.number().int().positive().nullable().optional(),
    slug: z.string().optional(),
    title: z.string().min(1).max(200),
    releaseDate: z.string().nullable().optional(),
    summary: z.string().optional(),
    developer: z.string().optional(),
    genres: z.array(z.string()).optional(),
    platforms: z.array(z.string()).optional(),
    requestedPlatforms: z.array(z.string()).optional(),
    coverUrl: z.string().nullable().optional(),
    heroUrl: z.string().nullable().optional(),
    qualityProfileId: z.number().int().positive().nullable().optional(),
    requestedBy: z.string().max(80).optional(),
    note: z.string().max(500).optional(),
    addons: z
      .array(
        z.object({
          kind: z.enum(['dlc', 'expansion', 'extra']),
          title: z.string().min(1),
        })
      )
      .optional(),
  });

  router.post('/requests', (req, res) => {
    const parsed = createRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request payload', details: parsed.error.flatten() });
      return;
    }
    const d = parsed.data;
    const slug = d.slug || slugify(d.title);

    // Prevent duplicate active requests (match by igdbId, steamAppId, or slug)
    const dup = (db
      .prepare(
        "SELECT id, status FROM game_requests WHERE status IN ('pending', 'approved') AND ((? IS NOT NULL AND igdb_id = ?) OR (? IS NOT NULL AND steam_app_id = ?) OR slug = ?) LIMIT 1"
      )
      .get(d.igdbId ?? null, d.igdbId ?? null, d.steamAppId ?? null, d.steamAppId ?? null, slug) as
      | { id: number; status: string }
      | undefined);
    if (dup) {
      res.status(409).json({ error: `A ${dup.status} request already exists for "${d.title}"` });
      return;
    }

    // Check if already available in library
    const existingGame = db
      .prepare(
        'SELECT id, status FROM games WHERE (? IS NOT NULL AND igdb_id = ?) OR (? IS NOT NULL AND steam_app_id = ?) OR slug = ? LIMIT 1'
      )
      .get(d.igdbId ?? null, d.igdbId ?? null, d.steamAppId ?? null, d.steamAppId ?? null, slug) as
      | { id: number; status: string }
      | undefined;
    if (existingGame && existingGame.status === 'available') {
      res.status(409).json({ error: `"${d.title}" is already available in your library` });
      return;
    }

    const now = new Date().toISOString();
    const defaultProfile = db
      .prepare('SELECT id FROM quality_profiles ORDER BY id ASC LIMIT 1')
      .get() as { id: number } | undefined;
    const requestedPlatforms =
      d.requestedPlatforms && d.requestedPlatforms.length > 0
        ? d.requestedPlatforms
        : d.platforms && d.platforms.length > 0
          ? d.platforms
          : ['win64'];

    const insertRes = db
      .prepare(`
        INSERT INTO game_requests
          (igdb_id, steam_app_id, slug, title, release_date, summary, developer, genres_json, platforms_json, requested_platforms_json, cover_url, hero_url, quality_profile_id, requested_by, note, status, decline_reason, game_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL, ?, ?, ?)
      `)
      .run(
        d.igdbId ?? null,
        d.steamAppId ?? null,
        slug,
        d.title.trim(),
        d.releaseDate ?? null,
        d.summary || '',
        d.developer || '',
        JSON.stringify(d.genres || []),
        JSON.stringify(d.platforms || requestedPlatforms),
        JSON.stringify(requestedPlatforms),
        d.coverUrl ?? null,
        d.heroUrl ?? null,
        d.qualityProfileId ?? defaultProfile?.id ?? null,
        (d.requestedBy || 'Admin').trim() || 'Admin',
        (d.note || '').trim(),
        existingGame?.id ?? null,
        now,
        now
      );
    const requestId = Number(insertRes.lastInsertRowid);
    const reqRow = db.prepare('SELECT * FROM game_requests WHERE id = ?').get(requestId) as Record<string, unknown>;

    const autoApprove = getSetting(db, 'auto_approve_requests', 'false') === 'true';
    if (autoApprove) {
      const ensured = ensureGameForRequest(reqRow);
      if (d.addons && d.addons.length > 0) {
        const existingAddons = (
          db.prepare('SELECT COUNT(*) AS c FROM game_addons WHERE game_id = ?').get(ensured.gameId) as { c: number }
        ).c;
        if (existingAddons === 0) {
          const insertAddon = db.prepare(
            'INSERT INTO game_addons (game_id, kind, title, monitored, installed) VALUES (?, ?, ?, 1, 0)'
          );
          for (const a of d.addons) insertAddon.run(ensured.gameId, a.kind, a.title);
        }
      }
      const nextStatus = ensured.status === 'available' ? 'available' : 'approved';
      db.prepare('UPDATE game_requests SET status = ?, game_id = ?, updated_at = ? WHERE id = ?').run(
        nextStatus,
        ensured.gameId,
        new Date().toISOString(),
        requestId
      );
      logHistory(
        db,
        'request_approved',
        `Auto-approved request for "${d.title}"`,
        ensured.gameId,
        { requestedBy: d.requestedBy || 'Admin' }
      );
      broadcast('library_updated', { gameId: ensured.gameId, action: 'created' });
    } else {
      logHistory(db, 'game_requested', `Requested "${d.title}"`, existingGame?.id ?? null, {
        requestedBy: d.requestedBy || 'Admin',
        requestedPlatforms,
      });
    }

    broadcast('requests_updated', { requestId, action: 'created' });
    const finalRow = db.prepare('SELECT * FROM game_requests WHERE id = ?').get(requestId) as Record<string, unknown>;
    res.status(201).json(mapRequest(finalRow));
  });

  router.post('/requests/:id/approve', (req, res) => {
    const id = Number(req.params.id);
    const reqRow = db.prepare('SELECT * FROM game_requests WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!reqRow) {
      res.status(404).json({ error: 'Request not found' });
      return;
    }
    const ensured = ensureGameForRequest(reqRow);
    const nextStatus = ensured.status === 'available' ? 'available' : 'approved';
    db.prepare(
      'UPDATE game_requests SET status = ?, game_id = ?, decline_reason = NULL, updated_at = ? WHERE id = ?'
    ).run(nextStatus, ensured.gameId, new Date().toISOString(), id);

    logHistory(db, 'request_approved', `Approved request for "${reqRow.title}"`, ensured.gameId, {
      requestedBy: reqRow.requested_by,
    });
    broadcast('requests_updated', { requestId: id, status: nextStatus });
    broadcast('library_updated', { gameId: ensured.gameId, action: 'approved' });

    const updated = db.prepare('SELECT * FROM game_requests WHERE id = ?').get(id) as Record<string, unknown>;
    res.json(mapRequest(updated));
  });

  router.post('/requests/:id/decline', (req, res) => {
    const id = Number(req.params.id);
    const reqRow = db.prepare('SELECT * FROM game_requests WHERE id = ?').get(id) as
      | Record<string, unknown>
      | undefined;
    if (!reqRow) {
      res.status(404).json({ error: 'Request not found' });
      return;
    }
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    db.prepare(
      "UPDATE game_requests SET status = 'declined', decline_reason = ?, updated_at = ? WHERE id = ?"
    ).run(reason || null, new Date().toISOString(), id);

    logHistory(db, 'request_declined', `Declined request for "${reqRow.title}"`, (reqRow.game_id as number | null) ?? null, {
      reason,
    });
    broadcast('requests_updated', { requestId: id, status: 'declined' });

    const updated = db.prepare('SELECT * FROM game_requests WHERE id = ?').get(id) as Record<string, unknown>;
    res.json(mapRequest(updated));
  });

  router.delete('/requests/:id', (req, res) => {
    const id = Number(req.params.id);
    db.prepare('DELETE FROM game_requests WHERE id = ?').run(id);
    broadcast('requests_updated', { requestId: id, action: 'deleted' });
    res.status(204).send();
  });

  return router;
}
