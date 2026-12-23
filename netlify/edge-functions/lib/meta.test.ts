import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import handler, { config } from '../page-meta.ts';
import {
  STATIC_PAGES, TITLE_MAX, archiveListMarkup, archiveListUrl, archiveTags, mergeArchiveLists, TITLE_SUFFIX, archiveApiPath, archiveArticleTags, archiveRootMarkup, articleJsonLd, articleRootMarkup, articleTags, describe, escapeHtml, headlineMarkup, imageUrl, injectIntoRoot, injectIntoShell, isArchivePath, pageTitle, portableTextToHtml, slugFromPath, sanityUrl, staticTags,
} from './meta.ts';

const SHELL = '<!doctype html><html><head><title>Stiri de Sibiu</title></head><body><div id="root"></div></body></html>';
const REF = 'image-213fdeee9ba23486f4fe38894758e3b7f1c594a3-1800x1584-jpg';

// keep the per-invocation log lines out of the test output
console.log = () => {};

// Netlify's environment: the archive database is configured unless a test
// says otherwise (setArchive(false))
let archiveEnv: Record<string, string> = {};
const setArchive = (on: boolean) => {
  archiveEnv = on ? { ARCHIVE_DB_NAME: 'ssb_archive', ARCHIVE_DB_HOST: 'db.example.ro' } : {};
};
setArchive(true);
(globalThis as unknown as { Netlify: unknown }).Netlify = { env: { get: (n: string) => archiveEnv[n] } };

const ctx = () => {
  let calls = 0;
  return { calls: () => calls, next: async () => { calls++; return new Response(SHELL, { headers: { 'content-type': 'text/html' } }); } };
};
const withFetch = async (impl: typeof fetch, fn: () => Promise<void>) => {
  const orig = globalThis.fetch; globalThis.fetch = impl;
  try { await fn(); } finally { globalThis.fetch = orig; }
};
const sanity = (result: unknown) => (async () => new Response(JSON.stringify({ result }))) as typeof fetch;
const req = (path: string) => new Request('https://www.stiridesibiu.ro' + path);

test('config: only the listed paths, edge caching on', () => {
  assert.deepEqual(config.path, [
    '/', '/stiri', '/stiri/*', '/arhiva', '/arhiva/*', '/contact', '/cookies', '/confidentialitate',
    '/despre-noi', '/echipa', '/politica-editoriala',
  ]);
  assert.equal(config.cache, 'manual');
});

test('STATIC_PAGES match the <Helmet> of each page, so the HTML and the app agree', () => {
  const files: Record<string, string> = {
    '/': 'Home', '/stiri': 'Stiri', '/contact': 'Contact', '/cookies': 'Cookies', '/confidentialitate': 'Privacy',
  };
  for (const [path, file] of Object.entries(files)) {
    const src = fs.readFileSync(new URL(`../../../src/pages/${file}.jsx`, import.meta.url), 'utf8');
    const get = (re: RegExp) => re.exec(src)?.[1];
    assert.equal(get(/<title>([^<]*)<\/title>/), STATIC_PAGES[path].title, `${file} title`);
    assert.equal(get(/name="description" content="([^"]*)"/), STATIC_PAGES[path].description, `${file} description`);
    assert.equal(get(/rel="canonical" href="([^"]*)"/), STATIC_PAGES[path].canonical, `${file} canonical`);
  }
});

test('pageTitle: site name only when it still fits; same rule as the app', () => {
  assert.equal(pageTitle('  Scurt  '), 'Scurt' + TITLE_SUFFIX);
  const long = 'x'.repeat(TITLE_MAX - TITLE_SUFFIX.length + 1);
  assert.equal(pageTitle(long), long);
  assert.equal(pageTitle('x'.repeat(TITLE_MAX - TITLE_SUFFIX.length)).length, TITLE_MAX);
  assert.equal(pageTitle(''), '');
  const app = fs.readFileSync(new URL('../../../src/edgeMeta.js', import.meta.url), 'utf8');
  assert.ok(app.includes(`TITLE_SUFFIX = '${TITLE_SUFFIX}'`), 'src/edgeMeta.js TITLE_SUFFIX');
  assert.ok(app.includes(`TITLE_MAX = ${TITLE_MAX};`), 'src/edgeMeta.js TITLE_MAX');
});

test('staticTags: marked data-edge; home adds organization JSON-LD, others do not', () => {
  const home = staticTags('/')!;
  const lines = home.tags.split('\n').map((l) => l.trim());
  assert.ok(lines.filter((l) => !l.startsWith('<script')).every((l) => l.includes('data-edge="1"')));
  assert.ok(lines.filter((l) => l.startsWith('<script')).every((l) => l.includes('data-edge-ld="1"')));
  const ld = /<script type="application\/ld\+json"[^>]*>(.*)<\/script>/.exec(home.tags);
  assert.ok(ld);
  const data = JSON.parse(ld![1]);
  assert.deepEqual(data['@graph'].map((x: { '@type': string }) => x['@type']), ['NewsMediaOrganization', 'WebSite']);
  assert.ok(!staticTags('/contact')!.tags.includes('ld+json'));
  assert.equal(staticTags('/nope'), null);
});

test('headlineMarkup: escapes, encodes slugs, skips incomplete entries, has the h1', () => {
  const out = headlineMarkup([
    { title: '  A & <b> ', slug: 'a b' }, { title: 'no slug' }, { slug: 'no-title' }, { title: '   ', slug: 'blank' },
  ]);
  assert.ok(out.includes('<h1>'));
  assert.ok(out.includes('<li><a href="/stiri/a%20b">A &amp; &lt;b&gt;</a></li>'));
  assert.equal(out.match(/<li>/g)?.length, 1);
});

const span = (text: string, marks: string[] = []) => ({ _type: 'span', text, marks });
const para = (...children: ReturnType<typeof span>[]) => ({ _type: 'block', style: 'normal', children, markDefs: [] as never[] });

test('portableTextToHtml: paragraphs, escaping, line breaks, marks', () => {
  const html = portableTextToHtml([
    para(span('A <b> & "q"\nline2', ['strong', 'em'])),
    para(span('')),
    para(span('  \n ')),
    { _type: 'block', style: 'normal', children: [span('link', ['k1']), span(' bad', ['k2'])],
      markDefs: [{ _key: 'k1', _type: 'link', href: 'https://example.com/?a=1&b="2"' }, { _key: 'k2', _type: 'link', href: 'javascript:alert(1)' }] },
  ]);
  assert.equal(html.match(/<p>/g)?.length, 2, 'empty paragraphs are dropped');
  assert.ok(html.includes('<em><strong>A &lt;b&gt; &amp; &quot;q&quot;<br />line2</strong></em>'));
  assert.ok(html.includes('<a href="https://example.com/?a=1&amp;b=&quot;2&quot;">link</a>'));
  assert.ok(!html.includes('javascript:'), 'unsafe link dropped, text kept');
  assert.ok(html.includes(' bad'));
});

test('portableTextToHtml: headings keep one h1 on the page', () => {
  const h = (style: string) => ({ ...para(span(style)), style });
  const html = portableTextToHtml([h('h1'), h('h2'), h('h3'), h('h4'), h('blockquote'), h('weird')]);
  assert.ok(!html.includes('<h1'));
  assert.ok(html.includes('<h2>h1</h2><h2>h2</h2><h3>h3</h3><h4>h4</h4>'));
  assert.ok(html.includes('<blockquote><p>blockquote</p></blockquote>'));
  assert.ok(html.includes('<p>weird</p>'));
});

test('portableTextToHtml: bullet and numbered lists, two levels, grouped', () => {
  const li = (text: string, listItem: string, level = 1) => ({ ...para(span(text)), listItem, level });
  const html = portableTextToHtml([
    li('a', 'bullet'), li('b', 'bullet'), li('b1', 'bullet', 2), li('c', 'bullet'),
    para(span('between')),
    li('one', 'number'), li('two', 'number'),
  ]);
  assert.equal(html, '<ul><li>a</li><li>b<ul><li>b1</li></ul></li><li>c</li></ul><p>between</p><ol><li>one</li><li>two</li></ol>');
});

test('portableTextToHtml: images, videos, unknown blocks, nothing', () => {
  const html = portableTextToHtml([
    { _type: 'mainImage', asset: { _ref: REF }, alt: 'Alt "x"', caption: ' Cap ' },
    { _type: 'mainImage', asset: { _ref: 'bad' } },
    { _type: 'youtube', url: 'https://youtu.be/abc' },
    { _type: 'fbvideo', url: 'javascript:x' },
    { _type: 'somethingNew', text: 'ignored' },
  ] as never);
  assert.ok(html.includes('<figure><img src="https://cdn.sanity.io/images/w58sh5v7/production/213fdeee9ba23486f4fe38894758e3b7f1c594a3-1800x1584.jpg?w=900'));
  assert.ok(html.includes('alt="Alt &quot;x&quot;"') && html.includes('<figcaption>Cap</figcaption>'));
  assert.equal(html.match(/<figure>/g)?.length, 1);
  assert.ok(html.includes('<a href="https://youtu.be/abc">Video: https://youtu.be/abc</a>'));
  assert.ok(!html.includes('javascript') && !html.includes('ignored'));
  assert.equal(portableTextToHtml(null), '');
  assert.equal(portableTextToHtml(undefined), '');
});

test('portableTextToHtml: output is capped', () => {
  const html = portableTextToHtml(Array.from({ length: 5000 }, () => para(span('x'.repeat(200)))));
  assert.ok(html.length < 260_000);
});

test('articleJsonLd: NewsArticle with images, dates, publisher; author falls back to the organisation', () => {
  const ld = (post: object) => JSON.parse(/<script[^>]*>(.*)<\/script>/.exec(articleJsonLd('a-b', post))![1]);
  const d = ld({ title: 'T'.repeat(200), publishedAt: '2026-10-20T15:01:55Z', _updatedAt: '2026-10-20T15:05:17Z', excerpt: [{ children: [{ text: 'Rezumat' }] }], img: { asset: { _ref: REF }, hotspot: { x: 0.5, y: 0.5 } }, section: 'Sport' });
  assert.equal(d['@type'], 'NewsArticle');
  assert.equal(d.headline.length, 110);
  assert.equal(d.mainEntityOfPage['@id'], 'https://www.stiridesibiu.ro/stiri/a-b');
  assert.equal(d.datePublished, '2026-10-20T15:01:55Z');
  assert.equal(d.dateModified, '2026-10-20T15:05:17Z');
  assert.equal(d.image.length, 3);
  assert.ok(new URL(d.image[2]).searchParams.get('h') === '1200');
  assert.equal(d.author['@type'], 'Organization');
  assert.equal(d.publisher.logo.url, 'https://www.stiridesibiu.ro/logo512.png');
  assert.equal(d.articleSection, 'Sport');
  assert.equal(d.inLanguage, 'ro');
  assert.deepEqual(ld({ title: 'x', authors: ['  Ana Pop ', null] }).author, [{ '@type': 'Person', name: 'Ana Pop' }]);
  const bare = ld({ title: 'x' });
  assert.ok(!('image' in bare) && !('articleSection' in bare) && !('description' in bare));
  assert.ok(!articleJsonLd('a', { title: '</script><b>' }).slice(40, -9).includes('<'), 'no raw < inside the script');
});

test('articleRootMarkup: visually hidden article with the single h1 and the text', () => {
  const html = articleRootMarkup({ title: ' Titlu & co ', body: [para(span('Text'))] as never });
  assert.equal(html, '<article class="sr-only"><h1>Titlu &amp; co</h1><p>Text</p></article>');
  // with a date: a link to that day in the archive (Romanian date)
  const dated = articleRootMarkup({ title: 'T', publishedAt: '2024-01-01T22:30:00Z', body: [para(span('Text'))] as never });
  assert.ok(dated.endsWith('<p><a href="/arhiva/2024/01/02">Alte știri din 2 ianuarie 2024</a></p></article>'));
});

test('injectIntoRoot', () => {
  assert.ok(injectIntoRoot(SHELL, '<p>x</p>').includes('<div id="root"><p>x</p></div>'));
  assert.equal(injectIntoRoot('<body></body>', 'x'), '<body></body>');
});

test('slugFromPath', () => {
  assert.equal(slugFromPath('/stiri/abc-1'), 'abc-1');
  assert.equal(slugFromPath('/stiri/abc-1/'), 'abc-1');
  assert.equal(slugFromPath('/stiri/%20a%20b'), ' a b');
  assert.equal(slugFromPath('/stiri/a/b'), null);
  assert.equal(slugFromPath('/stiri/'), null);
  assert.equal(slugFromPath('/stiri/%E0%A4%A'), null);
});

test('isArchivePath: only the archive with trailing slashes', () => {
  assert.equal(isArchivePath('/stiri/'), true);
  assert.equal(isArchivePath('/stiri//'), true);
  assert.equal(isArchivePath('/stiri'), false);
  assert.equal(isArchivePath('/stiri/a'), false);
  assert.equal(isArchivePath('/stiri/a/'), false);
});

test('escapeHtml', () => assert.equal(escapeHtml('a"<b>&'), 'a&quot;&lt;b&gt;&amp;'));

test('describe: excerpt first, then body, truncated on a word', () => {
  assert.equal(describe({ excerpt: [{ children: [{ text: ' Hello  ' }, { text: 'world' }] }] }), 'Hello world');
  assert.equal(describe({ firstBlock: { children: [{ text: 'From body' }] } }), 'From body');
  const long = describe({ excerpt: [{ children: [{ text: 'word '.repeat(100) }] }] });
  assert.ok(long.length <= 201 && long.endsWith('…'));
  assert.equal(describe({}), '');
});

test('imageUrl: crop uses the focal point; bad refs give nothing', () => {
  const u = new URL(imageUrl({ asset: { _ref: REF }, hotspot: { x: 0.4, y: 0.6 } }));
  assert.equal(u.hostname, 'cdn.sanity.io');
  assert.equal(u.pathname, '/images/w58sh5v7/production/213fdeee9ba23486f4fe38894758e3b7f1c594a3-1800x1584.jpg');
  assert.equal(u.searchParams.get('fp-x'), '0.4');
  assert.equal(u.searchParams.get('crop'), 'focalpoint');
  assert.equal(imageUrl({ asset: { _ref: 'nope' } }), '');
  assert.equal(imageUrl(undefined), '');
});

test('articleTags: all tags marked data-edge, values escaped', () => {
  const { title, tags } = articleTags('a-b', { title: '  Un "titlu" <x> ', publishedAt: '2026-10-20T15:01:55Z', _updatedAt: '2026-10-20T15:05:17Z', excerpt: [{ children: [{ text: 'Rezumat & co' }] }], img: { asset: { _ref: REF } } });
  assert.equal(title, 'Un "titlu" <x> – Știri de Sibiu'); // og:title stays the bare headline
  assert.ok(tags.includes('og:title" content="Un &quot;titlu&quot; &lt;x&gt;"'));
  assert.ok(tags.includes('content="Rezumat &amp; co"'));
  assert.ok(tags.includes('href="https://www.stiridesibiu.ro/stiri/a-b"'));
  assert.ok(tags.includes('summary_large_image'));
  assert.ok(tags.includes('og:image:width" content="1200"') && tags.includes('og:image:height" content="630"'));
  const lines = tags.split('\n').map((l) => l.trim()).filter((l) => !l.startsWith('<script'));
  assert.ok(lines.every((l) => l.startsWith('<') && l.includes('data-edge="1"')), tags);
  assert.ok(tags.includes('<script type="application/ld+json" data-edge-ld="1">'));
  assert.ok(tags.includes('article:modified_time'));
});

test('injectIntoShell: one title, tags before </head>', () => {
  const out = injectIntoShell(SHELL, 'T & U', '<meta data-edge="1" name="x" />');
  assert.equal(out.match(/<title/g)?.length, 1);
  assert.ok(out.includes('<title data-edge="1">T &amp; U</title>'));
  assert.ok(out.indexOf('name="x"') < out.indexOf('</head>'));
  assert.ok(out.includes('<div id="root"></div>'));
});

test('sanityUrl passes the slug as a parameter', () => {
  const u = new URL(sanityUrl('x" || true'));
  assert.equal(u.searchParams.get('$slug'), JSON.stringify('x" || true'));
  assert.ok(!u.searchParams.get('query')!.includes('true'));
});

test('handler: article -> 200, injected tags, edge cache headers', async () => {
  const c = ctx();
  await withFetch(sanity({ title: 'Titlu', excerpt: [{ children: [{ text: 'Rezumat' }] }], body: [{ _type: 'block', style: 'normal', children: [{ _type: 'span', text: 'Corp', marks: [] }] }], img: { asset: { _ref: REF } } }), async () => {
    const res = await handler(req('/stiri/titlu'), c);
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('<title data-edge="1">Titlu – Știri de Sibiu</title>'));
    assert.ok(html.includes('og:image'));
    assert.ok(html.includes('<div id="root"><article class="sr-only"><h1>Titlu</h1><p>Corp</p></article></div>'));
    assert.ok(html.includes('"@type":"NewsArticle"'));
    assert.match(res.headers.get('netlify-cdn-cache-control')!, /s-maxage=21600/);
    assert.equal(res.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
    assert.equal(res.headers.get('netlify-vary'), 'query=_unused');
    assert.equal(c.calls(), 1);
  });
});

test('handler: unknown slug -> real 404 with noindex, short cache', async () => {
  await withFetch(sanity(null), async () => {
    const res = await handler(req('/stiri/nu-exista'), ctx());
    assert.equal(res.status, 404);
    assert.ok((await res.text()).includes('noindex'));
    assert.match(res.headers.get('netlify-cdn-cache-control')!, /s-maxage=300/);
  });
});

test('handler: home gets metadata, JSON-LD and headline links; 5 minute cache', async () => {
  await withFetch(sanity([{ title: 'Prima stire', slug: 'prima-stire' }, { title: 'A doua', slug: 'a-doua' }]), async () => {
    const res = await handler(req('/'), ctx());
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('<title data-edge="1">Știri de Sibiu – știri locale din județul Sibiu</title>'));
    assert.ok(html.includes('ld+json'));
    assert.ok(html.includes('<div id="root"><div class="sr-only"><h1>'));
    assert.ok(html.includes('href="/stiri/prima-stire"'));
    assert.match(res.headers.get('netlify-cdn-cache-control')!, /s-maxage=300$/);
    assert.equal(res.headers.get('netlify-vary'), 'query=_unused');
  });
});

test('handler: home still gets its tags when Sanity fails, with a short cache', async () => {
  const origErr = console.error; console.error = () => {};
  await withFetch((async () => new Response('boom', { status: 500 })) as typeof fetch, async () => {
    const res = await handler(req('/'), ctx());
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('rel="canonical"'));
    assert.ok(!html.includes('sr-only'));
    assert.match(res.headers.get('netlify-cdn-cache-control')!, /s-maxage=60$/);
  });
  console.error = origErr;
});

test('handler: static pages never call Sanity and cache for a day', async () => {
  let fetched = 0;
  await withFetch((async () => { fetched++; return new Response('{}'); }) as typeof fetch, async () => {
    for (const p of ['/stiri', '/contact', '/cookies', '/confidentialitate']) {
      const res = await handler(req(p), ctx());
      const html = await res.text();
      assert.equal(res.status, 200, p);
      assert.ok(html.includes('rel="canonical"'), p);
      assert.ok(!html.includes('sr-only'), p);
      assert.match(res.headers.get('netlify-cdn-cache-control')!, /s-maxage=86400$/, p);
    }
    assert.equal(fetched, 0);
  });
});

test('handler: /stiri/ is the archive: plain shell with status 200, no Sanity call', async () => {
  let fetched = 0;
  const c = ctx();
  await withFetch((async () => { fetched++; return new Response('{}'); }) as typeof fetch, async () => {
    const res = await handler(req('/stiri/?x=1'), c);
    assert.equal(res.status, 200);
    assert.equal(await res.text(), SHELL);
    assert.equal(res.headers.get('netlify-cdn-cache-control'), null);
    assert.equal(fetched, 0);
    assert.equal(c.calls(), 1);
  });
});

test('handler: multi-segment path -> 404 without calling Sanity', async () => {
  let fetched = 0;
  await withFetch((async () => { fetched++; return new Response('{}'); }) as typeof fetch, async () => {
    const res = await handler(req('/stiri/a/b'), ctx());
    assert.equal(res.status, 404);
    assert.equal(fetched, 0);
  });
});

test('handler: Sanity errors and timeouts fall back to the plain shell, uncached', async () => {
  for (const impl of [
    (async () => new Response('boom', { status: 500 })) as typeof fetch,
    (async () => { throw new Error('network'); }) as typeof fetch,
    (async () => new Response('not json')) as typeof fetch,
  ]) {
    const c = ctx();
    const origErr = console.error; console.error = () => {};
    await withFetch(impl, async () => {
      const res = await handler(req('/stiri/x'), c);
      assert.equal(res.status, 200);
      assert.equal(await res.text(), SHELL);
      assert.equal(res.headers.get('netlify-cdn-cache-control'), null);
      assert.equal(c.calls(), 1, 'next() must be called exactly once');
    });
    console.error = origErr;
  }
});

test('handler: non-HTML shell is passed through untouched', async () => {
  const c = { next: async () => new Response('x', { status: 404, headers: { 'content-type': 'text/plain' } }) };
  const res = await handler(req('/stiri/x'), c);
  assert.equal(res.status, 404);
  assert.equal(await res.text(), 'x');
});

// ---- archive (MariaDB) fallback -------------------------------------------

const ARCHIVED = {
  _id: 'abc', title: 'Știre "veche" <din> arhivă', slug: 'stire-veche', publishedAt: '2016-03-08T19:25:50.000Z',
  updatedAt: '2021-06-04T15:49:10.000Z', description: 'Descriere & rezumat', bodyHtml: '<p>Text din arhivă</p>',
  mainImage: { url: 'https://media.example.ro/web/ab/abc-w900.webp', width: 640, height: 400, alt: '',
    ogUrl: 'https://media.example.ro/og/ab/abc-og.jpg', ogWidth: 1200, ogHeight: 630 },
  categ: 'Arhiva', authors: ['Stiri de Sibiu'],
};
// Sanity and the archive answer separately; records which were asked
const both = (sanityResult: unknown, archive: () => Response) => {
  const asked: string[] = [];
  const impl = (async (input: RequestInfo | URL) => {
    const u = String(input instanceof Request ? input.url : input);
    if (u.includes('/api/archive/')) { asked.push('archive:' + new URL(u).pathname); return archive(); }
    asked.push('sanity');
    return new Response(JSON.stringify({ result: sanityResult }));
  }) as typeof fetch;
  return { impl, asked };
};

test('archiveApiPath encodes the slug as one path segment', () => {
  assert.equal(archiveApiPath(' Cod: galben / vânt '), '/api/archive/article/%20Cod%3A%20galben%20%2F%20v%C3%A2nt%20');
});

test('archiveArticleTags: escaped, real image size, JSON-LD with the archive image', () => {
  const { title, tags } = archiveArticleTags('stire-veche', ARCHIVED);
  assert.equal(title, 'Știre "veche" <din> arhivă – Știri de Sibiu');
  assert.ok(tags.includes('og:title" content="Știre &quot;veche&quot; &lt;din&gt; arhivă"'));
  assert.ok(tags.includes('content="Descriere &amp; rezumat"'));
  assert.ok(tags.includes('og:image" content="https://media.example.ro/og/ab/abc-og.jpg"'));
  assert.ok(tags.includes('og:image:width" content="1200"') && tags.includes('og:image:height" content="630"'));
  assert.ok(tags.includes('article:section" content="Arhiva"'));
  assert.ok(tags.includes('"image":["https://media.example.ro/og/ab/abc-og.jpg","https://media.example.ro/web/ab/abc-w900.webp"]'));
  assert.ok(tags.includes('"author":[{"@type":"Person","name":"Stiri de Sibiu"}]'));
  const lines = tags.split('\n').map((l) => l.trim()).filter((l) => !l.startsWith('<script'));
  assert.ok(lines.every((l) => l.includes('data-edge="1"')), tags);
});

test('archiveArticleTags: without a preview copy, the web copy and its size are used', () => {
  const { tags } = archiveArticleTags('x', { ...ARCHIVED, mainImage: { url: 'https://media.example.ro/web/ab/abc-w900.webp', width: 640, height: 400 } });
  assert.ok(tags.includes('og:image" content="https://media.example.ro/web/ab/abc-w900.webp"'));
  assert.ok(tags.includes('og:image:width" content="640"') && tags.includes('og:image:height" content="400"'));
});

test('archiveRootMarkup: hidden article, escaped title, converter HTML as is', () => {
  assert.equal(archiveRootMarkup(ARCHIVED), '<article class="sr-only"><h1>Știre &quot;veche&quot; &lt;din&gt; arhivă</h1><p>Text din arhivă</p><p><a href="/arhiva/2016/03/08">Alte știri din 8 martie 2016</a></p></article>');
});

test('handler: not in Sanity but in the archive -> 200 with the archive article', async () => {
  const f = both(null, () => new Response(JSON.stringify(ARCHIVED)));
  await withFetch(f.impl, async () => {
    const res = await handler(req('/stiri/stire-veche'), ctx());
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('<title data-edge="1">Știre &quot;veche&quot; &lt;din&gt; arhivă – Știri de Sibiu</title>'));
    assert.ok(html.includes('<div id="root"><article class="sr-only"><h1>'));
    assert.ok(html.includes('<p>Text din arhivă</p>'));
    assert.ok(html.includes('"@type":"NewsArticle"'));
    assert.match(res.headers.get('netlify-cdn-cache-control')!, /s-maxage=21600/);
    assert.deepEqual(f.asked.sort(), ['archive:/api/archive/article/stire-veche', 'sanity']);
  });
});

test('handler: in neither -> real 404', async () => {
  const f = both(null, () => new Response('{"error":"not found"}', { status: 404 }));
  await withFetch(f.impl, async () => {
    const res = await handler(req('/stiri/nu-exista'), ctx());
    assert.equal(res.status, 404);
    assert.ok((await res.text()).includes('noindex'));
  });
});

test('handler: archive unreachable or failing -> plain shell, never a 404', async () => {
  for (const archive of [() => new Response('{"error":"archive unavailable"}', { status: 502 }), () => { throw new Error('network'); }]) {
    const f = both(null, archive as () => Response);
    await withFetch(f.impl, async () => {
      const res = await handler(req('/stiri/poate-exista'), ctx());
      assert.equal(res.status, 200);
      const html = await res.text();
      assert.ok(!html.includes('noindex') && !html.includes('data-edge'));
    });
  }
});

test('handler: in Sanity -> Sanity wins, the archive is not asked', async () => {
  const f = both({ title: 'Din Sanity', body: [] }, () => new Response(JSON.stringify(ARCHIVED)));
  await withFetch(f.impl, async () => {
    const res = await handler(req('/stiri/stire-veche'), ctx());
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('<title data-edge="1">Din Sanity – Știri de Sibiu</title>'));
    assert.ok(!html.includes('Text din arhivă'));
    assert.deepEqual(f.asked, ['sanity']);
  });
});

test('handler: archive database not configured -> never asked; unknown article is a 404', async () => {
  setArchive(false);
  try {
    const f = both(null, () => new Response(JSON.stringify(ARCHIVED)));
    await withFetch(f.impl, async () => {
      const res = await handler(req('/stiri/stire-veche'), ctx());
      assert.equal(res.status, 404);
      const day = await handler(req('/arhiva/2024/01/02'), ctx());
      assert.equal(day.status, 200);
      assert.ok(!f.asked.some((a) => a.startsWith('archive')), f.asked.join());
    });
  } finally {
    setArchive(true);
  }
});

// ---- The browsable archive ----

// Answers Sanity's list query with `sanityList` and the archive API with
// `archiveList` (or a status code); records the URLs asked for
const archiveFetch = (sanityList: unknown, archiveList: unknown | number, seen: string[] = []) =>
  (async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    seen.push(url);
    if (url.includes('/api/archive/')) {
      return typeof archiveList === 'number' ? new Response('', { status: archiveList }) : new Response(JSON.stringify(archiveList));
    }
    if (sanityList === 'fail') return new Response('', { status: 500 });
    return new Response(JSON.stringify({ result: sanityList }));
  }) as typeof fetch;

test('mergeArchiveLists: Sanity wins on _id or slug, newest first, incomplete entries dropped', () => {
  const merged = mergeArchiveLists(
    [{ _id: 'a', title: 'A', slug: 'a', publishedAt: '2024-01-02T08:00:00Z' }, { _id: 'n', title: ' ', slug: 'n' }],
    [
      { _id: 'a', title: 'A vechi', slug: 'a', publishedAt: '2024-01-02T08:00:00Z' },
      { _id: 'z', title: 'Alt id, același slug', slug: 'a' },
      { _id: 'b', title: 'B', slug: 'b', publishedAt: '2024-01-02T09:00:00Z' },
      { _id: 'c', title: 'C', publishedAt: '2024-01-02T10:00:00Z' },
    ]
  );
  assert.deepEqual(merged.map((x) => x.title), ['B', 'A']);
});

test('archiveListUrl: the range as GROQ parameters', () => {
  const u = new URL(archiveListUrl(new Date('2024-01-01T22:00:00Z'), new Date('2024-01-02T22:00:00Z')));
  assert.equal(u.searchParams.get('$start'), '"2024-01-01T22:00:00.000Z"');
  assert.ok(u.searchParams.get('query')!.includes('publishedAt >= $start && publishedAt < $end'));
});

test('archiveTags: noindex only when the page has no articles', () => {
  const day = { kind: 'day', y: 2024, m: 1, d: 2 } as const;
  assert.ok(!archiveTags(day, false).tags.includes('noindex'));
  assert.ok(archiveTags(day, true).tags.includes('<meta data-edge="1" name="robots" content="noindex" />'));
  assert.ok(archiveTags(day, false).tags.includes('rel="canonical" href="https://www.stiridesibiu.ro/arhiva/2024/01/02"'));
  assert.equal(archiveTags(day, false).title, 'Știri din 2 ianuarie 2024 – Arhiva Știri de Sibiu');
});

test('archiveListMarkup: index, month grouped by day, day with neighbours', () => {
  const now = new Date('2024-01-10T12:00:00Z');
  const index = archiveListMarkup({ kind: 'index' }, [], now);
  assert.ok(index.includes('<a href="/arhiva/2024/01">ianuarie 2024</a>'));
  assert.ok(index.includes('<a href="/arhiva/2014/12">decembrie 2014</a>'));
  assert.ok(!index.includes('/arhiva/2024/02'));
  const items = [
    { _id: '2', title: 'Doi & <b>', slug: 'doi', publishedAt: '2024-01-02T08:00:00Z' },
    { _id: '1', title: 'Unu', slug: 'unu', publishedAt: '2024-01-01T08:00:00Z' },
  ];
  const month = archiveListMarkup({ kind: 'month', y: 2024, m: 1 }, items, now);
  assert.ok(month.startsWith('<div class="sr-only"><h1>Știri din ianuarie 2024</h1>'));
  assert.ok(month.includes('<a href="/arhiva/2023/12" rel="prev">← decembrie 2023</a>'));
  assert.ok(!month.includes('rel="next"')); // February 2024 is in the future
  assert.ok(month.includes('<h2><a href="/arhiva/2024/01/02">2 ianuarie 2024</a></h2><ul><li><a href="/stiri/doi">Doi &amp; &lt;b&gt;</a></li></ul>'));
  assert.ok(month.indexOf('/arhiva/2024/01/02') < month.indexOf('/arhiva/2024/01/01'));
  const day = archiveListMarkup({ kind: 'day', y: 2024, m: 1, d: 2 }, items.slice(0, 1), now);
  assert.ok(day.includes('rel="prev">← 1 ianuarie 2024</a>') && day.includes('rel="next">3 ianuarie 2024 →</a>'));
  assert.ok(day.includes('<a href="/arhiva/2024/01">Toate știrile din ianuarie 2024</a>'));
  assert.ok(day.includes('<a href="/arhiva">Arhiva pe ani și luni</a>'));
});

test('handler: archive index, no data fetched, cached a day', async () => {
  const seen: string[] = [];
  await withFetch(archiveFetch([], [], seen), async () => {
    const res = await handler(req('/arhiva'), ctx());
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('<title data-edge="1">Arhiva Știri de Sibiu, pe ani și luni</title>'));
    assert.ok(html.includes('href="/arhiva/2014/01"'));
    assert.equal(seen.length, 0);
    assert.match(res.headers.get('netlify-cdn-cache-control')!, /s-maxage=86400$/);
  });
});

test('handler: a past day merges Sanity and the archive, cached a week', async () => {
  const seen: string[] = [];
  const sanityList = [{ _id: 's', title: 'Din Sanity', slug: 'din-sanity', publishedAt: '2024-01-02T09:00:00Z' }];
  const archiveList = [{ _id: 'x', title: 'Din arhivă', slug: 'din-arhiva', publishedAt: '2024-01-02T08:00:00Z' }];
  await withFetch(archiveFetch(sanityList, archiveList, seen), async () => {
    const res = await handler(req('/arhiva/2024/01/02'), ctx());
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('href="/stiri/din-sanity"') && html.includes('href="/stiri/din-arhiva"'));
    assert.ok(!html.includes('noindex'));
    assert.match(res.headers.get('netlify-cdn-cache-control')!, /s-maxage=604800$/);
    // both sources asked for the Romanian day
    assert.ok(seen.some((u) => u.includes('/api/archive/day?start=2024-01-01T22%3A00%3A00.000Z&end=2024-01-02T22%3A00%3A00.000Z')));
    assert.ok(seen.some((u) => u.includes('apicdn.sanity.io') && decodeURIComponent(u).includes('"2024-01-01T22:00:00.000Z"')));
  });
});

test('handler: an empty day is noindex; archive down -> Sanity only, short cache', async () => {
  await withFetch(archiveFetch([], 502), async () => {
    const res = await handler(req('/arhiva/2020/06/15'), ctx());
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('name="robots" content="noindex"'));
    assert.match(res.headers.get('netlify-cdn-cache-control')!, /s-maxage=60$/);
  });
});

test('handler: Sanity down -> tags without the list, short cache', async () => {
  await withFetch(archiveFetch('fail', []), async () => {
    const res = await handler(req('/arhiva/2024/01'), ctx());
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('<title data-edge="1">Știri din ianuarie 2024 – Arhiva Știri de Sibiu</title>'));
    assert.ok(html.includes('<div id="root"></div>'));
    assert.ok(!html.includes('noindex'));
    assert.match(res.headers.get('netlify-cdn-cache-control')!, /s-maxage=60$/);
  });
});

test('handler: dates that are not pages -> 404, nothing fetched', async () => {
  const seen: string[] = [];
  await withFetch(archiveFetch([], [], seen), async () => {
    for (const p of ['/arhiva/2024', '/arhiva/2024/13', '/arhiva/2024/02/30', '/arhiva/2013/01', '/arhiva/2999/01/01', '/arhiva/x']) {
      const res = await handler(req(p), ctx());
      assert.equal(res.status, 404, p);
      assert.ok((await res.text()).includes('Pagină negăsită'), p);
    }
    assert.equal(seen.length, 0);
  });
});

// ---- Newsroom pages ----

const PARA = (text: string) => ({ _type: 'block', style: 'normal', children: [{ _type: 'span', text, marks: [] }], markDefs: [] });

test('home: organization links its principles, corrections policy and masthead', () => {
  const ld = JSON.parse(/<script type="application\/ld\+json"[^>]*>(.*)<\/script>/.exec(staticTags('/')!.tags)![1]);
  const org = ld['@graph'].find((x: { '@type': string }) => x['@type'] === 'NewsMediaOrganization');
  assert.equal(org.publishingPrinciples, 'https://www.stiridesibiu.ro/politica-editoriala');
  assert.equal(org.correctionsPolicy, 'https://www.stiridesibiu.ro/politica-editoriala');
  assert.equal(org.masthead, 'https://www.stiridesibiu.ro/echipa');
});

test('handler: /despre-noi with its text from Sanity, cached an hour', async () => {
  const seen: string[] = [];
  const f = (async (u: RequestInfo | URL) => { seen.push(String(u)); return new Response(JSON.stringify({ result: { title: 'Despre noi', body: [PARA('Suntem o redacție locală & independentă.')] } })); }) as typeof fetch;
  await withFetch(f, async () => {
    const res = await handler(req('/despre-noi'), ctx());
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('<title data-edge="1">Despre noi – Știri de Sibiu</title>'));
    assert.ok(html.includes('rel="canonical" href="https://www.stiridesibiu.ro/despre-noi"'));
    assert.ok(html.includes('<div id="root"><article class="sr-only"><h1>Despre noi</h1><p>Suntem o redacție locală &amp; independentă.</p></article></div>'));
    assert.match(res.headers.get('netlify-cdn-cache-control')!, /s-maxage=3600$/);
    assert.equal(decodeURIComponent(new URL(seen[0]).searchParams.get('$slug')!), '"despre-noi"');
  });
});

test('handler: a text page not yet written in Sanity -> 404; trailing slash is the same page', async () => {
  await withFetch(sanity(null), async () => {
    const res = await handler(req('/politica-editoriala/'), ctx());
    assert.equal(res.status, 404);
    assert.ok((await res.text()).includes('name="robots" content="noindex"'));
  });
});

test('handler: /echipa lists the team with Person structured data', async () => {
  const team = [{ name: ' Cristiana Fota ', role: 'Redactor', slug: 'cristiana-fota', bio: [PARA('Scrie despre administrație.')], image: { asset: { _ref: REF } } }];
  await withFetch(sanity(team), async () => {
    const res = await handler(req('/echipa'), ctx());
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.ok(html.includes('<section><h2>Cristiana Fota</h2><p>Redactor</p><p>Scrie despre administrație.</p></section>'));
    assert.ok(!html.includes('noindex'));
    const ld = JSON.parse(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/.exec(html)![1]);
    assert.equal(ld['@type'], 'ProfilePage');
    const person = ld.mainEntity.itemListElement[0].item;
    assert.deepEqual(
      { name: person.name, jobTitle: person.jobTitle, description: person.description, worksFor: person.worksFor },
      { name: 'Cristiana Fota', jobTitle: 'Redactor', description: 'Scrie despre administrație.', worksFor: { '@id': 'https://www.stiridesibiu.ro/#organization' } }
    );
    assert.ok(person.image.startsWith('https://cdn.sanity.io/images/w58sh5v7/production/'));
  });
});

test('handler: nobody on the team page yet -> noindex, no structured data', async () => {
  await withFetch(sanity([]), async () => {
    const html = await (await handler(req('/echipa'), ctx())).text();
    assert.ok(html.includes('name="robots" content="noindex"'));
    assert.ok(!html.includes('ProfilePage'));
  });
});
