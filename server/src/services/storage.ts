import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { AppConfig } from '../config.js';
import { getSetting, logHistory, type PlayarrDB } from '../db.js';
import { broadcast } from '../events.js';
import { slugify } from './metadata.js';

export interface ParsedFilename {
  titleTokens: string[];
  platform: string;
  version: string | null;
  format: string;
  artifactType: 'patch' | 'dlc' | 'extra' | 'rom' | 'iso' | 'portable' | 'installer';
  region: string;
}

const IGNORED_EXTENSIONS = new Set(['.part', '.tmp', '.crdownload', '.aria2', '.download']);

const PLATFORM_PATTERNS: Array<[RegExp, string]> = [
  [/\b(win64|win32|windows|win|pc)\b/i, 'win64'],
  [/\b(linux|appimage|deb|rpm|flatpak)\b/i, 'linux'],
  [/\b(macos|osx|darwin|mac)\b/i, 'macos'],
  [/\b(switch|nsp|xci|nsz)\b/i, 'switch'],
  [/\b(ps2|playstation2)\b/i, 'ps2'],
  [/\b(ps1|psx|playstation1)\b/i, 'ps1'],
  [/\b(snes|sfc)\b/i, 'snes'],
  [/\b(gba)\b/i, 'gba'],
  [/\b(nds|nintendo[\s._-]*ds)\b/i, 'nds'],
];

const REGION_PATTERNS: Array<[RegExp, string]> = [
  [/\b(usa|ntsc-u|\(u\))\b/i, 'USA'],
  [/\b(europe|eur|pal|\(e\))\b/i, 'Europe'],
  [/\b(japan|jpn|ntsc-j|\(j\))\b/i, 'Japan'],
  [/\b(world)\b/i, 'World'],
];

const NOISE_TOKENS = new Set([
  'setup', 'installer', 'patch', 'update', 'dlc', 'addon', 'extra', 'extras',
  'ost', 'soundtrack', 'manual', 'artbook', 'gog', 'itch', 'humble', 'drmfree',
  'drm', 'free', 'win', 'win64', 'win32', 'windows', 'linux', 'mac', 'macos',
  'osx', 'pc', 'switch', 'ps2', 'ps1', 'psx', 'snes', 'gba', 'nds', 'usa',
  'eur', 'europe', 'jpn', 'japan', 'world', 'redump', 'nointro', 'chd', 'iso',
  'rvz', 'portable', 'repack', 'complete', 'goty', 'edition', 'to', 'v',
]);

export function parseFilename(filename: string): ParsedFilename {
  const lower = filename.toLowerCase();
  const base = path.basename(filename);

  let format = 'bin';
  if (lower.endsWith('.tar.gz')) format = 'tar.gz';
  else if (lower.includes('gog')) format = 'gog';
  else if (lower.includes('itch')) format = 'itch';
  else {
    const ext = path.extname(lower).replace(/^\./, '');
    if (['chd', 'iso', 'rvz', 'zip', '7z', 'exe', 'sh', 'dmg', 'pkg', 'msi', 'appimage', 'nsp', 'xci'].includes(ext)) {
      format = ext;
    } else if (['sfc', 'smc', 'gba', 'nds', 'nes', 'z64', 'n64', 'gb', 'gbc', 'rom'].includes(ext)) {
      format = 'rom';
    } else if (ext) {
      format = ext;
    }
  }

  let platform = 'win64';
  for (const [regex, mapped] of PLATFORM_PATTERNS) {
    if (regex.test(base)) {
      platform = mapped;
      break;
    }
  }
  if (platform === 'win64') {
    if (/\.(sfc|smc)$/i.test(base)) platform = 'snes';
    else if (/\.gba$/i.test(base)) platform = 'gba';
    else if (/\.nds$/i.test(base)) platform = 'nds';
    else if (/\.(nsp|xci|nsz)$/i.test(base)) platform = 'switch';
    else if (/\.(sh|appimage)$/i.test(base) || lower.endsWith('.tar.gz')) platform = 'linux';
    else if (/\.(dmg|pkg)$/i.test(base)) platform = 'macos';
  }

  let region = 'Global';
  for (const [regex, mapped] of REGION_PATTERNS) {
    if (regex.test(base)) {
      region = mapped;
      break;
    }
  }

  let artifactType: ParsedFilename['artifactType'] = 'installer';
  if (/\b(patch|update|hotfix)\b/i.test(base)) {
    artifactType = 'patch';
  } else if (/\b(dlc|expansion|addon)\b/i.test(base)) {
    artifactType = 'dlc';
  } else if (/\b(ost|soundtrack|artbook|manual|extra|extras|goodies)\b/i.test(base)) {
    artifactType = 'extra';
  } else if (/\b(portable)\b/i.test(base)) {
    artifactType = 'portable';
  } else if (format === 'chd' || format === 'iso' || format === 'rvz') {
    artifactType = 'iso';
  } else if (format === 'rom' || ['snes', 'gba', 'nds', 'ps1'].includes(platform)) {
    artifactType = 'rom';
  }

  const versionMatch = base.match(/(?:^|[\s._(-])v?(\d+\.\d+(?:\.\d+)*)(?=$|[\s._)-])/i);
  const version = versionMatch ? versionMatch[1] : null;

  const stripped = base
    .replace(/\.tar\.gz$/i, '')
    .replace(/\.[^.]+$/, '')
    .replace(/\((?:19|20)\d{2}\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/v?\d+\.\d+(?:\.\d+)*/gi, ' ');

  const rawTokens = stripped
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 0 && !NOISE_TOKENS.has(t));

  return {
    titleTokens: rawTokens,
    platform,
    version,
    format,
    artifactType,
    region,
  };
}

export function compareVersions(a: string | null | undefined, b: string | null | undefined): number {
  if (!a && !b) return 0;
  if (!a) return -1;
  if (!b) return 1;
  const pa = a.replace(/^v/i, '').split('.').map((s) => Number.parseInt(s, 10) || 0);
  const pb = b.replace(/^v/i, '').split('.').map((s) => Number.parseInt(s, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va < vb) return -1;
    if (va > vb) return 1;
  }
  return 0;
}

export function sha256File(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

export function sanitizeSegment(value: string): string {
  return value.replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim() || 'Unknown';
}

export function linkOrMoveFile(src: string, dest: string): void {
  const resolvedSrc = path.resolve(src);
  const resolvedDest = path.resolve(dest);
  if (resolvedSrc === resolvedDest) return;

  fs.mkdirSync(path.dirname(resolvedDest), { recursive: true });
  if (fs.existsSync(resolvedDest)) {
    fs.unlinkSync(resolvedDest);
  }
  try {
    fs.linkSync(resolvedSrc, resolvedDest);
    fs.unlinkSync(resolvedSrc);
  } catch {
    fs.copyFileSync(resolvedSrc, resolvedDest);
    fs.unlinkSync(resolvedSrc);
  }
}

interface GameRow {
  id: number;
  igdb_id: number | null;
  slug: string;
  title: string;
  release_date: string | null;
  summary: string | null;
  developer: string | null;
  genres_json: string;
  platforms_json: string;
  cover_url: string | null;
  hero_url: string | null;
  monitored: number;
  status: string;
  quality_profile_id: number | null;
  root_folder: string;
  latest_known_version: string | null;
}

interface ArtifactRow {
  id: number;
  game_id: number;
  platform: string;
  artifact_type: string;
  version: string | null;
  format: string;
  region: string;
  relative_path: string;
  size_bytes: number;
  sha256: string;
  verified: number;
  source_provider: string;
  added_at: string;
  last_verified_at: string | null;
}

export function writeSidecarMetadata(
  gameDir: string,
  game: GameRow,
  artifacts: ArtifactRow[]
): void {
  fs.mkdirSync(gameDir, { recursive: true });
  const payload = {
    id: game.id,
    igdbId: game.igdb_id,
    slug: game.slug,
    title: game.title,
    releaseDate: game.release_date,
    developer: game.developer,
    genres: JSON.parse(game.genres_json || '[]'),
    platforms: JSON.parse(game.platforms_json || '[]'),
    status: game.status,
    updatedAt: new Date().toISOString(),
    artifacts: artifacts.map((a) => ({
      platform: a.platform,
      type: a.artifact_type,
      version: a.version,
      format: a.format,
      region: a.region,
      path: a.relative_path,
      sizeBytes: a.size_bytes,
      sha256: a.sha256,
      verified: Boolean(a.verified),
    })),
  };
  fs.writeFileSync(path.join(gameDir, 'metadata.json'), JSON.stringify(payload, null, 2), 'utf8');
}

export function recalculateGameStatus(db: PlayarrDB, gameId: number): string {
  const game = db.prepare('SELECT id, latest_known_version FROM games WHERE id = ?').get(gameId) as
    | { id: number; latest_known_version: string | null }
    | undefined;
  if (!game) return 'missing';

  const artifacts = db
    .prepare('SELECT version FROM artifacts WHERE game_id = ?')
    .all(gameId) as Array<{ version: string | null }>;

  let status = 'missing';
  if (artifacts.length > 0) {
    status = 'available';
    if (game.latest_known_version) {
      let highest: string | null = null;
      for (const a of artifacts) {
        if (compareVersions(a.version, highest) > 0) {
          highest = a.version;
        }
      }
      if (!highest || compareVersions(highest, game.latest_known_version) < 0) {
        status = 'update_available';
      }
    }
  }

  const now = new Date().toISOString();
  db.prepare('UPDATE games SET status = ?, updated_at = ? WHERE id = ?').run(
    status,
    now,
    gameId
  );
  if (status === 'available') {
    db.prepare(
      "UPDATE game_requests SET status = 'available', updated_at = ? WHERE game_id = ? AND status = 'approved'"
    ).run(now, gameId);
  }
  return status;
}

function matchGameByFilename(db: PlayarrDB, parsed: ParsedFilename): GameRow | null {
  if (parsed.titleTokens.length === 0) return null;
  const games = db.prepare('SELECT * FROM games').all() as unknown as GameRow[];
  let bestGame: GameRow | null = null;
  let bestScore = 0;

  for (const game of games) {
    const gameTokens = game.title
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter(Boolean);
    if (gameTokens.length === 0) continue;

    const fileSet = new Set(parsed.titleTokens);
    const matchedCount = gameTokens.filter((t) => fileSet.has(t)).length;
    const coverage = matchedCount / gameTokens.length;

    if (coverage >= 0.75 && matchedCount >= Math.min(2, gameTokens.length)) {
      const score = matchedCount * 10 + coverage;
      if (score > bestScore) {
        bestScore = score;
        bestGame = game;
      }
    }
  }

  return bestGame;
}

function formatYear(releaseDate: string | null): string {
  if (!releaseDate) return 'Unknown';
  const m = releaseDate.match(/^(\d{4})/);
  return m ? m[1] : 'Unknown';
}

export interface ImportOptions {
  gameId?: number;
  platform?: string;
  artifactType?: ParsedFilename['artifactType'];
  version?: string;
  sourceProvider?: string;
  autoCreate?: boolean;
  keepSource?: boolean;
}

export interface ImportResult {
  jobId: number;
  gameId: number;
  artifactId: number;
  relativePath: string;
  sha256: string;
}

export async function importFileIntoLibrary(
  db: PlayarrDB,
  config: AppConfig,
  filePath: string,
  opts: ImportOptions = {}
): Promise<ImportResult> {
  const resolvedSource = path.resolve(filePath);
  if (!fs.existsSync(resolvedSource) || !fs.statSync(resolvedSource).isFile()) {
    throw new Error(`File not found: ${resolvedSource}`);
  }

  const filename = path.basename(resolvedSource);
  const parsed = parseFilename(filename);
  const platform = opts.platform || parsed.platform;
  const artifactType = opts.artifactType || parsed.artifactType;
  const version = opts.version || parsed.version;
  const sourceProvider = opts.sourceProvider || 'local_watch';
  const now = new Date().toISOString();

  let game: GameRow | null = null;
  if (opts.gameId) {
    game = (db.prepare('SELECT * FROM games WHERE id = ?').get(opts.gameId) as unknown as GameRow) || null;
    if (!game) throw new Error(`Game ID ${opts.gameId} not found`);
  } else {
    game = matchGameByFilename(db, parsed);
  }

  if (!game && opts.autoCreate) {
    const inferredTitle =
      parsed.titleTokens.map((t) => t.charAt(0).toUpperCase() + t.slice(1)).join(' ') ||
      path.parse(filename).name;
    const defaultProfile = db
      .prepare('SELECT id FROM quality_profiles ORDER BY id ASC LIMIT 1')
      .get() as { id: number } | undefined;
    const insertRes = db
      .prepare(`
        INSERT INTO games
          (igdb_id, slug, title, release_date, summary, developer, genres_json, platforms_json, cover_url, hero_url, monitored, status, quality_profile_id, root_folder, latest_known_version, created_at, updated_at)
        VALUES (NULL, ?, ?, NULL, '', '', '[]', ?, NULL, NULL, 1, 'missing', ?, ?, ?, ?, ?)
      `)
      .run(
        slugify(inferredTitle),
        inferredTitle,
        JSON.stringify([platform]),
        defaultProfile?.id ?? null,
        config.libraryDir,
        version,
        now,
        now
      );
    game = db.prepare('SELECT * FROM games WHERE id = ?').get(Number(insertRes.lastInsertRowid)) as unknown as GameRow;
    logHistory(db, 'game_added', `Auto-added "${game.title}" from import`, game.id, { filename });
  }

  if (!game) {
    throw new Error(`No matching monitored game found for "${filename}"`);
  }

  const jobInsert = db
    .prepare(`
      INSERT INTO queue_jobs
        (game_id, provider_id, title, platform, version, status, progress, source_path, error_message, created_at, updated_at)
      VALUES (?, NULL, ?, ?, ?, 'verifying', 20, ?, NULL, ?, ?)
    `)
    .run(game.id, `${game.title} — ${filename}`, platform, version, resolvedSource, now, now);
  const jobId = Number(jobInsert.lastInsertRowid);

  broadcast('queue_updated', { jobId, status: 'verifying', progress: 20, title: game.title });

  try {
    const sha256 = await sha256File(resolvedSource);
    const stat = fs.statSync(resolvedSource);

    db.prepare('UPDATE queue_jobs SET status = ?, progress = ?, updated_at = ? WHERE id = ?').run(
      'importing',
      70,
      new Date().toISOString(),
      jobId
    );
    broadcast('queue_updated', { jobId, status: 'importing', progress: 70, title: game.title });

    const gameFolderName = `${sanitizeSegment(game.title)} (${formatYear(game.release_date)})`;
    const gameDir = path.join(config.libraryDir, sanitizeSegment(platform), gameFolderName);
    const destPath = path.join(gameDir, artifactType, filename);

    if (opts.keepSource) {
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      if (path.resolve(destPath) !== resolvedSource) {
        fs.copyFileSync(resolvedSource, destPath);
      }
    } else {
      linkOrMoveFile(resolvedSource, destPath);
    }

    const relativePath = path.relative(config.libraryDir, destPath).split(path.sep).join('/');
    const verifiedAt = new Date().toISOString();

    const existing = db
      .prepare('SELECT id FROM artifacts WHERE relative_path = ?')
      .get(relativePath) as { id: number } | undefined;

    let artifactId: number;
    if (existing) {
      db.prepare(`
        UPDATE artifacts
        SET game_id = ?, platform = ?, artifact_type = ?, version = ?, format = ?, region = ?,
            size_bytes = ?, sha256 = ?, verified = 1, source_provider = ?, last_verified_at = ?
        WHERE id = ?
      `).run(
        game.id, platform, artifactType, version, parsed.format, parsed.region,
        stat.size, sha256, sourceProvider, verifiedAt, existing.id
      );
      artifactId = existing.id;
    } else {
      const artRes = db
        .prepare(`
          INSERT INTO artifacts
            (game_id, platform, artifact_type, version, format, region, relative_path, size_bytes, sha256, verified, source_provider, added_at, last_verified_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)
        `)
        .run(
          game.id, platform, artifactType, version, parsed.format, parsed.region,
          relativePath, stat.size, sha256, sourceProvider, verifiedAt, verifiedAt
        );
      artifactId = Number(artRes.lastInsertRowid);
    }

    if (version && compareVersions(version, game.latest_known_version) > 0) {
      db.prepare('UPDATE games SET latest_known_version = ? WHERE id = ?').run(version, game.id);
    }

    recalculateGameStatus(db, game.id);
    const updatedGame = db.prepare('SELECT * FROM games WHERE id = ?').get(game.id) as unknown as GameRow;
    const gameArtifacts = db
      .prepare('SELECT * FROM artifacts WHERE game_id = ?')
      .all(game.id) as unknown as ArtifactRow[];
    writeSidecarMetadata(gameDir, updatedGame, gameArtifacts);

    db.prepare('UPDATE queue_jobs SET status = ?, progress = ?, updated_at = ? WHERE id = ?').run(
      'completed',
      100,
      new Date().toISOString(),
      jobId
    );

    logHistory(
      db,
      'artifact_imported',
      `Imported ${filename} for "${game.title}" (${platform})`,
      game.id,
      { relativePath, sha256, version, sizeBytes: stat.size }
    );

    broadcast('queue_updated', { jobId, status: 'completed', progress: 100, gameId: game.id });
    broadcast('library_updated', { gameId: game.id, status: updatedGame.status });

    return { jobId, gameId: game.id, artifactId, relativePath, sha256 };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Import failed';
    db.prepare('UPDATE queue_jobs SET status = ?, error_message = ?, updated_at = ? WHERE id = ?').run(
      'failed',
      message,
      new Date().toISOString(),
      jobId
    );
    logHistory(db, 'import_failed', `Failed importing ${filename}: ${message}`, game.id, { filename });
    broadcast('queue_updated', { jobId, status: 'failed', error: message });
    throw err;
  }
}

function walkFiles(dir: string): string[] {
  const results: string[] = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath));
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name).toLowerCase();
      if (!IGNORED_EXTENSIONS.has(ext) && entry.name !== 'metadata.json' && entry.name !== 'cover.jpg') {
        results.push(fullPath);
      }
    }
  }
  return results;
}

export async function scanWatchFolder(
  db: PlayarrDB,
  config: AppConfig
): Promise<{ imported: number; skipped: number; errors: Array<{ file: string; error: string }> }> {
  const files = walkFiles(config.watchDir);
  const autoCreate = getSetting(db, 'auto_create_on_watch', 'false') === 'true';
  let imported = 0;
  let skipped = 0;
  const errors: Array<{ file: string; error: string }> = [];

  for (const filePath of files) {
    try {
      await importFileIntoLibrary(db, config, filePath, {
        sourceProvider: 'local_watch',
        autoCreate,
      });
      imported++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('No matching monitored game')) {
        skipped++;
      } else {
        errors.push({ file: path.basename(filePath), error: msg });
      }
    }
  }

  db.prepare("UPDATE providers SET last_sync_at = ? WHERE type = 'local_watch'").run(
    new Date().toISOString()
  );

  if (imported > 0) {
    broadcast('scan_completed', { source: 'watch', imported, skipped, errors: errors.length });
  }
  return { imported, skipped, errors };
}

export async function scanLibraryDisk(
  db: PlayarrDB,
  config: AppConfig
): Promise<{ registered: number; missingMarked: number }> {
  const existingRows = db
    .prepare('SELECT id, game_id, relative_path FROM artifacts')
    .all() as Array<{ id: number; game_id: number; relative_path: string }>;
  const knownPaths = new Set(existingRows.map((r) => r.relative_path));
  let missingMarked = 0;

  for (const row of existingRows) {
    const abs = path.join(config.libraryDir, row.relative_path);
    if (!fs.existsSync(abs)) {
      db.prepare('UPDATE artifacts SET verified = 0 WHERE id = ?').run(row.id);
      missingMarked++;
    }
  }

  const diskFiles = walkFiles(config.libraryDir);
  let registered = 0;

  for (const absPath of diskFiles) {
    const rel = path.relative(config.libraryDir, absPath).split(path.sep).join('/');
    if (knownPaths.has(rel)) continue;

    const parsed = parseFilename(path.basename(absPath));
    const matched = matchGameByFilename(db, parsed);
    if (!matched) continue;

    const sha256 = await sha256File(absPath);
    const stat = fs.statSync(absPath);
    const now = new Date().toISOString();
    const parts = rel.split('/');
    const platform = parts.length >= 2 ? parts[0] : parsed.platform;

    db.prepare(`
      INSERT OR IGNORE INTO artifacts
        (game_id, platform, artifact_type, version, format, region, relative_path, size_bytes, sha256, verified, source_provider, added_at, last_verified_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'disk_scan', ?, ?)
    `).run(
      matched.id, platform, parsed.artifactType, parsed.version, parsed.format, parsed.region,
      rel, stat.size, sha256, now, now
    );
    recalculateGameStatus(db, matched.id);
    registered++;
  }

  if (registered > 0 || missingMarked > 0) {
    logHistory(
      db,
      'library_scan',
      `Library disk scan complete: ${registered} registered, ${missingMarked} missing on disk`,
      null,
      { registered, missingMarked }
    );
    broadcast('library_updated', { registered, missingMarked });
  }

  return { registered, missingMarked };
}

export async function verifyGameArtifacts(
  db: PlayarrDB,
  config: AppConfig,
  gameId: number
): Promise<{
  gameId: number;
  total: number;
  verifiedCount: number;
  failedCount: number;
  results: Array<{ id: number; relativePath: string; verified: boolean; reason?: string }>;
}> {
  const game = db.prepare('SELECT id, title FROM games WHERE id = ?').get(gameId) as
    | { id: number; title: string }
    | undefined;
  if (!game) throw new Error(`Game ID ${gameId} not found`);

  const artifacts = db
    .prepare('SELECT id, relative_path, sha256 FROM artifacts WHERE game_id = ?')
    .all(gameId) as Array<{ id: number; relative_path: string; sha256: string }>;

  const now = new Date().toISOString();
  const results: Array<{ id: number; relativePath: string; verified: boolean; reason?: string }> = [];
  let verifiedCount = 0;
  let failedCount = 0;

  for (const art of artifacts) {
    const absPath = path.join(config.libraryDir, art.relative_path);
    if (!fs.existsSync(absPath)) {
      db.prepare('UPDATE artifacts SET verified = 0, last_verified_at = ? WHERE id = ?').run(now, art.id);
      results.push({ id: art.id, relativePath: art.relative_path, verified: false, reason: 'File missing on disk' });
      failedCount++;
      continue;
    }

    const currentHash = await sha256File(absPath);
    const ok = currentHash === art.sha256;
    db.prepare('UPDATE artifacts SET verified = ?, last_verified_at = ? WHERE id = ?').run(
      ok ? 1 : 0,
      now,
      art.id
    );
    if (ok) {
      verifiedCount++;
      results.push({ id: art.id, relativePath: art.relative_path, verified: true });
    } else {
      failedCount++;
      results.push({ id: art.id, relativePath: art.relative_path, verified: false, reason: 'SHA-256 mismatch' });
    }
  }

  logHistory(
    db,
    'verification',
    `Verified "${game.title}": ${verifiedCount}/${artifacts.length} artifacts passed`,
    game.id,
    { verifiedCount, failedCount }
  );
  broadcast('library_updated', { gameId: game.id, verifiedCount, failedCount });

  return { gameId, total: artifacts.length, verifiedCount, failedCount, results };
}
