import type { AppConfig } from '../config.js';
import { getSetting, type PlayarrDB } from '../db.js';

export interface LookupGame {
  igdbId: number;
  slug: string;
  title: string;
  releaseDate: string;
  summary: string;
  developer: string;
  genres: string[];
  platforms: string[];
  coverUrl: string | null;
  heroUrl: string | null;
  rating?: number;
  steamAppId?: number;
  addons: Array<{ kind: 'dlc' | 'expansion' | 'extra'; title: string }>;
  source: 'igdb' | 'catalog';
}

export interface DiscoverItem extends LookupGame {
  inLibrary: boolean;
  gameId: number | null;
  libraryStatus: string | null;
  requestStatus: string | null;
  requestId: number | null;
}

export interface DiscoverSection {
  id: string;
  title: string;
  subtitle: string;
  items: DiscoverItem[];
}

export interface DiscoverFeed {
  mode: 'igdb' | 'catalog';
  featured: DiscoverItem[];
  sections: DiscoverSection[];
  genres: Array<{ name: string; count: number }>;
}

const steamCover = (appId: number) =>
  `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_600x900_2x.jpg`;
const steamHero = (appId: number) =>
  `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_hero.jpg`;

const BUILTIN_CATALOG: Omit<LookupGame, 'source'>[] = [
  {
    igdbId: 14593,
    slug: 'hollow-knight',
    title: 'Hollow Knight',
    releaseDate: '2017-02-24',
    summary: 'Forge your own path in Hallownest! An epic action adventure through a vast ruined kingdom of insects and heroes.',
    developer: 'Team Cherry',
    genres: ['Metroidvania', 'Platformer', 'Indie'],
    platforms: ['win64', 'linux', 'macos', 'switch'],
    steamAppId: 367520,
    rating: 96,
    coverUrl: steamCover(367520),
    heroUrl: steamHero(367520),
    addons: [
      { kind: 'dlc', title: 'Hidden Dreams' },
      { kind: 'dlc', title: 'The Grimm Troupe' },
      { kind: 'dlc', title: 'Lifeblood' },
      { kind: 'dlc', title: 'Godmaster' },
    ],
  },
  {
    igdbId: 113112,
    slug: 'hades',
    title: 'Hades',
    releaseDate: '2020-09-17',
    summary: 'Defy the god of the dead as you hack and slash out of the Underworld in this rogue-like dungeon crawler from Supergiant Games.',
    developer: 'Supergiant Games',
    genres: ['Roguelike', 'Action', 'RPG'],
    platforms: ['win64', 'macos', 'switch'],
    steamAppId: 1145360,
    rating: 95,
    coverUrl: steamCover(1145360),
    heroUrl: steamHero(1145360),
    addons: [{ kind: 'extra', title: 'Original Soundtrack' }],
  },
  {
    igdbId: 228534,
    slug: 'hades-ii',
    title: 'Hades II',
    releaseDate: '2025-09-25',
    summary: 'Battle beyond the Underworld using dark sorcery to take on the Titan of Time in the bewitching sequel to Hades.',
    developer: 'Supergiant Games',
    genres: ['Roguelike', 'Action', 'RPG'],
    platforms: ['win64', 'macos', 'switch'],
    steamAppId: 1145350,
    rating: 95,
    coverUrl: steamCover(1145350),
    heroUrl: steamHero(1145350),
    addons: [],
  },
  {
    igdbId: 17000,
    slug: 'stardew-valley',
    title: 'Stardew Valley',
    releaseDate: '2016-02-26',
    summary: 'You have inherited your grandfather’s old farm plot in Stardew Valley. Armed with hand-me-down tools, set out to begin your new life.',
    developer: 'ConcernedApe',
    genres: ['Simulation', 'RPG', 'Indie'],
    platforms: ['win64', 'linux', 'macos', 'switch'],
    steamAppId: 413150,
    rating: 98,
    coverUrl: steamCover(413150),
    heroUrl: steamHero(413150),
    addons: [{ kind: 'extra', title: 'Original Soundtrack' }],
  },
  {
    igdbId: 119171,
    slug: 'baldurs-gate-3',
    title: "Baldur's Gate 3",
    releaseDate: '2023-08-03',
    summary: 'Gather your party and return to the Forgotten Realms in a tale of fellowship and betrayal, sacrifice and survival.',
    developer: 'Larian Studios',
    genres: ['RPG', 'Strategy', 'Adventure'],
    platforms: ['win64', 'macos'],
    steamAppId: 1086940,
    rating: 96,
    coverUrl: steamCover(1086940),
    heroUrl: steamHero(1086940),
    addons: [{ kind: 'dlc', title: 'Digital Deluxe Pack' }],
  },
  {
    igdbId: 1877,
    slug: 'cyberpunk-2077',
    title: 'Cyberpunk 2077',
    releaseDate: '2020-12-10',
    summary: 'An open-world, action-adventure RPG set in the megalopolis of Night City, where you play as a cyberpunk mercenary.',
    developer: 'CD Projekt Red',
    genres: ['RPG', 'Action', 'Sci-Fi'],
    platforms: ['win64'],
    steamAppId: 1091500,
    rating: 89,
    coverUrl: steamCover(1091500),
    heroUrl: steamHero(1091500),
    addons: [{ kind: 'expansion', title: 'Phantom Liberty' }],
  },
  {
    igdbId: 26226,
    slug: 'celeste',
    title: 'Celeste',
    releaseDate: '2018-01-25',
    summary: 'Help Madeline survive her inner demons on her journey to the top of Celeste Mountain in this super-tight platformer.',
    developer: 'Maddy Makes Games',
    genres: ['Platformer', 'Indie'],
    platforms: ['win64', 'linux', 'macos', 'switch'],
    steamAppId: 504230,
    rating: 97,
    coverUrl: steamCover(504230),
    heroUrl: steamHero(504230),
    addons: [{ kind: 'dlc', title: 'Farewell (Chapter 9)' }],
  },
  {
    igdbId: 26472,
    slug: 'disco-elysium',
    title: 'Disco Elysium',
    releaseDate: '2019-10-15',
    summary: 'A groundbreaking role playing game. You are a detective with a unique skill system at your disposal and a whole city block to carve your path across.',
    developer: 'ZA/UM',
    genres: ['RPG', 'Indie', 'Narrative'],
    platforms: ['win64', 'macos', 'switch'],
    steamAppId: 632470,
    rating: 94,
    coverUrl: steamCover(632470),
    heroUrl: steamHero(632470),
    addons: [{ kind: 'extra', title: 'The Final Cut Artbook & OST' }],
  },
  {
    igdbId: 14454,
    slug: 'factorio',
    title: 'Factorio',
    releaseDate: '2020-08-14',
    summary: 'Build and maintain factories. Mine resources, research technologies, build infrastructure, automate production, and fight enemies.',
    developer: 'Wube Software',
    genres: ['Strategy', 'Simulation', 'Automation'],
    platforms: ['win64', 'linux', 'macos', 'switch'],
    steamAppId: 427520,
    rating: 97,
    coverUrl: steamCover(427520),
    heroUrl: steamHero(427520),
    addons: [{ kind: 'expansion', title: 'Space Age' }],
  },
  {
    igdbId: 119133,
    slug: 'elden-ring',
    title: 'Elden Ring',
    releaseDate: '2022-02-25',
    summary: 'Rise, Tarnished, and be guided by grace to brandish the power of the Elden Ring and become an Elden Lord in the Lands Between.',
    developer: 'FromSoftware',
    genres: ['Action', 'RPG', 'Soulslike'],
    platforms: ['win64'],
    steamAppId: 1245620,
    rating: 95,
    coverUrl: steamCover(1245620),
    heroUrl: steamHero(1245620),
    addons: [{ kind: 'expansion', title: 'Shadow of the Erdtree' }],
  },
  {
    igdbId: 1942,
    slug: 'the-witcher-3-wild-hunt',
    title: 'The Witcher 3: Wild Hunt',
    releaseDate: '2015-05-19',
    summary: 'You are Geralt of Rivia, mercenary monster slayer. Before you stands a war-torn, monster-infested continent you can explore at will.',
    developer: 'CD Projekt Red',
    genres: ['RPG', 'Action', 'Adventure'],
    platforms: ['win64', 'switch'],
    steamAppId: 292030,
    rating: 96,
    coverUrl: steamCover(292030),
    heroUrl: steamHero(292030),
    addons: [
      { kind: 'expansion', title: 'Hearts of Stone' },
      { kind: 'expansion', title: 'Blood and Wine' },
    ],
  },
  {
    igdbId: 1879,
    slug: 'terraria',
    title: 'Terraria',
    releaseDate: '2011-05-16',
    summary: 'Dig, fight, explore, build! The very world is at your fingertips as you fight for survival, fortune, and glory.',
    developer: 'Re-Logic',
    genres: ['Sandbox', 'Adventure', 'Indie'],
    platforms: ['win64', 'linux', 'macos', 'switch'],
    steamAppId: 105600,
    rating: 97,
    coverUrl: steamCover(105600),
    heroUrl: steamHero(105600),
    addons: [{ kind: 'extra', title: 'Official Soundtrack' }],
  },
  {
    igdbId: 8348,
    slug: 'subnautica',
    title: 'Subnautica',
    releaseDate: '2018-01-23',
    summary: 'Descend into the depths of an alien underwater world filled with wonder and peril.',
    developer: 'Unknown Worlds Entertainment',
    genres: ['Survival', 'Adventure', 'Sci-Fi'],
    platforms: ['win64', 'macos', 'switch'],
    steamAppId: 264710,
    rating: 96,
    coverUrl: steamCover(264710),
    heroUrl: steamHero(264710),
    addons: [],
  },
  {
    igdbId: 28540,
    slug: 'dead-cells',
    title: 'Dead Cells',
    releaseDate: '2018-08-07',
    summary: 'A rogue-lite, metroidvania inspired, action-platformer. Explore a sprawling, ever-changing castle.',
    developer: 'Motion Twin',
    genres: ['Roguelike', 'Metroidvania', 'Action'],
    platforms: ['win64', 'linux', 'macos', 'switch'],
    steamAppId: 588650,
    rating: 95,
    coverUrl: steamCover(588650),
    heroUrl: steamHero(588650),
    addons: [
      { kind: 'dlc', title: 'The Bad Seed' },
      { kind: 'dlc', title: 'Fatal Falls' },
      { kind: 'dlc', title: 'The Queen and the Sea' },
      { kind: 'dlc', title: 'Return to Castlevania' },
    ],
  },
  {
    igdbId: 76715,
    slug: 'slay-the-spire',
    title: 'Slay the Spire',
    releaseDate: '2019-01-23',
    summary: 'Craft a unique deck, encounter bizarre creatures, discover relics of immense power, and Slay the Spire.',
    developer: 'MegaCrit',
    genres: ['Deckbuilder', 'Roguelike', 'Strategy'],
    platforms: ['win64', 'linux', 'macos', 'switch'],
    steamAppId: 646570,
    rating: 97,
    coverUrl: steamCover(646570),
    heroUrl: steamHero(646570),
    addons: [],
  },
  {
    igdbId: 9789,
    slug: 'rimworld',
    title: 'RimWorld',
    releaseDate: '2018-10-17',
    summary: 'A sci-fi colony sim driven by an intelligent AI storyteller. Generates stories by simulating psychology, ecology, gunplay, and more.',
    developer: 'Ludeon Studios',
    genres: ['Simulation', 'Strategy', 'Sci-Fi'],
    platforms: ['win64', 'linux', 'macos'],
    steamAppId: 294100,
    rating: 97,
    coverUrl: steamCover(294100),
    heroUrl: steamHero(294100),
    addons: [
      { kind: 'expansion', title: 'Royalty' },
      { kind: 'expansion', title: 'Ideology' },
      { kind: 'expansion', title: 'Biotech' },
      { kind: 'expansion', title: 'Anomaly' },
    ],
  },
  {
    igdbId: 256674,
    slug: 'balatro',
    title: 'Balatro',
    releaseDate: '2024-02-20',
    summary: 'The poker roguelike. Play illegal poker hands, discover game-changing jokers, and trigger adrenaline-pumping combos.',
    developer: 'LocalThunk',
    genres: ['Roguelike', 'Deckbuilder', 'Indie'],
    platforms: ['win64', 'macos', 'switch'],
    steamAppId: 2379780,
    rating: 97,
    coverUrl: steamCover(2379780),
    heroUrl: steamHero(2379780),
    addons: [],
  },
  {
    igdbId: 11208,
    slug: 'outer-wilds',
    title: 'Outer Wilds',
    releaseDate: '2019-05-28',
    summary: 'An open world mystery about a solar system trapped in an endless time loop.',
    developer: 'Mobius Digital',
    genres: ['Adventure', 'Exploration', 'Puzzle'],
    platforms: ['win64', 'switch'],
    steamAppId: 753640,
    rating: 95,
    coverUrl: steamCover(753640),
    heroUrl: steamHero(753640),
    addons: [{ kind: 'expansion', title: 'Echoes of the Eye' }],
  },
  {
    igdbId: 72,
    slug: 'portal-2',
    title: 'Portal 2',
    releaseDate: '2011-04-18',
    summary: 'The Perpetual Testing Initiative returns in Valve’s mind-bending first-person puzzle adventure.',
    developer: 'Valve',
    genres: ['Puzzle', 'Sci-Fi', 'Action'],
    platforms: ['win64', 'linux', 'macos', 'switch'],
    steamAppId: 620,
    rating: 98,
    coverUrl: steamCover(620),
    heroUrl: steamHero(620),
    addons: [{ kind: 'dlc', title: 'Peer Review' }],
  },
  {
    igdbId: 233,
    slug: 'half-life-2',
    title: 'Half-Life 2',
    releaseDate: '2004-11-16',
    summary: 'Return as Gordon Freeman to City 17 and lead the resistance against the Combine.',
    developer: 'Valve',
    genres: ['Shooter', 'Sci-Fi', 'Action'],
    platforms: ['win64', 'linux'],
    steamAppId: 220,
    rating: 97,
    coverUrl: steamCover(220),
    heroUrl: steamHero(220),
    addons: [
      { kind: 'expansion', title: 'Episode One' },
      { kind: 'expansion', title: 'Episode Two' },
    ],
  },
  {
    igdbId: 1267,
    slug: 'chrono-trigger',
    title: 'Chrono Trigger',
    releaseDate: '1995-03-11',
    summary: 'A timeless RPG classic that sends Crono and friends across eras to save the world from Lavos.',
    developer: 'Square',
    genres: ['RPG', 'Retro', 'Adventure'],
    platforms: ['snes', 'ps1', 'nds', 'win64'],
    steamAppId: 613830,
    rating: 96,
    coverUrl: steamCover(613830),
    heroUrl: steamHero(613830),
    addons: [],
  },
  {
    igdbId: 1103,
    slug: 'super-metroid',
    title: 'Super Metroid',
    releaseDate: '1994-03-19',
    summary: 'Samus Aran returns to planet Zebes to rescue the last Metroid hatchling from the Space Pirates.',
    developer: 'Nintendo R&D1',
    genres: ['Metroidvania', 'Retro', 'Action'],
    platforms: ['snes'],
    rating: 96,
    coverUrl: null,
    heroUrl: null,
    addons: [],
  },
  {
    igdbId: 2155,
    slug: 'shadow-of-the-colossus',
    title: 'Shadow of the Colossus',
    releaseDate: '2005-10-18',
    summary: 'Scale and defeat sixteen towering colossi across a forbidden land to restore a lost soul.',
    developer: 'Team Ico',
    genres: ['Action', 'Adventure', 'Retro'],
    platforms: ['ps2'],
    rating: 93,
    coverUrl: null,
    heroUrl: null,
    addons: [],
  },
  {
    igdbId: 115289,
    slug: 'hollow-knight-silksong',
    title: 'Hollow Knight: Silksong',
    releaseDate: '2025-09-04',
    summary: 'Ascend to the peak of a vast haunted kingdom as Hornet, lethal hunter and princess-protector.',
    developer: 'Team Cherry',
    genres: ['Metroidvania', 'Platformer', 'Indie'],
    platforms: ['win64', 'linux', 'macos', 'switch'],
    steamAppId: 1030300,
    rating: 96,
    coverUrl: steamCover(1030300),
    heroUrl: steamHero(1030300),
    addons: [],
  },
  {
    igdbId: 36926,
    slug: 'deep-rock-galactic',
    title: 'Deep Rock Galactic',
    releaseDate: '2020-05-13',
    summary: 'A 1-4 player co-op FPS featuring badass space dwarves, 100% destructible environments, and endless hordes of alien monsters.',
    developer: 'Ghost Ship Games',
    genres: ['Shooter', 'Co-op', 'Sci-Fi'],
    platforms: ['win64'],
    steamAppId: 548430,
    rating: 97,
    coverUrl: steamCover(548430),
    heroUrl: steamHero(548430),
    addons: [],
  },
  {
    igdbId: 300100,
    slug: 'slay-the-spire-2',
    title: 'Slay the Spire 2',
    releaseDate: '2027-06-15',
    summary: 'The Spire awakens once more in the deckbuilding roguelike sequel featuring new characters, relics, and enemies.',
    developer: 'MegaCrit',
    genres: ['Deckbuilder', 'Roguelike', 'Strategy'],
    platforms: ['win64', 'linux', 'macos'],
    steamAppId: 2868840,
    rating: 92,
    coverUrl: steamCover(2868840),
    heroUrl: steamHero(2868840),
    addons: [],
  },
];

let cachedToken: { token: string; expiresAt: number; clientId: string } | null = null;

function mapIgdbPlatform(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('windows') || lower === 'pc') return 'win64';
  if (lower.includes('linux')) return 'linux';
  if (lower.includes('mac')) return 'macos';
  if (lower.includes('switch')) return 'switch';
  if (lower.includes('playstation 2') || lower === 'ps2') return 'ps2';
  if (lower.includes('playstation') && !lower.includes('3') && !lower.includes('4') && !lower.includes('5')) return 'ps1';
  if (lower.includes('super nintendo') || lower.includes('snes')) return 'snes';
  if (lower.includes('game boy advance') || lower === 'gba') return 'gba';
  if (lower.includes('nintendo ds') || lower === 'nds') return 'nds';
  return 'win64';
}

export function getIgdbCredentials(db: PlayarrDB, config: AppConfig): { clientId: string; clientSecret: string } {
  const clientId = (getSetting(db, 'igdb_client_id') || config.igdbClientId || '').trim();
  const clientSecret = (getSetting(db, 'igdb_client_secret') || config.igdbClientSecret || '').trim();
  return { clientId, clientSecret };
}

export function isIgdbConfigured(db: PlayarrDB, config: AppConfig): boolean {
  const { clientId, clientSecret } = getIgdbCredentials(db, config);
  return Boolean(clientId && clientSecret);
}

async function getIgdbAccessToken(clientId: string, clientSecret: string): Promise<string> {
  if (cachedToken && cachedToken.clientId === clientId && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.token;
  }

  const url = new URL('https://id.twitch.tv/oauth2/token');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('client_secret', clientSecret);
  url.searchParams.set('grant_type', 'client_credentials');

  const res = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(8000) });
  if (!res.ok) {
    throw new Error(`Twitch OAuth failed with HTTP ${res.status}`);
  }
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = {
    token: data.access_token,
    clientId,
    expiresAt: Date.now() + Math.max(60, data.expires_in) * 1000,
  };
  return cachedToken.token;
}

interface IgdbGameResponse {
  id: number;
  name: string;
  slug?: string;
  summary?: string;
  first_release_date?: number;
  total_rating?: number;
  genres?: Array<{ name: string }>;
  platforms?: Array<{ name: string }>;
  involved_companies?: Array<{ developer: boolean; company?: { name: string } }>;
  cover?: { image_id: string };
  artworks?: Array<{ image_id: string }>;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'game';
}

export async function lookupGames(
  db: PlayarrDB,
  config: AppConfig,
  query: string
): Promise<{ mode: 'igdb' | 'catalog'; results: LookupGame[]; note?: string }> {
  const trimmed = query.trim();
  const { clientId, clientSecret } = getIgdbCredentials(db, config);

  if (clientId && clientSecret && trimmed.length >= 2) {
    try {
      const token = await getIgdbAccessToken(clientId, clientSecret);
      const safeQuery = trimmed.replace(/"/g, '\\"');
      const body = `search "${safeQuery}"; fields id,name,slug,summary,first_release_date,total_rating,genres.name,platforms.name,involved_companies.developer,involved_companies.company.name,cover.image_id,artworks.image_id; limit 20;`;
      const res = await fetch('https://api.igdb.com/v4/games', {
        method: 'POST',
        headers: {
          'Client-ID': clientId,
          Authorization: `Bearer ${token}`,
          'Content-Type': 'text/plain',
        },
        body,
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) {
        throw new Error(`IGDB returned HTTP ${res.status}`);
      }

      const items = (await res.json()) as IgdbGameResponse[];
      const mapped: LookupGame[] = items.map((item) => {
        const platforms = Array.from(
          new Set((item.platforms || []).map((p) => mapIgdbPlatform(p.name)))
        );
        const dev = item.involved_companies?.find((c) => c.developer)?.company?.name || '';
        const releaseDate = item.first_release_date
          ? new Date(item.first_release_date * 1000).toISOString().slice(0, 10)
          : '';
        return {
          igdbId: item.id,
          slug: item.slug || slugify(item.name),
          title: item.name,
          releaseDate,
          summary: item.summary || '',
          developer: dev,
          genres: (item.genres || []).map((g) => g.name),
          platforms: platforms.length > 0 ? platforms : ['win64'],
          rating: item.total_rating ? Math.round(item.total_rating) : undefined,
          coverUrl: item.cover?.image_id
            ? `https://images.igdb.com/igdb/image/upload/t_cover_big/${item.cover.image_id}.jpg`
            : null,
          heroUrl: item.artworks?.[0]?.image_id
            ? `https://images.igdb.com/igdb/image/upload/t_screenshot_big/${item.artworks[0].image_id}.jpg`
            : null,
          addons: [],
          source: 'igdb',
        };
      });

      return { mode: 'igdb', results: mapped };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'IGDB lookup failed';
      return {
        mode: 'catalog',
        results: searchBuiltinCatalog(trimmed),
        note: `Fell back to built-in catalog (${message})`,
      };
    }
  }

  return {
    mode: 'catalog',
    results: searchBuiltinCatalog(trimmed),
  };
}

function searchBuiltinCatalog(query: string): LookupGame[] {
  const q = query.toLowerCase();
  const filtered = q
    ? BUILTIN_CATALOG.filter(
        (g) =>
          g.title.toLowerCase().includes(q) ||
          g.developer.toLowerCase().includes(q) ||
          g.genres.some((genre) => genre.toLowerCase().includes(q)) ||
          g.platforms.some((p) => p.toLowerCase().includes(q))
      )
    : BUILTIN_CATALOG;
  return filtered.map((g) => ({ ...g, source: 'catalog' as const }));
}

export function getDiscoverFeed(db: PlayarrDB, config: AppConfig): DiscoverFeed {
  const games = db
    .prepare('SELECT id, igdb_id, slug, status FROM games')
    .all() as Array<{ id: number; igdb_id: number | null; slug: string; status: string }>;
  const requests = db
    .prepare("SELECT id, igdb_id, slug, status, game_id FROM game_requests WHERE status IN ('pending', 'approved', 'available') ORDER BY id DESC")
    .all() as Array<{
      id: number;
      igdb_id: number | null;
      slug: string;
      status: string;
      game_id: number | null;
    }>;

  const gameByIgdb = new Map<number, { id: number; status: string }>();
  const gameBySlug = new Map<string, { id: number; status: string }>();
  for (const g of games) {
    if (g.igdb_id !== null) gameByIgdb.set(g.igdb_id, { id: g.id, status: g.status });
    gameBySlug.set(g.slug, { id: g.id, status: g.status });
  }

  const reqByIgdb = new Map<number, { id: number; status: string }>();
  const reqBySlug = new Map<string, { id: number; status: string }>();
  for (const r of requests) {
    if (r.igdb_id !== null && !reqByIgdb.has(r.igdb_id)) {
      reqByIgdb.set(r.igdb_id, { id: r.id, status: r.status });
    }
    if (!reqBySlug.has(r.slug)) {
      reqBySlug.set(r.slug, { id: r.id, status: r.status });
    }
  }

  const enriched: DiscoverItem[] = BUILTIN_CATALOG.map((g) => {
    const matchedGame = gameByIgdb.get(g.igdbId) || gameBySlug.get(g.slug) || null;
    const matchedReq = reqByIgdb.get(g.igdbId) || reqBySlug.get(g.slug) || null;
    return {
      ...g,
      source: 'catalog',
      inLibrary: Boolean(matchedGame),
      gameId: matchedGame?.id ?? null,
      libraryStatus: matchedGame?.status ?? null,
      requestStatus: matchedReq?.status ?? null,
      requestId: matchedReq?.id ?? null,
    };
  });

  const bySlug = new Map(enriched.map((i) => [i.slug, i]));
  const pick = (slugs: string[]) =>
    slugs.map((s) => bySlug.get(s)).filter((x): x is DiscoverItem => Boolean(x));

  const featured = pick(['baldurs-gate-3', 'elden-ring', 'cyberpunk-2077', 'hades-ii']);

  const sections: DiscoverSection[] = [
    {
      id: 'trending',
      title: 'Trending Now',
      subtitle: 'Most requested and highest-rated games',
      items: pick([
        'baldurs-gate-3',
        'elden-ring',
        'hades-ii',
        'balatro',
        'cyberpunk-2077',
        'hollow-knight',
        'the-witcher-3-wild-hunt',
        'deep-rock-galactic',
      ]),
    },
    {
      id: 'upcoming',
      title: 'Upcoming & Recent Releases',
      subtitle: 'Fresh releases and anticipated sequels',
      items: enriched
        .filter((i) => (i.releaseDate || '') >= '2024-01-01')
        .sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || '')),
    },
    {
      id: 'indie',
      title: 'Acclaimed Indie & Roguelikes',
      subtitle: 'Top-rated indie gems across PC and Switch',
      items: enriched.filter(
        (i) => i.genres.includes('Indie') || i.genres.includes('Roguelike')
      ),
    },
    {
      id: 'retro',
      title: 'Retro & Classics',
      subtitle: 'Timeless masterpieces preserved for posterity',
      items: enriched.filter(
        (i) =>
          i.genres.includes('Retro') ||
          i.platforms.some((p) => ['snes', 'ps1', 'ps2', 'nds', 'gba'].includes(p)) ||
          (i.releaseDate || '') < '2012-01-01'
      ),
    },
  ];

  const genreCounts = new Map<string, number>();
  for (const item of enriched) {
    for (const genre of item.genres) {
      genreCounts.set(genre, (genreCounts.get(genre) || 0) + 1);
    }
  }
  const genres = Array.from(genreCounts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return {
    mode: isIgdbConfigured(db, config) ? 'igdb' : 'catalog',
    featured,
    sections,
    genres,
  };
}
