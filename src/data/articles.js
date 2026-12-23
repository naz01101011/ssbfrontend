// One place that reads articles from both sources:
//   - Sanity: the live, editable articles
//   - the archive (MariaDB, via /api/archive/*): older articles, including
//     those no longer in Sanity
// Callers get one list / one article and don't need to know where it came from.
// An article in both sources is the same article (same _id); Sanity's copy wins.
import Client from '../components/Client';

const ARCHIVE_TIMEOUT_MS = 6000;

// Set at build time (vite.config.mjs): whether the archive database is
// configured. Until it is, the archive is never asked - each call would be a
// Netlify Function invocation that can only answer "nothing".
export const ARCHIVE_ON = import.meta.env.VITE_ARCHIVE_ON === 'true';

// GET /api/archive/<path>; null when not found, the archive is not configured,
// or anything fails - the site keeps working on Sanity alone.
export const archiveFetch = async (path) => {
  if (!ARCHIVE_ON) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ARCHIVE_TIMEOUT_MS);
  try {
    const res = await fetch('/api/archive/' + path, {
      headers: { accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

const byNewest = (a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || '');

// Merge two lists of { _id, slug, publishedAt, ... }: Sanity entries first,
// archive entries only when their _id and slug are not already there.
export const mergeLists = (sanity, archive) => {
  const ids = new Set(sanity.map((p) => p._id));
  const slugs = new Set(sanity.map((p) => p.slug));
  const extra = (archive || []).filter((p) => !ids.has(p._id) && !slugs.has(p.slug));
  return [...sanity.map((p) => ({ ...p, source: 'sanity' })), ...extra].sort(byNewest);
};

const SANITY_ARTICLE =
  '*[_type == "post" && slug.current == $slug]{ _id, title, mainImage, publishedAt, "categ": categories[0]->title, body, excerpt}';

// { source: 'sanity', ...sanity fields } | { source: 'archive', ...archive fields } | null
export const getArticle = async (slug) => {
  // Sanity first; the archive (a function invocation) only if Sanity has nothing
  const res = await Client.fetch(SANITY_ARTICLE, { slug });
  if (res && res.length) return { ...res[0], source: 'sanity' };
  const a = await archiveFetch('article/' + encodeURIComponent(slug));
  return a && a._id ? a : null;
};

const LIST_FIELDS =
  '{ _id, title, publishedAt, "categ": categories[0]->title, "authorName": authors[0].author->name, "slug": slug.current}';

export const getArticlesBetween = async (start, end) => {
  const params = new URLSearchParams({ start: start.toISOString(), end: end.toISOString() });
  const [sanity, archive] = await Promise.all([
    Client.fetch(
      `*[_type == "post" && publishedAt >= $start && publishedAt < $end] | order(publishedAt desc) ${LIST_FIELDS}`,
      { start: start.toISOString(), end: end.toISOString() }
    ),
    archiveFetch('day?' + params),
  ]);
  return mergeLists(sanity || [], archive);
};

export const SEARCH_LIMIT = 20;

// The search term's words: split on spaces, only ones with a letter or digit,
// no repeats, at most 8 (same rule as the archive API, netlify/functions/lib/archive-db.mjs)
export const searchWords = (term) =>
  [...new Set(String(term || '').toLowerCase().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)))].slice(0, 8);

// Titles containing every word of the term, in any order. Sanity's `match` with
// a list needs all of its patterns; it ignores case but not diacritics.
export const searchArticles = async (term) => {
  const t = term.trim();
  const words = searchWords(t);
  if (!words.length) return [];
  const [sanity, archive] = await Promise.all([
    Client.fetch(
      `*[_type == "post" && defined(publishedAt) && title match $patterns] | order(publishedAt desc) ${LIST_FIELDS}[0...${SEARCH_LIMIT}]`,
      { patterns: words.map((w) => '*' + w + '*') }
    ).catch(() => []),
    archiveFetch('search?' + new URLSearchParams({ q: t })),
  ]);
  return mergeLists(sanity || [], archive).slice(0, SEARCH_LIMIT);
};
