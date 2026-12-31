import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { loadConfig } from './config.js';
import { getSetting, initDatabase } from './db.js';
import { attachWebSocket, closeWebSocket } from './events.js';
import { createApiRouter } from './routes/api.js';
import { scanWatchFolder } from './services/storage.js';

const config = loadConfig();
const db = initDatabase(config);

const app = express();
app.use(cors());
app.use(express.json({ limit: '5mb' }));

// API routes
app.use('/api/v1', createApiRouter(db, config));

// Serve built frontend if present
if (fs.existsSync(config.webDir)) {
  app.use(express.static(config.webDir));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) {
      res.status(404).json({ error: 'API route not found' });
      return;
    }
    res.sendFile(path.join(config.webDir, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.json({
      service: 'playarr',
      version: config.version,
      message: 'Web UI bundle not found. Run npm run build in web/ to serve the UI.',
    });
  });
}

const server = http.createServer(app);
attachWebSocket(server);

// Periodic watch-folder scheduler
let watchTimer: NodeJS.Timeout | null = null;
let scanning = false;

function scheduleWatchScan(): void {
  const sec = Math.max(10, Number(getSetting(db, 'watch_scan_interval_sec', '60')) || 60);
  if (watchTimer) clearInterval(watchTimer);
  watchTimer = setInterval(async () => {
    if (scanning) return;
    scanning = true;
    try {
      await scanWatchFolder(db, config);
    } catch (err) {
      console.error('[playarr] Watch folder scan error:', err);
    } finally {
      scanning = false;
    }
  }, sec * 1000);
}

server.listen(config.port, '0.0.0.0', () => {
  console.log(`[playarr] Server listening on http://0.0.0.0:${config.port}`);
  console.log(`[playarr] Config dir: ${config.configDir}`);
  console.log(`[playarr] Data dir:   ${config.dataDir}`);
  scheduleWatchScan();
});

function shutdown(signal: string): void {
  console.log(`[playarr] Received ${signal}, shutting down...`);
  if (watchTimer) clearInterval(watchTimer);
  closeWebSocket();
  server.close(() => {
    try {
      db.close();
    } catch {
      // ignore
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 5000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
