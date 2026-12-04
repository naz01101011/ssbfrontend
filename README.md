# Știri de Sibiu - frontend

## Articles from two sources

Articles come from **Sanity** (live, editable) and from the **article archive** in
MariaDB (older articles, including ones no longer in Sanity; built with
`ssbarchive/mariadb-import`). The site shows them as one source:

- `src/data/articles.js` - the only place the app reads articles. It asks Sanity and
  the archive in parallel; an article in both (same `_id`) is shown from Sanity.
  Day archive (`/stiri`) and search merge both lists, newest first.
- `netlify/functions/archive.mjs` - the archive API (Netlify Function):
  `GET /api/archive/article/<slug>`, `/api/archive/day?start=&end=`,
  `/api/archive/search?q=`. Responses are cached on Netlify's CDN (articles 7 days),
  so most requests never reach the function or the database.
  All SQL is in `netlify/functions/lib/archive-db.mjs`.
- `netlify/edge-functions/page-meta.ts` - for `/stiri/<slug>` it serves Sanity's
  article, else the archive's (metadata, structured data, crawler text); a real 404
  only when neither has it, and never a 404 when the archive can't be reached.
- `netlify/functions/sitemap.mjs` - the sitemaps (`/sitemap.xml`, one file per year,
  a Google News sitemap), built on request from both and cached on the CDN.
- `src/components/ArchiveBody.jsx` - renders an archive article's stored HTML, with the
  site's own Facebook player for videos.

If the archive is not configured or unreachable, the site keeps working on Sanity alone.

### Configuration (Netlify environment variables, for functions and builds)

| Variable | |
|---|---|
| `ARCHIVE_DB_HOST`, `ARCHIVE_DB_PORT` | MariaDB host and port (3306) |
| `ARCHIVE_DB_USER`, `ARCHIVE_DB_PASSWORD` | a **read-only** user (SELECT on the archive database) |
| `ARCHIVE_DB_NAME` | database name |
| `ARCHIVE_DB_SSL` | `true` to connect over TLS (verify the server certificate) |
| `ARCHIVE_DB_SOCKET` | local development only: unix socket instead of host/port |

### Local development

```bash
# MariaDB with the archive (see ssbarchive/mariadb-import/README.md), then:
yarn dev:api        # archive API on :8787 (defaults to the local socket, db ssb_archive)
yarn start          # the app on :3000 (Vite); /api/* is proxied to :8787
```
Archive image URLs point at the image storage; for the local import that is
`http://localhost:8099` (`cd ssbarchive/image-storage && python3 -m http.server 8099`).

## Build and tools

Built with [Vite](https://vite.dev) (`vite.config.mjs`); Node version in `.nvmrc`.

| Command | |
|---|---|
| `yarn start` | development server on http://localhost:3000 (port 3000 is the origin Sanity allows locally) |
| `yarn build` | production build into `build/`, the folder Netlify publishes |
| `yarn preview` | serves `build/` on :3000, to check the production build locally |
| `yarn test` | app tests |
| `yarn test:edge` | edge function, sitemap and archive-date tests (Node's test runner) |
| `yarn dev:api` | the archive API on :8787 (local MariaDB) |

Notes:

- `index.html` is at the project root (Vite's entry); files in `public/` are copied
  to `build/` as they are (`_redirects`, `robots.txt`, icons, …).
- Components with JSX are `.jsx`; plain modules stay `.js`.
- Home and article pages are in the main bundle; the other pages load when first
  opened (`React.lazy` in `src/App.jsx`).
- Built files have hash-only names (`assets/<hash>.js`): ad/cookie blockers match
  words like "cookie" or "privacy" in URLs and would otherwise break those pages.
- Sanity is read with a small `fetch` client (`src/components/Client.js`) rather
  than `@sanity/client`: the site only runs read-only queries.
