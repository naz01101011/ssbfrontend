// node --test (yarn test:edge); not picked up by the app's Jest run
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, addMonths, archivePageMeta, archiveYears, dayOf, dayPathOf, groupByDay, neighbours, parseArchivePath, pathOf, rangeOf, startOfDay,
} from './archiveDates.mjs';

const NOW = new Date('2026-12-04T12:00:00Z');

test('startOfDay: midnight in Romania, winter and summer time', () => {
  assert.equal(startOfDay(2024, 1, 2).toISOString(), '2024-01-01T22:00:00.000Z');
  assert.equal(startOfDay(2024, 7, 15).toISOString(), '2024-07-14T21:00:00.000Z');
  // the days clocks change (31 March / 27 October 2024)
  assert.equal(startOfDay(2024, 3, 31).toISOString(), '2024-03-30T22:00:00.000Z');
  assert.equal(startOfDay(2024, 4, 1).toISOString(), '2024-03-31T21:00:00.000Z');
  assert.equal(startOfDay(2024, 10, 27).toISOString(), '2024-10-26T21:00:00.000Z');
  assert.equal(startOfDay(2024, 10, 28).toISOString(), '2024-10-27T22:00:00.000Z');
});

test('dayOf: the Romanian date, not the UTC one', () => {
  assert.deepEqual(dayOf('2024-01-01T22:30:00Z'), { y: 2024, m: 1, d: 2 });
  assert.deepEqual(dayOf('2024-01-01T21:59:59Z'), { y: 2024, m: 1, d: 1 });
  assert.equal(dayPathOf('2024-07-14T21:00:00Z'), '/arhiva/2024/07/15');
});

test('rangeOf: a day and a month, across a clock change', () => {
  const day = rangeOf({ kind: 'day', y: 2024, m: 3, d: 31 });
  assert.equal(day.start.toISOString(), '2024-03-30T22:00:00.000Z');
  assert.equal(day.end.toISOString(), '2024-03-31T21:00:00.000Z'); // a 23-hour day
  const month = rangeOf({ kind: 'month', y: 2024, m: 12 });
  assert.equal(month.start.toISOString(), '2024-11-30T22:00:00.000Z');
  assert.equal(month.end.toISOString(), '2024-12-31T22:00:00.000Z');
});

test('parseArchivePath: valid pages only, one URL each', () => {
  const p = (s) => parseArchivePath(s, NOW);
  assert.deepEqual(p('/arhiva'), { kind: 'index' });
  assert.deepEqual(p('/arhiva/'), { kind: 'index' });
  assert.deepEqual(p('/arhiva/2024/01'), { kind: 'month', y: 2024, m: 1 });
  assert.deepEqual(p('/arhiva/2024/01/02/'), { kind: 'day', y: 2024, m: 1, d: 2 });
  assert.deepEqual(p('/arhiva/2026/12/04'), { kind: 'day', y: 2026, m: 12, d: 4 }); // today
  assert.deepEqual(p('/arhiva/2024/02/29'), { kind: 'day', y: 2024, m: 2, d: 29 });
  for (const bad of ['/arhiva/2024', '/arhiva/2024/1', '/arhiva/2024/1/2', '/arhiva/2024/13', '/arhiva/2024/00',
    '/arhiva/2023/02/29', '/arhiva/2024/04/31', '/arhiva/2024/01/00', '/arhiva/2013/12/31', '/arhiva/2026/12/05',
    '/arhiva/2027/01', '/arhiva/x', '/arhiva/2024/01/02/x', '/arhivax']) {
    assert.equal(p(bad), null, bad);
  }
});

test('neighbours: stop at the start of the archive and at today', () => {
  const n = (page) => neighbours(page, NOW);
  assert.deepEqual(n({ kind: 'day', y: 2024, m: 3, d: 1 }), {
    prev: { kind: 'day', y: 2024, m: 2, d: 29 }, next: { kind: 'day', y: 2024, m: 3, d: 2 },
  });
  assert.equal(n({ kind: 'day', y: 2014, m: 1, d: 1 }).prev, null);
  assert.equal(n({ kind: 'day', y: 2026, m: 12, d: 4 }).next, null);
  assert.deepEqual(n({ kind: 'month', y: 2025, m: 1 }).prev, { kind: 'month', y: 2024, m: 12 });
  assert.equal(n({ kind: 'month', y: 2014, m: 1 }).prev, null);
  assert.equal(n({ kind: 'month', y: 2026, m: 12 }).next, null);
  assert.deepEqual(addDays({ y: 2024, m: 12, d: 31 }, 1), { y: 2025, m: 1, d: 1 });
  assert.deepEqual(addMonths({ y: 2024, m: 1 }, -1), { y: 2023, m: 12 });
});

test('archiveYears: newest first, up to the current month', () => {
  const years = archiveYears(NOW);
  assert.equal(years[0].y, 2026);
  assert.equal(years[0].months.length, 12);
  assert.equal(years.at(-1).y, 2014);
  assert.equal(archiveYears(new Date('2027-03-01T12:00:00Z'))[0].months.length, 3);
});

test('archivePageMeta and pathOf', () => {
  const day = { kind: 'day', y: 2024, m: 1, d: 2 };
  assert.equal(archivePageMeta(day).title, 'Știri din 2 ianuarie 2024 – Arhiva Știri de Sibiu');
  assert.equal(archivePageMeta(day).canonical, 'https://www.stiridesibiu.ro/arhiva/2024/01/02');
  assert.equal(archivePageMeta({ kind: 'month', y: 2024, m: 11 }).heading, 'Știri din noiembrie 2024');
  assert.ok(archivePageMeta({ kind: 'month', y: 2024, m: 11 }).description.startsWith('Noiembrie 2024:'));
  assert.equal(pathOf({ kind: 'index' }), '/arhiva');
  assert.equal(pathOf({ kind: 'month', y: 2024, m: 3 }), '/arhiva/2024/03');
});

test('groupByDay: Romanian days, newest first, order kept inside a day', () => {
  const g = groupByDay([
    { slug: 'c', publishedAt: '2024-01-02T10:00:00Z' },
    { slug: 'b', publishedAt: '2024-01-01T22:30:00Z' }, // 2 January in Romania
    { slug: 'a', publishedAt: '2024-01-01T08:00:00Z' },
    { slug: 'x' },
  ]);
  assert.deepEqual(g.map((x) => [x.day.d, x.articles.map((a) => a.slug)]), [[2, ['c', 'b']], [1, ['a']]]);
});
