// Opens the public page and fails when it does not do its job. It needs the internet, so `pnpm test` and `pnpm check` leave it out.
//   node --test test/live/live.test.js
// PAGE looks at another copy. CUT keeps the browser from every address with that text in it, to see the test fail:
//   CUT=/nexrad- node --test test/live/live.test.js
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launch, look } from './look.js';

const { PAGE = 'https://tv.arwx.info/', CUT = '', GITHUB_ACTIONS } = process.env;

test(`${PAGE} shows radar, watches, weather and forecast${CUT && `, without ${CUT}`}`, { timeout: 300_000 }, async () => {
  const browser = await launch();
  try {
    const { problems, warnings, seen } = await look(browser, { url: PAGE, cut: CUT });
    for (const line of seen) console.log(`ok: ${line}`);
    for (const line of warnings) console.log(GITHUB_ACTIONS ? `::warning title=Redirect::${line}` : `warning: ${line}`);
    assert.deepEqual(problems, []);
  } finally {
    await browser.close();
  }
});
