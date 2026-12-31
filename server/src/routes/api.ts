import crypto from 'node:crypto';
import fs from 'node:fs';
import { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config.js';
import { getSetting, getSettingsMap, logHistory, setSetting, type PlayarrDB } from '../db.js';
import { broadcast } from '../events.js';
import { isIgdbConfigured, lookupGames, slugify } from '../services/metadata.js';
import {
  importFileIntoLibrary,
  recalculateGameStatus,
  scanLibraryDisk,
  scanWatchFolder,
  verifyGameArtifacts,
} from '../services/storage.js';

function mapGame(row: Record<string, unknown>) {
  return {
    id: row.id,
    igdbId: row.igdb_id,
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

    res.json({
      version: config.version,
      nodeVersion: process.version,
      igdbMode: isIgdbConfigured(db, config) ? 'live' : 'catalog',
      counts: {
        games: gamesCount,
        missing: missingCount,
        updates: updatesCount,
        unverified: unverifiedCount,
        artifacts: artifactsCount,
        activeQueue: activeQueueCount,
        wantedTotal: missingCount + updatesCount + unverifiedCount,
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
    addons: z
      .array(
        z.object({
          kind: z.enum(['dlc', 'expansion', 'extra']),
          title: z.string().min(1),
        })
      )
      .optional(),
  });

  router.post('/games', (req, res) => {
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
            (igdb_id, slug, title, release_date, summary, developer, genres_json, platforms_json, cover_url, hero_url, monitored, status, quality_profile_id, root_folder, latest_known_version, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'missing', ?, ?, ?, ?, ?)
        `)
        .run(
          data.igdbId ?? null,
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

      const row = db.prepare('SELECT * FROM games WHERE id = ?').get(gameId) as Record<string, unknown>;
      res.status(201).json(mapGame(row));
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

  return router;
}
