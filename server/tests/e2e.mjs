import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..', '..');
const serverEntry = path.join(rootDir, 'server', 'dist', 'index.js');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

async function waitForHealth(baseUrl, timeoutMs = 10000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server did not become healthy within timeout');
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'playarr-e2e-'));
  const configDir = path.join(tmpDir, 'config');
  const dataDir = path.join(tmpDir, 'data');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const child = spawn(process.execPath, [serverEntry], {
    env: {
      ...process.env,
      PORT: String(port),
      PLAYARR_CONFIG_DIR: configDir,
      PLAYARR_DATA_DIR: dataDir,
      PLAYARR_WEB_DIR: path.join(rootDir, 'web', 'dist'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stdout = '';
  let stderr = '';
  child.stdout.on('data', (d) => (stdout += d.toString()));
  child.stderr.on('data', (d) => (stderr += d.toString()));

  try {
    await waitForHealth(baseUrl);

    // 1. Health check
    const healthRes = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    console.log('✓ GET /api/v1/health');

    // 2. SPA root HTML
    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 200);
    const html = await rootRes.text();
    assert.ok(html.includes('<div id="root">'), 'Expected built React index.html');
    console.log('✓ GET / serves built React SPA');

    // 3. Lookup
    const lookupRes = await fetch(`${baseUrl}/api/v1/lookup?q=Hollow`);
    assert.equal(lookupRes.status, 200);
    const lookupData = await lookupRes.json();
    const hollow = lookupData.results.find((g) => g.title === 'Hollow Knight');
    assert.ok(hollow, 'Expected Hollow Knight in lookup results');
    console.log('✓ GET /api/v1/lookup?q=Hollow');

    // 4. Create game
    const createRes = await fetch(`${baseUrl}/api/v1/games`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        igdbId: hollow.igdbId,
        slug: hollow.slug,
        title: hollow.title,
        releaseDate: hollow.releaseDate,
        summary: hollow.summary,
        developer: hollow.developer,
        genres: hollow.genres,
        platforms: hollow.platforms,
        addons: hollow.addons,
      }),
    });
    assert.equal(createRes.status, 201);
    const game = await createRes.json();
    assert.equal(game.status, 'missing');
    console.log(`✓ POST /api/v1/games (id=${game.id}, status=missing)`);

    // 5. Watch folder import
    const watchFile = path.join(dataDir, 'downloads', 'watch', 'setup_hollow_knight_1.5.78_win64_gog.exe');
    fs.writeFileSync(watchFile, 'playarr-e2e-dummy-installer-payload');

    const scanRes = await fetch(`${baseUrl}/api/v1/library/scan`, { method: 'POST' });
    assert.equal(scanRes.status, 200);
    const scanData = await scanRes.json();
    assert.equal(scanData.watch.imported, 1);

    const expectedDest = path.join(
      dataDir,
      'library',
      'win64',
      'Hollow Knight (2017)',
      'installer',
      'setup_hollow_knight_1.5.78_win64_gog.exe'
    );
    assert.ok(fs.existsSync(expectedDest), `Expected imported file at ${expectedDest}`);
    assert.ok(!fs.existsSync(watchFile), 'Expected watch file to be moved');

    const sidecarPath = path.join(dataDir, 'library', 'win64', 'Hollow Knight (2017)', 'metadata.json');
    assert.ok(fs.existsSync(sidecarPath), 'Expected metadata.json sidecar');
    const sidecar = JSON.parse(fs.readFileSync(sidecarPath, 'utf8'));
    assert.equal(sidecar.title, 'Hollow Knight');
    assert.equal(sidecar.artifacts.length, 1);
    assert.match(sidecar.artifacts[0].sha256, /^[a-f0-9]{64}$/);
    console.log('✓ POST /api/v1/library/scan imported file, wrote metadata.json, hashed SHA-256');

    // 6. Verify game detail updated to available
    const detailRes = await fetch(`${baseUrl}/api/v1/games/${game.id}`);
    assert.equal(detailRes.status, 200);
    const detail = await detailRes.json();
    assert.equal(detail.status, 'available');
    assert.equal(detail.artifacts.length, 1);
    assert.equal(detail.artifacts[0].version, '1.5.78');
    console.log('✓ GET /api/v1/games/:id status=available, version=1.5.78');

    // 7. Verify checksums
    const verifyRes = await fetch(`${baseUrl}/api/v1/games/${game.id}/verify`, { method: 'POST' });
    assert.equal(verifyRes.status, 200);
    const verifyData = await verifyRes.json();
    assert.equal(verifyData.verifiedCount, 1);
    assert.equal(verifyData.failedCount, 0);
    console.log('✓ POST /api/v1/games/:id/verify passed');

    // 8. Calendar ICS
    const icsRes = await fetch(`${baseUrl}/api/v1/calendar.ics`);
    assert.equal(icsRes.status, 200);
    const ics = await icsRes.text();
    assert.ok(ics.startsWith('BEGIN:VCALENDAR'), 'Expected valid iCalendar feed');
    assert.ok(ics.includes('Hollow Knight'));
    console.log('✓ GET /api/v1/calendar.ics');

    // 9. Remaining endpoints
    for (const endpoint of ['/profiles', '/providers', '/wanted', '/queue', '/history', '/system/status']) {
      const r = await fetch(`${baseUrl}/api/v1${endpoint}`);
      assert.equal(r.status, 200, `Expected 200 from ${endpoint}`);
    }
    const history = await (await fetch(`${baseUrl}/api/v1/history`)).json();
    assert.ok(history.some((e) => e.eventType === 'artifact_imported'), 'Expected artifact_imported event');
    console.log('✓ /profiles, /providers, /wanted, /queue, /history, /system/status');

    console.log('\nAll Playarr E2E tests passed!');
  } catch (err) {
    console.error('E2E failure:', err);
    console.error('STDOUT:', stdout);
    console.error('STDERR:', stderr);
    process.exitCode = 1;
  } finally {
    child.kill('SIGTERM');
    await new Promise((r) => child.once('exit', r));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
