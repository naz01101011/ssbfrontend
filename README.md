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
- `src/components/ArchiveBody.js` - renders an archive article's stored HTML, with the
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
yarn start          # the app on :3000; "proxy" in package.json sends /api/* to :8787
```
Archive image URLs point at the image storage; for the local import that is
`http://localhost:8099` (`cd ssbarchive/image-storage && python3 -m http.server 8099`).

Tests: `yarn test:edge` (edge function), `CI=true yarn test` (app).

---

# First things first

export NODE_OPTIONS=--openssl-legacy-provider

This project was bootstrapped with [Create React App](https://github.com/facebook/create-react-app).

## Available Scripts

In the project directory, you can run:

### `npm start`

Runs the app in the development mode.<br />
Open [http://localhost:3000](http://localhost:3000) to view it in the browser.

The page will reload if you make edits.<br />
You will also see any lint errors in the console.

### `npm test`

Launches the test runner in the interactive watch mode.<br />
See the section about [running tests](https://facebook.github.io/create-react-app/docs/running-tests) for more information.

### `npm run build`

Builds the app for production to the `build` folder.<br />
It correctly bundles React in production mode and optimizes the build for the best performance.

The build is minified and the filenames include the hashes.<br />
Your app is ready to be deployed!

See the section about [deployment](https://facebook.github.io/create-react-app/docs/deployment) for more information.

### `npm run eject`

**Note: this is a one-way operation. Once you `eject`, you can’t go back!**

If you aren’t satisfied with the build tool and configuration choices, you can `eject` at any time. This command will remove the single build dependency from your project.

Instead, it will copy all the configuration files and the transitive dependencies (Webpack, Babel, ESLint, etc) right into your project so you have full control over them. All of the commands except `eject` will still work, but they will point to the copied scripts so you can tweak them. At this point you’re on your own.

You don’t have to ever use `eject`. The curated feature set is suitable for small and middle deployments, and you shouldn’t feel obligated to use this feature. However we understand that this tool wouldn’t be useful if you couldn’t customize it when you are ready for it.

## Learn More

You can learn more in the [Create React App documentation](https://facebook.github.io/create-react-app/docs/getting-started).

To learn React, check out the [React documentation](https://reactjs.org/).

### Code Splitting

This section has moved here: https://facebook.github.io/create-react-app/docs/code-splitting

### Analyzing the Bundle Size

This section has moved here: https://facebook.github.io/create-react-app/docs/analyzing-the-bundle-size

### Making a Progressive Web App

This section has moved here: https://facebook.github.io/create-react-app/docs/making-a-progressive-web-app

### Advanced Configuration

This section has moved here: https://facebook.github.io/create-react-app/docs/advanced-configuration

### Deployment

This section has moved here: https://facebook.github.io/create-react-app/docs/deployment

### `npm run build` fails to minify

This section has moved here: https://facebook.github.io/create-react-app/docs/troubleshooting#npm-run-build-fails-to-minify
