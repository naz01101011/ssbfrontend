// Article archive API (MariaDB), used by the app and by the page-meta edge
// function alongside Sanity:
//   GET /api/archive/article/<slug>          one article, or 404
//   GET /api/archive/day?start=<iso>&end=<iso>  articles published in [start, end)
//   GET /api/archive/search?q=<term>         up to 20 articles whose title contains the term
//
// Archived articles rarely change, so responses are cached on Netlify's CDN
// (a cached response is neither a function invocation nor a database query).
import * as db from './lib/archive-db.mjs';

const DAY = 24 * 60 * 60;
// A slug missing from the archive stays missing (new articles go to Sanity,
// and a deploy clears the cache), so "not found" is cached as long as an article
const TTL = { article: 7 * DAY, notFound: 7 * DAY, badRequest: 5 * 60, day: DAY, search: 60 * 60 };

export const json = (body, status, ttl) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': ttl ? 'public, max-age=300' : 'no-store',
      ...(ttl && { 'netlify-cdn-cache-control': `public, s-maxage=${ttl}, durable` }),
    },
  });

export const route = (pathname) => {
  const m = /^\/api\/archive\/(article)\/(.+)$|^\/api\/archive\/(day|search)\/?$/.exec(pathname);
  if (!m) return null;
  if (m[1]) {
    try {
      return { name: 'article', slug: decodeURIComponent(m[2]) };
    } catch {
      return null;
    }
  }
  return { name: m[3] };
};

export default async (request) => {
  const url = new URL(request.url);
  const r = route(url.pathname);
  if (!r) return json({ error: 'not found' }, 404, TTL.badRequest);
  // Not configured (no ARCHIVE_DB_* yet): behave as an empty archive, so unknown
  // slugs still get a real 404 from the edge function and lists just get Sanity.
  if (!db.isConfigured()) {
    return r.name === 'article' ? json({ error: 'not found' }, 404, TTL.notFound) : json([], 200, TTL.notFound);
  }

  try {
    if (r.name === 'article') {
      const article = await db.articleBySlug(r.slug);
      return article ? json(article, 200, TTL.article) : json({ error: 'not found' }, 404, TTL.notFound);
    }
    if (r.name === 'day') {
      const start = db.toSqlTime(url.searchParams.get('start'));
      const end = db.toSqlTime(url.searchParams.get('end'));
      if (!start || !end || end <= start) return json({ error: 'start and end must be ISO times, end after start' }, 400);
      return json(await db.articlesBetween(start, end), 200, TTL.day);
    }
    const q = (url.searchParams.get('q') || '').trim();
    if (q.length < 2 || q.length > 100) return json([], 200, TTL.search);
    return json(await db.searchTitles(q), 200, TTL.search);
  } catch (err) {
    console.error('archive api error', r.name, err && err.message);
    return json({ error: 'archive unavailable' }, 502);
  }
};

export const config = { path: '/api/archive/*' };
