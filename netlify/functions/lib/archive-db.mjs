// Read access to the article archive in MariaDB (built by
// ssbarchive/mariadb-import/sanity_to_mariadb.py). All SQL lives here, so the
// API can move to another host without touching the callers.
//
// Connection settings come from the environment:
//   ARCHIVE_DB_HOST, ARCHIVE_DB_PORT (3306), ARCHIVE_DB_USER, ARCHIVE_DB_PASSWORD,
//   ARCHIVE_DB_NAME, ARCHIVE_DB_SSL ("true" -> TLS with certificate check),
//   ARCHIVE_DB_SSL_CA (optional: the CA certificate the server's certificate is
//     checked against instead of the public CAs; PEM text, PEM with literal "\n",
//     or the PEM base64-encoded on one line),
//   ARCHIVE_DB_SOCKET (local development: unix socket instead of host/port)
import mysql from 'mysql2/promise';

let pool = null;

export const isConfigured = (env = process.env) =>
  Boolean(env.ARCHIVE_DB_NAME && (env.ARCHIVE_DB_HOST || env.ARCHIVE_DB_SOCKET));

// TLS options for mysql2: the certificate is always checked (host name included);
// with ARCHIVE_DB_SSL_CA, against that CA only (the archive DB uses a private CA)
export const sslOptions = (env = process.env) => {
  if (env.ARCHIVE_DB_SSL !== 'true') return undefined;
  const raw = (env.ARCHIVE_DB_SSL_CA || '').trim();
  if (!raw) return { rejectUnauthorized: true };
  const pem = raw.includes('-----BEGIN')
    ? raw.replace(/\\n/g, '\n')
    : Buffer.from(raw.replace(/\s+/g, ''), 'base64').toString('utf8');
  if (!pem.includes('-----BEGIN CERTIFICATE-----')) throw new Error('ARCHIVE_DB_SSL_CA is not a PEM certificate');
  return { rejectUnauthorized: true, ca: pem };
};

const getPool = () => {
  if (pool) return pool;
  const env = process.env;
  pool = mysql.createPool({
    ...(env.ARCHIVE_DB_SOCKET
      ? { socketPath: env.ARCHIVE_DB_SOCKET }
      : { host: env.ARCHIVE_DB_HOST, port: Number(env.ARCHIVE_DB_PORT || 3306) }),
    user: env.ARCHIVE_DB_USER,
    password: env.ARCHIVE_DB_PASSWORD,
    database: env.ARCHIVE_DB_NAME,
    ssl: sslOptions(env),
    charset: 'utf8mb4',
    dateStrings: true, // times are stored in UTC; keep them as text, add the Z ourselves
    connectionLimit: 2, // serverless: few connections per instance
    connectTimeout: 4000,
    enableKeepAlive: true,
  });
  return pool;
};

// "2024-05-01 10:00:00.123" (UTC) -> "2024-05-01T10:00:00.123Z"
export const toIso = (s) => (s ? s.replace(' ', 'T') + (s.includes('.') ? 'Z' : '.000Z') : null);

// ISO date/time from the client -> "YYYY-MM-DD HH:MM:SS.mmm" UTC; null if invalid
export const toSqlTime = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().replace('T', ' ').replace('Z', '');
};

const LIST_COLUMNS = `
  a.sanity_id, a.title, a.slug, a.published_at,
  (SELECT c.title FROM article_categories ac JOIN categories c ON c.id = ac.category_id
    WHERE ac.article_id = a.id ORDER BY ac.position LIMIT 1) AS categ,
  (SELECT au.name FROM article_authors aa JOIN authors au ON au.id = aa.author_id
    WHERE aa.article_id = a.id ORDER BY aa.position LIMIT 1) AS author_name`;

// Same fields the app's Sanity list queries return, plus source.
export const listItem = (r) => ({
  _id: r.sanity_id,
  title: r.title,
  slug: r.slug,
  publishedAt: toIso(r.published_at),
  categ: r.categ || null,
  authorName: r.author_name || null,
  source: 'archive',
});

const query = async (sql, params) => {
  const [rows] = await getPool().query(sql, params);
  return rows;
};

export const articlesBetween = async (start, end) => {
  const rows = await query(
    `SELECT ${LIST_COLUMNS} FROM articles a
      WHERE a.published_at >= ? AND a.published_at < ?
      ORDER BY a.published_at DESC LIMIT 1000`, // a whole month for /arhiva/YYYY/MM; the busiest had 462
    [start, end]
  );
  return rows.map(listItem);
};

// The search term's words: split on spaces, only ones with a letter or digit,
// no repeats, at most 8 (same rule as the app's Sanity search).
export const searchWords = (term) =>
  [...new Set(String(term || '').toLowerCase().split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)))].slice(0, 8);

// WHERE clause and values: the title contains every word, anywhere, in any order
export const titleSearch = (term) => {
  const words = searchWords(term);
  return {
    where: words.map(() => 'a.title LIKE ?').join(' AND '),
    params: words.map((w) => '%' + w.replace(/[\\%_]/g, (c) => '\\' + c) + '%'),
  };
};

// Title contains every word of the term, ignoring case and diacritics (the title
// column's collation), newest first - like the app's Sanity search.
export const searchTitles = async (term, limit = 20) => {
  const { where, params } = titleSearch(term);
  if (!params.length) return [];
  const rows = await query(
    `SELECT ${LIST_COLUMNS} FROM articles a
      WHERE ${where}
      ORDER BY a.published_at DESC LIMIT ?`,
    [...params, limit]
  );
  return rows.map(listItem);
};

const DESCRIPTION_MAX = 200;
export const describeText = (excerpt, bodyText) => {
  const text = (excerpt || bodyText || '').replace(/\s+/g, ' ').trim();
  return text.length <= DESCRIPTION_MAX ? text : text.slice(0, DESCRIPTION_MAX).replace(/\s+\S*$/, '') + '…';
};

export const articleBySlug = async (slug) => {
  const rows = await query(
    `SELECT a.id, a.sanity_id, a.title, a.slug, a.excerpt, a.body_html, LEFT(a.body_text, 1000) AS body_start,
            a.published_at, a.updated_at, a.main_image_alt, a.main_image_caption,
            i.url AS img_url, i.width AS img_width, i.height AS img_height,
            i.web_url, i.web_width, i.web_height, i.og_url, i.og_width, i.og_height
       FROM articles a LEFT JOIN images i ON i.id = a.main_image_id
      WHERE a.slug = ? LIMIT 1`,
    [slug]
  );
  if (!rows.length) return null;
  const r = rows[0];
  const [cats, authors] = await Promise.all([
    query(
      `SELECT c.title FROM article_categories ac JOIN categories c ON c.id = ac.category_id
        WHERE ac.article_id = ? ORDER BY ac.position`,
      [r.id]
    ),
    query(
      `SELECT au.name FROM article_authors aa JOIN authors au ON au.id = aa.author_id
        WHERE aa.article_id = ? ORDER BY aa.position`,
      [r.id]
    ),
  ]);
  return {
    _id: r.sanity_id,
    title: r.title,
    slug: r.slug,
    publishedAt: toIso(r.published_at),
    updatedAt: toIso(r.updated_at),
    excerpt: r.excerpt || '',
    description: describeText(r.excerpt, r.body_start),
    bodyHtml: r.body_html,
    // url/width/height: the web-sized copy shown on the page (the original when
    // there is none); og*: the 1200x630 link-preview copy, when there is one
    mainImage: r.img_url
      ? {
          url: r.web_url || r.img_url,
          width: r.web_url ? r.web_width : r.img_width,
          height: r.web_url ? r.web_height : r.img_height,
          ogUrl: r.og_url || null,
          ogWidth: r.og_url ? r.og_width : null,
          ogHeight: r.og_url ? r.og_height : null,
          alt: r.main_image_alt || '',
          caption: r.main_image_caption || '',
        }
      : null,
    categ: cats[0]?.title || null,
    authors: authors.map((a) => a.name),
    source: 'archive',
  };
};

// Slugs of the articles published in [start, end), for a year of the sitemap:
// [{ _id, slug, updatedAt }]
export const slugsBetween = async (start, end) => {
  const rows = await query(
    `SELECT sanity_id, slug, updated_at, published_at FROM articles
      WHERE published_at >= ? AND published_at < ? ORDER BY published_at`,
    [start, end]
  );
  return rows.map((r) => ({ _id: r.sanity_id, slug: r.slug, updatedAt: toIso(r.updated_at || r.published_at) }));
};

export const close = async () => {
  if (pool) await pool.end();
  pool = null;
};
