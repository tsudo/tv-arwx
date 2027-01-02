// Opens the page in a real browser, waits for it to do its job, and says what is wrong if it does not.
// It looks from outside: at the requests, at the pictures handed to the graphics card, and at the screen. What the page
// says about itself is checked against those, never believed.
import { chromium } from 'playwright-core';

const ZIP = '72201';
const SETTINGS = 's=1&frame=fixed&night=off&stocks=off'; // radar only, and no overnight clock, which stops the radar
const SCREEN = { width: 1536, height: 864 }; // the page's design size, where a radar pixel is a screen pixel
const ZOOM = 8; // of the radar tiles at the page's zoom of 7
const TILE = 256;
const RADAR_MAX_AGE_MS = 20 * 60_000;
const STRONG = 80; // how far apart the strongest and weakest of red, green and blue are in a color that counts
const DRAWN = 40; // the same on the screen, where radar is part see-through over near black
const ENOUGH = 200; // pixels of strong color, below which the screen proves nothing

const RADAR = /\/nexrad-n0q-900913(-m\d+m)?\/(\d+\/\d+\/\d+)\.png/;
const RADAR_TIME = /\/n0q_0\.json/;
const WATCHES = /\/spcwatch\.py/;
const DISCUSSIONS = /\/spc_mcd\.geojson/;
// On a dry day the page leaves radar out when NOAA's cleaned radar is empty, and then asks for no tiles. Without that
// source it always draws radar, so a broken radar cannot hide behind good weather.
const CLEANED_RADAR = /\/mrms\/lcref\.json/;

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
/** The address that the page asked for, whatever it was sent on to. */
const asked = (request) => (request.redirectedFrom() ? asked(request.redirectedFrom()) : request.url());
const RETRY_MS = 45_000; // for a place lookup that failed, which the page does not repeat by itself

export async function launch() {
  const options = { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }; // draws maps on machines with no graphics card
  try {
    return await chromium.launch({ ...options, channel: 'chrome' });
  } catch (err) {
    console.warn('no Chrome, trying Edge:', err.message.split('\n')[0]);
    return chromium.launch({ ...options, channel: 'msedge' });
  }
}

/** The tiles that fill a map of this size around this place, and where the map's top left corner is, in pixels of the whole world. */
function tilesFor({ lat, lon }, { width, height }) {
  const world = TILE * 2 ** ZOOM;
  const sin = Math.sin((lat * Math.PI) / 180);
  const left = ((lon + 180) / 360) * world - width / 2;
  const top = (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * world - height / 2;
  const names = [];
  // A tile that only touches the edge is not needed.
  for (let x = Math.floor((left + 1) / TILE); x * TILE < left + width - 1; x += 1) {
    for (let y = Math.floor((top + 1) / TILE); y * TILE < top + height - 1; y += 1) names.push(`${ZOOM}/${x}/${y}`);
  }
  return { names, left, top };
}

/** How many pixels of strong color the radar tiles have inside the map, and the share of them that has color on the screen. */
const compare = (reader, shot, tiles, { left, top }) => reader.evaluate(async ([shot, tiles, left, top, size, strong, drawn]) => {
  const read = async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const canvas = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height });
    const c = canvas.getContext('2d');
    c.drawImage(img, 0, 0);
    return c.getImageData(0, 0, img.width, img.height);
  };
  const color = (d, i) => Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
  const screen = await read(shot);
  let all = 0;
  let seen = 0;
  for (const [name, data] of tiles) {
    const [, x, y] = name.split('/').map(Number);
    const tile = await read(data);
    for (let i = 0; i < tile.data.length; i += 4) {
      if (tile.data[i + 3] < 200 || color(tile.data, i) < strong) continue;
      const sx = Math.round(x * size + ((i / 4) % size) - left);
      const sy = Math.round(y * size + Math.floor(i / 4 / size) - top);
      if (sx < 0 || sy < 0 || sx >= screen.width || sy >= screen.height) continue;
      all += 1;
      if (color(screen.data, (sy * screen.width + sx) * 4) >= drawn) seen += 1;
    }
  }
  return { all, share: all ? seen / all : 0 };
}, [shot.toString('base64'), tiles, left, top, TILE, STRONG, DRAWN]);

/** Counts the map-tile pictures that reach the graphics card. Radar is the only picture of this size on the page. */
function countPictures(size) {
  window.radarPictures = 0;
  for (const name of ['texImage2D', 'texSubImage2D']) {
    const real = WebGL2RenderingContext.prototype[name];
    WebGL2RenderingContext.prototype[name] = function upload(...args) {
      const image = args[args.length - 1];
      if ((image instanceof ImageBitmap || image instanceof HTMLImageElement) && image.width === size && image.height === size) window.radarPictures += 1;
      return real.apply(this, args);
    };
  }
}

/**
 * Looks at the page until nothing is wrong, or until the time is up.
 * @param {import('playwright-core').Browser} browser
 * @param {{ url: string, seconds?: number, cut?: string, prepare?: (context) => Promise<void> }} options `cut` is a part of
 *   the addresses that the browser may not reach. `prepare` can change what the browser gets before the page opens.
 * @returns {Promise<{ problems: string[], warnings: string[], seen: string[] }>}
 */
export async function look(browser, { url, seconds = 150, cut = '', prepare }) {
  const context = await browser.newContext({ viewport: SCREEN, serviceWorkers: 'block' }); // no offline copy, which could stand in for the site
  const reader = await browser.newPage(); // has no content policy in the way
  try {
    const site = new URL(url).origin;
    const arrived = new Map(); // the newest radar's tiles, as PNG, by 'zoom/x/y'
    const failed = new Map(); // and why the others did not arrive
    let pictures = 0; // tiles that arrived, for all the times in the radar loop
    const radarTimes = [];
    const lists = { watches: 'never asked for', discussions: 'never asked for' };
    let refused = ''; // what the page logged when it could not use the watch list
    const warnings = new Set();

    await context.addInitScript(countPictures, TILE);
    if (prepare) await prepare(context);
    await context.route(CLEANED_RADAR, (route) => route.abort());
    if (cut) await context.route((address) => address.href.includes(cut), (route) => route.abort());

    const page = await context.newPage();
    const nameOf = (address) => (WATCHES.test(address) ? 'watches' : DISCUSSIONS.test(address) ? 'discussions' : null);
    page.on('request', (request) => {
      const list = nameOf(request.url());
      if (list) lists[list] = 'no answer yet';
      if (list === 'watches') refused = '';
    });
    const kindOf = (address) => (RADAR.test(address) ? 'radar tiles' : new URL(address).pathname.replace(/\/\d+\/\d+\/\d+(\.\w+)$/, ', tiles')); // one line for a whole map
    const noteRedirect = (address, status, location) => {
      if (status < 300 || status > 399 || !location) return;
      const from = new URL(address);
      const to = new URL(location, from);
      warnings.add(`${from.host} answers with a redirect (${status}) to ${to.host === from.host ? 'another address there' : to.host}, for ${kindOf(address)}`);
    };
    /** The browser hides the answer when it refuses to follow a redirect, so a failed address is asked once more from outside the page. No answer here is no news. */
    const askAgain = async (address) => {
      const answer = await context.request.get(address, { maxRedirects: 0, timeout: 10_000 });
      noteRedirect(address, answer.status(), answer.headers().location);
    };
    const again = new Map();
    page.on('response', (response) => {
      if (!response.url().startsWith(site)) noteRedirect(response.url(), response.status(), response.headers().location);
    });
    page.on('requestfailed', (request) => {
      const why = request.failure()?.errorText ?? 'failed';
      const [, older, name] = RADAR.exec(asked(request)) ?? [];
      if (name && !older) failed.set(name, why);
      const list = nameOf(asked(request));
      if (list) lists[list] = why;
      const source = `${new URL(request.url()).host} ${kindOf(request.url())}`;
      if (why === 'csp') warnings.add(`${new URL(request.url()).host} is not on the page's list of allowed addresses, and a redirect may lead there, for ${kindOf(request.url())}`);
      else if (why !== 'net::ERR_ABORTED' && !request.url().startsWith(site) && !again.has(source)) {
        again.set(source, askAgain(request.url()).catch(() => {}));
      }
    });
    page.on('requestfinished', async (request) => {
      const address = asked(request);
      const [, older, name] = RADAR.exec(address) ?? [];
      const list = nameOf(address);
      if (!name && !list && !RADAR_TIME.test(address)) return;
      try {
        const response = await request.response();
        const status = response.status();
        if (status > 299 && status < 400) return; // the request it was sent on to counts
        if (name) {
          const good = status === 200 && /^image\//.test(response.headers()['content-type'] ?? '');
          if (good) pictures += 1;
          if (older) return;
          if (good) arrived.set(name, (await response.body()).toString('base64'));
          else failed.set(name, `HTTP ${status}, ${response.headers()['content-type'] ?? 'no type'}`);
          return;
        }
        if (status !== 200) throw new Error(`HTTP ${status}`);
        const body = await response.json();
        if (!list) radarTimes.push(Date.parse(body?.meta?.valid));
        else if (!Array.isArray(body?.features)) throw new Error('an answer without a list');
        else lists[list] = '';
      } catch (err) {
        if (list) lists[list] = err.message;
      }
    });
    page.on('console', (message) => {
      if (/^watches failed/.test(message.text())) refused = message.text();
    });

    /** Everything that is wrong at this moment. */
    async function judge() {
      const now = await page.evaluate(() => {
        const text = (id) => document.getElementById(id)?.textContent.trim() ?? '';
        const map = document.getElementById('map');
        return {
          place: JSON.parse(localStorage.getItem('place') ?? 'null'),
          map: map && { width: map.clientWidth, height: map.clientHeight },
          radar: text('radar-status'), temperature: text('temp'), pictures: window.radarPictures,
          days: [...document.querySelectorAll('#daily li')].map((li) => li.innerText.replace(/\s+/g, ' ').trim()),
        };
      });
      if (!now.place || !now.map) return { started: false, problems: ['the page did not start: it found no place for its ZIP code'], seen: [] };
      // A storm warning moves the map to the warned area. Dismissing it, as a viewer can, brings the usual view back.
      const dismiss = page.locator('#storm-dismiss');
      if (await dismiss.isVisible()) await dismiss.click();

      const problems = [];
      const seen = [];
      const needed = tilesFor(now.place, now.map);
      const missing = needed.names.filter((name) => !arrived.has(name));
      if (missing.length) {
        const why = failed.get(missing.find((name) => failed.has(name))) ?? 'no answer';
        problems.push(`radar tiles: ${missing.length} of the ${needed.names.length} that fill the map did not arrive (${why})`);
      } else if (now.pictures < pictures) {
        problems.push(`radar tiles: ${pictures} arrived, but only ${now.pictures} became pictures on the map`);
      } else {
        seen.push(`all ${needed.names.length} radar tiles that fill the map arrived, and with the earlier times in the loop ${now.pictures} became pictures`);
        const shot = await page.locator('#map').screenshot();
        const { all, share } = await compare(reader, shot, needed.names.map((name) => [name, arrived.get(name)]), needed);
        const percent = `${Math.round(share * 100)}% of the radar's ${all} strongly colored pixels`;
        if (all < ENOUGH) seen.push(`the radar has almost no strong color now (${all} pixels), so the screen itself was not compared`);
        else if (share < 0.5) problems.push(`radar tiles: only ${percent} have color on the screen`);
        else seen.push(`${percent} have color on the screen`);
      }
      const empty = problems.length > 0;

      const shown = /(\d\d:\d\d)$/.exec(now.radar)?.[1];
      const clock = new Intl.DateTimeFormat('en-US', { timeZone: now.place.zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
      const time = radarTimes.filter((at) => at && clock.format(at) === shown).pop();
      const minutes = Math.round((Date.now() - time) / 60_000);
      if (!shown) problems.push(`radar time: none is shown, the page says "${now.radar}"`);
      else if (!time) problems.push(`radar time: the page says "${now.radar}", which is not a time its source gave`);
      else if (Date.now() - time > RADAR_MAX_AGE_MS) problems.push(`radar time: "${now.radar}" is ${minutes} minutes old, over the limit of 20`);
      else if (empty) problems.push(`radar time: "${now.radar}" is a fresh time over an empty map`);
      else seen.push(`"${now.radar}", ${minutes} minutes old`);

      const late = lists.discussions === 'no answer yet' ? 'the page is still waiting for the discussions beside it' : ''; // it may use the two together
      const watches = lists.watches || refused || late;
      if (watches) problems.push(`watch list: ${watches}`);
      else seen.push('the watch list loaded');

      if (/^[-\u2212]?\d+°$/.test(now.temperature)) seen.push(`current weather: ${now.temperature}`);
      else problems.push(`current weather: no temperature is shown${now.temperature && `, the page says "${now.temperature}"`}`);

      if (now.days.length && now.days.every((day) => /\d°/.test(day))) seen.push(`forecast: ${now.days.join(', ')}`);
      else problems.push(`forecast: ${now.days.join(', ') || 'nothing is shown'}`);
      return { problems, seen };
    }

    const end = Date.now() + seconds * 1000;
    let result;
    let opened;
    const open = () => {
      opened = Date.now();
      return page.goto(new URL(`?${SETTINGS}&zip=${ZIP}`, url).href, { timeout: seconds * 1000, waitUntil: 'domcontentloaded' });
    };
    try {
      const answer = await open();
      if (!answer.ok()) return { problems: [`the page did not open: HTTP ${answer.status()}`], warnings: [], seen: [] };
    } catch (err) {
      return { problems: [`the page did not open: ${err.message.split('\n')[0]}`], warnings: [], seen: [] };
    }
    do {
      await wait(1000);
      try {
        result = await judge();
        if (result.started === false && Date.now() - opened > RETRY_MS) await open();
      } catch (err) {
        result = { problems: [`the page could not be looked at: ${err.message.split('\n')[0]}`], seen: [] }; // it goes to Settings and back at the start
      }
    } while (result.problems.length && Date.now() < end);
    await Promise.all(again.values());
    return { problems: result.problems, warnings: [...warnings], seen: result.seen };
  } finally {
    await reader.close();
    await context.close();
  }
}
