import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { createSyncService } from './bundle.local.mjs';

const assets = new URL('../docs/', import.meta.url);

export function createLocalServer(location = ':memory:') {
  const db = new DatabaseSync(location);
  const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
  if (!db.prepare("SELECT name FROM sqlite_master WHERE name = 'rooms'").get()) db.exec(schema);
  db.exec('CREATE TABLE IF NOT EXISTS local_technical_photos (key TEXT PRIMARY KEY, bytes BLOB NOT NULL)');
  const store = {
    get: id => db.prepare('SELECT * FROM rooms WHERE id = ?').get(id),
    removeExpired: now => db.prepare('DELETE FROM rooms WHERE expires <= ?').run(now),
    create: row => db.prepare('INSERT INTO rooms (id, expires, seq, auth, state) VALUES (?, ?, ?, ?, ?)')
      .run(row.id, row.expires, row.seq, row.auth, row.state),
    replace: (row, old) => db.prepare('UPDATE rooms SET seq = ?, state = ?, auth = ? WHERE id = ? AND seq = ?')
      .run(row.seq, row.state, row.auth, row.id, old).changes === 1,
  };
  const objects = {
    get: key => db.prepare('SELECT bytes FROM local_technical_photos WHERE key = ?').get(key)?.bytes,
    put: (key, bytes) => db.prepare('INSERT OR IGNORE INTO local_technical_photos (key, bytes) VALUES (?, ?)').run(key, bytes),
  };
  const api = createSyncService(store, objects);
  const files = {
    '/': ['index.html', 'text/html; charset=utf-8'],
    '/index.html': ['index.html', 'text/html; charset=utf-8'],
    '/service-worker.js': ['service-worker.js', 'text/javascript'],
    '/manifest.webmanifest': ['manifest.webmanifest', 'application/manifest+json'],
    '/icon-192.png': ['icon-192.png', 'image/png'],
    '/icon-512.png': ['icon-512.png', 'image/png'],
  };
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://' + req.headers.host);
      const file = files[url.pathname];
      if (file && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': file[1], 'Cache-Control': 'no-store' });
        res.end(await readFile(new URL(file[0], assets)));
        return;
      }
      const request = new Request(url, { method: req.method, headers: req.headers,
        ...(req.method === 'POST' ? { body: req, duplex: 'half' } : {}) });
      const response = await api(request);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  server.once('close', () => db.close());
  return server;
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  const server = createLocalServer(process.env.FLIGHTDESK_DB ?? 'crew-sync.sqlite');
  server.listen(Number(process.env.FLIGHTDESK_PORT ?? 8767), '127.0.0.1', () =>
    console.log('Crew Flightdesk sync: http://127.0.0.1:' + server.address().port));
}
