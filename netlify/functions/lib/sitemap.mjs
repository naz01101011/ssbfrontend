// The sitemaps, built from Sanity and the article archive when they are asked
// for (netlify/functions/sitemap.mjs), so a new article is listed within
// minutes instead of at the next deploy.
//
//   /sitemap.xml                  index of the files below
//   /sitemaps/pages.xml           fixed pages, /arhiva and its month pages
//   /sitemaps/articles-YYYY.xml   the articles published that year (in Romania)
//   /sitemaps/news.xml            Google News: articles of the last 48 hours
//
// Pure functions plus the two data sources; tests: sitemap.test.mjs.
import {
  ARCHIVE_PATH, FIRST_YEAR, SITE, archiveYears, monthPath, startOfDay, today,
} from '../../../src/archiveDates.mjs';

export const PUBLICATION_NAME = 'Știri de Sibiu';
export const NEWS_HOURS = 48; // Google News reads only articles of the last 2 days
export const NEWS_MAX = 1000; // the most a news sitemap may list
export const STATIC_PAGES = ['/', '/stiri', '/contact', '/cookies', '/confidentialitate'];

const SANITY_API = 'https://w58sh5v7.apicdn.sanity.io/v2024-01-01/data/query/production';

const escapeXml = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

export const articleLoc = (slug) => `${SITE}/stiri/${encodeURIComponent(slug)}`;

// ---- Which file is asked for ----------------------------------------------

// '/sitemap.xml' -> { kind: 'index' }; '/sitemaps/pages.xml' -> { kind: 'pages' };
// '/sitemaps/news.xml' -> { kind: 'news' }; '/sitemaps/articles-2024.xml' ->
// { kind: 'year', year: 2024 }; null for anything else (incl. years outside
// FIRST_YEAR..this year)
export const routeSitemap = (pathname, now = new Date()) => {
  if (pathname === '/sitemap.xml') return { kind: 'index' };
  if (pathname === '/sitemaps/pages.xml') return { kind: 'pages' };
  if (pathname === '/sitemaps/news.xml') return { kind: 'news' };
  const m = /^\/sitemaps\/articles-(\d{4})\.xml$/.exec(pathname);
  if (!m) return null;
  const year = Number(m[1]);
  return year >= FIRST_YEAR && year <= today(now).y ? { kind: 'year', year } : null;
};

// [start, end) of a year in Romania
export const yearRange = (year) => ({ start: startOfDay(year, 1, 1), end: startOfDay(year + 1, 1, 1) });

// ---- XML ------------------------------------------------------------------

export const sitemapIndex = (now = new Date()) => {
  const files = ['/sitemaps/pages.xml', '/sitemaps/news.xml'];
  for (let y = today(now).y; y >= FIRST_YEAR; y--) files.push(`/sitemaps/articles-${y}.xml`);
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    files.map((f) => `  <sitemap><loc>${SITE}${f}</loc></sitemap>`).join('\n') +
    '\n</sitemapindex>\n'
  );
};

// entries: [{ loc (absolute URL), lastmod? }]
export const urlset = (entries) =>
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  entries
    .map((e) => `  <url><loc>${escapeXml(e.loc)}</loc>${e.lastmod ? `<lastmod>${escapeXml(e.lastmod)}</lastmod>` : ''}</url>`)
    .join('\n') +
  (entries.length ? '\n' : '') +
  '</urlset>\n';

// Fixed pages, the archive and its months, and Sanity posts without a date
// (they have a page but belong to no year)
export const pagesEntries = (undated = [], now = new Date()) => {
  const entries = STATIC_PAGES.map((p) => ({ loc: SITE + p }));
  entries.push({ loc: SITE + ARCHIVE_PATH });
  archiveYears(now).forEach(({ months }) => months.forEach((m) => entries.push({ loc: SITE + monthPath(m) })));
  undated.filter((p) => p.slug).forEach((p) => entries.push({ loc: articleLoc(p.slug), lastmod: p.updatedAt || undefined }));
  return entries;
};

// A year's articles from both sources, each slug once; Sanity's copy wins
// (same _id or same slug), as on the site
export const yearEntries = (sanity, archive) => {
  const ids = new Set(sanity.map((p) => p._id));
  const seen = new Set();
  const out = [];
  for (const p of [...sanity, ...archive.filter((a) => !ids.has(a._id))]) {
    if (!p.slug || seen.has(p.slug)) continue;
    seen.add(p.slug);
    out.push({ loc: articleLoc(p.slug), lastmod: p.updatedAt || undefined });
  }
  return out;
};

// posts: [{ slug, title, publishedAt }], newest first
export const newsSitemap = (posts) =>
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">\n' +
  posts
    .filter((p) => p.slug && p.title?.trim() && p.publishedAt)
    .slice(0, NEWS_MAX)
    .map(
      (p) =>
        `  <url><loc>${escapeXml(articleLoc(p.slug))}</loc><news:news>` +
        `<news:publication><news:name>${escapeXml(PUBLICATION_NAME)}</news:name><news:language>ro</news:language></news:publication>` +
        `<news:publication_date>${escapeXml(p.publishedAt)}</news:publication_date>` +
        `<news:title>${escapeXml(p.title.trim())}</news:title>` +
        `</news:news></url>`
    )
    .join('\n') +
  (posts.length ? '\n' : '') +
  '</urlset>\n';

// ---- Data -----------------------------------------------------------------

const SANITY_TIMEOUT_MS = 8000;

export const sanityQuery = async (groq, params = {}) => {
  const url = new URL(SANITY_API);
  url.searchParams.set('query', groq);
  for (const [k, v] of Object.entries(params)) url.searchParams.set('$' + k, JSON.stringify(v));
  const res = await fetch(url, { signal: AbortSignal.timeout(SANITY_TIMEOUT_MS) });
  if (!res.ok) throw new Error('Sanity responded ' + res.status);
  return (await res.json()).result ?? [];
};

const POST = '_type == "post" && defined(slug.current) && !(_id in path("drafts.**"))';

export const SANITY_YEAR =
  `*[${POST} && publishedAt >= $start && publishedAt < $end] | order(publishedAt asc) { _id, "slug": slug.current, "updatedAt": _updatedAt }`;
export const SANITY_UNDATED = `*[${POST} && !defined(publishedAt)] { "slug": slug.current, "updatedAt": _updatedAt }`;
export const SANITY_NEWS =
  `*[${POST} && publishedAt >= $since && publishedAt <= $now] | order(publishedAt desc) [0...${NEWS_MAX}] { "slug": slug.current, title, publishedAt }`;
