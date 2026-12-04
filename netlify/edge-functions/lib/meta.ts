// Pure helpers for the article edge function. No Deno- or Netlify-specific
// APIs here, so they can be tested with plain Node (`yarn test:edge`).

import {
  archivePageMeta, archiveYears, dayOf, dayPathOf, formatDay, formatMonth, groupByDay, neighbours, pathOf,
} from '../../../src/archiveDates.mjs';
import { NEWSROOM_PAGES, ORGANIZATION_POLICIES, PAGE_QUERY, TEAM_QUERY, teamJsonLd } from '../../../src/newsroom.mjs';

export const SITE = 'https://www.stiridesibiu.ro';
export const SANITY_PROJECT = 'w58sh5v7';
export const SANITY_DATASET = 'production';

export type SanityPost = {
  title?: string;
  publishedAt?: string;
  _updatedAt?: string;
  excerpt?: Block[];
  firstBlock?: Block;
  body?: PortableBlock[];
  section?: string | null;
  authors?: (string | null)[] | null;
  img?: {
    asset?: { _ref?: string };
    hotspot?: { x: number; y: number };
  };
};

type Block = { children?: { text?: string }[] };

export const escapeHtml = (s: string): string =>
  s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const blockText = (b?: Block): string =>
  (b?.children ?? [])
    .map((c) => c.text ?? '')
    .join('')
    .replace(/\s+/g, ' ')
    .trim();

export const describe = (post: SanityPost, max = 200): string => {
  const text = blockText(post.excerpt?.[0]) || blockText(post.firstBlock);
  if (text.length <= max) return text;
  return text.slice(0, max).replace(/\s+\S*$/, '') + '…';
};

type ImageSource = { asset?: { _ref?: string }; hotspot?: { x: number; y: number } } | undefined;

// "image-<id>-<width>x<height>-<ext>" -> CDN URL, with the editor's focal point
export const imageUrlWith = (img: ImageSource, size: Record<string, string>): string => {
  const m = /^image-([a-f0-9]+)-(\d+x\d+)-([a-z0-9]+)$/i.exec(img?.asset?._ref ?? '');
  if (!m) return '';
  const params = new URLSearchParams({ ...size, q: '60', auto: 'format' });
  if (img?.hotspot && size.h) {
    params.set('crop', 'focalpoint');
    params.set('fp-x', String(img.hotspot.x));
    params.set('fp-y', String(img.hotspot.y));
  }
  return `https://cdn.sanity.io/images/${SANITY_PROJECT}/${SANITY_DATASET}/${m[1]}-${m[2]}.${m[3]}?${params}`;
};

export const imageUrl = (img: ImageSource, w = 1200, h = 630): string =>
  imageUrlWith(img, { w: String(w), h: String(h), fit: 'crop' });

// <title> of an article: the headline, plus the site name when the result still
// fits in a search result (Google shows ~60 characters). og:title stays the bare
// headline. src/edgeMeta.js has the same rule for the app; meta.test.ts checks.
export const TITLE_SUFFIX = ' – Știri de Sibiu';
export const TITLE_MAX = 65;
export const pageTitle = (headline: string): string => {
  const h = headline.trim();
  return h && h.length + TITLE_SUFFIX.length <= TITLE_MAX ? h + TITLE_SUFFIX : h;
};

export const articleUrl = (slug: string): string => `${SITE}/stiri/${encodeURIComponent(slug)}`;

// Injected tags carry data-edge so the app can remove them once it has put its
// own tags in place (see src/edgeMeta.js). react-helmet-async v3 on React 19
// only adds tags; it never replaces ones that came with the HTML.
const tag = (html: string): string => html.replace(/^<(\w+)/, '<$1 data-edge="1"');

export const articleTags = (slug: string, post: SanityPost): { title: string; tags: string } => {
  const title = (post.title ?? '').trim();
  const description = describe(post);
  const url = articleUrl(slug);
  const image = imageUrl(post.img);
  const t = [
    description && `<meta name="description" content="${escapeHtml(description)}" />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    `<meta property="og:type" content="article" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    description && `<meta property="og:description" content="${escapeHtml(description)}" />`,
    image && `<meta property="og:image" content="${escapeHtml(image)}" />`,
    image && `<meta property="og:image:width" content="1200" />`,
    image && `<meta property="og:image:height" content="630" />`,
    post.publishedAt && `<meta property="article:published_time" content="${escapeHtml(post.publishedAt)}" />`,
    post._updatedAt && `<meta property="article:modified_time" content="${escapeHtml(post._updatedAt)}" />`,
    post.section && `<meta property="article:section" content="${escapeHtml(post.section)}" />`,
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}" />`,
  ]
    .filter(Boolean)
    .map((x) => tag(x as string));
  t.push(articleJsonLd(slug, post));
  return { title: pageTitle(title), tags: t.join('\n    ') };
};

export const notFoundTags = (title = 'Articol negăsit'): { title: string; tags: string } => ({
  title,
  tags: tag('<meta name="robots" content="noindex" />'),
});

// Replace the shell's <title> and add our tags at the end of <head>.
export const injectIntoShell = (html: string, title: string, tags: string): string =>
  html
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title data-edge="1">${escapeHtml(title)}</title>`)
    .replace('</head>', () => `    ${tags}\n</head>`);

// "/stiri/" and "/stiri//": the archive page, which the router also serves
// for a trailing slash. Not an article, and not an error.
export const isArchivePath = (pathname: string): boolean => /^\/stiri\/+$/.test(pathname);

// "/stiri/some-slug" -> "some-slug"; null when the path is not a single segment
export const slugFromPath = (pathname: string): string | null => {
  const m = /^\/stiri\/([^/]+)\/?$/.exec(pathname);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
};

export const POST_QUERY =
  '*[slug.current == $slug][0]{ title, publishedAt, _updatedAt, excerpt, body, "firstBlock": body[0], "img": mainImage{ asset, hotspot }, "section": categories[0]->title, "authors": authors[].author->name }';

export const sanityUrl = (slug: string): string => {
  const u = new URL(`https://${SANITY_PROJECT}.apicdn.sanity.io/v2024-01-01/data/query/${SANITY_DATASET}`);
  u.searchParams.set('query', POST_QUERY);
  u.searchParams.set('$slug', JSON.stringify(slug));
  return u.toString();
};

// ---- Pages other than articles -------------------------------------------

export type StaticPage = { title: string; description: string; canonical: string };

// Must match the <Helmet> in the matching src/pages/*.jsx; meta.test.ts checks.
export const STATIC_PAGES: Record<string, StaticPage> = {
  '/': {
    title: 'Știri de Sibiu – știri locale din județul Sibiu',
    description:
      'Cele mai importante știri din Sibiu și din județul Sibiu, oferite cu respect pentru etica și deontologia jurnalistică.',
    canonical: 'https://www.stiridesibiu.ro',
  },
  '/stiri': {
    title: 'Știrile de azi – Știri de Sibiu',
    description: 'Toate știrile publicate azi de Știri de Sibiu. Alege o zi din calendar pentru știrile din arhivă.',
    canonical: 'https://www.stiridesibiu.ro/stiri',
  },
  '/contact': {
    title: 'Contact Știri de Sibiu',
    description: 'Contactează-ne pentru orice nelămurire, sugestie sau întrebare.',
    canonical: 'https://www.stiridesibiu.ro/contact',
  },
  '/cookies': {
    title: 'Politica de cookies – Știri de Sibiu',
    description: 'Politica de cookies a site-ului Știri de Sibiu',
    canonical: 'https://www.stiridesibiu.ro/cookies',
  },
  '/confidentialitate': {
    title: 'Politica de confidențialitate – Știri de Sibiu',
    description: 'Politica de confidențialitate a site-ului Știri de Sibiu',
    canonical: 'https://www.stiridesibiu.ro/confidentialitate',
  },
};

export const HOME_HEADING = 'Știri de Sibiu – cele mai noi știri din județul Sibiu';

// JSON-LD is embedded in a <script>: keep "<" out of it
// data-edge-ld: unlike data-edge tags, these stay when the app takes over (a
// crawler that renders the page should still see them) and are only removed
// when the visitor navigates to another page within the app.
const jsonLd = (data: unknown): string =>
  `<script type="application/ld+json" data-edge-ld="1">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

const HOME_JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'NewsMediaOrganization',
      '@id': `${SITE}/#organization`,
      name: 'Știri de Sibiu',
      legalName: 'CONSAF NEW SRL',
      url: `${SITE}/`,
      logo: { '@type': 'ImageObject', url: `${SITE}/logo512.png`, width: 512, height: 512 },
      email: 'redactie@stiridesibiu.ro',
      telephone: '+40746773513',
      ...ORGANIZATION_POLICIES,
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE}/#website`,
      name: 'Știri de Sibiu',
      url: `${SITE}/`,
      inLanguage: 'ro',
      publisher: { '@id': `${SITE}/#organization` },
    },
  ],
};

export const staticTags = (path: string): { title: string; tags: string } | null => {
  const page = STATIC_PAGES[path];
  if (!page) return null;
  const t = [
    `<meta name="description" content="${escapeHtml(page.description)}" />`,
    `<link rel="canonical" href="${escapeHtml(page.canonical)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${escapeHtml(page.canonical)}" />`,
    `<meta property="og:title" content="${escapeHtml(page.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(page.description)}" />`,
    `<meta property="og:image" content="${SITE}/logo512.png" />`,
    `<meta property="og:image:width" content="512" />`,
    `<meta property="og:image:height" content="512" />`,
    `<meta name="twitter:card" content="summary" />`,
  ].map(tag);
  // site-wide, so it is not removed when the visitor navigates (no data-edge)
  if (path === '/') t.push(jsonLd(HOME_JSON_LD));
  return { title: page.title, tags: t.join('\n    ') };
};

export type Headline = { title?: string; slug?: string };

// Real links for crawlers, inside #root. Visually hidden so visitors never see
// an unstyled list before the app renders; React replaces #root's content.
export const headlineMarkup = (posts: Headline[]): string => {
  const items = posts
    .filter((p) => p.title?.trim() && p.slug)
    .map((p) => `<li><a href="/stiri/${encodeURIComponent(p.slug!)}">${escapeHtml(p.title!.trim())}</a></li>`)
    .join('');
  return `<div class="sr-only"><h1>${escapeHtml(HOME_HEADING)}</h1><h2>Ultimele știri</h2><ul>${items}</ul></div>`;
};

export const injectIntoRoot = (html: string, markup: string): string =>
  html.replace('<div id="root"></div>', () => `<div id="root">${markup}</div>`);

export const LATEST_QUERY =
  '*[_type == "post" && defined(publishedAt)] | order(publishedAt desc) [0...20] { title, "slug": slug.current }';

export const latestUrl = (): string => {
  const u = new URL(`https://${SANITY_PROJECT}.apicdn.sanity.io/v2024-01-01/data/query/${SANITY_DATASET}`);
  u.searchParams.set('query', LATEST_QUERY);
  return u.toString();
};

// ---- Article body and structured data -------------------------------------

export type PortableSpan = { _type?: string; text?: string; marks?: string[] };
export type PortableBlock = {
  _type?: string;
  style?: string;
  listItem?: string;
  level?: number;
  children?: PortableSpan[];
  markDefs?: { _key?: string; _type?: string; href?: string }[];
  // mainImage
  asset?: { _ref?: string };
  hotspot?: { x: number; y: number };
  alt?: string;
  caption?: string;
  // youtube / fbvideo
  url?: string;
};

const MAX_BODY_HTML = 200_000; // characters; protects the response size

// Only these may appear in an href; everything else is dropped (no javascript:)
const safeHref = (href?: string): string | null =>
  href && /^(https?:\/\/|mailto:|tel:|\/(?!\/))/i.test(href.trim()) ? href.trim() : null;

const renderSpans = (block: PortableBlock): string => {
  const links = new Map((block.markDefs ?? []).filter((d) => d._type === 'link').map((d) => [d._key, d.href]));
  return (block.children ?? [])
    .map((span) => {
      let html = escapeHtml(span.text ?? '').replace(/\n/g, '<br />');
      for (const mark of span.marks ?? []) {
        if (mark === 'strong') html = `<strong>${html}</strong>`;
        else if (mark === 'em') html = `<em>${html}</em>`;
        else if (links.has(mark)) {
          const href = safeHref(links.get(mark));
          if (href) html = `<a href="${escapeHtml(href)}">${html}</a>`;
        }
      }
      return html;
    })
    .join('');
};

const plainText = (block: PortableBlock): string =>
  (block.children ?? []).map((c) => c.text ?? '').join('').trim();

const HEADINGS: Record<string, string> = { h1: 'h2', h2: 'h2', h3: 'h3', h4: 'h4', h5: 'h4', h6: 'h4' };

// A small Portable Text -> HTML renderer for the block types this site uses:
// paragraphs, headings, bullet/numbered lists (two levels), bold/italic/links,
// images, and video links. Anything else is skipped.
export const portableTextToHtml = (blocks: PortableBlock[] | null | undefined): string => {
  const out: string[] = [];
  const open: { tag: 'ul' | 'ol'; level: number }[] = []; // stack of open lists
  const closeLists = (downTo: number) => {
    while (open.length > downTo) out.push(`</li></${open.pop()!.tag}>`);
  };

  for (const block of blocks ?? []) {
    if (out.join('').length > MAX_BODY_HTML) break;

    if (block._type === 'block' && block.listItem) {
      if (!plainText(block)) continue;
      const tag = block.listItem === 'number' ? 'ol' : 'ul';
      const level = block.level && block.level > 0 ? block.level : 1;
      // leave deeper lists, then close a sibling of a different kind
      while (open.length && open[open.length - 1].level > level) out.push(`</li></${open.pop()!.tag}>`);
      const top = open[open.length - 1];
      if (top && top.level === level && top.tag === tag) out.push('</li>');
      else if (top && top.level === level) {
        out.push(`</li></${open.pop()!.tag}>`);
        out.push(`<${tag}>`);
        open.push({ tag, level });
      } else {
        out.push(`<${tag}>`);
        open.push({ tag, level });
      }
      out.push(`<li>${renderSpans(block)}`);
      continue;
    }

    closeLists(0);

    if (block._type === 'block') {
      if (!plainText(block)) continue;
      const style = block.style ?? 'normal';
      if (style === 'blockquote') out.push(`<blockquote><p>${renderSpans(block)}</p></blockquote>`);
      else if (HEADINGS[style]) out.push(`<${HEADINGS[style]}>${renderSpans(block)}</${HEADINGS[style]}>`);
      else out.push(`<p>${renderSpans(block)}</p>`);
    } else if (block._type === 'mainImage') {
      const src = imageUrlWith({ asset: block.asset }, { w: '900' });
      if (!src) continue;
      out.push(
        `<figure><img src="${escapeHtml(src)}" alt="${escapeHtml((block.alt ?? '').trim())}" loading="lazy" />` +
          (block.caption?.trim() ? `<figcaption>${escapeHtml(block.caption.trim())}</figcaption>` : '') +
          `</figure>`
      );
    } else if (block._type === 'youtube' || block._type === 'fbvideo' || block._type === 'facebookVideo') {
      const href = safeHref(block.url);
      if (href && /^https?:/i.test(href)) out.push(`<p><a href="${escapeHtml(href)}">Video: ${escapeHtml(href)}</a></p>`);
    }
  }
  closeLists(0);
  return out.join('');
};

const articleSizes = [
  { w: '1200', h: '675' }, // 16:9
  { w: '1200', h: '900' }, // 4:3
  { w: '1200', h: '1200' }, // 1:1
];

export const articleJsonLd = (slug: string, post: SanityPost): string => {
  const description = describe(post);
  const authors = (post.authors ?? []).filter((a): a is string => !!a?.trim());
  const images = articleSizes
    .map((s) => imageUrlWith(post.img, { ...s, fit: 'crop' }))
    .filter(Boolean);
  return jsonLd({
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    mainEntityOfPage: { '@type': 'WebPage', '@id': articleUrl(slug) },
    headline: (post.title ?? '').trim().slice(0, 110),
    ...(description && { description }),
    ...(images.length && { image: images }),
    ...(post.publishedAt && { datePublished: post.publishedAt }),
    dateModified: post._updatedAt ?? post.publishedAt,
    // most posts have no author recorded, so the publisher is the author then
    author: authors.length
      ? authors.map((name) => ({ '@type': 'Person', name: name.trim() }))
      : { '@type': 'Organization', name: 'Știri de Sibiu', url: `${SITE}/` },
    publisher: {
      '@type': 'NewsMediaOrganization',
      name: 'Știri de Sibiu',
      url: `${SITE}/`,
      logo: { '@type': 'ImageObject', url: `${SITE}/logo512.png`, width: 512, height: 512 },
    },
    inLanguage: 'ro',
    isAccessibleForFree: true,
    ...(post.section && { articleSection: post.section }),
  });
};

// Real text for crawlers, inside #root. Visually hidden so visitors never see
// it unstyled before the app renders; React replaces #root's content.
export const articleRootMarkup = (post: SanityPost): string =>
  `<article class="sr-only"><h1>${escapeHtml((post.title ?? '').trim())}</h1>${portableTextToHtml(post.body)}${articleDayLink(post.publishedAt)}</article>`;

// ---- Archive articles (MariaDB, via /api/archive/article/<slug>) ----------
// Articles no longer (or not only) in Sanity. Same tags, structured data and
// crawler markup as Sanity articles; the image is served as stored, so its
// real size is reported instead of the 1200x630 crop.

export type ArchiveArticle = {
  _id?: string;
  title?: string;
  slug?: string;
  publishedAt?: string;
  updatedAt?: string | null;
  description?: string;
  bodyHtml?: string;
  // url/width/height: web-sized copy; og*: 1200x630 link-preview copy (JPEG), when present
  mainImage?: { url: string; width: number; height: number; alt?: string; ogUrl?: string | null; ogWidth?: number | null; ogHeight?: number | null } | null;
  categ?: string | null;
  authors?: string[];
};

export const archiveApiPath = (slug: string): string => `/api/archive/article/${encodeURIComponent(slug)}`;

// the image for link previews: the 1200x630 copy when there is one, else the web copy
const previewImage = (a: ArchiveArticle): { url: string; width: number; height: number } | null => {
  const m = a.mainImage;
  if (!m) return null;
  return m.ogUrl && m.ogWidth && m.ogHeight ? { url: m.ogUrl, width: m.ogWidth, height: m.ogHeight } : { url: m.url, width: m.width, height: m.height };
};

export const archiveArticleTags = (slug: string, a: ArchiveArticle): { title: string; tags: string } => {
  const title = (a.title ?? '').trim();
  const description = (a.description ?? '').trim();
  const url = articleUrl(slug);
  const img = previewImage(a);
  const t = [
    description && `<meta name="description" content="${escapeHtml(description)}" />`,
    `<link rel="canonical" href="${escapeHtml(url)}" />`,
    `<meta property="og:type" content="article" />`,
    `<meta property="og:url" content="${escapeHtml(url)}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    description && `<meta property="og:description" content="${escapeHtml(description)}" />`,
    img && `<meta property="og:image" content="${escapeHtml(img.url)}" />`,
    img && `<meta property="og:image:width" content="${Number(img.width)}" />`,
    img && `<meta property="og:image:height" content="${Number(img.height)}" />`,
    a.publishedAt && `<meta property="article:published_time" content="${escapeHtml(a.publishedAt)}" />`,
    a.updatedAt && `<meta property="article:modified_time" content="${escapeHtml(a.updatedAt)}" />`,
    a.categ && `<meta property="article:section" content="${escapeHtml(a.categ)}" />`,
    `<meta name="twitter:card" content="${img ? 'summary_large_image' : 'summary'}" />`,
  ]
    .filter(Boolean)
    .map((x) => tag(x as string));
  t.push(archiveJsonLd(slug, a));
  return { title: pageTitle(title), tags: t.join('\n    ') };
};

export const archiveJsonLd = (slug: string, a: ArchiveArticle): string => {
  const description = (a.description ?? '').trim();
  const authors = (a.authors ?? []).filter((x) => !!x?.trim());
  return jsonLd({
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    mainEntityOfPage: { '@type': 'WebPage', '@id': articleUrl(slug) },
    headline: (a.title ?? '').trim().slice(0, 110),
    ...(description && { description }),
    ...(a.mainImage && { image: [...new Set([a.mainImage.ogUrl, a.mainImage.url].filter(Boolean))] }),
    ...(a.publishedAt && { datePublished: a.publishedAt }),
    dateModified: a.updatedAt ?? a.publishedAt,
    author: authors.length
      ? authors.map((name) => ({ '@type': 'Person', name: name.trim() }))
      : { '@type': 'Organization', name: 'Știri de Sibiu', url: `${SITE}/` },
    publisher: {
      '@type': 'NewsMediaOrganization',
      name: 'Știri de Sibiu',
      url: `${SITE}/`,
      logo: { '@type': 'ImageObject', url: `${SITE}/logo512.png`, width: 512, height: 512 },
    },
    inLanguage: 'ro',
    isAccessibleForFree: true,
    ...(a.categ && { articleSection: a.categ }),
  });
};

// bodyHtml comes from our own converter (escaped text, safe links); capped like
// the Sanity body
export const archiveRootMarkup = (a: ArchiveArticle): string =>
  `<article class="sr-only"><h1>${escapeHtml((a.title ?? '').trim())}</h1>${(a.bodyHtml ?? '').slice(0, MAX_BODY_HTML)}${articleDayLink(a.publishedAt)}</article>`;

// ---- The browsable archive (/arhiva, /arhiva/YYYY/MM, /arhiva/YYYY/MM/DD) --
// URLs, ranges and titles come from src/archiveDates.mjs, shared with the app.

export type ArchivePage = { kind: 'index' } | { kind: 'month'; y: number; m: number } | { kind: 'day'; y: number; m: number; d: number };
export type ListItem = { _id?: string; title?: string; slug?: string; publishedAt?: string };

export const ARCHIVE_LIST_QUERY =
  '*[_type == "post" && defined(slug.current) && publishedAt >= $start && publishedAt < $end] | order(publishedAt desc) { _id, title, "slug": slug.current, publishedAt }';

export const archiveListUrl = (start: Date, end: Date): string => {
  const u = new URL(`https://${SANITY_PROJECT}.apicdn.sanity.io/v2024-01-01/data/query/${SANITY_DATASET}`);
  u.searchParams.set('query', ARCHIVE_LIST_QUERY);
  u.searchParams.set('$start', JSON.stringify(start.toISOString()));
  u.searchParams.set('$end', JSON.stringify(end.toISOString()));
  return u.toString();
};

export const archiveListApiPath = (start: Date, end: Date): string =>
  '/api/archive/day?' + new URLSearchParams({ start: start.toISOString(), end: end.toISOString() });

// Like mergeLists in src/data/articles.js: Sanity's copy wins (same _id or
// slug), newest first; entries without a title or slug are dropped.
export const mergeArchiveLists = (sanity: ListItem[], archive: ListItem[]): ListItem[] => {
  const ok = (p: ListItem) => !!(p.title?.trim() && p.slug);
  const s = sanity.filter(ok);
  const ids = new Set(s.map((p) => p._id));
  const slugs = new Set(s.map((p) => p.slug));
  const extra = archive.filter((p) => ok(p) && !ids.has(p._id) && !slugs.has(p.slug));
  return [...s, ...extra].sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
};

// An archive page with no articles is kept out of search results
export const archiveTags = (page: ArchivePage, empty: boolean): { title: string; tags: string } => {
  const meta = archivePageMeta(page);
  const t = [
    empty && '<meta name="robots" content="noindex" />',
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<link rel="canonical" href="${escapeHtml(meta.canonical)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${escapeHtml(meta.canonical)}" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:image" content="${SITE}/logo512.png" />`,
    `<meta name="twitter:card" content="summary" />`,
  ]
    .filter(Boolean)
    .map((x) => tag(x as string));
  return { title: meta.title, tags: t.join('\n    ') };
};

const articleLinks = (articles: ListItem[]): string =>
  `<ul>${articles
    .map((a) => `<li><a href="/stiri/${encodeURIComponent(a.slug!)}">${escapeHtml(a.title!.trim())}</a></li>`)
    .join('')}</ul>`;

const pageLink = (page: ArchivePage, text: string, rel?: string): string =>
  `<a href="${pathOf(page)}"${rel ? ` rel="${rel}"` : ''}>${escapeHtml(text)}</a>`;

const neighbourLinks = (page: ArchivePage, now: Date): string => {
  const { prev, next } = neighbours(page, now);
  const label = (p: ArchivePage) => (p.kind === 'day' ? formatDay(p) : p.kind === 'month' ? formatMonth(p) : '');
  const links = [prev && pageLink(prev, `← ${label(prev)}`, 'prev'), next && pageLink(next, `${label(next)} →`, 'next')].filter(Boolean);
  return links.length ? `<nav>${links.join(' ')}</nav>` : '';
};

// Real links for crawlers, inside #root; visually hidden like the home page's
export const archiveListMarkup = (page: ArchivePage, articles: ListItem[], now = new Date()): string => {
  const meta = archivePageMeta(page);
  let body = '';
  if (page.kind === 'index') {
    body = archiveYears(now)
      .map(({ y, months }) => `<h2>${y}</h2><ul>${months.map((m) => `<li>${pageLink({ kind: 'month', ...m }, formatMonth(m))}</li>`).join('')}</ul>`)
      .join('');
  } else if (page.kind === 'month') {
    body =
      neighbourLinks(page, now) +
      groupByDay(articles)
        .map((g: { day: { y: number; m: number; d: number }; articles: ListItem[] }) => `<h2>${pageLink({ kind: 'day', ...g.day }, formatDay(g.day))}</h2>${articleLinks(g.articles)}`)
        .join('');
  } else {
    body =
      neighbourLinks(page, now) +
      `<p>${pageLink({ kind: 'month', y: page.y, m: page.m }, `Toate știrile din ${formatMonth(page)}`)}</p>` +
      articleLinks(articles);
  }
  return `<div class="sr-only"><h1>${escapeHtml(meta.heading)}</h1>${body}<p>${pageLink({ kind: 'index' }, 'Arhiva pe ani și luni')}</p></div>`;
};

// Link from an article to the archive day it was published on
export const articleDayLink = (publishedAt?: string): string =>
  publishedAt ? `<p><a href="${dayPathOf(publishedAt)}">Alte știri din ${escapeHtml(formatDay(dayOf(publishedAt)))}</a></p>` : '';

// ---- Newsroom pages (/despre-noi, /politica-editoriala, /echipa) ----------
// Titles, queries and the team's structured data: src/newsroom.mjs, shared
// with the app.

export type NewsroomDoc = { title?: string; body?: PortableBlock[] };
export type TeamMember = { name: string; role?: string; slug?: string; image?: ImageSource; bio?: PortableBlock[] };

export const isNewsroomPath = (path: string): boolean => Object.hasOwn(NEWSROOM_PAGES, path);

const sanityQueryUrl = (query: string, params: Record<string, unknown> = {}): string => {
  const u = new URL(`https://${SANITY_PROJECT}.apicdn.sanity.io/v2024-01-01/data/query/${SANITY_DATASET}`);
  u.searchParams.set('query', query);
  for (const [k, v] of Object.entries(params)) u.searchParams.set('$' + k, JSON.stringify(v));
  return u.toString();
};
export const newsroomPageUrl = (path: string): string => sanityQueryUrl(PAGE_QUERY, { slug: NEWSROOM_PAGES[path].slug });
export const teamUrl = (): string => sanityQueryUrl(TEAM_QUERY);

// An empty team page is kept out of search results
export const newsroomTags = (path: string, empty = false): { title: string; tags: string } => {
  const page = NEWSROOM_PAGES[path];
  const url = SITE + path;
  const t = [
    empty && '<meta name="robots" content="noindex" />',
    `<meta name="description" content="${escapeHtml(page.description)}" />`,
    `<link rel="canonical" href="${url}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:title" content="${escapeHtml(page.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(page.description)}" />`,
    `<meta property="og:image" content="${SITE}/logo512.png" />`,
    `<meta name="twitter:card" content="summary" />`,
  ]
    .filter(Boolean)
    .map((x) => tag(x as string));
  return { title: page.title, tags: t.join('\n    ') };
};

export const newsroomTextMarkup = (doc: NewsroomDoc): string =>
  `<article class="sr-only"><h1>${escapeHtml((doc.title ?? '').trim())}</h1>${portableTextToHtml(doc.body)}</article>`;

const teamPhoto = (img: ImageSource): string => imageUrlWith(img, { w: '400', h: '400', fit: 'crop' });

export const teamStructuredData = (members: TeamMember[]): string => jsonLd(teamJsonLd(members, teamPhoto));

export const teamMarkup = (members: TeamMember[]): string =>
  `<div class="sr-only"><h1>Echipa</h1>${members
    .map(
      (m) =>
        `<section><h2>${escapeHtml(m.name.trim())}</h2>` +
        (m.role?.trim() ? `<p>${escapeHtml(m.role.trim())}</p>` : '') +
        portableTextToHtml(m.bio) +
        `</section>`
    )
    .join('')}<p><a href="/politica-editoriala">Politica editorială</a></p></div>`;
