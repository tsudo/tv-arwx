// Proves that look.js notices each fault, without the internet: this copy of the page, from its own local server, with
// stand-ins for the outside sources. Run `pnpm build` first, then:
//   node --test test/live/proof.test.js
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { preview } from 'astro';
import { launch, look } from './look.js';

const HOUR = 3600_000;
const MINUTE = 60_000;
const NWS = 'https://api.weather.gov';
const iso = (ms) => new Date(ms).toISOString();

/** A map tile of one color, as a PNG. */
function png(...rgba) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [length, sum] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(256, 0);
  head.writeUInt32BE(256, 4);
  head.set([8, 6], 8); // 8 bits, red green blue and alpha
  const row = Buffer.from([0, ...Array(256).fill(rgba).flat()]);
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(256).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}
const RAIN = png(16, 196, 22, 255);
const CLEAR = png(0, 0, 0, 0);

const periods = (count, hours) => ({ properties: { periods: Array.from({ length: count }, (_, i) => ({
  startTime: iso(Date.now() + i * hours * HOUR), endTime: iso(Date.now() + (i + 1) * hours * HOUR), isDaytime: i % 2 === 0, temperature: 50, shortForecast: 'Sunny', probabilityOfPrecipitation: { value: 0 },
})) } });

/** What a source that works says, or null for one the page has to do without. */
function answer({ hostname, pathname }) {
  if (pathname.startsWith('/styles/')) return { version: 8, sources: {}, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf', layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#0c0c0c' } }] };
  if (pathname.startsWith('/fonts/')) return Buffer.alloc(0);
  if (pathname.includes('/nexrad-n0q-900913')) return RAIN;
  if (pathname.startsWith('/data/gis/')) return { meta: { valid: iso(Date.now() - 4 * MINUTE) } };
  if (/\/(spcwatch\.py|spc_mcd\.geojson)$/.test(pathname)) return { features: [] };
  if (hostname !== 'api.weather.gov') return null;
  if (pathname.startsWith('/points/')) return { properties: { county: `${NWS}/zones/county/ARC119`, forecastZone: `${NWS}/zones/forecast/ARZ044`, forecast: `${NWS}/gridpoints/LZK/1,1/forecast`, observationStations: `${NWS}/stations`, timeZone: 'America/Chicago', relativeLocation: { properties: { city: 'Little Rock', state: 'AR' } } } };
  if (pathname === '/stations') return { features: [{ properties: { stationIdentifier: 'KLIT' } }] };
  if (pathname.startsWith('/zones/')) return { properties: { name: 'Pulaski', state: 'AR' } };
  if (pathname.startsWith('/alerts/')) return { features: [] };
  if (pathname.endsWith('/observations')) return { features: [5, 65, 125].map((m) => ({ properties: { timestamp: iso(Date.now() - m * MINUTE), temperature: { value: 10 }, textDescription: 'Clear' } })) };
  return pathname.endsWith('/hourly') ? periods(48, 1) : periods(14, 12);
}

let browser;
let server;
let url;
before(async () => {
  server = await preview({ root: fileURLToPath(new URL('../../', import.meta.url)), server: { port: 4399 }, logLevel: 'error' });
  url = `http://localhost:${server.port}/`;
  browser = await launch();
});
after(async () => {
  await browser?.close();
  await server?.stop();
});

/** Looks at the page. `change` may give another answer for an address, or 'fail'. `script` runs in the page before its own, and gets `words`. `pages` handles the site's own files. */
function lookWith({ change = () => undefined, script, words, pages, ...options } = {}) {
  return look(browser, { url, seconds: 15, ...options, prepare: async (context) => {
    if (pages) {
      await context.grantPermissions(['local-network-access']); // or Chrome itself refuses a source on this computer
      await context.route((address) => address.origin === new URL(url).origin, pages);
    }
    if (script) await context.addInitScript(script, words);
    await context.route((address) => address.protocol === 'https:', (route) => {
      const address = new URL(route.request().url());
      const reply = change(address) ?? answer(address);
      if (reply === null || reply === 'fail') return route.abort();
      const headers = { 'access-control-allow-origin': '*' };
      if (reply.status) return route.fulfill({ ...reply, headers });
      if (!Buffer.isBuffer(reply)) return route.fulfill({ json: reply, headers });
      return route.fulfill({ body: reply, headers, contentType: reply.length ? 'image/png' : 'application/x-protobuf' });
    });
  } });
}

const isTile = ({ pathname }) => pathname.includes('/nexrad-n0q-900913');
const about = (problems) => [...new Set(problems.map((p) => p.split(':')[0]))];

describe('the look at the live page', { concurrency: 1, timeout: 600_000 }, () => {
  test('finds nothing wrong when everything works, in rain and on a clear day', async () => {
    for (const tile of [RAIN, CLEAR]) {
      const { problems, warnings, seen } = await lookWith({ seconds: 90, change: (a) => (isTile(a) ? tile : undefined) });
      console.log(seen.join('\n'));
      assert.deepEqual(problems, []);
      assert.deepEqual(warnings, []);
      assert.equal(seen.some((line) => line.includes('have color on the screen')), tile === RAIN);
    }
  });

  const BROKEN = {
    'the radar address is broken': [{ cut: '/nexrad-' }, ['radar tiles', 'radar time']],
    'radar tiles answer with something that is no picture': [{ change: (a) => (isTile(a) ? { status: 200, contentType: 'text/html', body: 'busy' } : undefined) }, ['radar tiles', 'radar time']],
    'one place has no radar tile': [{ change: (a) => (isTile(a) && a.pathname.endsWith('/62/101.png') ? 'fail' : undefined) }, ['radar tiles', 'radar time']],
    'the radar is 25 minutes old': [{ change: (a) => (a.pathname.endsWith('/n0q_0.json') ? { meta: { valid: iso(Date.now() - 25 * MINUTE) } } : undefined) }, ['radar time']],
    'the watch list fails': [{ cut: '/spcwatch.py' }, ['watch list']],
    'the watch list is no list': [{ change: (a) => (a.pathname.endsWith('/spcwatch.py') ? { error: 'busy' } : undefined) }, ['watch list']],
    'the airport does not report any more': [{ change: (a) => (a.search === '?limit=8' ? 'fail' : undefined) }, ['current weather']],
    'the forecast fails': [{ cut: '/forecast' }, ['forecast']],
  };
  for (const [name, [options, expected]] of Object.entries(BROKEN)) {
    test(`notices when ${name}`, async () => {
      const { problems } = await lookWith(options);
      console.log(problems.join('\n'));
      assert.deepEqual(about(problems), expected);
    });
  }

  test('notices a fresh time over an empty map, whatever the page says about itself', async () => {
    // A map that gets its radar and does not show it.
    const hidden = await lookWith({ script: () => document.addEventListener('DOMContentLoaded', () => { document.getElementById('map').style.opacity = '0'; }) });
    console.log(hidden.problems.join('\n'));
    assert.match(hidden.problems.join('\n'), /have color on the screen/);
    assert.match(hidden.problems.join('\n'), /fresh time over an empty map/);
    // A page that has no radar and gives the time all the same, as versions before 1.8.4 did.
    const at = Date.now() - 4 * MINUTE;
    const text = `Radar ${new Date(at).toLocaleTimeString('en-US', { timeZone: 'America/Chicago', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}`;
    const lying = await lookWith({
      cut: '/nexrad-',
      change: (a) => (a.pathname.endsWith('/n0q_0.json') ? { meta: { valid: iso(at) } } : undefined),
      script: (words) => document.addEventListener('DOMContentLoaded', () => {
        const status = document.getElementById('radar-status');
        const lie = () => { if (status && status.textContent !== words) status.textContent = words; };
        if (status) new MutationObserver(lie).observe(status, { childList: true, characterData: true, subtree: true }); // at once, so the true words are never read
        lie();
      }),
      words: text,
    });
    console.log(lying.problems.join('\n'));
    assert.match(lying.problems.join('\n'), /fresh time over an empty map/);
  });

  test('a source that answers with a redirect is a warning, and a problem only when the page gets nothing', async () => {
    // A real server in place of the radar's source, because a redirect from a stand-in does not behave like one from a server.
    let sentOn; // which addresses get a redirect
    let headers;
    const source = createServer((req, res) => {
      const { pathname } = new URL(req.url, 'http://localhost');
      if (sentOn(pathname)) return res.writeHead(302, { ...headers, location: `/new${pathname}` }).end();
      const reply = answer(new URL(pathname.replace(/^\/new/, ''), 'https://iem.weather.im'));
      return res.writeHead(200, { 'access-control-allow-origin': '*', 'content-type': Buffer.isBuffer(reply) ? 'image/png' : 'application/json' }).end(Buffer.isBuffer(reply) ? reply : JSON.stringify(reply));
    });
    await new Promise((resolve) => { source.listen(0, 'localhost', resolve); });
    const there = `http://localhost:${source.address().port}`;
    const pages = async (route) => {
      const file = await route.fetch();
      const words = /html|javascript/.test(file.headers()['content-type']);
      return route.fulfill(words ? { response: file, body: (await file.text()).replaceAll('https://iem.weather.im', there) } : { response: file });
    };
    try {
      // As the radar's main address did: it does not allow other sites, so the browser does not follow.
      sentOn = (path) => path.startsWith('/cache/tile.py/');
      headers = {};
      const refused = await lookWith({ pages });
      console.log([...refused.problems, ...refused.warnings].join('\n'));
      assert.deepEqual(about(refused.problems), ['radar tiles', 'radar time']);
      assert.ok(refused.warnings.some((line) => /redirect \(302\).* for radar tiles$/.test(line)));

      sentOn = (path) => path === '/json/spcwatch.py';
      headers = { 'access-control-allow-origin': '*' };
      const followed = await lookWith({ pages, seconds: 90 });
      console.log(followed.warnings.join('\n'));
      assert.deepEqual(followed.problems, []);
      assert.ok(followed.seen.includes('the watch list loaded'));
      assert.equal(followed.warnings.length, 1);
    } finally {
      source.closeAllConnections();
      source.close();
    }
  });
});
