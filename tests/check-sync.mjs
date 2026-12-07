import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createLocalServer } from '../sync/local.mjs';
import { ofpKey, preparationItem } from '../sync/bundle.local.mjs';

const server = createLocalServer();
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const root = 'http://127.0.0.1:' + server.address().port;
const fetchRoom = async (path, token, body) => {
  const headers = token ? { Authorization: 'Bearer ' + token } : {};
  if (body) headers['Content-Type'] = 'application/json';
  const response = await fetch(root + path, { method: body ? 'POST' : 'GET', headers,
    body: body && JSON.stringify(body) });
  return { status: response.status, body: response.status === 204 ? null : await response.json() };
};

try {
  assert.equal((await fetchRoom('/health')).body.ready, true);
  const created = await fetchRoom('/v1/rooms', null, { type: 'il76' });
  assert.equal(created.status, 201);
  const { id, invites } = created.body;
  const roomPath = '/v1/rooms/' + id;
  const read = role => fetchRoom(roomPath, invites[role]);
  const send = (role, data) => fetchRoom(roomPath, invites[role], data);
  assert.equal((await fetchRoom(roomPath)).status, 401);
  const another = (await fetchRoom('/v1/rooms', null, { type: 'an124' })).body;
  assert.equal((await fetchRoom(roomPath, another.invites.captain)).status, 403);
  const badOrigin = await fetch(root + roomPath, { headers: {
    origin: 'https://unrelated.invalid', authorization: 'Bearer ' + invites.captain,
  } });
  assert.equal(badOrigin.status, 403);
  const preflight = await fetch(root + roomPath, { method: 'OPTIONS', headers: { origin: 'https://airvolga3.github.io' } });
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://airvolga3.github.io');

  assert.equal((await send('firstOfficer', { kind: 'assignment', leg: 0, pf: 'captain', previous: 0 })).status, 409);
  assert.equal((await send('captain', { kind: 'assignment', leg: 0, pf: 'firstOfficer', previous: 0 })).status, 200);
  assert.equal((await send('captain', { kind: 'assignment', leg: 1, pf: 'captain', previous: 0 })).status, 200);
  assert.equal((await send('captain', { kind: 'assignment', leg: 0, pf: 'captain', previous: 0 })).status, 409);
  const snapshot = (await read('firstOfficer')).body;
  assert.equal(snapshot.role, 'firstOfficer');
  assert.equal(snapshot.invites, undefined);
  assert.equal(snapshot.flight.decisions[0].assignment.pf, 'firstOfficer');
  assert.equal(snapshot.flight.decisions[1].assignment.pf, 'captain');
  assert.equal((await fetchRoom(roomPath + '?since=' + snapshot.seq, invites.ground)).status, 204);

  const { briefing, checks, decisions } = snapshot.flight;
  const pack = briefing.versions[0].at(-1);
  const mark = (role, id) => {
    const item = preparationItem(pack, 0, role, id, checks, decisions);
    return { kind: 'check', leg: 0, id, action: 'mark', source: item.revision, previous: item.marked };
  };
  assert.equal((await send('ground', mark('captain', 'package'))).status, 409);
  assert.equal((await send('captain', mark('captain', 'pfRoute'))).status, 409);
  const writes = await Promise.all([
    send('captain', mark('captain', 'pmUpdates')),
    send('firstOfficer', mark('firstOfficer', 'pfRoute')),
  ]);
  assert.deepEqual(writes.map(r => r.status), [200, 200]);
  const sharedMarks = (await read('ground')).body.flight.checks[0];
  assert.ok(sharedMarks.captain.pmUpdates.at && sharedMarks.firstOfficer.pfRoute.at);

  const initialKey = ofpKey(pack, 0);
  assert.equal((await send('firstOfficer', { kind: 'ofp', leg: 0, key: initialKey })).status, 409);
  assert.equal((await send('captain', { kind: 'ofp', leg: 0, key: initialKey })).status, 200);
  assert.equal((await read('ground')).body.flight.decisions[0].confirmations[0].key, initialKey);
  assert.equal((await send('ground', { kind: 'briefing', leg: 0, action: 'load-revision', package: 1 })).status, 200);
  assert.equal((await send('captain', { kind: 'ofp', leg: 0, key: initialKey })).status, 409);
  assert.equal((await send('ground', { kind: 'briefing', leg: 0, action: 'release-ofp', package: 2 })).status, 200);
  assert.equal((await send('captain', { kind: 'briefing', leg: 0, action: 'sync', package: 1 })).status, 200);
  const revised = (await read('captain')).body.flight.briefing.versions[0].at(-1);
  assert.equal((await send('captain', { kind: 'ofp', leg: 0, key: ofpKey(revised, 0) })).status, 200);
  const final = (await read('firstOfficer')).body.flight;
  assert.deepEqual(final.decisions[0].confirmations.map(item => item.revision), [1, 2]);
  assert.equal(final.decisions[1].confirmations.length, 0);
  console.log('PASS: independent HTTP clients, role access, private rooms, concurrent checklist writes, PF/PM on both legs, and revised OFP confirmation');
} finally {
  server.close();
}
