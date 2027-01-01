import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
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

function startMockTorznabServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      const t = url.searchParams.get('t');
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      if (t === 'caps') {
        res.end('<?xml version="1.0" encoding="UTF-8"?><caps><searching><search available="yes"/></searching></caps>');
        return;
      }
      if (t === 'search') {
        res.end(`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:torznab="http://torznab.com/schemas/2015/feed">
  <channel>
    <title>Mock Torznab</title>
    <item>
      <title>Hollow Knight v1.5.78 Win64 GOG</title>
      <guid>mock-hollow-knight-1</guid>
      <link>magnet:?xt=urn:btih:0123456789abcdef0123456789abcdef01234567&amp;dn=Hollow+Knight</link>
      <size>7500000000</size>
      <pubDate>Fri, 01 Jan 2027 00:00:00 GMT</pubDate>
      <torznab:attr name="seeders" value="42" />
      <torznab:attr name="peers" value="50" />
      <torznab:attr name="size" value="7500000000" />
    </item>
  </channel>
</rss>`);
        return;
      }
      res.statusCode = 404;
      res.end('<error code="404" description="Unknown request"/>');
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, url: `http://127.0.0.1:${addr.port}/api` });
    });
  });
}

function startMockProwlarrServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url || '/', 'http://127.0.0.1');
      if (req.headers['x-api-key'] !== 'prowlarr-test-key') {
        res.statusCode = 401;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ message: 'Unauthorized' }));
        return;
      }
      res.setHeader('Content-Type', 'application/json');
      if (url.pathname === '/api/v1/system/status') {
        res.end(JSON.stringify({ appName: 'Prowlarr', version: '1.31.2.4975' }));
        return;
      }
      if (url.pathname === '/api/v1/indexer') {
        res.end(
          JSON.stringify([
            { id: 7, name: 'Mock Prowlarr GameIdx', enable: true, protocol: 'torrent', priority: 15 },
          ])
        );
        return;
      }
      if (url.pathname === '/api/v1/search') {
        const q = url.searchParams.get('query') || 'Game';
        res.end(
          JSON.stringify([
            {
              guid: `prowlarr-${q.toLowerCase().replace(/\s+/g, '-')}`,
              title: `${q} v2.0.5 Win64 GOG`,
              indexerId: 7,
              indexer: 'Mock Prowlarr GameIdx',
              protocol: 'torrent',
              magnetUrl: `magnet:?xt=urn:btih:fedcba9876543210fedcba9876543210fedcba98&dn=${encodeURIComponent(q)}`,
              size: 4200000000,
              seeders: 88,
              leechers: 12,
              publishDate: '2027-01-01T00:00:00Z',
            },
          ])
        );
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ message: 'Not found' }));
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function main() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'playarr-e2e-'));
  const configDir = path.join(tmpDir, 'config');
  const dataDir = path.join(tmpDir, 'data');
  const blackholeDir = path.join(tmpDir, 'blackhole');
  const mockTorznab = await startMockTorznabServer();
  const mockProwlarr = await startMockProwlarrServer();
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const child = spawn(process.execPath, [serverEntry], {
    env: {
      ...process.env,
      PORT: String(port),
      PLAYARR_CONFIG_DIR: configDir,
      PLAYARR_DATA_DIR: dataDir,
      PLAYARR_WEB_DIR: path.join(rootDir, 'web', 'dist'),
      PLAYARR_OFFLINE_METADATA: 'true',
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

    // 10. Download Clients CRUD, secret masking & test
    const bhRes = await fetch(`${baseUrl}/api/v1/download-clients`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Blackhole',
        protocol: 'torrent',
        implementation: 'blackhole',
        downloadDir: blackholeDir,
        enabled: true,
        priority: 1,
      }),
    });
    assert.equal(bhRes.status, 201);
    const bhClient = await bhRes.json();

    const qbtRes = await fetch(`${baseUrl}/api/v1/download-clients`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test qBittorrent',
        protocol: 'torrent',
        implementation: 'qbittorrent',
        host: '127.0.0.1',
        port: 8080,
        username: 'admin',
        password: 'supersecretpassword',
        enabled: false,
        priority: 10,
      }),
    });
    assert.equal(qbtRes.status, 201);
    const qbtClient = await qbtRes.json();
    assert.equal(qbtClient.password, '••••••••');
    assert.equal(qbtClient.hasPassword, true);

    const bhTestRes = await fetch(`${baseUrl}/api/v1/download-clients/${bhClient.id}/test`, {
      method: 'POST',
    });
    assert.equal(bhTestRes.status, 200);
    const bhTest = await bhTestRes.json();
    assert.equal(bhTest.ok, true);

    const clientsList = await (await fetch(`${baseUrl}/api/v1/download-clients`)).json();
    assert.equal(clientsList.length, 2);
    console.log('✓ Download clients CRUD, secret masking, and blackhole test');

    // 11. Indexers CRUD, test & interactive release search
    const idxRes = await fetch(`${baseUrl}/api/v1/indexers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Mock Torznab',
        protocol: 'torrent',
        implementation: 'torznab',
        baseUrl: mockTorznab.url,
        apiKey: 'mock-secret-key',
        categories: '1000,4050',
        enableSearch: true,
        enableRss: true,
        priority: 10,
        minimumSeeders: 1,
        downloadClientId: bhClient.id,
      }),
    });
    assert.equal(idxRes.status, 201);
    const indexer = await idxRes.json();
    assert.equal(indexer.apiKey, '••••••••');
    assert.equal(indexer.hasApiKey, true);

    const idxTestRes = await fetch(`${baseUrl}/api/v1/indexers/${indexer.id}/test`, { method: 'POST' });
    assert.equal(idxTestRes.status, 200);
    const idxTest = await idxTestRes.json();
    assert.equal(idxTest.ok, true);

    const relRes = await fetch(`${baseUrl}/api/v1/games/${game.id}/releases`);
    assert.equal(relRes.status, 200);
    const relData = await relRes.json();
    assert.equal(relData.releases.length, 1);
    const release = relData.releases[0];
    assert.equal(release.platform, 'win64');
    assert.equal(release.version, '1.5.78');
    assert.equal(release.seeders, 42);
    assert.ok(release.score > 0);
    console.log('✓ Indexer CRUD, test, and interactive Torznab release search');

    // 12. Grab release -> writes to blackhole dir + logs queue & history
    const grabRes = await fetch(`${baseUrl}/api/v1/releases/grab`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        gameId: game.id,
        indexerId: release.indexerId,
        downloadClientId: release.downloadClientId,
        title: release.title,
        downloadUrl: release.downloadUrl,
        protocol: release.protocol,
        platform: release.platform,
        version: release.version,
        sizeBytes: release.sizeBytes,
      }),
    });
    assert.equal(grabRes.status, 201);
    const grabData = await grabRes.json();
    assert.equal(grabData.ok, true);
    assert.equal(grabData.clientName, 'Test Blackhole');
    assert.ok(grabData.savedPath && fs.existsSync(grabData.savedPath), 'Expected magnet file in blackhole dir');

    const queueAfter = await (await fetch(`${baseUrl}/api/v1/queue`)).json();
    assert.ok(queueAfter.some((j) => j.id === grabData.jobId));
    const historyAfter = await (await fetch(`${baseUrl}/api/v1/history`)).json();
    assert.ok(historyAfter.some((e) => e.eventType === 'release_grabbed'));
    console.log('✓ POST /api/v1/releases/grab wrote magnet to blackhole and logged queue/history');

    // 13. Seerr-style Discover feed & Game Requests lifecycle
    const discoverRes = await fetch(`${baseUrl}/api/v1/discover`);
    assert.equal(discoverRes.status, 200);
    const discover = await discoverRes.json();
    assert.ok(discover.featured.length >= 1, 'Expected featured spotlight games');
    assert.ok(discover.sections.length >= 3, 'Expected discover sections');
    assert.ok(discover.totalCatalogCount >= 20, 'Expected totalCatalogCount >= 20');
    assert.ok(discover.genres.length >= 30, `Expected 30+ categories, got ${discover.genres.length}`);
    const allDiscoverItems = discover.sections.flatMap((s) => s.items);
    const hkDiscover = allDiscoverItems.find((i) => i.slug === 'hollow-knight');
    assert.ok(hkDiscover, 'Expected Hollow Knight in discover feed');
    assert.equal(hkDiscover.inLibrary, true);
    assert.equal(hkDiscover.libraryStatus, 'available');
    assert.ok(hkDiscover.coverUrl && hkDiscover.coverUrl.startsWith('https://'), 'Expected real coverUrl');

    // Request Hades -> approve -> verify game auto-added
    const reqHadesRes = await fetch(`${baseUrl}/api/v1/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        igdbId: 113112,
        slug: 'hades',
        title: 'Hades',
        platforms: ['win64', 'macos', 'switch'],
        requestedPlatforms: ['win64'],
        requestedBy: 'Alex',
        note: 'GOG edition please',
      }),
    });
    assert.equal(reqHadesRes.status, 201);
    const reqHades = await reqHadesRes.json();
    assert.equal(reqHades.status, 'pending');

    const reqList = await (await fetch(`${baseUrl}/api/v1/requests`)).json();
    assert.ok(reqList.some((r) => r.id === reqHades.id));

    const approveRes = await fetch(`${baseUrl}/api/v1/requests/${reqHades.id}/approve`, {
      method: 'POST',
    });
    assert.equal(approveRes.status, 200);
    const approved = await approveRes.json();
    assert.equal(approved.status, 'approved');
    assert.ok(approved.gameId, 'Expected approved request to link a created game');

    const hadesGame = await (await fetch(`${baseUrl}/api/v1/games/${approved.gameId}`)).json();
    assert.equal(hadesGame.title, 'Hades');

    // Request Celeste -> decline with reason
    const reqCelesteRes = await fetch(`${baseUrl}/api/v1/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        igdbId: 26226,
        slug: 'celeste',
        title: 'Celeste',
        platforms: ['win64', 'linux'],
        requestedBy: 'Sam',
      }),
    });
    assert.equal(reqCelesteRes.status, 201);
    const reqCeleste = await reqCelesteRes.json();

    const declineRes = await fetch(`${baseUrl}/api/v1/requests/${reqCeleste.id}/decline`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Already owned on console' }),
    });
    assert.equal(declineRes.status, 200);
    const declined = await declineRes.json();
    assert.equal(declined.status, 'declined');
    assert.equal(declined.declineReason, 'Already owned on console');
    console.log('✓ Discover feed, request creation, approve (auto-add game), and decline');

    // 14. Metadata details & steamAppId-only game request
    const detailsRes = await fetch(`${baseUrl}/api/v1/metadata/details?slug=hollow-knight`);
    assert.equal(detailsRes.status, 200);
    const details = await detailsRes.json();
    assert.equal(details.title, 'Hollow Knight');
    assert.equal(details.steamAppId, 367520);

    const steamReqRes = await fetch(`${baseUrl}/api/v1/requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        igdbId: null,
        steamAppId: 1091500,
        slug: 'cyberpunk-2077',
        title: 'Cyberpunk 2077',
        platforms: ['win64'],
        requestedBy: 'Alex',
      }),
    });
    assert.equal(steamReqRes.status, 201);
    const steamReq = await steamReqRes.json();
    assert.equal(steamReq.steamAppId, 1091500);
    console.log('✓ GET /api/v1/metadata/details and steamAppId-only game request');

    // 15. All-Games Catalog pagination
    const catRes = await fetch(`${baseUrl}/api/v1/catalog?page=1&pageSize=12&sort=popular`);
    assert.equal(catRes.status, 200);
    const cat = await catRes.json();
    assert.ok(cat.items.length === 12, `Expected 12 catalog items, got ${cat.items.length}`);
    assert.ok(cat.totalCount >= 20, 'Expected totalCount >= 20');
    assert.ok(Array.isArray(cat.genres) && cat.genres.length > 5, 'Expected catalog genres');
    console.log('✓ GET /api/v1/catalog pagination & genres');

    // 16. Native Prowlarr save, test, sync & search-on-add / auto-grab-on-add
    const prowSaveRes = await fetch(`${baseUrl}/api/v1/prowlarr`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: mockProwlarr.url,
        apiKey: 'prowlarr-test-key',
        categories: '1000,4050',
        enabled: true,
        searchOnAdd: true,
        autoGrabOnAdd: false,
      }),
    });
    assert.equal(prowSaveRes.status, 200);
    const prowSaved = await prowSaveRes.json();
    assert.equal(prowSaved.apiKey, '••••••••');
    assert.equal(prowSaved.enabled, true);

    const prowTestRes = await fetch(`${baseUrl}/api/v1/prowlarr/test`, { method: 'POST' });
    assert.equal(prowTestRes.status, 200);
    const prowTest = await prowTestRes.json();
    assert.equal(prowTest.ok, true);

    // Scheme-less URL should normalize to http://
    const noSchemeRes = await fetch(`${baseUrl}/api/v1/prowlarr/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: mockProwlarr.url.replace(/^http:\/\//, ''),
        apiKey: 'prowlarr-test-key',
      }),
    });
    const noScheme = await noSchemeRes.json();
    assert.equal(noScheme.ok, true, `Expected scheme-less URL to succeed, got: ${noScheme.message}`);

    // Unreachable localhost should return actionable ECONNREFUSED diagnostic (not bare "fetch failed")
    const closedPort = await getFreePort();
    const badProwRes = await fetch(`${baseUrl}/api/v1/prowlarr/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: `http://127.0.0.1:${closedPort}`,
        apiKey: 'prowlarr-test-key',
      }),
    });
    const badProw = await badProwRes.json();
    assert.equal(badProw.ok, false);
    assert.match(badProw.message, /ECONNREFUSED/i);
    assert.match(badProw.message, /localhost/i);
    console.log('✓ Fetch error diagnostics & URL normalization verified');

    const prowSyncRes = await fetch(`${baseUrl}/api/v1/prowlarr/sync`, { method: 'POST' });
    assert.equal(prowSyncRes.status, 200);
    const prowSync = await prowSyncRes.json();
    assert.equal(prowSync.synced, 1);

    // Add Factorio -> should auto-search Prowlarr and return releases
    const addFactorioRes = await fetch(`${baseUrl}/api/v1/games`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        igdbId: 14454,
        steamAppId: 427520,
        title: 'Factorio',
        platforms: ['win64', 'linux'],
        searchOnAdd: true,
      }),
    });
    assert.equal(addFactorioRes.status, 201);
    const factorio = await addFactorioRes.json();
    assert.equal(factorio.prowlarrSearch.searched, true);
    assert.ok(factorio.prowlarrSearch.releaseCount >= 1);
    assert.ok(factorio.prowlarrSearch.releases[0].title.includes('Factorio'));

    // Add RimWorld with autoGrab -> should auto-search AND grab to blackhole
    const addRimRes = await fetch(`${baseUrl}/api/v1/games`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        igdbId: 9789,
        steamAppId: 294100,
        title: 'RimWorld',
        platforms: ['win64'],
        searchOnAdd: true,
        autoGrab: true,
      }),
    });
    assert.equal(addRimRes.status, 201);
    const rimworld = await addRimRes.json();
    assert.ok(rimworld.prowlarrSearch.autoGrabbed, 'Expected autoGrabbed release');
    assert.equal(rimworld.prowlarrSearch.autoGrabbed.clientName, 'Test Blackhole');
    console.log('✓ Native Prowlarr test, sync, search-on-add, and auto-grab-on-add');

    console.log('\nAll Playarr E2E tests passed!');
  } catch (err) {
    console.error('E2E failure:', err);
    console.error('STDOUT:', stdout);
    console.error('STDERR:', stderr);
    process.exitCode = 1;
  } finally {
    mockTorznab.server.close();
    mockProwlarr.server.close();
    child.kill('SIGTERM');
    await new Promise((r) => child.once('exit', r));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main();
