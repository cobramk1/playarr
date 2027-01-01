import type { AppConfig } from '../config.js';
import { getSetting, type PlayarrDB } from '../db.js';

export type MetadataSource = 'igdb' | 'steam' | 'wikipedia' | 'catalog';

export interface LookupGame {
  igdbId: number | null;
  steamAppId?: number | null;
  slug: string;
  title: string;
  releaseDate: string;
  summary: string;
  developer: string;
  genres: string[];
  platforms: string[];
  coverUrl: string | null;
  fallbackCoverUrl?: string | null;
  heroUrl: string | null;
  rating?: number;
  priceText?: string | null;
  addons: Array<{ kind: 'dlc' | 'expansion' | 'extra'; title: string }>;
  source: MetadataSource;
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
  browseSort?: 'popular' | 'rating' | 'newest' | 'title';
  browseGenre?: string;
  items: DiscoverItem[];
}

export interface DiscoverFeed {
  mode: 'igdb' | 'live' | 'catalog';
  totalCatalogCount: number;
  featured: DiscoverItem[];
  sections: DiscoverSection[];
  genres: Array<{ name: string; count: number }>;
}

const steamCover = (appId: number) =>
  `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_600x900_2x.jpg`;
const steamHeader = (appId: number) =>
  `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/header.jpg`;
const steamHero = (appId: number) =>
  `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${appId}/library_hero.jpg`;

function isOfflineMode(): boolean {
  return process.env.PLAYARR_OFFLINE_METADATA === 'true';
}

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
    fallbackCoverUrl: steamHeader(367520),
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
    fallbackCoverUrl: steamHeader(1145360),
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
    fallbackCoverUrl: steamHeader(1145350),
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
    fallbackCoverUrl: steamHeader(413150),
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
    fallbackCoverUrl: steamHeader(1086940),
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
    fallbackCoverUrl: steamHeader(1091500),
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
    fallbackCoverUrl: steamHeader(504230),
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
    fallbackCoverUrl: steamHeader(632470),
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
    fallbackCoverUrl: steamHeader(427520),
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
    fallbackCoverUrl: steamHeader(1245620),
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
    fallbackCoverUrl: steamHeader(292030),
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
    fallbackCoverUrl: steamHeader(105600),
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
    fallbackCoverUrl: steamHeader(264710),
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
    fallbackCoverUrl: steamHeader(588650),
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
    fallbackCoverUrl: steamHeader(646570),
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
    fallbackCoverUrl: steamHeader(294100),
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
    fallbackCoverUrl: steamHeader(2379780),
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
    fallbackCoverUrl: steamHeader(753640),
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
    fallbackCoverUrl: steamHeader(620),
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
    fallbackCoverUrl: steamHeader(220),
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
    fallbackCoverUrl: steamHeader(613830),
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
    fallbackCoverUrl: steamHeader(1030300),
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
    fallbackCoverUrl: steamHeader(548430),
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
    fallbackCoverUrl: steamHeader(2868840),
    heroUrl: steamHero(2868840),
    addons: [],
  },
];

// Simple in-memory TTL caches
const searchCache = new Map<string, { expiresAt: number; results: LookupGame[] }>();
const detailsCache = new Map<string, { expiresAt: number; data: LookupGame | null }>();
let featuredCache: { expiresAt: number; raw: SteamFeaturedResponse } | null = null;
let cachedToken: { token: string; expiresAt: number; clientId: string } | null = null;

const HARDWARE_REGEX = /\b(steam deck|steam frame|steam controller|valve index|vr headset|soundtrack|artbook)\b/i;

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

function inferPlatformsFromText(text: string): string[] {
  const out = new Set<string>();
  const lower = text.toLowerCase();
  if (lower.includes('windows') || lower.includes('microsoft') || lower.includes('pc')) out.add('win64');
  if (lower.includes('linux')) out.add('linux');
  if (lower.includes('macos') || lower.includes('mac os')) out.add('macos');
  if (lower.includes('nintendo switch') || /\bswitch\b/.test(lower)) out.add('switch');
  if (lower.includes('playstation 2') || /\bps2\b/.test(lower)) out.add('ps2');
  else if (lower.includes('playstation') && !lower.includes('playstation 3') && !lower.includes('playstation 4') && !lower.includes('playstation 5')) {
    out.add('ps1');
  }
  if (lower.includes('super nintendo') || /\bsnes\b/.test(lower)) out.add('snes');
  if (lower.includes('game boy advance') || /\bgba\b/.test(lower)) out.add('gba');
  if (lower.includes('nintendo ds')) out.add('nds');
  if (out.size === 0) out.add('win64');
  return Array.from(out);
}

function parseSteamDate(dateStr: string | undefined): string {
  if (!dateStr) return '';
  const parsed = Date.parse(dateStr);
  if (!Number.isNaN(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  const year = dateStr.match(/\b(19|20)\d{2}\b/)?.[0];
  return year ? `${year}-01-01` : '';
}

function formatCents(finalCents: number | undefined, currency: string | undefined): string | null {
  if (finalCents === undefined || finalCents === null) return null;
  if (finalCents === 0) return 'Free';
  const symbol = currency === 'EUR' ? '€' : currency === 'GBP' ? '£' : '$';
  return `${symbol}${(finalCents / 100).toFixed(2)}`;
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
  if (!res.ok) throw new Error(`Twitch OAuth failed with HTTP ${res.status}`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cachedToken = {
    token: data.access_token,
    clientId,
    expiresAt: Date.now() + Math.max(60, data.expires_in) * 1000,
  };
  return cachedToken.token;
}

export function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'game'
  );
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

interface SteamSearchResponse {
  total: number;
  items?: Array<{
    type: string;
    name: string;
    id: number;
    tiny_image?: string;
    metascore?: string;
    price?: { currency?: string; final?: number };
    platforms?: { windows?: boolean; mac?: boolean; linux?: boolean };
  }>;
}

async function searchSteamStore(query: string): Promise<LookupGame[]> {
  const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(query)}&l=english&cc=US`;
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Playarr/1.0' },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`Steam search HTTP ${res.status}`);
  const data = (await res.json()) as SteamSearchResponse;
  const items = (data.items || []).filter(
    (item) => item.type === 'app' && item.id && item.name && !HARDWARE_REGEX.test(item.name)
  );
  return items.slice(0, 15).map((item) => {
    const platforms: string[] = [];
    if (item.platforms?.windows !== false) platforms.push('win64');
    if (item.platforms?.linux) platforms.push('linux');
    if (item.platforms?.mac) platforms.push('macos');
    const score = item.metascore ? Number.parseInt(item.metascore, 10) : NaN;
    return {
      igdbId: null,
      steamAppId: item.id,
      slug: slugify(item.name),
      title: item.name,
      releaseDate: '',
      summary: '',
      developer: '',
      genres: [],
      platforms: platforms.length > 0 ? platforms : ['win64'],
      coverUrl: steamCover(item.id),
      fallbackCoverUrl: item.tiny_image ? steamHeader(item.id) : null,
      heroUrl: steamHero(item.id),
      rating: Number.isFinite(score) && score > 0 ? score : undefined,
      priceText: formatCents(item.price?.final, item.price?.currency),
      addons: [],
      source: 'steam',
    };
  });
}

interface WikiResponse {
  query?: {
    pages?: Record<
      string,
      {
        pageid: number;
        title: string;
        description?: string;
        extract?: string;
        thumbnail?: { source: string };
      }
    >;
  };
}

async function searchWikipediaGames(query: string): Promise<LookupGame[]> {
  const url =
    'https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=' +
    encodeURIComponent(`${query} video game`) +
    '&gsrlimit=8&prop=pageimages|extracts|description&exintro=1&explaintext=1&exsentences=2&pithumbsize=500&format=json&origin=*';
  const res = await fetch(url, {
    headers: { 'User-Agent': 'Playarr/1.0 (self-hosted game manager)' },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) throw new Error(`Wikipedia HTTP ${res.status}`);
  const data = (await res.json()) as WikiResponse;
  const pages = Object.values(data.query?.pages || {});

  const out: LookupGame[] = [];
  for (const page of pages) {
    if (!page.title || /^(List of |Category:|Template:)/i.test(page.title)) continue;
    const desc = (page.description || '').toLowerCase();
    const extract = (page.extract || '').trim();
    const combined = `${desc} ${extract.toLowerCase()}`;
    const looksLikeGame =
      desc.includes('video game') ||
      (extract.toLowerCase().includes('video game') && !desc.includes('series') && !desc.includes('franchise'));
    if (!looksLikeGame) continue;

    const cleanTitle = page.title.replace(/\s*\([^)]*video game[^)]*\)$/i, '').replace(/\s*\(\d{4}\)$/i, '').trim();
    const yearMatch = (page.description || extract).match(/\b(19[7-9]\d|20[0-2]\d)\b/);
    const platforms = inferPlatformsFromText(combined);

    out.push({
      igdbId: null,
      steamAppId: null,
      slug: slugify(cleanTitle),
      title: cleanTitle,
      releaseDate: yearMatch ? `${yearMatch[1]}-01-01` : '',
      summary: extract,
      developer: '',
      genres: [],
      platforms,
      coverUrl: page.thumbnail?.source || null,
      fallbackCoverUrl: null,
      heroUrl: page.thumbnail?.source || null,
      addons: [],
      source: 'wikipedia',
    });
  }
  return out.slice(0, 8);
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

export async function lookupGames(
  db: PlayarrDB,
  config: AppConfig,
  query: string
): Promise<{ mode: 'igdb' | 'live' | 'catalog'; results: LookupGame[]; note?: string }> {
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
      if (!res.ok) throw new Error(`IGDB returned HTTP ${res.status}`);
      const items = (await res.json()) as IgdbGameResponse[];
      const mapped: LookupGame[] = items.map((item) => {
        const platforms = Array.from(new Set((item.platforms || []).map((p) => mapIgdbPlatform(p.name))));
        const dev = item.involved_companies?.find((c) => c.developer)?.company?.name || '';
        const releaseDate = item.first_release_date
          ? new Date(item.first_release_date * 1000).toISOString().slice(0, 10)
          : '';
        return {
          igdbId: item.id,
          steamAppId: null,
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
      const fallback = searchBuiltinCatalog(trimmed);
      return {
        mode: 'catalog',
        results: fallback,
        note: `Fell back to catalog (${message})`,
      };
    }
  }

  if (trimmed.length < 2 || isOfflineMode()) {
    return {
      mode: 'catalog',
      results: searchBuiltinCatalog(trimmed),
    };
  }

  const cacheKey = trimmed.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { mode: 'live', results: cached.results };
  }

  const [steamRes, wikiRes] = await Promise.allSettled([
    searchSteamStore(trimmed),
    searchWikipediaGames(trimmed),
  ]);

  const builtinHits = searchBuiltinCatalog(trimmed);
  const steamHits = steamRes.status === 'fulfilled' ? steamRes.value : [];
  const wikiHits = wikiRes.status === 'fulfilled' ? wikiRes.value : [];

  const merged = new Map<string, LookupGame>();
  for (const item of [...builtinHits, ...steamHits, ...wikiHits]) {
    const key = slugify(item.title);
    if (!merged.has(key)) {
      merged.set(key, item);
    } else {
      // Backfill coverUrl/steamAppId if missing on higher-priority entry
      const existing = merged.get(key)!;
      if (!existing.steamAppId && item.steamAppId) existing.steamAppId = item.steamAppId;
      if (!existing.coverUrl && item.coverUrl) existing.coverUrl = item.coverUrl;
      if (!existing.summary && item.summary) existing.summary = item.summary;
    }
  }

  const results = Array.from(merged.values()).slice(0, 25);
  searchCache.set(cacheKey, { expiresAt: Date.now() + 5 * 60_000, results });

  return {
    mode: steamRes.status === 'fulfilled' || wikiRes.status === 'fulfilled' ? 'live' : 'catalog',
    results,
  };
}

interface SteamAppDetailsResponse {
  [id: string]: {
    success: boolean;
    data?: {
      name: string;
      steam_appid: number;
      short_description?: string;
      header_image?: string;
      developers?: string[];
      genres?: Array<{ description: string }>;
      platforms?: { windows?: boolean; mac?: boolean; linux?: boolean };
      release_date?: { date?: string };
      metacritic?: { score?: number };
      price_overview?: { final_formatted?: string };
    };
  };
}

export async function getGameMetadataDetails(
  _db: PlayarrDB,
  _config: AppConfig,
  params: { steamAppId?: number | null; igdbId?: number | null; slug?: string; title?: string }
): Promise<LookupGame | null> {
  const builtin = BUILTIN_CATALOG.find(
    (g) =>
      (params.igdbId && g.igdbId === params.igdbId) ||
      (params.steamAppId && g.steamAppId === params.steamAppId) ||
      (params.slug && g.slug === params.slug)
  );

  if (params.steamAppId && !isOfflineMode()) {
    const cacheKey = `steam:${params.steamAppId}`;
    const cached = detailsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.data;
    }
    try {
      const url = `https://store.steampowered.com/api/appdetails?appids=${params.steamAppId}&l=english&cc=US`;
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Playarr/1.0' },
        signal: AbortSignal.timeout(7000),
      });
      if (res.ok) {
        const json = (await res.json()) as SteamAppDetailsResponse;
        const entry = json[String(params.steamAppId)];
        if (entry?.success && entry.data) {
          const d = entry.data;
          const platforms: string[] = [];
          if (d.platforms?.windows !== false) platforms.push('win64');
          if (d.platforms?.linux) platforms.push('linux');
          if (d.platforms?.mac) platforms.push('macos');
          const hydrated: LookupGame = {
            igdbId: builtin?.igdbId ?? null,
            steamAppId: d.steam_appid,
            slug: builtin?.slug || slugify(d.name),
            title: d.name,
            releaseDate: parseSteamDate(d.release_date?.date) || builtin?.releaseDate || '',
            summary: (d.short_description || builtin?.summary || '').replace(/<[^>]+>/g, ''),
            developer: (d.developers || []).join(', ') || builtin?.developer || '',
            genres: (d.genres || []).map((g) => g.description).slice(0, 4),
            platforms: builtin?.platforms || (platforms.length ? platforms : ['win64']),
            rating: d.metacritic?.score ?? builtin?.rating,
            coverUrl: steamCover(d.steam_appid),
            fallbackCoverUrl: d.header_image || steamHeader(d.steam_appid),
            heroUrl: steamHero(d.steam_appid),
            priceText: d.price_overview?.final_formatted || null,
            addons: builtin?.addons || [],
            source: builtin ? 'catalog' : 'steam',
          };
          detailsCache.set(cacheKey, { expiresAt: Date.now() + 30 * 60_000, data: hydrated });
          return hydrated;
        }
      }
    } catch {
      // fall through to builtin fallback
    }
  }

  return builtin ? { ...builtin, source: 'catalog' } : null;
}

interface SteamFeaturedItem {
  id: number;
  type: number;
  name: string;
  final_price?: number;
  currency?: string;
  windows_available?: boolean;
  mac_available?: boolean;
  linux_available?: boolean;
  header_image?: string;
  large_capsule_image?: string;
}

interface SteamFeaturedResponse {
  top_sellers?: { items?: SteamFeaturedItem[] };
  new_releases?: { items?: SteamFeaturedItem[] };
  coming_soon?: { items?: SteamFeaturedItem[] };
  specials?: { items?: SteamFeaturedItem[] };
}

async function fetchSteamFeatured(): Promise<SteamFeaturedResponse | null> {
  if (isOfflineMode()) return null;
  if (featuredCache && featuredCache.expiresAt > Date.now()) {
    return featuredCache.raw;
  }
  try {
    const res = await fetch('https://store.steampowered.com/api/featuredcategories/?cc=US&l=english', {
      headers: { 'User-Agent': 'Playarr/1.0' },
      signal: AbortSignal.timeout(7000),
    });
    if (!res.ok) return null;
    const raw = (await res.json()) as SteamFeaturedResponse;
    featuredCache = { expiresAt: Date.now() + 15 * 60_000, raw };
    return raw;
  } catch {
    return null;
  }
}

function mapSteamFeaturedItems(items: SteamFeaturedItem[] | undefined): LookupGame[] {
  if (!items) return [];
  const seen = new Set<number>();
  const out: LookupGame[] = [];
  for (const item of items) {
    if (item.type !== 0 || !item.id || !item.name || seen.has(item.id)) continue;
    if (HARDWARE_REGEX.test(item.name)) continue;
    seen.add(item.id);
    const platforms: string[] = [];
    if (item.windows_available !== false) platforms.push('win64');
    if (item.linux_available) platforms.push('linux');
    if (item.mac_available) platforms.push('macos');
    out.push({
      igdbId: null,
      steamAppId: item.id,
      slug: slugify(item.name),
      title: item.name,
      releaseDate: '',
      summary: '',
      developer: '',
      genres: [],
      platforms: platforms.length ? platforms : ['win64'],
      coverUrl: steamCover(item.id),
      fallbackCoverUrl: item.header_image || item.large_capsule_image || steamHeader(item.id),
      heroUrl: steamHero(item.id),
      priceText: formatCents(item.final_price, item.currency),
      addons: [],
      source: 'steam',
    });
  }
  return out;
}

export async function getDiscoverFeed(db: PlayarrDB, config: AppConfig): Promise<DiscoverFeed> {
  const games = db
    .prepare('SELECT id, igdb_id, steam_app_id, slug, status FROM games')
    .all() as Array<{
    id: number;
    igdb_id: number | null;
    steam_app_id: number | null;
    slug: string;
    status: string;
  }>;
  const requests = db
    .prepare(
      "SELECT id, igdb_id, steam_app_id, slug, status, game_id FROM game_requests WHERE status IN ('pending', 'approved', 'available') ORDER BY id DESC"
    )
    .all() as Array<{
    id: number;
    igdb_id: number | null;
    steam_app_id: number | null;
    slug: string;
    status: string;
    game_id: number | null;
  }>;

  const gameByIgdb = new Map<number, { id: number; status: string }>();
  const gameBySteam = new Map<number, { id: number; status: string }>();
  const gameBySlug = new Map<string, { id: number; status: string }>();
  for (const g of games) {
    if (g.igdb_id !== null) gameByIgdb.set(g.igdb_id, { id: g.id, status: g.status });
    if (g.steam_app_id !== null) gameBySteam.set(g.steam_app_id, { id: g.id, status: g.status });
    gameBySlug.set(g.slug, { id: g.id, status: g.status });
  }

  const reqByIgdb = new Map<number, { id: number; status: string }>();
  const reqBySteam = new Map<number, { id: number; status: string }>();
  const reqBySlug = new Map<string, { id: number; status: string }>();
  for (const r of requests) {
    if (r.igdb_id !== null && !reqByIgdb.has(r.igdb_id)) {
      reqByIgdb.set(r.igdb_id, { id: r.id, status: r.status });
    }
    if (r.steam_app_id !== null && !reqBySteam.has(r.steam_app_id)) {
      reqBySteam.set(r.steam_app_id, { id: r.id, status: r.status });
    }
    if (!reqBySlug.has(r.slug)) {
      reqBySlug.set(r.slug, { id: r.id, status: r.status });
    }
  }

  const enrich = (item: LookupGame): DiscoverItem => {
    const matchedGame =
      (item.igdbId ? gameByIgdb.get(item.igdbId) : undefined) ||
      (item.steamAppId ? gameBySteam.get(item.steamAppId) : undefined) ||
      gameBySlug.get(item.slug) ||
      null;
    const matchedReq =
      (item.igdbId ? reqByIgdb.get(item.igdbId) : undefined) ||
      (item.steamAppId ? reqBySteam.get(item.steamAppId) : undefined) ||
      reqBySlug.get(item.slug) ||
      null;
    return {
      ...item,
      inLibrary: Boolean(matchedGame),
      gameId: matchedGame?.id ?? null,
      libraryStatus: matchedGame?.status ?? null,
      requestStatus: matchedReq?.status ?? null,
      requestId: matchedReq?.id ?? null,
    };
  };

  const builtinEnriched = BUILTIN_CATALOG.map((g) => enrich({ ...g, source: 'catalog' }));
  const bySlug = new Map(builtinEnriched.map((i) => [i.slug, i]));
  const pick = (slugs: string[]) =>
    slugs.map((s) => bySlug.get(s)).filter((x): x is DiscoverItem => Boolean(x));

  const steamFeatured = await fetchSteamFeatured();
  const sections: DiscoverSection[] = [];
  let totalCatalogCount = BUILTIN_CATALOG.length;

  const LIVE_CATEGORY_ROWS: Array<{
    id: string;
    title: string;
    subtitle: string;
    sort: 'popular' | 'rating' | 'newest' | 'title';
    genre?: string;
  }> = [
    { id: 'popular', title: 'Most Popular Games', subtitle: 'Top-played games across the entire catalog', sort: 'popular' },
    { id: 'top_rated', title: 'Highest Rated Games', subtitle: 'Critically acclaimed community favorites', sort: 'rating' },
    { id: 'open_world', title: 'Open World & Exploration', subtitle: 'Massive worlds to lose yourself in', sort: 'popular', genre: 'Open World' },
    { id: 'rpg', title: 'Top RPGs', subtitle: 'Deep progression, quests, and character builds', sort: 'popular', genre: 'RPG' },
    { id: 'fps', title: 'FPS & Action Shooters', subtitle: 'Fast-paced gunplay and tactical shooters', sort: 'popular', genre: 'FPS' },
    { id: 'coop', title: 'Co-op & Multiplayer', subtitle: 'Best games to play with friends', sort: 'popular', genre: 'Co-op' },
    { id: 'survival', title: 'Survival & Crafting', subtitle: 'Gather, build, and stay alive', sort: 'popular', genre: 'Survival' },
    { id: 'horror', title: 'Horror & Thriller', subtitle: 'Atmospheric scares and survival horror', sort: 'popular', genre: 'Horror' },
    { id: 'strategy', title: 'Strategy & Simulation', subtitle: 'Command empires, factories, and colonies', sort: 'popular', genre: 'Strategy' },
    { id: 'story_rich', title: 'Story-Rich Masterpieces', subtitle: 'Unforgettable narratives and choices', sort: 'rating', genre: 'Story Rich' },
    { id: 'racing', title: 'Racing & Driving', subtitle: 'Arcade racers and realistic sims', sort: 'popular', genre: 'Racing' },
  ];

  const liveRowsById = new Map<string, CatalogResponse>();
  if (!isOfflineMode()) {
    // Batch into two parallel waves to be gentle on Steam Store rate limits
    const firstWave = LIVE_CATEGORY_ROWS.slice(0, 6);
    const secondWave = LIVE_CATEGORY_ROWS.slice(6);
    for (const wave of [firstWave, secondWave]) {
      const settled = await Promise.allSettled(
        wave.map(async (row) => {
          const data = await browseCatalog(db, config, {
            page: 1,
            pageSize: 16,
            sort: row.sort,
            genre: row.genre,
          });
          return { id: row.id, data };
        })
      );
      for (const r of settled) {
        if (r.status === 'fulfilled' && r.value.data.items.length > 0) {
          liveRowsById.set(r.value.id, r.value.data);
          if (r.value.id === 'popular' && r.value.data.totalCount > 0) {
            totalCatalogCount = r.value.data.totalCount;
          }
        }
      }
    }
  }

  const pushLiveRow = (id: string) => {
    const def = LIVE_CATEGORY_ROWS.find((r) => r.id === id);
    const cat = liveRowsById.get(id);
    if (!def || !cat || cat.items.length === 0) return;
    sections.push({
      id: def.id,
      title: def.title,
      subtitle: def.subtitle,
      browseSort: def.sort,
      browseGenre: def.genre,
      items: cat.items,
    });
  };

  if (steamFeatured || liveRowsById.size > 0) {
    pushLiveRow('popular');

    if (steamFeatured) {
      const topSellers = mapSteamFeaturedItems(steamFeatured.top_sellers?.items).map(enrich);
      const newReleases = mapSteamFeaturedItems(steamFeatured.new_releases?.items).slice(0, 18).map(enrich);
      const comingSoon = mapSteamFeaturedItems(steamFeatured.coming_soon?.items).slice(0, 18).map(enrich);

      if (topSellers.length > 0) {
        sections.push({
          id: 'top_sellers',
          title: 'Top Sellers on Steam',
          subtitle: 'Live store chart updated continuously',
          browseSort: 'popular',
          items: topSellers,
        });
      }
      if (newReleases.length > 0) {
        sections.push({
          id: 'new_releases',
          title: 'New & Trending Releases',
          subtitle: 'Just launched across PC',
          browseSort: 'newest',
          items: newReleases,
        });
      }
      pushLiveRow('top_rated');
      pushLiveRow('open_world');
      pushLiveRow('rpg');
      pushLiveRow('fps');
      pushLiveRow('coop');
      pushLiveRow('survival');
      pushLiveRow('horror');
      pushLiveRow('strategy');
      pushLiveRow('story_rich');
      pushLiveRow('racing');
      if (comingSoon.length > 0) {
        sections.push({
          id: 'coming_soon',
          title: 'Coming Soon',
          subtitle: 'Upcoming releases you can request ahead of launch',
          browseSort: 'newest',
          items: comingSoon,
        });
      }
    } else {
      for (const row of LIVE_CATEGORY_ROWS.slice(1)) {
        pushLiveRow(row.id);
      }
    }
  } else {
    sections.push({
      id: 'trending',
      title: 'Trending Now',
      subtitle: 'Most requested and highest-rated games',
      browseSort: 'popular',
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
    });
    sections.push({
      id: 'upcoming',
      title: 'Upcoming & Recent Releases',
      subtitle: 'Fresh releases and anticipated sequels',
      browseSort: 'newest',
      items: builtinEnriched
        .filter((i) => (i.releaseDate || '') >= '2024-01-01')
        .sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || '')),
    });
  }

  sections.push({
    id: 'indie',
    title: 'Acclaimed Indie & Roguelikes',
    subtitle: 'Top-rated indie gems across PC and Switch',
    browseGenre: 'Roguelike',
    items: builtinEnriched.filter(
      (i) => i.genres.includes('Indie') || i.genres.includes('Roguelike')
    ),
  });
  sections.push({
    id: 'retro',
    title: 'Retro & Console Classics',
    subtitle: 'Timeless masterpieces preserved for posterity',
    browseGenre: 'Retro',
    items: builtinEnriched.filter(
      (i) =>
        i.genres.includes('Retro') ||
        i.platforms.some((p) => ['snes', 'ps1', 'ps2', 'nds', 'gba'].includes(p)) ||
        (i.releaseDate || '') < '2012-01-01'
    ),
  });

  const featured = pick(['baldurs-gate-3', 'elden-ring', 'cyberpunk-2077', 'hades-ii']);

  const curatedGenreCounts = new Map<string, number>();
  for (const item of builtinEnriched) {
    for (const genre of item.genres) {
      curatedGenreCounts.set(genre, (curatedGenreCounts.get(genre) || 0) + 1);
    }
  }
  const genres = CATALOG_GENRES.map((g) => ({
    name: g.name,
    count: curatedGenreCounts.get(g.name) || 0,
  }));

  return {
    mode: isIgdbConfigured(db, config) ? 'igdb' : steamFeatured || liveRowsById.size > 0 ? 'live' : 'catalog',
    totalCatalogCount,
    featured,
    sections,
    genres,
  };
}

export const CATALOG_GENRES: Array<{ name: string; tagId: number }> = [
  { name: 'Action', tagId: 19 },
  { name: 'Adventure', tagId: 21 },
  { name: 'RPG', tagId: 122 },
  { name: 'Action RPG', tagId: 4231 },
  { name: 'JRPG', tagId: 4434 },
  { name: 'Strategy', tagId: 9 },
  { name: 'Turn-Based Strategy', tagId: 1741 },
  { name: 'RTS', tagId: 1676 },
  { name: 'Indie', tagId: 492 },
  { name: 'Simulation', tagId: 599 },
  { name: 'City Builder', tagId: 4328 },
  { name: 'Base Building', tagId: 7332 },
  { name: 'Roguelike', tagId: 1716 },
  { name: 'Deckbuilder', tagId: 1091588 },
  { name: 'Metroidvania', tagId: 1628 },
  { name: 'Soulslike', tagId: 29482 },
  { name: 'Platformer', tagId: 1625 },
  { name: 'FPS', tagId: 1663 },
  { name: 'Shooter', tagId: 1774 },
  { name: 'Open World', tagId: 1695 },
  { name: 'Survival', tagId: 1662 },
  { name: 'Horror', tagId: 1667 },
  { name: 'Sci-Fi', tagId: 3942 },
  { name: 'Cyberpunk', tagId: 4115 },
  { name: 'Fantasy', tagId: 1684 },
  { name: 'Co-op', tagId: 1685 },
  { name: 'Multiplayer', tagId: 3859 },
  { name: 'Story Rich', tagId: 1742 },
  { name: 'Puzzle', tagId: 1664 },
  { name: 'Stealth', tagId: 1687 },
  { name: 'Fighting', tagId: 1743 },
  { name: 'Racing', tagId: 699 },
  { name: 'Sports', tagId: 701 },
  { name: 'Sandbox', tagId: 3810 },
  { name: 'VR', tagId: 21978 },
  { name: 'Retro', tagId: 4004 },
];

export interface CatalogOptions {
  page?: number;
  pageSize?: number;
  sort?: 'popular' | 'rating' | 'newest' | 'title';
  genre?: string;
  platform?: string;
  q?: string;
}

export interface CatalogResponse {
  mode: 'live' | 'catalog';
  page: number;
  pageSize: number;
  totalCount: number;
  hasMore: boolean;
  items: DiscoverItem[];
  genres: string[];
}

const catalogCache = new Map<string, { expiresAt: number; totalCount: number; items: LookupGame[] }>();

function decodeHtml(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .trim();
}

function parseSteamCatalogHtml(html: string): LookupGame[] {
  const blocks = html.split('<a href="https://store.steampowered.com/app/');
  const out: LookupGame[] = [];
  const seen = new Set<number>();

  for (let i = 1; i < blocks.length; i++) {
    const row = blocks[i].split('</a>')[0] || '';
    const appIdMatch = row.match(/data-ds-appid="(\d+)"/);
    const titleMatch = row.match(/<span class="title">([^<]+)<\/span>/);
    if (!appIdMatch || !titleMatch) continue;

    const appId = Number.parseInt(appIdMatch[1], 10);
    const title = decodeHtml(titleMatch[1]);
    if (!appId || !title || seen.has(appId) || HARDWARE_REGEX.test(title)) continue;
    seen.add(appId);

    const platforms: string[] = [];
    if (row.includes('platform_img win')) platforms.push('win64');
    if (row.includes('platform_img linux')) platforms.push('linux');
    if (row.includes('platform_img mac')) platforms.push('macos');
    if (platforms.length === 0) platforms.push('win64');

    const releaseMatch = row.match(/class="search_released[^"]*">([\s\S]*?)<\/div>/);
    const releaseDate = releaseMatch ? parseSteamDate(decodeHtml(releaseMatch[1])) : '';

    const reviewMatch = row.match(/data-tooltip-html="[^"]*?(\d{1,3})%\s+of\s+the/i);
    const rating = reviewMatch ? Number.parseInt(reviewMatch[1], 10) : undefined;

    out.push({
      igdbId: null,
      steamAppId: appId,
      slug: slugify(title),
      title,
      releaseDate,
      summary: '',
      developer: '',
      genres: [],
      platforms,
      coverUrl: steamCover(appId),
      fallbackCoverUrl: steamHeader(appId),
      heroUrl: steamHero(appId),
      rating: rating && Number.isFinite(rating) ? rating : undefined,
      addons: [],
      source: 'steam',
    });
  }

  return out;
}

export async function browseCatalog(
  db: PlayarrDB,
  _config: AppConfig,
  opts: CatalogOptions = {}
): Promise<CatalogResponse> {
  const page = Math.max(1, Math.floor(opts.page || 1));
  const pageSize = Math.min(50, Math.max(12, Math.floor(opts.pageSize || 24)));
  const sort = opts.sort || 'popular';
  const genre = (opts.genre || '').trim();
  const platform = (opts.platform || '').trim();
  const q = (opts.q || '').trim();
  const start = (page - 1) * pageSize;

  // Build enrichment maps from DB
  const games = db
    .prepare('SELECT id, igdb_id, steam_app_id, slug, status FROM games')
    .all() as Array<{
    id: number;
    igdb_id: number | null;
    steam_app_id: number | null;
    slug: string;
    status: string;
  }>;
  const requests = db
    .prepare(
      "SELECT id, igdb_id, steam_app_id, slug, status FROM game_requests WHERE status IN ('pending', 'approved', 'available') ORDER BY id DESC"
    )
    .all() as Array<{
    id: number;
    igdb_id: number | null;
    steam_app_id: number | null;
    slug: string;
    status: string;
  }>;

  const gameByIgdb = new Map<number, { id: number; status: string }>();
  const gameBySteam = new Map<number, { id: number; status: string }>();
  const gameBySlug = new Map<string, { id: number; status: string }>();
  for (const g of games) {
    if (g.igdb_id !== null) gameByIgdb.set(g.igdb_id, { id: g.id, status: g.status });
    if (g.steam_app_id !== null) gameBySteam.set(g.steam_app_id, { id: g.id, status: g.status });
    gameBySlug.set(g.slug, { id: g.id, status: g.status });
  }

  const reqByIgdb = new Map<number, { id: number; status: string }>();
  const reqBySteam = new Map<number, { id: number; status: string }>();
  const reqBySlug = new Map<string, { id: number; status: string }>();
  for (const r of requests) {
    if (r.igdb_id !== null && !reqByIgdb.has(r.igdb_id)) reqByIgdb.set(r.igdb_id, { id: r.id, status: r.status });
    if (r.steam_app_id !== null && !reqBySteam.has(r.steam_app_id)) reqBySteam.set(r.steam_app_id, { id: r.id, status: r.status });
    if (!reqBySlug.has(r.slug)) reqBySlug.set(r.slug, { id: r.id, status: r.status });
  }

  const enrich = (item: LookupGame): DiscoverItem => {
    const matchedGame =
      (item.igdbId ? gameByIgdb.get(item.igdbId) : undefined) ||
      (item.steamAppId ? gameBySteam.get(item.steamAppId) : undefined) ||
      gameBySlug.get(item.slug) ||
      null;
    const matchedReq =
      (item.igdbId ? reqByIgdb.get(item.igdbId) : undefined) ||
      (item.steamAppId ? reqBySteam.get(item.steamAppId) : undefined) ||
      reqBySlug.get(item.slug) ||
      null;
    return {
      ...item,
      inLibrary: Boolean(matchedGame),
      gameId: matchedGame?.id ?? null,
      libraryStatus: matchedGame?.status ?? null,
      requestStatus: matchedReq?.status ?? null,
      requestId: matchedReq?.id ?? null,
    };
  };

  if (!isOfflineMode()) {
    const sortMap: Record<string, string> = {
      popular: '_ASC',
      rating: 'Reviews_DESC',
      newest: 'Released_DESC',
      title: 'Name_ASC',
    };
    const url = new URL('https://store.steampowered.com/search/results/');
    url.searchParams.set('query', '');
    if (q) url.searchParams.set('term', q);
    url.searchParams.set('start', String(start));
    url.searchParams.set('count', String(pageSize));
    url.searchParams.set('category1', '998'); // Games only
    url.searchParams.set('sort_by', sortMap[sort] || '_ASC');
    url.searchParams.set('infinite', '1');
    url.searchParams.set('cc', 'US');
    url.searchParams.set('l', 'english');
    const genreEntry = CATALOG_GENRES.find((g) => g.name.toLowerCase() === genre.toLowerCase());
    if (genreEntry) {
      url.searchParams.set('tags', String(genreEntry.tagId));
    }
    if (platform === 'linux') url.searchParams.set('os', 'linux');
    else if (platform === 'macos') url.searchParams.set('os', 'mac');
    else if (platform === 'win64') url.searchParams.set('os', 'win');

    const cacheKey = url.toString();
    const cached = catalogCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        mode: 'live',
        page,
        pageSize,
        totalCount: cached.totalCount,
        hasMore: start + cached.items.length < cached.totalCount,
        items: cached.items.map(enrich),
        genres: CATALOG_GENRES.map((g) => g.name),
      };
    }

    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'Playarr/1.0' },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const data = (await res.json()) as { total_count?: number; results_html?: string };
        const totalCount = Number(data.total_count || 0);
        const parsed = parseSteamCatalogHtml(data.results_html || '');
        if (parsed.length > 0 || q) {
          catalogCache.set(cacheKey, { expiresAt: Date.now() + 10 * 60_000, totalCount, items: parsed });
          return {
            mode: 'live',
            page,
            pageSize,
            totalCount,
            hasMore: start + parsed.length < totalCount,
            items: parsed.map(enrich),
            genres: CATALOG_GENRES.map((g) => g.name),
          };
        }
      }
    } catch {
      // fall back to built-in catalog
    }
  }

  // Fallback / offline curated catalog
  let list = BUILTIN_CATALOG.map((g) => ({ ...g, source: 'catalog' as const }));
  if (q) {
    const ql = q.toLowerCase();
    list = list.filter((g) => g.title.toLowerCase().includes(ql) || g.developer.toLowerCase().includes(ql));
  }
  if (genre) {
    list = list.filter((g) => g.genres.some((gn) => gn.toLowerCase() === genre.toLowerCase()));
  }
  if (platform && platform !== 'all') {
    list = list.filter((g) => g.platforms.includes(platform));
  }
  if (sort === 'rating') list.sort((a, b) => (b.rating || 0) - (a.rating || 0));
  else if (sort === 'newest') list.sort((a, b) => (b.releaseDate || '').localeCompare(a.releaseDate || ''));
  else if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title));

  const slice = list.slice(start, start + pageSize);
  return {
    mode: 'catalog',
    page,
    pageSize,
    totalCount: list.length,
    hasMore: start + slice.length < list.length,
    items: slice.map(enrich),
    genres: CATALOG_GENRES.map((g) => g.name),
  };
}
