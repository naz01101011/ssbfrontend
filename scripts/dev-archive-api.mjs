// Local stand-in for the Netlify Function in netlify/functions/archive.mjs, for
// `yarn start` (package.json "proxy" sends /api/* here). Reads the same env
// variables; defaults to the local MariaDB from ssbarchive/mariadb-import.
//   yarn dev:api            (port 8787)
// Against another server (e.g. the Proxmox container), TLS with its private CA:
//   ARCHIVE_DB_HOST=192.168.1.50 ARCHIVE_DB_USER=ssb_site ARCHIVE_DB_PASSWORD=... \
//   ARCHIVE_DB_SSL=true NODE_EXTRA_CA_CERTS=ssb-db-ca.pem yarn dev:api
import http from 'node:http';

if (!process.env.ARCHIVE_DB_HOST) {
  process.env.ARCHIVE_DB_SOCKET ??= '/tmp/mysql.sock';
  process.env.ARCHIVE_DB_USER ??= process.env.USER;
}
process.env.ARCHIVE_DB_NAME ??= 'ssb_archive';

const { default: handler } = await import('../netlify/functions/archive.mjs');
const PORT = Number(process.env.PORT || 8787);

http
  .createServer(async (req, res) => {
    const started = Date.now();
    const response = await handler(new Request(`http://localhost:${PORT}${req.url}`, { method: req.method }));
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
    console.log(`${response.status} ${Date.now() - started}ms ${req.url}`);
  })
  .listen(PORT, '127.0.0.1', () => console.log(`archive api on http://127.0.0.1:${PORT}/api/archive/...`));
