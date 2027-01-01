import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AppConfig {
  port: number;
  configDir: string;
  datsDir: string;
  cacheDir: string;
  dataDir: string;
  downloadsDir: string;
  watchDir: string;
  incompleteDir: string;
  completeDir: string;
  libraryDir: string;
  webDir: string;
  dbPath: string;
  igdbClientId: string;
  igdbClientSecret: string;
  steamGridDbApiKey: string;
  prowlarrUrl: string;
  prowlarrApiKey: string;
  version: string;
}

export function loadConfig(): AppConfig {
  const port = Number(process.env.PORT || process.env.PLAYARR_PORT || 8787);
  const configDir = path.resolve(process.env.PLAYARR_CONFIG_DIR || path.join(process.cwd(), 'config'));
  const dataDir = path.resolve(process.env.PLAYARR_DATA_DIR || path.join(process.cwd(), 'data'));
  const webDir = path.resolve(
    process.env.PLAYARR_WEB_DIR || path.join(__dirname, '..', '..', 'web', 'dist')
  );

  const datsDir = path.join(configDir, 'dats');
  const cacheDir = path.join(configDir, 'cache');
  const downloadsDir = path.join(dataDir, 'downloads');
  const watchDir = path.join(downloadsDir, 'watch');
  const incompleteDir = path.join(downloadsDir, 'incomplete');
  const completeDir = path.join(downloadsDir, 'complete');
  const libraryDir = path.join(dataDir, 'library');

  const dirs = [configDir, datsDir, cacheDir, downloadsDir, watchDir, incompleteDir, completeDir, libraryDir];
  for (const dir of dirs) {
    fs.mkdirSync(dir, { recursive: true });
  }

  return {
    port: Number.isFinite(port) && port > 0 ? port : 8787,
    configDir,
    datsDir,
    cacheDir,
    dataDir,
    downloadsDir,
    watchDir,
    incompleteDir,
    completeDir,
    libraryDir,
    webDir,
    dbPath: path.join(configDir, 'playarr.db'),
    igdbClientId: (process.env.IGDB_CLIENT_ID || '').trim(),
    igdbClientSecret: (process.env.IGDB_CLIENT_SECRET || '').trim(),
    steamGridDbApiKey: (process.env.STEAMGRIDDB_API_KEY || '').trim(),
    prowlarrUrl: (process.env.PROWLARR_URL || '').trim().replace(/\/+$/, ''),
    prowlarrApiKey: (process.env.PROWLARR_API_KEY || '').trim(),
    version: '1.0.0',
  };
}
