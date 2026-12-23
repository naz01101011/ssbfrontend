// Serves the SPA shell with real metadata, so crawlers and link-preview
// scrapers (Facebook etc.) see it without running JavaScript:
//  - /stiri/<slug>: the article's title, description, canonical, Open Graph
//    tags, NewsArticle structured data and the article text itself - from
//    Sanity, or else from the article archive (MariaDB, /api/archive/...);
//    a real 404 only when neither has it
//  - /arhiva, /arhiva/YYYY/MM, /arhiva/YYYY/MM/DD: title, description,
//    canonical and real links to the months / days / articles (Sanity and the
//    archive, merged); a 404 for a date that is not a page
//  - /despre-noi, /politica-editoriala (text from Sanity; 404 until it
//    exists) and /echipa (the team, with Person structured data)
//  - /, /stiri, /contact, /cookies, /confidentialitate: their title,
//    description, canonical and Open Graph tags; the home page also gets the
//    latest headlines as links, and organization structured data
// The React app then takes over as usual.
//
// Edge function invocations are limited on the Free plan (1M per month; at
// the limit every site on the account is paused), so:
//  - the paths are limited to the ones above
//  - responses are cached at the edge; cached responses are not invocations
//  - any error falls back to the plain shell, never to an error page
//  - every invocation logs one line (Netlify > Cloud compute > Edge Function
//    logs), so invocations can be counted without the billing page
import type { ArchiveArticle, ArchivePage, ListItem, NewsroomDoc, SanityPost, TeamMember } from './lib/meta.ts';
import { parseArchivePath, rangeOf } from '../../src/archiveDates.mjs';
import {
  archiveApiPath,
  archiveListApiPath,
  archiveListUrl,
  archiveTags,
  mergeArchiveLists,
  archiveListMarkup,
  isNewsroomPath,
  newsroomPageUrl,
  newsroomTags,
  newsroomTextMarkup,
  teamMarkup,
  teamStructuredData,
  teamUrl,
  archiveArticleTags,
  archiveRootMarkup,
  articleRootMarkup,
  articleTags,
  headlineMarkup,
  injectIntoRoot,
  injectIntoShell,
  isArchivePath,
  latestUrl,
  notFoundTags,
  sanityUrl,
  slugFromPath,
  staticTags,
} from './lib/meta.ts';
import type { Headline } from './lib/meta.ts';

type Context = { next: () => Promise<Response> };

const ARTICLE_TTL = 6 * 60 * 60; // seconds
const NOT_FOUND_TTL = 5 * 60; // short, so a newly published article appears quickly
const HOME_TTL = 5 * 60; // headlines change through the day
const HOME_FALLBACK_TTL = 60; // Sanity was unreachable: try again soon
const STATIC_TTL = 24 * 60 * 60; // changes only with a deploy, which clears the cache
const NEWSROOM_TTL = 60 * 60; // edited rarely, in the studio
const ARCHIVE_PAGE_TTL = 7 * 24 * 60 * 60; // a day or month that is over hardly changes
const SANITY_TIMEOUT_MS = 2500;

// Whether the archive database is set up (the same check as the archive
// function's isConfigured). Until it is, the archive is never asked: every
// call would be a Netlify Function invocation that can only answer "nothing".
const env = (name: string): string | undefined =>
  (globalThis as { Netlify?: { env: { get: (n: string) => string | undefined } } }).Netlify?.env.get(name);
const archiveOn = (): boolean => Boolean(env('ARCHIVE_DB_NAME') && (env('ARCHIVE_DB_HOST') || env('ARCHIVE_DB_SOCKET')));

const respond = (html: string, status: number, ttl: number): Response =>
  new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      // browsers always revalidate; only the edge keeps a copy
      'cache-control': 'public, max-age=0, must-revalidate',
      'netlify-cdn-cache-control': `public, s-maxage=${ttl}`,
      // Query strings are part of the cache key by default, and Facebook adds a
      // unique ?fbclid= to every shared link. These pages do not depend on any
      // query parameter, so vary only on one that never occurs.
      'netlify-vary': 'query=_unused',
    },
  });

const fetchJson = async (url: string) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(SANITY_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Sanity responded ${res.status}`);
  return (await res.json()).result;
};

// The archive API (a Netlify Function on this site). An article, null when it
// does not exist (404), or 'unavailable' for any other failure.
const fetchArchive = async (url: URL): Promise<ArchiveArticle | null | 'unavailable'> => {
  try {
    const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(SANITY_TIMEOUT_MS) });
    if (res.status === 404) return null;
    if (!res.ok) return 'unavailable';
    const a = (await res.json()) as ArchiveArticle;
    return a && a._id && a.title ? a : null;
  } catch {
    return 'unavailable';
  }
};

// The archive API's list of articles in [start, end); 'unavailable' on failure
const fetchArchiveList = async (url: URL): Promise<ListItem[] | 'unavailable'> => {
  try {
    const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(SANITY_TIMEOUT_MS) });
    if (!res.ok) return 'unavailable';
    const list = await res.json();
    return Array.isArray(list) ? list : 'unavailable';
  } catch {
    return 'unavailable';
  }
};

const archivePage = async (request: Request, html: string, pathname: string, ms: () => string): Promise<Response> => {
  const now = new Date();
  const page = parseArchivePath(pathname, now) as ArchivePage | null;
  if (!page) {
    const { title, tags } = notFoundTags('Pagină negăsită – Știri de Sibiu');
    console.log(`page-meta 404 archive ${ms()} ${pathname.slice(0, 120)}`);
    return respond(injectIntoShell(html, title, tags), 404, NOT_FOUND_TTL);
  }
  if (page.kind === 'index') {
    const { title, tags } = archiveTags(page, false);
    console.log(`page-meta 200 archive-index ${ms()}`);
    return respond(injectIntoRoot(injectIntoShell(html, title, tags), archiveListMarkup(page, [], now)), 200, STATIC_TTL);
  }

  const { start, end } = rangeOf(page);
  const archived: Promise<ListItem[] | 'unavailable'> = archiveOn()
    ? fetchArchiveList(new URL(archiveListApiPath(start, end), request.url))
    : Promise.resolve([]);
  let sanity: ListItem[];
  try {
    sanity = (await fetchJson(archiveListUrl(start, end))) ?? [];
  } catch (err) {
    // tags only, and not for long: the list would be incomplete
    console.error(`page-meta archive list failed ${ms()}:`, err);
    const { title, tags } = archiveTags(page, false);
    return respond(injectIntoShell(html, title, tags), 200, HOME_FALLBACK_TTL);
  }
  const a = await archived;
  const articles = mergeArchiveLists(sanity, a === 'unavailable' ? [] : a);
  // the current day/month still changes; one that ended over a day ago hardly does
  const settled = end.getTime() < now.getTime() - 24 * 60 * 60 * 1000;
  const ttl = a === 'unavailable' ? HOME_FALLBACK_TTL : settled ? ARCHIVE_PAGE_TTL : HOME_TTL;
  const { title, tags } = archiveTags(page, articles.length === 0);
  console.log(`page-meta 200 archive-${page.kind} ${ms()} ${pathname} ${articles.length} articles${a === 'unavailable' ? ' (archive unavailable)' : ''}`);
  return respond(injectIntoRoot(injectIntoShell(html, title, tags), archiveListMarkup(page, articles, now)), 200, ttl);
};

const newsroomPage = async (html: string, path: string, ms: () => string): Promise<Response> => {
  try {
    if (path === '/echipa') {
      const team: TeamMember[] = ((await fetchJson(teamUrl())) ?? []).filter((m: TeamMember) => m?.name?.trim());
      const { title, tags } = newsroomTags(path, team.length === 0);
      const head = team.length ? `${tags}\n    ${teamStructuredData(team)}` : tags;
      console.log(`page-meta 200 ${ms()} ${path} ${team.length} members`);
      return respond(injectIntoRoot(injectIntoShell(html, title, head), team.length ? teamMarkup(team) : ''), 200, NEWSROOM_TTL);
    }
    const doc: NewsroomDoc | null = await fetchJson(newsroomPageUrl(path));
    if (!doc || !doc.title) {
      const { title, tags } = notFoundTags('Pagină negăsită – Știri de Sibiu');
      console.log(`page-meta 404 ${ms()} ${path} (no text in Sanity yet)`);
      return respond(injectIntoShell(html, title, tags), 404, NOT_FOUND_TTL);
    }
    const { title, tags } = newsroomTags(path);
    console.log(`page-meta 200 ${ms()} ${path}`);
    return respond(injectIntoRoot(injectIntoShell(html, title, tags), newsroomTextMarkup(doc)), 200, NEWSROOM_TTL);
  } catch (err) {
    // tags only, and not for long
    console.error(`page-meta ${path} failed ${ms()}:`, err);
    const { title, tags } = newsroomTags(path);
    return respond(injectIntoShell(html, title, tags), 200, HOME_FALLBACK_TTL);
  }
};

export default async (request: Request, context: Context): Promise<Response> => {
  const started = Date.now();
  const ms = () => `${Date.now() - started}ms`;
  const shell = await context.next();
  if (!shell.ok || !(shell.headers.get('content-type') ?? '').includes('text/html')) {
    console.log(`page-meta passthrough ${shell.status} ${ms()}`);
    return shell;
  }
  const html = await shell.text();
  const plainShell = () => new Response(html, { status: shell.status, headers: shell.headers });

  try {
    const pathname = new URL(request.url).pathname;

    const bare = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
    if (isNewsroomPath(bare)) {
      return await newsroomPage(html, bare, ms);
    }

    if (pathname === '/arhiva' || pathname.startsWith('/arhiva/')) {
      return await archivePage(request, html, pathname, ms);
    }

    if (isArchivePath(pathname)) {
      console.log(`page-meta archive passthrough ${ms()}`);
      return plainShell();
    }

    // home, archive and the static pages
    const page = staticTags(pathname);
    if (page) {
      let body = injectIntoShell(html, page.title, page.tags);
      let ttl = STATIC_TTL;
      let note = '';
      if (pathname === '/') {
        try {
          const posts: Headline[] = (await fetchJson(latestUrl())) ?? [];
          body = injectIntoRoot(body, headlineMarkup(posts));
          ttl = HOME_TTL;
          note = ` ${posts.length} headlines`;
        } catch (err) {
          // still worth serving the tags; just do not keep it long
          console.error(`page-meta home headlines failed ${ms()}:`, err);
          ttl = HOME_FALLBACK_TTL;
          note = ' no headlines';
        }
      }
      console.log(`page-meta 200 ${ms()} ${pathname}${note}`);
      return respond(body, 200, ttl);
    }

    // articles
    const slug = slugFromPath(pathname);

    if (slug === null) {
      const { title, tags } = notFoundTags();
      console.log(`page-meta 404 bad-path ${ms()} ${pathname.slice(0, 120)}`);
      return respond(injectIntoShell(html, title, tags), 404, NOT_FOUND_TTL);
    }

    // Sanity first; the archive (a function invocation) only for what Sanity
    // doesn't have
    const post: SanityPost | null = await fetchJson(sanityUrl(slug));

    if (!post || !post.title) {
      const a = archiveOn() ? await fetchArchive(new URL(archiveApiPath(slug), request.url)) : null;
      if (a === 'unavailable') {
        // can't tell whether the article exists: never claim it doesn't
        console.log(`page-meta archive-unavailable passthrough ${ms()} ${slug}`);
        return plainShell();
      }
      if (a) {
        const { title, tags } = archiveArticleTags(slug, a);
        const withBody = injectIntoRoot(injectIntoShell(html, title, tags), archiveRootMarkup(a));
        console.log(`page-meta 200 archive ${ms()} ${slug}`);
        return respond(withBody, 200, ARTICLE_TTL);
      }
      const { title, tags } = notFoundTags();
      console.log(`page-meta 404 ${ms()} ${slug}`);
      return respond(injectIntoShell(html, title, tags), 404, NOT_FOUND_TTL);
    }

    const { title, tags } = articleTags(slug, post);
    const withBody = injectIntoRoot(injectIntoShell(html, title, tags), articleRootMarkup(post));
    console.log(`page-meta 200 ${ms()} ${slug}`);
    return respond(withBody, 200, ARTICLE_TTL);
  } catch (err) {
    console.error(`page-meta fallback ${ms()}:`, err);
    return plainShell();
  }
};

export const config = {
  path: [
    '/', '/stiri', '/stiri/*', '/arhiva', '/arhiva/*', '/contact', '/cookies', '/confidentialitate',
    '/despre-noi', '/echipa', '/politica-editoriala',
  ],
  cache: 'manual',
};
