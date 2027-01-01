import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { AppConfig } from './config.js';

export type PlayarrDB = DatabaseSync;

export function initDatabase(config: AppConfig): PlayarrDB {
  const db = new DatabaseSync(config.dbPath);

  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS quality_profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      platform_priority_json TEXT NOT NULL,
      format_priority_json TEXT NOT NULL,
      prefer_complete_edition INTEGER NOT NULL DEFAULT 1,
      auto_track_patches INTEGER NOT NULL DEFAULT 1,
      include_extras INTEGER NOT NULL DEFAULT 0,
      require_verified INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS games (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      igdb_id INTEGER UNIQUE,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      release_date TEXT,
      summary TEXT,
      developer TEXT,
      genres_json TEXT NOT NULL DEFAULT '[]',
      platforms_json TEXT NOT NULL DEFAULT '[]',
      cover_url TEXT,
      hero_url TEXT,
      monitored INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'missing',
      quality_profile_id INTEGER REFERENCES quality_profiles(id) ON DELETE SET NULL,
      root_folder TEXT NOT NULL,
      latest_known_version TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_addons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      monitored INTEGER NOT NULL DEFAULT 1,
      installed INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS artifacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      platform TEXT NOT NULL,
      artifact_type TEXT NOT NULL,
      version TEXT,
      format TEXT NOT NULL,
      region TEXT DEFAULT 'Global',
      relative_path TEXT NOT NULL UNIQUE,
      size_bytes INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      verified INTEGER NOT NULL DEFAULT 1,
      source_provider TEXT NOT NULL DEFAULT 'local',
      added_at TEXT NOT NULL,
      last_verified_at TEXT
    );

    CREATE TABLE IF NOT EXISTS providers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      type TEXT NOT NULL,
      name TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      priority INTEGER NOT NULL DEFAULT 10,
      config_json TEXT NOT NULL DEFAULT '{}',
      last_sync_at TEXT
    );

    CREATE TABLE IF NOT EXISTS queue_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id INTEGER REFERENCES games(id) ON DELETE SET NULL,
      provider_id INTEGER REFERENCES providers(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT 'win64',
      version TEXT,
      status TEXT NOT NULL DEFAULT 'queued',
      progress INTEGER NOT NULL DEFAULT 0,
      source_path TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS history_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      game_id INTEGER REFERENCES games(id) ON DELETE SET NULL,
      event_type TEXT NOT NULL,
      message TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS download_clients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      protocol TEXT NOT NULL,
      implementation TEXT NOT NULL,
      host TEXT NOT NULL DEFAULT 'localhost',
      port INTEGER NOT NULL DEFAULT 8080,
      use_ssl INTEGER NOT NULL DEFAULT 0,
      url_base TEXT NOT NULL DEFAULT '',
      username TEXT NOT NULL DEFAULT '',
      password TEXT NOT NULL DEFAULT '',
      api_key TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'playarr',
      download_dir TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      priority INTEGER NOT NULL DEFAULT 1,
      remove_completed INTEGER NOT NULL DEFAULT 0,
      last_tested_at TEXT,
      last_test_ok INTEGER,
      last_test_message TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS indexers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      protocol TEXT NOT NULL,
      implementation TEXT NOT NULL,
      base_url TEXT NOT NULL,
      api_key TEXT NOT NULL DEFAULT '',
      categories TEXT NOT NULL DEFAULT '1000,4050',
      enable_rss INTEGER NOT NULL DEFAULT 1,
      enable_search INTEGER NOT NULL DEFAULT 1,
      priority INTEGER NOT NULL DEFAULT 25,
      minimum_seeders INTEGER NOT NULL DEFAULT 1,
      download_client_id INTEGER REFERENCES download_clients(id) ON DELETE SET NULL,
      tags_json TEXT NOT NULL DEFAULT '[]',
      last_tested_at TEXT,
      last_test_ok INTEGER,
      last_test_message TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS game_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      igdb_id INTEGER,
      slug TEXT NOT NULL,
      title TEXT NOT NULL,
      release_date TEXT,
      summary TEXT,
      developer TEXT,
      genres_json TEXT NOT NULL DEFAULT '[]',
      platforms_json TEXT NOT NULL DEFAULT '[]',
      requested_platforms_json TEXT NOT NULL DEFAULT '[]',
      cover_url TEXT,
      hero_url TEXT,
      quality_profile_id INTEGER REFERENCES quality_profiles(id) ON DELETE SET NULL,
      requested_by TEXT NOT NULL DEFAULT 'Admin',
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      decline_reason TEXT,
      game_id INTEGER REFERENCES games(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_artifacts_game_id ON artifacts(game_id);
    CREATE INDEX IF NOT EXISTS idx_addons_game_id ON game_addons(game_id);
    CREATE INDEX IF NOT EXISTS idx_queue_status ON queue_jobs(status);
    CREATE INDEX IF NOT EXISTS idx_history_created ON history_events(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_indexers_priority ON indexers(priority ASC);
    CREATE INDEX IF NOT EXISTS idx_download_clients_priority ON download_clients(priority ASC);
    CREATE INDEX IF NOT EXISTS idx_requests_status ON game_requests(status);
  `);

  migrateQueueJobsColumns(db);
  migrateMetadataColumns(db);
  seedDefaults(db, config);
  return db;
}

function migrateMetadataColumns(db: PlayarrDB): void {
  const gameCols = db.prepare('PRAGMA table_info(games)').all() as Array<{ name: string }>;
  const existingGameCols = new Set(gameCols.map((c) => c.name));
  if (!existingGameCols.has('steam_app_id')) {
    db.exec('ALTER TABLE games ADD COLUMN steam_app_id INTEGER;');
  }
  db.exec(
    'CREATE UNIQUE INDEX IF NOT EXISTS idx_games_steam_app_id ON games(steam_app_id) WHERE steam_app_id IS NOT NULL;'
  );

  const reqCols = db.prepare('PRAGMA table_info(game_requests)').all() as Array<{ name: string }>;
  const existingReqCols = new Set(reqCols.map((c) => c.name));
  if (!existingReqCols.has('steam_app_id')) {
    db.exec('ALTER TABLE game_requests ADD COLUMN steam_app_id INTEGER;');
  }
}

function migrateQueueJobsColumns(db: PlayarrDB): void {
  const cols = db.prepare('PRAGMA table_info(queue_jobs)').all() as Array<{ name: string }>;
  const existing = new Set(cols.map((c) => c.name));
  const additions: Array<[string, string]> = [
    ['indexer_id', 'INTEGER REFERENCES indexers(id) ON DELETE SET NULL'],
    ['download_client_id', 'INTEGER REFERENCES download_clients(id) ON DELETE SET NULL'],
    ['download_url', 'TEXT'],
    ['external_id', 'TEXT'],
  ];
  for (const [name, definition] of additions) {
    if (!existing.has(name)) {
      db.exec(`ALTER TABLE queue_jobs ADD COLUMN ${name} ${definition};`);
    }
  }
}

function seedDefaults(db: PlayarrDB, config: AppConfig): void {
  const now = new Date().toISOString();

  const insertSetting = db.prepare(
    'INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)'
  );
  const defaultSettings: Record<string, string> = {
    api_key: crypto.randomBytes(16).toString('hex'),
    naming_template: '{Platform}/{Title} ({Year})/{Type}/{Filename}',
    watch_scan_interval_sec: '60',
    auth_enabled: 'false',
    igdb_client_id: config.igdbClientId,
    igdb_client_secret: config.igdbClientSecret,
    steamgriddb_api_key: config.steamGridDbApiKey,
    auto_create_on_watch: 'false',
    auto_approve_requests: 'false',
    prowlarr_url: config.prowlarrUrl,
    prowlarr_api_key: config.prowlarrApiKey,
    prowlarr_categories: '1000,4050',
    prowlarr_enabled: config.prowlarrUrl && config.prowlarrApiKey ? 'true' : 'false',
    search_on_add: 'true',
    auto_grab_on_add: 'false',
  };
  for (const [key, value] of Object.entries(defaultSettings)) {
    insertSetting.run(key, value);
  }

  const profileCount = (db.prepare('SELECT COUNT(*) AS count FROM quality_profiles').get() as { count: number }).count;
  if (profileCount === 0) {
    const insertProfile = db.prepare(`
      INSERT INTO quality_profiles
        (name, platform_priority_json, format_priority_json, prefer_complete_edition, auto_track_patches, include_extras, require_verified, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertProfile.run(
      'PC DRM-Free Preferred',
      JSON.stringify(['win64', 'linux', 'macos']),
      JSON.stringify(['gog', 'itch', 'zip', '7z', 'tar.gz', 'exe', 'sh']),
      1, 1, 0, 0, now
    );
    insertProfile.run(
      'Multi-Platform Complete',
      JSON.stringify(['win64', 'linux', 'macos', 'switch', 'ps2']),
      JSON.stringify(['gog', 'itch', 'chd', 'rvz', 'iso', 'zip', '7z']),
      1, 1, 1, 0, now
    );
    insertProfile.run(
      'Retro Verified (DAT/CHD)',
      JSON.stringify(['ps2', 'ps1', 'snes', 'gba', 'nds', 'switch']),
      JSON.stringify(['chd', 'rvz', 'iso', 'rom', 'zip', '7z']),
      0, 0, 0, 1, now
    );
  }

  const providerCount = (db.prepare('SELECT COUNT(*) AS count FROM providers').get() as { count: number }).count;
  if (providerCount === 0) {
    const insertProvider = db.prepare(`
      INSERT INTO providers (type, name, enabled, priority, config_json, last_sync_at)
      VALUES (?, ?, ?, ?, ?, NULL)
    `);
    insertProvider.run(
      'local_watch',
      'Local Watch Folder',
      1,
      1,
      JSON.stringify({ path: config.watchDir })
    );
    insertProvider.run(
      'gog',
      'GOG Offline Library',
      0,
      10,
      JSON.stringify({ refreshToken: '', includeExtras: false, languages: ['en'] })
    );
    insertProvider.run(
      'itch',
      'itch.io Library',
      0,
      20,
      JSON.stringify({ apiKey: '' })
    );
    insertProvider.run(
      'webhook',
      'Generic Webhook / Aria2',
      0,
      30,
      JSON.stringify({ endpoint: '', secret: '' })
    );
  }
}

export function getSettingsMap(db: PlayarrDB): Record<string, string> {
  const rows = db.prepare('SELECT key, value FROM settings').all() as Array<{ key: string; value: string }>;
  const map: Record<string, string> = {};
  for (const row of rows) {
    map[row.key] = row.value;
  }
  return map;
}

export function getSetting(db: PlayarrDB, key: string, fallback = ''): string {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  return row ? row.value : fallback;
}

export function setSetting(db: PlayarrDB, key: string, value: string): void {
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, value);
}

export function logHistory(
  db: PlayarrDB,
  eventType: string,
  message: string,
  gameId: number | null = null,
  details: Record<string, unknown> = {}
): void {
  db.prepare(`
    INSERT INTO history_events (game_id, event_type, message, details_json, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(gameId, eventType, message, JSON.stringify(details), new Date().toISOString());
}
