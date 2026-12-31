# Playarr

Self-hosted, Dockerized **Sonarr/Radarr-style game library manager**.

Playarr monitors your game library across PC and retro platforms, tracks base installers, patches, DLCs, and extras, verifies file integrity with SHA-256 checksums, organizes files into a canonical library tree using atomic hardlink moves, and serves a real-time dark-mode Web UI.

## Features

- **Familiar *arr workflow**: Library grid/table view, Game Detail page, Calendar (`.ics` feed), Activity Queue & History, Wanted (Missing / Updates / Unverified), and Settings.
- **Zero-config SQLite database** (`node:sqlite` in WAL mode) — no separate database container required.
- **Atomic hardlink imports**: Single `/data` mount lets Playarr move multi-GB installers and ROMs from `/data/downloads/watch` into `/data/library` instantly without copying.
- **SHA-256 integrity verification**: Streams hashes on import and supports on-demand re-verification.
- **Quality & Platform Profiles**: Prioritize platforms (`win64`, `linux`, `macos`, `ps2`, `switch`, `snes`, `ps1`, `gba`, `nds`), preferred formats (`gog`, `itch`, `chd`, `iso`, `rvz`, etc.), complete editions, and patch tracking.
- **Metadata lookup**: Works out-of-the-box with a curated catalog of popular PC & retro games, and seamlessly upgrades to live **IGDB v4** search when `IGDB_CLIENT_ID` and `IGDB_CLIENT_SECRET` are provided.
- **Real-time WebSocket updates**: Live import queue progress, scan notifications, and verification events pushed to the browser via `/ws/events`.
- **Optional API key auth**: Protect `/api/v1/*` with `X-Api-Key` or `?apikey=` from Settings.
- **LinuxServer.io-style `PUID`/`PGID` support**: Keeps host NAS permissions clean via `su-exec`.

## Quick Start (Docker Compose)

1. Copy `.env.example` to `.env` and adjust `PUID`, `PGID`, `TZ`, or optional IGDB keys:
   ```bash
   cp .env.example .env
   ```
2. Build and start Playarr:
   ```bash
   docker compose up -d --build
   ```
3. Open **http://localhost:8787**.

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
| `GET /lookup?q=...` | Search IGDB v4 or built-in catalog |
| `GET/POST /games` | List or add games |
| `GET/PUT/DELETE /games/:id` | Manage a game |
| `POST /games/:id/verify` | Re-hash all artifacts for a game |
| `POST /games/:id/scan` | Scan disk for artifacts |
| `POST/PATCH/DELETE /games/:id/addons` | Manage DLCs/expansions/extras |
| `GET/POST/PUT/DELETE /profiles` | Quality & Platform Profiles |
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
