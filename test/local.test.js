// Checks on src/config/local.js. With empty lists there is nothing to check but the rule for the card.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { LOCAL } from '../src/config/local.js';
import { localFact } from '../src/lib/daily.js';

const file = (name) => new URL(`../public/${name}`, import.meta.url);

test('state pictures are free to use, credited, and the right size', () => {
  for (const p of LOCAL.pictures) {
    for (const key of ['title', 'text', 'credit']) assert.ok(p[key], `${p.id}: ${key} is missing`);
    assert.ok(['Public domain', 'CC0'].includes(p.license), `${p.id}: license ${p.license}`);
    assert.match(p.source, /^https:\/\//, `${p.id}: source`);
    const photo = readFileSync(file(`pictures/${p.id}.jpg`));
    assert.ok(photo.length < 450_000, `${p.id} is ${photo.length} bytes`);
  }
});

test('every history fact has a source and fits its card', () => {
  for (const f of LOCAL.history) {
    assert.ok(f.source, `${f.title}: source is missing`);
    assert.match(f.url, /^https:\/\//, `${f.title}: url`);
    assert.ok(f.title.length <= 36 && f.text.length <= 170, `${f.title}: too long to read at a glance`);
    if (f.on) assert.ok(f.on[0] >= 1 && f.on[0] <= 12 && f.on[1] >= 1 && f.on[1] <= 31, `${f.title}: on is [month, day]`);
  }
});

test('every town has a ZIP code on the list', { skip: !existsSync(file('zips')) }, () => {
  assert.ok(readdirSync(file('zips')).length);
  for (const [name, zip, county] of LOCAL.towns) {
    assert.ok(county, `${name}: county is missing`);
    assert.ok(JSON.parse(readFileSync(file(`zips/${zip.slice(0, 2)}.json`), 'utf8'))[zip], `${name}: ${zip}`);
  }
});

test('a fact comes up on its own date, in turn with the others', () => {
  const list = [{ title: 'a' }, { title: 'b', on: [6, 15] }, { title: 'c' }];
  const seen = (date) => [0, 1, 2, 3].map((turn) => localFact(list, date, turn)).map((f) => f.title + (f.today ? '!' : ''));
  assert.deepEqual(seen([2026, 6, 15]), ['b!', 'b', 'b!', 'a']);
  assert.deepEqual(seen([2026, 6, 16]), ['a', 'b', 'c', 'a']);
});
