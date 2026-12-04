// node --test (yarn test:edge)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import handler, { config } from '../sitemap.mjs';
import {
  NEWS_MAX, newsSitemap, pagesEntries, routeSitemap, sitemapIndex, urlset, yearEntries, yearRange,
} from './sitemap.mjs';

const NOW = new Date('2026-12-04T12:00:00Z');
console.log = () => {};
console.error = () => {};

const withFetch = async (impl, fn) => {
  const orig = globalThis.fetch;
  globalThis.fetch = impl;
  try { await fn(); } finally { globalThis.fetch = orig; }
};
// answers every Sanity query with `result`; records the queries
const sanity = (result, seen = []) => async (url) => {
  seen.push(new URL(String(url)));
  return result === 'fail' ? new Response('', { status: 500 }) : new Response(JSON.stringify({ result }));
};
const req = (path) => new Request('https://www.stiridesibiu.ro' + path);

test('config: the index and the files under /sitemaps/', () => {
  assert.deepEqual(config.path, ['/sitemap.xml', '/sitemaps/*']);
});

test('routeSitemap: known files only, years from 2014 to this year', () => {
  const r = (p) => routeSitemap(p, NOW);
  assert.deepEqual(r('/sitemap.xml'), { kind: 'index' });
  assert.deepEqual(r('/sitemaps/pages.xml'), { kind: 'pages' });
  assert.deepEqual(r('/sitemaps/news.xml'), { kind: 'news' });
  assert.deepEqual(r('/sitemaps/articles-2014.xml'), { kind: 'year', year: 2014 });
  assert.deepEqual(r('/sitemaps/articles-2026.xml'), { kind: 'year', year: 2026 });
  for (const bad of ['/sitemaps/articles-2013.xml', '/sitemaps/articles-2027.xml', '/sitemaps/articles-24.xml', '/sitemaps/x.xml', '/sitemaps/']) {
    assert.equal(r(bad), null, bad);
  }
});

test('yearRange: the year in Romania', () => {
  const { start, end } = yearRange(2024);
  assert.equal(start.toISOString(), '2023-12-31T22:00:00.000Z');
  assert.equal(end.toISOString(), '2024-12-31T22:00:00.000Z');
});

test('sitemapIndex: pages, news and every year, newest first', () => {
  const xml = sitemapIndex(NOW);
  const locs = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
  assert.equal(locs[0], 'https://www.stiridesibiu.ro/sitemaps/pages.xml');
  assert.equal(locs[1], 'https://www.stiridesibiu.ro/sitemaps/news.xml');
  assert.equal(locs[2], 'https://www.stiridesibiu.ro/sitemaps/articles-2026.xml');
  assert.equal(locs.at(-1), 'https://www.stiridesibiu.ro/sitemaps/articles-2014.xml');
  assert.equal(locs.length, 2 + 13);
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'));
});

test('urlset: escaped, lastmod only when known, valid when empty', () => {
  const xml = urlset([{ loc: 'https://x.ro/a?b=1&c=2' }, { loc: 'https://x.ro/d', lastmod: '2024-01-02T10:00:00Z' }]);
  assert.ok(xml.includes('<url><loc>https://x.ro/a?b=1&amp;c=2</loc></url>'));
  assert.ok(xml.includes('<url><loc>https://x.ro/d</loc><lastmod>2024-01-02T10:00:00Z</lastmod></url>'));
  assert.equal(urlset([]), '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n</urlset>\n');
});

test('pagesEntries: fixed pages, archive, every month, undated posts', () => {
  const e = pagesEntries([{ slug: 'despre', updatedAt: '2024-05-01T00:00:00Z' }, { slug: null }], NOW);
  const locs = e.map((x) => x.loc.replace('https://www.stiridesibiu.ro', ''));
  assert.deepEqual(locs.slice(0, 6), ['/', '/stiri', '/contact', '/cookies', '/confidentialitate', '/arhiva']);
  assert.ok(locs.includes('/arhiva/2014/01') && locs.includes('/arhiva/2026/12') && !locs.includes('/arhiva/2027/01'));
  assert.equal(locs.filter((l) => l.startsWith('/arhiva/')).length, 13 * 12);
  assert.deepEqual(e.at(-1), { loc: 'https://www.stiridesibiu.ro/stiri/despre', lastmod: '2024-05-01T00:00:00Z' });
});

test('yearEntries: Sanity wins on _id or slug, each slug once, slugs encoded', () => {
  const e = yearEntries(
    [{ _id: 'a', slug: 'a', updatedAt: '2024-02-01T00:00:00Z' }, { _id: 'b', slug: 'știre nouă' }],
    [
      { _id: 'a', slug: 'a-renamed', updatedAt: '2020-01-01T00:00:00Z' }, // same article
      { _id: 'z', slug: 'a', updatedAt: '2020-01-01T00:00:00Z' }, // same slug
      { _id: 'c', slug: 'c', updatedAt: '2024-03-01T00:00:00Z' },
      { _id: 'd', slug: '' },
    ]
  );
  assert.deepEqual(e, [
    { loc: 'https://www.stiridesibiu.ro/stiri/a', lastmod: '2024-02-01T00:00:00Z' },
    { loc: 'https://www.stiridesibiu.ro/stiri/%C8%99tire%20nou%C4%83', lastmod: undefined },
    { loc: 'https://www.stiridesibiu.ro/stiri/c', lastmod: '2024-03-01T00:00:00Z' },
  ]);
});

test('newsSitemap: Google News format, escaped, incomplete posts dropped, at most 1000', () => {
  const xml = newsSitemap([
    { slug: 'a', title: ' Primăria & "CJ" <Sibiu> ', publishedAt: '2026-12-04T10:00:00Z' },
    { slug: 'b', title: '', publishedAt: '2026-12-04T09:00:00Z' },
  ]);
  assert.ok(xml.includes('xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"'));
  assert.ok(xml.includes(
    '<url><loc>https://www.stiridesibiu.ro/stiri/a</loc><news:news><news:publication><news:name>Știri de Sibiu</news:name>' +
      '<news:language>ro</news:language></news:publication><news:publication_date>2026-12-04T10:00:00Z</news:publication_date>' +
      '<news:title>Primăria &amp; &quot;CJ&quot; &lt;Sibiu&gt;</news:title></news:news></url>'
  ));
  assert.equal((xml.match(/<url>/g) || []).length, 1);
  const many = Array.from({ length: NEWS_MAX + 5 }, (_, i) => ({ slug: 's' + i, title: 'T', publishedAt: '2026-12-04T10:00:00Z' }));
  assert.equal((newsSitemap(many).match(/<url>/g) || []).length, NEWS_MAX);
});

test('handler: index without any query, cached an hour', async () => {
  const seen = [];
  await withFetch(sanity([], seen), async () => {
    const res = await handler(req('/sitemap.xml'));
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('content-type'), 'application/xml; charset=utf-8');
    assert.match(res.headers.get('netlify-cdn-cache-control'), /s-maxage=3600,/);
    assert.ok((await res.text()).includes('<sitemapindex'));
    assert.equal(seen.length, 0);
  });
});

test('handler: a past year asks Sanity for that Romanian year, cached a day', async () => {
  const seen = [];
  await withFetch(sanity([{ _id: 'a', slug: 'a', updatedAt: '2024-02-01T00:00:00Z' }], seen), async () => {
    const res = await handler(req('/sitemaps/articles-2024.xml'));
    assert.equal(res.status, 200);
    assert.ok((await res.text()).includes('<loc>https://www.stiridesibiu.ro/stiri/a</loc>'));
    assert.equal(seen[0].searchParams.get('$start'), '"2023-12-31T22:00:00.000Z"');
    assert.equal(seen[0].searchParams.get('$end'), '"2024-12-31T22:00:00.000Z"');
    assert.match(res.headers.get('netlify-cdn-cache-control'), /s-maxage=86400,/);
  });
});

test('handler: the current year and news are cached minutes', async () => {
  await withFetch(sanity([]), async () => {
    const year = await handler(req(`/sitemaps/articles-${new Date().getFullYear()}.xml`));
    assert.match(year.headers.get('netlify-cdn-cache-control'), /s-maxage=600,/);
    const news = await handler(req('/sitemaps/news.xml'));
    assert.equal(news.status, 200);
    assert.match(news.headers.get('netlify-cdn-cache-control'), /s-maxage=300,/);
  });
});

test('handler: news asks for the last 48 hours', async () => {
  const seen = [];
  await withFetch(sanity([], seen), async () => {
    await handler(req('/sitemaps/news.xml'));
    const since = new Date(JSON.parse(seen[0].searchParams.get('$since')));
    const now = new Date(JSON.parse(seen[0].searchParams.get('$now')));
    assert.equal(now - since, 48 * 3600 * 1000);
  });
});

test('handler: Sanity down -> 503, not cached; unknown file -> 404', async () => {
  await withFetch(sanity('fail'), async () => {
    const res = await handler(req('/sitemaps/articles-2024.xml'));
    assert.equal(res.status, 503);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('netlify-cdn-cache-control'), null);
    assert.equal((await handler(req('/sitemaps/articles-2013.xml'))).status, 404);
  });
});
