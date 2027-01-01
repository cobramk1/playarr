# Playarr

Self-hosted, Dockerized **Sonarr/Radarr-style game library manager**.

Playarr monitors your game library across PC and retro platforms, tracks base installers, patches, DLCs, and extras, verifies file integrity with SHA-256 checksums, organizes files into a canonical library tree using atomic hardlink moves, and serves a real-time dark-mode Web UI.

## Features

- **All Games Catalog (75,000+ Games)**: Dedicated **Catalog** tab with live Steam Store pagination, sorting (*Most Popular*, *Top Rated*, *Newest*, *A–Z*), genre tags, platform filters, and one-click **Add & Search**.
- **Native Prowlarr Integration (Search on Add)**: Connect Prowlarr via Settings → Indexers (or `PROWLARR_URL` & `PROWLARR_API_KEY` env vars). Clicking **Add** on any game automatically searches Prowlarr/indexers and pops open the live releases ready to grab (or auto-grabs the best match).
- **Familiar *arr workflow**: Library grid/table view, Game Detail page with hero backdrop, Calendar (`.ics` feed), Activity Queue & History, Wanted (Missing / Updates / Unverified), Settings, and Add Game lookup modal.
- **Indexers & Download Clients**: Add Torznab (Prowlarr / Jackett), Newznab, RSS, or custom JSON API indexers, and send releases to qBittorrent, Transmission, SABnzbd, NZBGet, Aria2, or a Blackhole watch folder.
- **Interactive Release Search & Grab**: Search enabled indexers directly from any game detail page, scored against the game's Quality Profile, and grab releases in one click.
- **Zero-config SQLite database** (`node:sqlite` in WAL mode) — no separate database container required.
- **Atomic hardlink imports**: Single `/data` mount lets Playarr move multi-GB installers and ROMs from `/data/downloads/watch` into `/data/library` instantly without copying.
- **SHA-256 integrity verification**: Streams hashes on import and supports on-demand re-verification.
- **Quality & Platform Profiles**: Prioritize platforms (`win64`, `linux`, `macos`, `ps2`, `switch`, `snes`, `ps1`, `gba`, `nds`), preferred formats (`gog`, `itch`, `chd`, `iso`, `rvz`, etc.), complete editions, and patch tracking.
- **Metadata for Every Game (Zero Keys Required)**: Searches 100,000+ PC games via live **Steam Store** APIs, console/retro exclusives via **Wikipedia Video Games**, and live Steam charts (*Top Sellers*, *New & Trending*, *Coming Soon*, *Featured*) on the Discover page out of the box — and seamlessly upgrades to live **IGDB v4** when `IGDB_CLIENT_ID` and `IGDB_CLIENT_SECRET` are provided.
- **Real-time WebSocket updates**: Live import queue progress, scan notifications, and verification events pushed to the browser via `/ws/events`.
- **Optional API key auth**: Protect `/api/v1/*` with `X-Api-Key` or `?apikey=` from Settings.
- **LinuxServer.io-style `PUID`/`PGID` support**: Keeps host NAS permissions clean via `su-exec`.

## Docker Repo Install (`ghcr.io/cobramk1/playarr`)

Multi-arch images (`linux/amd64` and `linux/arm64`) are published automatically to GitHub Container Registry:

```bash
docker pull ghcr.io/cobramk1/playarr:latest
```

### Option 1: Docker CLI

```bash
docker run -d \
  --name playarr \
  --restart unless-stopped \
  -p 8787:8787 \
  -e PUID=1000 \
  -e PGID=1000 \
  -e TZ=UTC \
  -v $(pwd)/config:/config \
  -v $(pwd)/data:/data \
  ghcr.io/cobramk1/playarr:latest
```

### Option 2: Docker Compose

```bash
curl -fsSLO https://raw.githubusercontent.com/cobramk1/playarr/main/docker-compose.yml
curl -fsSLO https://raw.githubusercontent.com/cobramk1/playarr/main/.env.example
mv .env.example .env
docker compose up -d
# Open http://localhost:8787
```

To build from source instead, uncomment `# build: .` in `docker-compose.yml` and run `docker compose up -d --build`.

### Recommended Volume Layout

Playarr follows the single-volume hardlink pattern:

```text
./config/                      -> /config
  ├── playarr.db               # SQLite database (WAL mode)
  ├── dats/                    # Drop No-Intro / Redump DAT files here
  └── cache/

./data/                        -> /data
  ├── downloads/
  │   ├── watch/               # Drop installers, patches, DLCs, or ROMs here
  │   ├── incomplete/
  │   └── complete/
  └── library/                 # Canonical organized library
      └── win64/
          └── Hollow Knight (2017)/
              ├── metadata.json
              └── installer/
                  └── setup_hollow_knight_1.5.78_win64_gog.exe
```

Keeping `downloads/` and `library/` under the same host mount (`/data`) ensures imports use instant hardlinks + unlink instead of copying tens of gigabytes.

## Local Development (Without Docker)

Requires **Node.js >= 22.5** (built-in `node:sqlite`).

```bash
npm run install:all
npm run build
npm start
```

For live development in two terminals:

```bash
npm run dev:server   # API + WS on http://localhost:8787
npm run dev:web      # Vite UI on http://localhost:5173 (proxies /api & /ws)
```

## Running Tests

```bash
npm run build
npm test
```

The end-to-end suite (`server/tests/e2e.mjs`) starts the compiled production server with isolated temp directories and verifies health, SPA serving, lookup, game creation, watch-folder import + SHA-256 hashing + `metadata.json` sidecar generation, integrity verification, calendar `.ics` export, profiles, providers, wanted, queue, history, and system status.

## API Overview (`/api/v1`)

| Method & Endpoint | Description |
| --- | --- |
| `GET /health` | Liveness & DB status |
| `GET /system/status` | Counts, paths, IGDB mode, version |
| `GET /discover` | Seerr-style featured spotlight, carousels, and genres enriched with library/request status |
| `GET /catalog` | Paginated All-Games Catalog (75,000+ live games) with sort, genre, platform, and search filters |
| `GET/PUT /prowlarr`, `POST /prowlarr/test`, `POST /prowlarr/sync` | Native Prowlarr connection, test, indexer sync, and search-on-add config |
| `GET/POST /requests` | List or submit game requests (supports auto-approve) |
| `POST /requests/:id/approve` | Approve a request and add/monitor the game in Library |
| `POST /requests/:id/decline`, `DELETE /requests/:id` | Decline or remove a request |
| `GET /lookup?q=...` | Search every game (live Steam + Wikipedia console/retro, or IGDB v4 when configured) |
| `GET /metadata/details` | Hydrate full metadata (summary, developer, genres, rating, artwork) for a game |
| `GET/POST /games` | List or add games |
| `GET/PUT/DELETE /games/:id` | Manage a game |
| `POST /games/:id/verify` | Re-hash all artifacts for a game |
| `POST /games/:id/scan` | Scan disk for artifacts |
| `POST/PATCH/DELETE /games/:id/addons` | Manage DLCs/expansions/extras |
| `GET/POST/PUT/DELETE /profiles` | Quality & Platform Profiles |
| `GET/POST/PUT/DELETE /indexers` | Manage Torznab, Newznab, RSS, and JSON API indexers |
| `POST /indexers/test`, `POST /indexers/:id/test` | Test indexer connectivity |
| `GET /indexers/search?q=...` | Search enabled indexers directly |
| `GET/POST/PUT/DELETE /download-clients` | Manage qBittorrent, Transmission, SABnzbd, NZBGet, Aria2, and Blackhole clients |
| `POST /download-clients/test`, `POST /download-clients/:id/test` | Test download client connectivity |
| `GET /games/:id/releases` | Interactive release search scored by quality profile |
| `POST /releases/grab` | Send a release to the matching download client |
| `GET/PUT /providers`, `POST /providers/:id/sync` | Providers & sync trigger |
| `GET /queue`, `POST /queue/import`, `POST /queue/:id/retry`, `DELETE /queue/:id` | Activity queue & manual import |
| `GET /wanted?tab=missing\|updates\|unverified` | Wanted items |
| `GET /calendar`, `GET /calendar.ics` | Release calendar & iCal feed |
| `GET /history` | Audit event log |
| `GET/PUT /settings` | Settings (naming template, IGDB keys, auth) |
| `POST /library/scan` | Scan both watch folder and library on disk |
| `WS /ws/events` | Real-time event stream |

## IGDB Live Metadata Setup

1. Create a free Twitch Developer application at https://dev.twitch.tv/console.
2. Set `IGDB_CLIENT_ID` and `IGDB_CLIENT_SECRET` in `.env` (or inside **Settings → Metadata** in the UI).
3. Playarr automatically exchanges and caches the Twitch OAuth app access token. If unconfigured or unreachable, it falls back to the built-in catalog.

## License

MIT
