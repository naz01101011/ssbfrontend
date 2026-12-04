// Sitemaps, built on request from Sanity and the article archive (see
// lib/sitemap.mjs for the files). Responses are cached on Netlify's CDN, so
// most requests are neither a function invocation nor a query; how long
// depends on how fast the file changes.
//
// A failing source answers 503 (not cached) rather than a shorter sitemap:
// a crawler then tries again later instead of reading URLs as gone.
import * as db from './lib/archive-db.mjs';
import {
  SANITY_NEWS, SANITY_UNDATED, SANITY_YEAR, NEWS_HOURS, newsSitemap, pagesEntries, routeSitemap, sanityQuery, sitemapIndex,
  urlset, yearEntries, yearRange,
} from './lib/sitemap.mjs';
import { today } from '../../src/archiveDates.mjs';

const MIN = 60;
const TTL = { index: 60 * MIN, pages: 24 * 60 * MIN, news: 5 * MIN, currentYear: 10 * MIN, pastYear: 24 * 60 * MIN };

export const xml = (body, status, ttl) =>
  new Response(body, {
    status,
    headers: {
      'content-type': 'application/xml; charset=utf-8',
      'cache-control': ttl ? 'public, max-age=300' : 'no-store',
      ...(ttl && { 'netlify-cdn-cache-control': `public, s-maxage=${ttl}, durable` }),
      // query strings never change a sitemap
      'netlify-vary': 'query=_unused',
    },
  });

const archiveYear = async (start, end) => {
  if (!db.isConfigured()) return [];
  return db.slugsBetween(db.toSqlTime(start.toISOString()), db.toSqlTime(end.toISOString()));
};

export default async (request) => {
  const started = Date.now();
  const now = new Date();
  const { pathname } = new URL(request.url);
  const route = routeSitemap(pathname, now);
  if (!route) return xml('<?xml version="1.0" encoding="UTF-8"?>\n<error>not found</error>\n', 404, 5 * MIN);

  try {
    let body;
    let ttl;
    if (route.kind === 'index') {
      body = sitemapIndex(now);
      ttl = TTL.index;
    } else if (route.kind === 'pages') {
      body = urlset(pagesEntries(await sanityQuery(SANITY_UNDATED), now));
      ttl = TTL.pages;
    } else if (route.kind === 'news') {
      const since = new Date(now.getTime() - NEWS_HOURS * 60 * MIN * 1000);
      body = newsSitemap(await sanityQuery(SANITY_NEWS, { since: since.toISOString(), now: now.toISOString() }));
      ttl = TTL.news;
    } else {
      const { start, end } = yearRange(route.year);
      const [sanity, archive] = await Promise.all([
        sanityQuery(SANITY_YEAR, { start: start.toISOString(), end: end.toISOString() }),
        archiveYear(start, end),
      ]);
      body = urlset(yearEntries(sanity, archive));
      ttl = route.year === today(now).y ? TTL.currentYear : TTL.pastYear;
    }
    console.log(`sitemap 200 ${Date.now() - started}ms ${pathname}`);
    return xml(body, 200, ttl);
  } catch (err) {
    console.error(`sitemap 503 ${Date.now() - started}ms ${pathname}:`, err && err.message);
    return xml('<?xml version="1.0" encoding="UTF-8"?>\n<error>temporarily unavailable</error>\n', 503, 0);
  }
};

export const config = { path: ['/sitemap.xml', '/sitemaps/*'] };
