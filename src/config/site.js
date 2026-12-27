// SETTINGS FOR THE ARKANSAS EDITION. What each one means is explained in template/src/config/site.js, which has the same names.
// Arkansas pictures, history and towns are in local.js. After a change, build it: see editions/README.md.
// This file is public. Never put a home address, exact coordinates, a password or a token in it.

export const SITE = {
  name: 'TV.arwx',
  shortName: 'TV.arwx',
  description: 'A quiet screen for a TV you leave on: Arkansas weather, headlines, history and pictures.',
  about: 'A quiet page for a TV you leave on, from ARwx.info. It is an independent, noncommercial project, not a government website, and no agency or news outlet shown here runs or endorses it.',
  searchable: false,
};

export const SERVER = false;

/* ---------- Place: each screen picks its own, so no one sees another county's warnings ---------- */

export const HOME = null;
export const HOME_ZIP = '';

/* ---------- Times ---------- */

export const TURNS = { radar: 40, map: 20, picture: 45, inARow: 2 };

// 'local' is the Arkansas pictures in slides, and Arkansas history in cards.
export const EDITIONS = [
  { from: 5, to: 10, slides: ['hours', 'week', 'path', 'local'], cards: ['local', 'word', 'month'] },
  { from: 10, to: 17, slides: ['hours', 'week', 'record', 'rain', 'local'], cards: ['local'] },
  { from: 17, to: 24, slides: ['stars', 'planets', 'coming', 'week', 'local'], cards: ['games', 'local'] },
];

export const NIGHT = { from: 22, to: 6 };

export const CITIES = [
  { name: 'Los Angeles', zone: 'America/Los_Angeles', lat: 34.05, lon: -118.24 },
  { name: 'New York', zone: 'America/New_York', lat: 40.71, lon: -74.01 },
  { name: 'London', zone: 'Europe/London', lat: 51.51, lon: -0.13 },
  { name: 'Tokyo', zone: 'Asia/Tokyo', lat: 35.68, lon: 139.69 },
  { name: 'Sydney', zone: 'Australia/Sydney', lat: -33.87, lon: 151.21 },
];

/* ---------- Radar ---------- */

/**
 * On a dry night radar shows specks: birds, insects and echoes from the ground. True leaves them out while the airport, the forecast,
 * the alert list and NOAA's cleaned radar all say it is dry. False always shows them.
 */
export const CLEAR_DRY_RADAR = true;

/* ---------- Headlines: Arkansas newsrooms ---------- */

// Left out: TV stations, for their terms and because crime leads their feeds, and Arkansas Times, whose terms bar automated access.
export const NEWS = [
  { id: 'lrpr', name: 'Little Rock Public Radio', kind: 'rss', url: 'https://www.ualrpublicradio.org/local-regional-news.rss', home: 'https://www.ualrpublicradio.org/' },
  { id: 'advocate', name: 'Arkansas Advocate', kind: 'rss', url: 'https://arkansasadvocate.com/feed/', home: 'https://arkansasadvocate.com/' },
  { id: 'kuaf', name: 'KUAF, Northwest Arkansas', kind: 'rss', url: 'https://www.kuaf.com/news.rss', home: 'https://www.kuaf.com/' },
  // The business feed, because the main one is mostly obituaries.
  { id: 'talkbusiness', name: 'Talk Business & Politics', kind: 'rss', url: 'https://talkbusiness.net/category/business/feed/', home: 'https://talkbusiness.net/' },
  { id: 'agfc', name: 'Arkansas Game and Fish', kind: 'rss', url: 'https://www.agfc.com/feed/', home: 'https://www.agfc.com/', skip: /\bmeeting\b/i },
];

/* ---------- Stocks: companies with their head office in Arkansas, and two market indexes ---------- */

export const STOCKS = [
  { proName: 'NASDAQ:WMT', title: 'Walmart' },
  { proName: 'NYSE:TSN', title: 'Tyson Foods' },
  { proName: 'NASDAQ:JBHT', title: 'J.B. Hunt' },
  { proName: 'AMEX:DDS', title: 'Dillard’s' }, // TradingView has it here, not under NYSE. Checked 2026-12-27
  { proName: 'NYSE:MUSA', title: 'Murphy USA' },
  { proName: 'NASDAQ:ARCB', title: 'ArcBest' },
  { proName: 'NASDAQ:OZK', title: 'Bank OZK' },
  { proName: 'NASDAQ:SFNC', title: 'Simmons' },
  { proName: 'NYSE:HOMB', title: 'Home BancShares' },
  { proName: 'NASDAQ:UNIT', title: 'Uniti' },
  { proName: 'NASDAQ:WEST', title: 'Westrock Coffee' },
  { proName: 'FOREXCOM:SPXUSD', title: 'S&P 500' },
  { proName: 'FOREXCOM:DJI', title: 'Dow' },
];

/* ---------- Teams ---------- */

export const TEAM = 'Razorbacks';
export const SPORTS = [
  { id: 'mbb', label: 'Men’s basketball', path: 'basketball/mens-college-basketball', team: '8' },
  { id: 'base', label: 'Baseball', path: 'baseball/college-baseball', team: '58' },
  { id: 'wbb', label: 'Women’s basketball', path: 'basketball/womens-college-basketball', team: '8' },
  { id: 'fb', label: 'Football', path: 'football/college-football', team: '8' },
];

/* ---------- Audio and video ---------- */

export const STATIONS = [
  { id: 'jazz', label: 'Jazz24', icon: 'note', url: 'https://knkx-live-a.edge.audiocdn.com/6285_128k', home: 'https://www.jazz24.org/' },
  { id: 'code', label: 'Code', icon: 'note', url: 'https://coderadio-admin-v2.freecodecamp.org/listen/coderadio/radio.mp3', home: 'https://coderadio.freecodecamp.org/' },
];

export const SCENES = [
  { id: 'jellies', label: 'Moon jellies, Monterey Bay Aquarium', video: 'zL68biE6wAs' },
  { id: 'kelp', label: 'Kelp forest, Monterey Bay Aquarium', video: 'w3LjpFhySTg' },
  { id: 'reef', label: 'Coral reef, Monterey Bay Aquarium', video: '1VBPxAkaNDU' },
  { id: 'sea', label: 'Open sea, Monterey Bay Aquarium', video: 'n_GpVsz4nHU' },
  { id: 'bay', label: 'Monterey Bay, Monterey Bay Aquarium', video: 'fVa6-zCBR7A' },
  { id: 'earth', label: 'Earth from the space station, Sen', channel: 'UCkvW_7kp9LJrztmgA4q4bJQ' },
];
