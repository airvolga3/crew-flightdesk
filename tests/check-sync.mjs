import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createLocalServer } from '../sync/local.mjs';
import { createSyncService, ofpKey, preparationItem } from '../sync/bundle.local.mjs';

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

  const checkin = (id, action = 'mark', previous = null) => ({ kind: 'duty-checkin', id, action, previous });
  assert.equal((await send('ground', checkin('report'))).status, 409);
  assert.equal((await send('tech1', checkin('report'))).status, 409);
  assert.equal((await send('navigator', checkin('unknown-step'))).status, 409);
  const marks = await Promise.all([send('captain', checkin('report')), send('navigator', checkin('report'))]);
  assert.deepEqual(marks.map(mark => mark.status), [200, 200]);
  const reports = (await read('ground')).body.flight.duty.report;
  assert.ok(reports.captain && reports.navigator);
  assert.equal((await send('captain', checkin('report', 'undo', 'wrong-time'))).status, 409);
  assert.equal((await send('captain', checkin('report', 'undo', reports.captain))).status, 200);
  assert.ok((await read('ground')).body.flight.duty.report.navigator);
  assert.equal((await read('ground')).body.flight.duty.report.captain, undefined);

  const fuelRoom = (await fetchRoom('/v1/rooms', null, { type: 'b747' })).body;
  const fuel = (role, data) => fetchRoom('/v1/rooms/' + fuelRoom.id, fuelRoom.invites[role], data);
  const activeFuelPack = fuelRoom.flight.briefing.versions[0][0];
  const fuelAction = (kind, previous, data = {}) => ({ kind, leg: 0, previous, ...data });
  const fuelValues = { onBoard: 24000, extra: 500, reason: 'Учебный запас по погоде' };
  const issue = fuelAction('fuel-submit', 0, { source: ofpKey(activeFuelPack, 0), values: fuelValues });
  assert.equal((await fuel('ground', issue)).status, 409);
  assert.equal((await fuel('firstOfficer', { ...issue, values: { ...fuelValues, reason: '' } })).status, 409);
  const sentFuel = await fuel('firstOfficer', issue);
  assert.equal(sentFuel.status, 200);
  const fuelOrder = sentFuel.body.flight.journeys[0].fuelOrders[0];
  assert.equal(fuelOrder.uplift, fuelOrder.block + 500 - 24000);
  assert.equal(fuelOrder.aircraft, activeFuelPack.aircraft);
  assert.equal((await fuel('firstOfficer', issue)).status, 409);
  assert.equal((await fuel('ground', fuelAction('fuel-deliver', 1, { values: { amount: 26500, receipt: 'DEMO-1' } }))).status, 409);
  assert.equal((await fuel('captain', fuelAction('fuel-receive', 1))).status, 409);
  assert.equal((await fuel('ground', fuelAction('fuel-receive', 1))).status, 200);
  assert.equal((await fuel('ground', fuelAction('fuel-deliver', 1, { values: { amount: 26500, receipt: 'DEMO-1' } }))).status, 200);
  assert.equal((await fuel('ground', fuelAction('fuel-verify', 1))).status, 409);
  assert.equal((await fuel('captain', fuelAction('fuel-verify', 1))).status, 200);
  const delivered = (await fuel('ground')).body.flight.journeys[0].fuelOrders[0];
  assert.equal(delivered.delivery.amount, 26500);
  assert.equal(delivered.verification.actor, 'captain');
  assert.equal((await fuel('ground', { kind: 'briefing', leg: 0, action: 'load-revision', package: 1 })).status, 200);
  assert.equal((await fuel('captain', { ...issue, previous: 1, values: { ...fuelValues, onBoard: 25000 } })).status, 409);
  assert.equal((await fuel('ground', fuelAction('fuel-receive', 1))).status, 409);
  assert.equal((await fuel('ground')).body.flight.journeys[1].fuelOrders.length, 0);

  const routeRoom = (await fetchRoom('/v1/rooms', null, { type: 'b747' })).body;
  const route = (role, data) => fetchRoom('/v1/rooms/' + routeRoom.id, routeRoom.invites[role], data);
  const routePack = routeRoom.flight.briefing.versions[1][0];
  const suggestion = { kind: 'route-suggest', leg: 1, previous: 0, source: ofpKey(routePack, 1), option: 'north', note: 'Учебное закрытие зоны' };
  assert.equal((await route('captain', suggestion)).status, 409);
  assert.equal((await route('ground', { ...suggestion, option: 'draft' })).status, 409);
  const proposed = await route('ground', suggestion);
  assert.equal(proposed.status, 200);
  const decision = { kind: 'route-decide', leg: 1, previous: 1, decision: 'consider', note: 'Проверить с ЦУП' };
  assert.equal((await route('firstOfficer', decision)).status, 409);
  assert.equal((await route('captain', decision)).status, 200);
  const recorded = (await route('ground')).body.flight;
  const proposedRoute = recorded.journeys[1].routeProposals[0];
  assert.equal(proposedRoute.option, 'north');
  assert.equal(proposedRoute.response.decision, 'consider');
  assert.ok(proposedRoute.estimate.nm > 0);
  assert.deepEqual(recorded.briefing.versions, routeRoom.flight.briefing.versions);
  assert.equal(recorded.journeys[0].routeProposals.length, 0);
  assert.equal((await route('ground', { ...suggestion, previous: 1, option: 'south' })).status, 200);
  assert.equal((await route('ground', { kind: 'briefing', leg: 1, action: 'replace-aircraft', package: 1 })).status, 200);
  assert.equal((await route('captain', { ...decision, previous: 2 })).status, 409);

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
  const journal = {
    kind: 'journal', leg: 0, id: 'demo-journal-entry-001',
    values: { kind: 'waypoint', at: '2027-01-18T10:12', note: 'Учебная запись штурмана' },
  };
  assert.equal((await send('ground', journal)).status, 409);
  assert.equal((await send('navigator', journal)).status, 200);
  assert.equal((await send('navigator', journal)).status, 200);
  assert.equal((await send('firstOfficer', journal)).status, 409);
  assert.equal((await send('navigator', { ...journal, values: { ...journal.values, note: 'Другая запись' } })).status, 409);
  let trip = (await read('ground')).body.flight.journeys[0];
  assert.equal(trip.entries.length, 1);
  assert.equal(trip.entries[0].actor, 'navigator');
  assert.equal(trip.entries[0].note, journal.values.note);
  assert.equal((await read('captain')).body.flight.journeys[1].entries.length, 0);

  const actual = {
    kind: 'journey-actual', leg: 0, previous: trip.revision, values: {
      offblock: '2027-01-18T08:40', takeoff: '2027-01-18T08:45',
      landing: '2027-01-18T12:06', onblock: '2027-01-18T12:13',
      offblockFuel: 38500, takeoffFuel: 38000, landingFuel: 11500, onblockFuel: 11400, cargo: 21500,
    },
  };
  const close = previous => ({ kind: 'journey-close', leg: 0, previous });
  assert.equal((await send('captain', close(trip.revision))).status, 409);
  assert.equal((await send('navigator', actual)).status, 409);
  assert.equal((await send('firstOfficer', actual)).status, 200);
  assert.equal((await send('captain', { ...actual, values: { ...actual.values, cargo: 21501 } })).status, 409);
  trip = (await read('ground')).body.flight.journeys[0];
  assert.equal(trip.basis.ofp, 2);
  assert.equal(trip.basis.version, 3);
  assert.equal(trip.actual.cargo, 21500);
  assert.equal((await send('firstOfficer', close(trip.revision))).status, 409);
  assert.equal((await send('ground', { kind: 'journey-receive', leg: 0, revision: trip.revision })).status, 409);
  assert.equal((await send('captain', { kind: 'journey-debrief', leg: 0, previous: trip.revision, text: 'Учебный обход погоды' })).status, 200);
  trip = (await read('ground')).body.flight.journeys[0];
  assert.equal((await send('captain', close(trip.revision))).status, 200);
  assert.equal((await send('navigator', journal)).status, 200);
  assert.equal((await send('navigator', { ...journal, id: 'demo-journal-entry-002' })).status, 409);
  assert.equal((await send('firstOfficer', { ...actual, previous: trip.revision })).status, 409);
  const receive = { kind: 'journey-receive', leg: 0, revision: trip.revision };
  assert.equal((await send('captain', receive)).status, 409);
  assert.equal((await send('ground', { ...receive, revision: trip.revision - 1 })).status, 409);
  assert.equal((await send('ground', receive)).status, 200);
  const received = (await read('captain')).body.flight.journeys[0];
  assert.equal(received.closed.actor, 'captain');
  assert.equal(received.receipt.actor, 'ground');
  assert.equal(received.receipt.revision, received.closed.revision);
  assert.equal(received.debrief, 'Учебный обход погоды');
  assert.equal((await send('firstOfficer', { ...actual, leg: 1, previous: 0 })).status, 200);
  assert.equal((await send('captain', { ...close(1), leg: 1 })).status, 409);
  const afterReceipt = (await read('ground')).body;
  assert.equal((await send('ground', { kind: 'briefing', leg: 0, action: 'replace-aircraft', package: 3 })).status, 409);
  assert.equal((await send('ground', { kind: 'briefing', leg: 1, action: 'replace-aircraft', package: 1 })).status, 200);
  const afterChange = (await read('ground')).body;
  assert.equal(afterChange.seq, afterReceipt.seq + 1);
  assert.deepEqual(afterChange.flight.journeys[0], afterReceipt.flight.journeys[0]);
  assert.deepEqual(afterChange.flight.briefing.versions[0], afterReceipt.flight.briefing.versions[0]);
  const legacyFlight = structuredClone(afterChange.flight);
  const priorPack = legacyFlight.briefing.versions[0].at(-1);
  const erroneousPack = { ...priorPack, number: priorPack.number + 1, aircraft: legacyFlight.briefing.versions[1].at(-1).aircraft };
  legacyFlight.briefing.versions[0].push(erroneousPack);
  const obsoleteReceipt = legacyFlight.briefing.devices.captain.legs[0];
  obsoleteReceipt.snapshot = erroneousPack;
  obsoleteReceipt.reviewed = erroneousPack.number;
  delete legacyFlight.briefing.finalizedPackages;
  const digest = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(invites.captain))).toString('hex');
  const legacyRow = { id, expires: Date.now() + 60000, seq: 1, auth: JSON.stringify({ [digest]: 'captain' }), state: JSON.stringify(legacyFlight) };
  const legacyApi = createSyncService({ get: () => legacyRow });
  const restored = await (await legacyApi(new Request(root + roomPath, { headers: { Authorization: 'Bearer ' + invites.captain } }))).json();
  assert.equal(restored.flight.briefing.finalizedPackages[0], priorPack.number);
  assert.deepEqual(restored.flight.briefing.devices.captain.legs[0].snapshot, priorPack);
  assert.equal(restored.flight.briefing.devices.captain.legs[0].reviewed, 0);
  assert.equal(restored.flight.briefing.versions[0].at(-1).number, erroneousPack.number, 'preserve historical records');
  for (const type of ['an124', 'b737', 'b747']) {
    const other = await fetchRoom('/v1/rooms', null, { type });
    assert.equal(other.status, 201);
    assert.equal(other.body.flight.journeys.length, 2);
    assert.equal(other.body.flight.journeys.every(item => !item.closed && item.entries.length === 0), true);
  }
  const freighter = (await fetchRoom('/v1/rooms', null, { type: 'b747' })).body;
  const freighterPath = '/v1/rooms/' + freighter.id;
  const cargo = (role, data) => fetchRoom(freighterPath, freighter.invites[role], data);
  const brief = (role, action, packageId, leg = 1) => cargo(role, { kind: 'briefing', action, leg, package: packageId });
  const original = freighter.flight.briefing.versions[1][0];
  const originalKey = ofpKey(original, 1);
  assert.equal((await cargo('captain', { kind: 'ofp', leg: 1, key: originalKey })).status, 200);
  assert.equal((await cargo('firstOfficer', { ...actual, leg: 1, previous: 0 })).status, 200);
  assert.equal((await brief('captain', 'station-change', 1)).status, 409);
  assert.equal((await brief('ground', 'station-change', 1, 0)).status, 409);
  const changed = await brief('ground', 'station-change', 1);
  assert.equal(changed.status, 200, 'dispatch records the station ULD removal');
  let nextPack = changed.body.flight.briefing.versions[1].at(-1);
  assert.equal(nextPack.stationChange.massBefore - nextPack.cargoMass, 900);
  assert.equal(nextPack.cargoMass, 21500);
  assert.equal(nextPack.docs.find(doc => doc.id === 'notoc').status, 'review-needed');
  assert.equal(nextPack.docs.find(doc => doc.id === 'performance').status, 'review-needed');
  assert.deepEqual(changed.body.flight.briefing.versions[0], freighter.flight.briefing.versions[0]);
  assert.equal((await cargo('captain', { kind: 'journey-close', leg: 1, previous: 1 })).status, 409);
  assert.equal((await brief('ground', 'release-ofp', 2)).status, 409);
  assert.equal((await brief('captain', 'accept-station-load', 2)).status, 409);
  assert.equal((await brief('ground', 'release-station-docs', 2)).status, 200);
  assert.equal((await brief('ground', 'confirm-load', 3)).status, 200);
  assert.equal((await brief('captain', 'sync', 1)).status, 200);
  assert.equal((await brief('firstOfficer', 'sync', 1)).status, 200);
  assert.equal((await brief('firstOfficer', 'accept-station-load', 3)).status, 409);
  assert.equal((await brief('captain', 'accept-station-load', 3)).status, 200);
  assert.equal((await brief('ground', 'release-ofp', 3)).status, 200);
  assert.equal((await cargo('captain', { kind: 'ofp', leg: 1, key: originalKey })).status, 409);
  assert.equal((await brief('captain', 'sync', 3)).status, 200);
  nextPack = (await cargo('ground')).body.flight.briefing.versions[1].at(-1);
  assert.equal(nextPack.docs.find(doc => doc.id === 'notoc').version, 2);
  assert.equal((await cargo('captain', { kind: 'ofp', leg: 1, key: ofpKey(nextPack, 1) })).status, 200);
  const handover = await cargo('captain', { kind: 'journey-close', leg: 1, previous: 1 });
  assert.equal(handover.status, 200);
  assert.equal(handover.body.flight.journeys[1].basis.version, 4);
  assert.equal(handover.body.flight.journeys[1].basis.cargo, 21500);
  for (const change of ['load-revision', 'replace-aircraft']) {
    const auditRoom = (await fetchRoom('/v1/rooms', null, { type: 'b737' })).body;
    const audit = (role, data) => fetchRoom('/v1/rooms/' + auditRoom.id, auditRoom.invites[role], data);
    const leg = 1;
    const revise = (role, action, packageId) => audit(role, { kind: 'briefing', action, leg, package: packageId });
    const finish = previous => audit('captain', { kind: 'journey-close', leg, previous });
    const confirm = pack => audit('captain', { kind: 'ofp', leg, key: ofpKey(pack, leg) });
    const approved = auditRoom.flight.briefing.versions[leg][0];
    assert.equal((await confirm(approved)).status, 200);
    assert.equal((await audit('firstOfficer', { ...actual, leg, previous: 0 })).status, 200);
    const changed = await revise('ground', change, 1);
    assert.equal(changed.status, 200);
    assert.equal((await finish(1)).status, 409, change + ' invalidates the previously confirmed OFP');
    let active = changed.body.flight.briefing.versions[leg].at(-1);
    assert.deepEqual(changed.body.flight.briefing.versions[0], auditRoom.flight.briefing.versions[0]);
    assert.equal((await confirm(approved)).status, 409);
    if (change === 'replace-aircraft') {
      assert.equal((await revise('ground', 'release-ofp', active.number)).status, 409);
      const released = await revise('ground', 'release-replacement-docs', active.number);
      assert.equal(released.status, 200);
      active = released.body.flight.briefing.versions[leg].at(-1);
      assert.equal(active.docs.find(doc => doc.id === 'notoc').status, 'issued');
      assert.equal((await revise('ground', 'release-ofp', active.number)).status, 409);
      assert.equal((await revise('ground', 'confirm-load', active.number)).status, 200);
    }
    const released = await revise('ground', 'release-ofp', active.number);
    assert.equal(released.status, 200);
    active = released.body.flight.briefing.versions[leg].at(-1);
    assert.equal((await revise('captain', 'sync', active.number)).status, 200);
    assert.equal((await confirm(active)).status, 200);
    let revision = 1;
    if (change === 'replace-aircraft') {
      assert.equal((await finish(revision)).status, 409, 'the old aircraft fact cannot be transferred');
      assert.equal((await audit('firstOfficer', { ...actual, leg, previous: revision })).status, 409);
      assert.equal((await revise('firstOfficer', 'sync', active.number)).status, 200);
      const saved = await audit('firstOfficer', { ...actual, leg, previous: revision });
      assert.equal(saved.status, 200);
      revision = saved.body.flight.journeys[leg].revision;
      assert.equal(revision, 2, 'identical values must still be recorded against the new aircraft');
    }
    const completed = await finish(revision);
    assert.equal(completed.status, 200);
    assert.equal(completed.body.flight.journeys[leg].basis.aircraft, active.aircraft);
    assert.equal(completed.body.flight.journeys[leg].basis.version, active.number);
    assert.equal((await audit('ground', { kind: 'journey-receive', leg, revision })).status, 200);
  }
  const techRoom = (await fetchRoom('/v1/rooms', null, { type: 'b747' })).body;
  const techPath = '/v1/rooms/' + techRoom.id;
  const tech = (role, data) => fetchRoom(techPath, techRoom.invites[role], data);
  const techId = 'demo-technical-entry-01';
  const techNote = { kind: 'journal', leg: 0, id: techId, package: 1,
    values: { kind: 'tech', at: '2027-01-18T12:06', note: 'Учебное замечание после посадки' } };
  const progress = (role, kind, previous, id = techId) => tech(role, { kind, previous, id, leg: 0 });
  assert.equal((await tech('firstOfficer', { ...techNote, package: 9 })).status, 409);
  const noted = await tech('firstOfficer', techNote);
  assert.equal(noted.status, 200);
  assert.equal(noted.body.flight.journeys[0].entries[0].aircraft, 'ДЕМО-31', 'technical note remains attached to the originating tail');
  assert.equal(noted.body.flight.journeys[0].entries[0].package, 1);
  assert.equal((await tech('firstOfficer', techNote)).status, 200);
  assert.equal((await tech('firstOfficer', { ...techNote, package: 9 })).status, 409);
  const unreadTechId = 'demo-technical-entry-02';
  assert.equal((await tech('firstOfficer', { ...techNote, id: unreadTechId })).status, 200);
  const inbound = techRoom.flight.briefing.versions[0][0];
  assert.equal((await tech('captain', { kind: 'ofp', leg: 0, key: ofpKey(inbound, 0) })).status, 200);
  assert.equal((await tech('firstOfficer', { ...actual, previous: 2 })).status, 200);
  const completedTechTrip = await tech('captain', close(3));
  assert.equal(completedTechTrip.status, 200);
  const completedTrip = completedTechTrip.body.flight.journeys[0];
  assert.equal((await progress('ground', 'technical-receive', 0)).status, 409);
  assert.equal((await progress('firstOfficer', 'technical-send', 0)).status, 409);
  assert.equal((await progress('ground', 'technical-send', 0, 'missing-technical-id')).status, 409);
  assert.equal((await progress('ground', 'technical-send', 0)).status, 200);
  assert.equal((await progress('captain', 'technical-read', 1)).status, 200);
  assert.equal((await progress('ground', 'technical-receive', 1)).status, 200);
  assert.equal((await progress('captain', 'technical-read', 1)).status, 409);
  assert.equal((await progress('firstOfficer', 'technical-read', 2)).status, 409);
  let tracked = (await tech('ground')).body.flight.briefing.technical[0][techId];
  assert.equal(tracked.review.revision, 1);
  assert.equal(tracked.revision, 2);
  assert.equal((await progress('captain', 'technical-read', 2)).status, 200);
  tracked = (await tech('firstOfficer')).body.flight.briefing.technical[0][techId];
  assert.ok(tracked.sent.at && tracked.received.at && tracked.review.at);
  assert.equal(tracked.review.revision, 2);
  assert.equal((await progress('ground', 'technical-send', 0, unreadTechId)).status, 200);
  assert.equal((await tech('ground', { kind: 'briefing', action: 'replace-aircraft', leg: 1, package: 1 })).status, 200);
  assert.equal((await tech('captain', { kind: 'briefing', action: 'sync', leg: 1, package: 1 })).status, 200);
  assert.equal((await progress('captain', 'technical-read', 1, unreadTechId)).status, 409);
  const preserved = (await tech('ground')).body.flight;
  assert.equal(preserved.journeys[0].entries[0].aircraft, 'ДЕМО-31');
  assert.equal(preserved.briefing.versions[1].at(-1).aircraft, 'ДЕМО-32');
  assert.deepEqual(preserved.briefing.technical[0][techId], tracked);
  assert.deepEqual(preserved.journeys[0], completedTrip, 'technical routing does not reopen a handed-over leg');
  const photoRoom = (await fetchRoom('/v1/rooms', null, { type: 'b747' })).body;
  const photoRoomPath = '/v1/rooms/' + photoRoom.id;
  const photoOp = { ...techNote, values: { ...techNote.values, category: 'cargo-door' } };
  const writePhoto = (role, data) => fetchRoom(photoRoomPath, photoRoom.invites[role], data);
  assert.equal((await writePhoto('firstOfficer', { ...photoOp, values: { ...photoOp.values, category: 'unknown' } })).status, 409);
  assert.equal((await writePhoto('firstOfficer', { ...photoOp, photoData: 'aGVsbG8=' })).status, 409);
  const jpeg = await readFile(new URL('../src/winter-fleece.jpg', import.meta.url));
  photoOp.photoData = jpeg.toString('base64');
  assert.equal((await writePhoto('ground', photoOp)).status, 409);
  assert.equal((await writePhoto('firstOfficer', { ...photoOp, values: { ...photoOp.values, kind: 'note' } })).status, 409);
  const photoResult = await writePhoto('firstOfficer', photoOp);
  assert.equal(photoResult.status, 200);
  assert.equal((await writePhoto('firstOfficer', photoOp)).body.seq, photoResult.body.seq);
  const currentPhoto = (await writePhoto('captain')).body.flight.journeys[0].entries[0];
  assert.equal(currentPhoto.category, 'cargo-door');
  assert.match(currentPhoto.photo, /^[a-f0-9]{64}$/);
  assert.equal(currentPhoto.photoData, undefined);
  assert.equal((await writePhoto('firstOfficer', { ...photoOp, photoData: undefined })).status, 409);
  const otherJpeg = await readFile(new URL('../src/winter-b747.jpg', import.meta.url));
  assert.equal((await writePhoto('firstOfficer', { ...photoOp, photoData: otherJpeg.toString('base64') })).status, 409);
  const photoPath = photoRoomPath + '/photos/0/' + photoOp.id;
  const getPhoto = token => fetch(root + photoPath, { headers: token ? { Authorization: 'Bearer ' + token } : {} });
  assert.equal((await getPhoto()).status, 401);
  assert.equal((await getPhoto(techRoom.invites.captain)).status, 403);
  for (const role of ['ground', 'captain']) {
    const response = await getPhoto(photoRoom.invites[role]);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'image/jpeg');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), jpeg);
  }
  const invite = service => ({ kind: 'station-invite', service, replace: false });
  assert.equal((await writePhoto('captain', invite('maintenance'))).status, 409);
  const techInvite = await writePhoto('ground', invite('maintenance'));
  assert.equal(techInvite.status, 200);
  const fuelInvite = await writePhoto('ground', invite('fueler'));
  assert.equal(fuelInvite.status, 200);
  const techToken = techInvite.body.stationInvite.token;
  const fuelToken = fuelInvite.body.stationInvite.token;
  const maintenance = data => fetchRoom(photoRoomPath, techToken, data);
  const fueling = data => fetchRoom(photoRoomPath, fuelToken, data);
  const initialStation = (await maintenance()).body.flight;
  assert.deepEqual(Object.keys(initialStation).sort(), ['station', 'type']);
  assert.deepEqual(initialStation.station[0].cases, []);
  assert.equal((await getPhoto(techToken)).status, 404);
  assert.equal((await getPhoto(fuelToken)).status, 404);
  const technical = (kind, previous, values) => ({ kind, leg: 0, id: photoOp.id, previous, values });
  assert.equal((await maintenance(technical('technical-send', 0))).status, 409);
  assert.equal((await writePhoto('ground', technical('technical-send', 0))).status, 200);
  let visible = (await maintenance()).body.flight.station[0].cases[0];
  assert.equal(visible.entry.note, photoOp.values.note);
  assert.equal(visible.aircraft, photoResult.body.flight.journeys[0].entries[0].aircraft);
  assert.equal((await getPhoto(techToken)).status, 200);
  assert.equal((await maintenance(technical('technical-respond', 1, { status: 'inspection', note: 'Учебный осмотр' }))).status, 409);
  assert.equal((await writePhoto('ground', technical('technical-receive', 1))).status, 409);
  assert.equal((await maintenance(technical('technical-receive', 1))).status, 200);
  assert.equal((await writePhoto('captain', technical('technical-read', 2))).status, 200);
  assert.equal((await maintenance(technical('technical-respond', 2, { status: 'unknown', note: 'Учебный осмотр' }))).status, 409);
  assert.equal((await maintenance(technical('technical-respond', 2, { status: 'inspection', note: 'Учебный осмотр' }))).status, 200);
  let tracking = (await writePhoto('captain')).body.flight.briefing.technical[0][photoOp.id];
  assert.equal(tracking.received.actor, 'maintenance');
  assert.equal(tracking.responses[0].actor, 'maintenance');
  assert.equal(tracking.review.revision, 2);
  assert.equal(tracking.revision, 3);
  assert.equal((await writePhoto('captain', technical('technical-read', 3))).status, 200);
  assert.equal((await maintenance(technical('technical-respond', 3, { status: 'work-recorded', note: 'Работы внесены в учебную запись' }))).status, 200);
  tracking = (await writePhoto('ground')).body.flight.briefing.technical[0][photoOp.id];
  assert.equal(tracking.responses.length, 2);
  assert.equal((await fueling(technical('technical-respond', 4, { status: 'inspection', note: 'Учебный текст' }))).status, 409);

  const currentFuel = photoRoom.flight.briefing.versions[0][0];
  assert.equal((await writePhoto('firstOfficer', fuelAction('fuel-submit', 0, { source: ofpKey(currentFuel, 0), values: fuelValues }))).status, 200);
  assert.equal((await fueling()).body.flight.station[0].order, null);
  assert.equal((await fueling(fuelAction('fuel-receive', 1))).status, 409);
  assert.equal((await writePhoto('ground', fuelAction('fuel-receive', 1))).status, 200);
  visible = (await fueling()).body.flight.station[0].order;
  assert.equal(visible.reason, undefined);
  assert.equal(visible.received.actor, 'ground');
  const tank = fuelAction('fuel-deliver', 1, { values: { amount: visible.uplift, receipt: 'DEMO-STATION' } });
  assert.equal((await writePhoto('ground', tank)).status, 409);
  assert.equal((await maintenance(tank)).status, 409);
  assert.equal((await fueling(tank)).status, 200);
  const fuelResult = (await writePhoto('captain')).body.flight.journeys[0].fuelOrders[0];
  assert.equal(fuelResult.delivery.actor, 'fueler');
  assert.equal((await writePhoto('captain', fuelAction('fuel-verify', 1))).status, 200);
  assert.equal((await writePhoto('ground', invite('maintenance'))).status, 409);
  const rotated = await writePhoto('ground', { ...invite('maintenance'), replace: true });
  assert.equal(rotated.status, 200);
  assert.equal((await maintenance()).status, 403);
  assert.equal((await getPhoto(techToken)).status, 403);
  assert.equal((await getPhoto(rotated.body.stationInvite.token)).status, 200);

  const archiveId = 'demo-original-sheet-01';
  const archivePath = photoRoomPath + '/attachments/0/';
  const pdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n');
  const metadata = { name: 'Учебная ведомость.pdf', note: 'Демо-документ', category: 'load', package: 1 };
  const upload = async (token, fileId, info, bytes = pdf, type = 'application/pdf') => {
    const response = await fetch(root + archivePath + fileId, { method: 'POST', headers: {
      Authorization: 'Bearer ' + token, 'Content-Type': type,
      'X-Flightdesk-Attachment': encodeURIComponent(JSON.stringify(info)),
    }, body: bytes });
    return { status: response.status, body: await response.json() };
  };
  const downloadOriginal = (roleToken, fileId = archiveId) => fetch(root + archivePath + fileId,
    { headers: roleToken ? { Authorization: 'Bearer ' + roleToken } : {} });
  assert.equal((await downloadOriginal()).status, 401);
  assert.equal((await upload(fuelToken, archiveId, metadata)).status, 404);
  assert.equal((await upload(photoRoom.invites.firstOfficer, archiveId, { ...metadata, package: 77 })).status, 409);
  assert.equal((await upload(photoRoom.invites.firstOfficer, archiveId, metadata, Buffer.from('<html>'))).status, 400);
  const archived = await upload(photoRoom.invites.firstOfficer, archiveId, metadata);
  assert.equal(archived.status, 200);
  const record = archived.body.flight.archives[0][0];
  assert.deepEqual([record.aircraft, record.package, record.author, record.size], ['ДЕМО-31', 1, 'Второй пилот · Наталья Ильина', pdf.length]);
  assert.equal((await upload(photoRoom.invites.firstOfficer, archiveId, metadata)).body.seq, archived.body.seq);
  assert.equal((await upload(photoRoom.invites.firstOfficer, archiveId, { ...metadata, note: 'Другое примечание' })).status, 409);
  assert.equal((await downloadOriginal(techRoom.invites.captain)).status, 403);
  assert.equal((await downloadOriginal(rotated.body.stationInvite.token)).status, 404);
  for (const role of ['ground', 'captain']) {
    const response = await downloadOriginal(photoRoom.invites[role]);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'application/pdf');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), pdf);
  }
  assert.equal((await writePhoto('captain', { kind: 'ofp', leg: 0, key: ofpKey(currentFuel, 0) })).status, 200);
  const fact = await writePhoto('firstOfficer', { ...actual, previous: (await writePhoto('ground')).body.flight.journeys[0].revision });
  assert.equal(fact.status, 200);
  const closedArchive = await writePhoto('captain', close(fact.body.flight.journeys[0].revision));
  assert.equal(closedArchive.status, 200);
  const replacementId = 'demo-original-sheet-02';
  const correction = { ...metadata, name: 'Ведомость с уточнением.pdf', note: 'Уточнена опись', replaces: archiveId };
  assert.equal((await upload(photoRoom.invites.firstOfficer, replacementId, correction)).status, 409);
  assert.equal((await upload(photoRoom.invites.ground, replacementId, { ...metadata, note: 'Без опорной записи' })).status, 409);
  const corrected = await upload(photoRoom.invites.ground, replacementId, correction);
  assert.equal(corrected.status, 200);
  assert.equal(corrected.body.flight.archives[0][1].afterClosure, true);
  assert.equal(corrected.body.flight.archives[0][1].replaces, archiveId);
  assert.deepEqual(corrected.body.flight.journeys[0], closedArchive.body.flight.journeys[0]);
  assert.equal((await downloadOriginal(photoRoom.invites.captain, archiveId)).status, 200);
  assert.equal((await downloadOriginal(photoRoom.invites.captain, replacementId)).status, 200);
  assert.equal((await upload(photoRoom.invites.ground, 'demo-archive-fork-01', correction)).status, 409);
  console.log('PASS: private rooms, flight coordination, station roles, photos, original files and append-only archive revisions');
} finally {
  server.close();
}
