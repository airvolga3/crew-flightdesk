export default {
  async fetch(request, env) {
    const pathname = new URL(request.url).pathname;
    const asset = typeof hostedFiles === 'undefined' ? null : hostedFiles[pathname === '/index.html' ? '/' : pathname];
    if (request.method === 'GET' && asset) {
      return new Response(Uint8Array.from(atob(asset[1]), character => character.charCodeAt(0)), {
        headers: { 'Content-Type': asset[0], 'Cache-Control': 'no-cache', 'Referrer-Policy': 'no-referrer' },
      });
    }
    const db = env.DB.withSession?.('first-primary') ?? env.DB;
    const store = {
      get: id => db.prepare('SELECT * FROM rooms WHERE id = ?').bind(id).first(),
      removeExpired: now => db.prepare('DELETE FROM rooms WHERE expires <= ?').bind(now).run(),
      create: row => db.prepare('INSERT INTO rooms (id, expires, seq, auth, state) VALUES (?, ?, ?, ?, ?)')
        .bind(row.id, row.expires, row.seq, row.auth, row.state).run(),
      async replace(row, previous) {
        const result = await db.prepare('UPDATE rooms SET seq = ?, state = ?, auth = ? WHERE id = ? AND seq = ?')
          .bind(row.seq, row.state, row.auth, row.id, previous).run();
        return result.meta.changes === 1;
      },
    };
    const objects = {
      get: async key => (await env.BUCKET.get(key))?.body,
      put: (key, bytes) => env.BUCKET.put(key, bytes),
    };
    try {
      return await createSyncService(store, objects)(request);
    } catch {
      return Response.json({ error: 'Сервер синхронизации временно недоступен.' }, { status: 503,
        headers: { 'Access-Control-Allow-Origin': publicAppOrigin, 'Cache-Control': 'no-store' } });
    }
  },
};
