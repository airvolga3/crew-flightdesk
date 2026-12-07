const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = ['flight-data.js', 'documents.js', 'model.js', 'duty-schedule.js', 'preflight-checklist.js'].map(name => fs.readFileSync('src/' + name, 'utf8')).join('\n');
const sandbox = vm.createContext({ structuredClone });
vm.runInContext(source + '\nglobalThis.model = { createState, current, cached, apply, fleet, routes, navLog, fuelPlan, cargoRows, docCatalog, documentBody, demoFlights, flightForType, migrateAircraftDesignation, members, memberName, dutySchedule, dutyMinutes, dutyStepKey, applyDutyCheckin, dutyCheckins, preparationItems, preparationItem, applyPreparationCheck };', sandbox);
const { createState, current, cached, apply, fleet, routes, navLog, fuelPlan, cargoRows, docCatalog, documentBody, demoFlights, flightForType, migrateAircraftDesignation, members, memberName, dutySchedule, dutyMinutes, dutyStepKey, applyDutyCheckin, dutyCheckins, preparationItems, preparationItem, applyPreparationCheck } = sandbox.model;
const context = (leg = 0, role = 'captain') => ({ leg, role });
const s = createState();
assert.equal(current(s, 0).number, 1);
assert.equal(cached(s, context()).number, 1);
assert.equal(s.devices.captain.legs[0].reviewed, 0);
apply(s, 'offline', context());
apply(s, 'load-revision', context(0, 'ground'));
assert.equal(current(s, 0).number, 2);
assert.equal(current(s, 1).number, 1);
assert.equal(current(s, 0).docs.find(document => document.id === 'ofp').status, 'review-needed');
assert.equal(cached(s, context()).number, 1);
assert.equal(apply(s, 'sync', context()), false);
assert.equal(apply(s, 'review', context()), false);
assert.equal(current(s, 0).load.confirmedAt, null);
assert.equal(apply(s, 'confirm-load', context()), false);
apply(s, 'online', context());
assert.equal(apply(s, 'review', context()), false);
apply(s, 'sync', context());
assert.equal(cached(s, context()).number, 2);
assert.equal(cached(s, context(0, 'firstOfficer')).number, 1);
assert.equal(apply(s, 'review', context()), true);
assert.equal(s.devices.captain.legs[0].reviewed, 2);
assert.equal(current(s, 0).load.confirmedAt, null);
assert.equal(apply(s, 'confirm-load', context(0, 'ground')), true);
assert.ok(current(s, 0).load.confirmedAt);
assert.equal(cached(s, context()).load.confirmedAt, null);
apply(s, 'sync', context());
assert.ok(cached(s, context()).load.confirmedAt);
apply(s, 'replace-aircraft', context(0, 'ground'));
assert.equal(current(s, 0).number, 3);
assert.equal(current(s, 1).number, 2);
assert.equal(current(s, 0).aircraft, current(s, 1).aircraft);
assert.equal(current(s, 0).docs.find(document => document.id === 'ofp').status, 'withdrawn');
assert.equal(current(s, 0).load, null);
assert.equal(apply(s, 'confirm-load', context(0, 'ground')), false);
assert.equal(apply(s, 'review', context()), false);
apply(s, 'sync', context());
assert.equal(s.devices.captain.legs[0].reviewed, 2);
assert.equal(apply(s, 'review', context()), true);
assert.equal(current(s, 0).load, null);
assert.equal(apply(s, 'load-revision', context(0, 'ground')), true);
assert.equal(current(s, 0).docs.find(document => document.id === 'ofp').status, 'withdrawn');
assert.match(current(s, 0).detail, /для борта ДЕМО-02/);
assert.equal(apply(s, 'confirm-load', context(0, 'ground')), false);
assert.equal(current(s, 0).docs.find(doc => doc.id === 'notoc').status, 'withdrawn');
assert.deepEqual(Object.keys(demoFlights), ['DEMO707', 'DEMO124', 'DEMO737', 'DEMO747']);
assert.equal(demoFlights.DEMO707.type, 'il76');
const usedBoards = new Set();
const assignedNames = new Set();
for (const [type, counts] of Object.entries({ il76: [4, 4], an124: [6, 7], b737: [2, 0], b747: [2, 0] })) {
  const typed = createState(type);
  const assignment = flightForType(type);
  assert.equal(assignment.type, type);
  const schedule = dutySchedule(type);
  const events = schedule.groups.flatMap(group => group.rows);
  const movement = events.filter(event => event.record);
  const byId = id => events.find(event => event.id === id);
  assert.equal(schedule.duration, dutyMinutes(schedule.finish) - dutyMinutes(schedule.report));
  assert.equal(schedule.block, 370);
  assert.equal(schedule.airborne, 354);
  assert.ok(byId('arrival').from < schedule.report && schedule.report < schedule.medicalStart);
  assert.ok(byId('medical').to < schedule.briefingStart && byId('briefing').to < schedule.transferStart);
  assert.ok(byId('transfer-to-aircraft').to < movement[0].from);
  assert.equal(movement.length, 8);
  assert.equal(new Set(events.map(dutyStepKey)).size, events.length);
  assert.equal(movement[2].from, navLog(type, 0).at(-1).eta);
  assert.equal(movement[6].from, navLog(type, 1).at(-1).eta);
  assert.ok(byId('transfer-from-aircraft').detail.includes('DEMO EAST'));
  for (let index = 1; index < events.length; index += 1) {
    const prior = events[index - 1];
    assert.ok((prior.to ?? prior.from) <= events[index].from, type + ' schedule order: ' + events[index].id);
  }
  assert.ok(!usedBoards.has(assignment.original));
  usedBoards.add(assignment.original);
  assert.ok(!usedBoards.has(assignment.spare));
  usedBoards.add(assignment.spare);
  assert.equal(current(typed, 0).aircraft, assignment.original);
  assert.equal(apply(typed, 'sync', context(0, 'radio')), type === 'an124');
  assert.equal(fleet[type].flight.length, counts[0]);
  assert.equal(fleet[type].technical.length, counts[1]);
  assert.equal(Object.keys(typed.devices).length, counts[0] + counts[1]);
  assert.equal(Object.keys(assignment.crew).length, members(type).length);
  assert.equal(preparationItems(type, 'ground').length, 0);
  assert.equal(preparationItems(type, 'radio').includes('radioPlan'), type === 'an124');
  for (const member of members(type)) {
    const tasks = preparationItems(type, member.id);
    assert.ok(tasks.length >= 3, type + ' prep: ' + member.id);
    assert.equal(new Set(tasks).size, tasks.length);
    for (const id of tasks) {
      const item = preparationItem(current(typed, 0), 0, member.id, id);
      assert.ok(item.sources.length && item.pending.every(Boolean), id + ' refers to documents in the package');
    }
  }
  for (const member of members(type)) {
    const name = memberName(type, member.id);
    assert.match(name, /^\p{Lu}\p{Ll}+ \p{Lu}\p{Ll}+$/u);
    assert.ok(!assignedNames.has(name), name + ' appears on multiple assignments');
    assignedNames.add(name);
  }
  for (const leg of [0, 1]) {
    const pack = current(typed, leg);
    const nav = navLog(type, leg);
    const fuel = fuelPlan(type, leg);
    assert.equal(pack.docs.length, docCatalog.length);
    assert.equal(nav.length, 5);
    assert.equal(nav[0].eta, routes[leg].takeoff);
    assert.equal(nav.at(-1).eta, leg === 0 ? '12:06' : '16:01');
    assert.equal(nav[0].remaining - nav.at(-1).remaining, fuel.trip);
    assert.equal(fuel.block, fuel.taxi + fuel.trip + fuel.contingency + fuel.alternate + fuel.reserve);
    assert.equal(cargoRows(pack.load).reduce((sum, item) => sum + item[2], 0), pack.cargoMass);
    for (const document of pack.docs) assert.ok(documentBody(document, pack, leg).length > 100, type + ' ' + document.id);
    const dispatchOrder = documentBody(pack.docs.find(document => document.id === 'dispatch'), pack, leg);
    assert.ok(dispatchOrder.includes(leg ? schedule.turnaroundBriefing : schedule.briefingStart));
    assert.ok(dispatchOrder.includes(schedule.finish));
    assert.match(documentBody(pack.docs.find(document => document.id === 'fpl'), pack, leg), new RegExp(assignment.id));
    const crewDocument = documentBody(pack.docs.find(document => document.id === 'crew'), pack, leg);
    const flightPlan = documentBody(pack.docs.find(document => document.id === 'ofp'), pack, leg);
    for (const member of members(type)) assert.ok(crewDocument.includes(memberName(type, member.id)));
    for (const member of fleet[type].flight) assert.ok(flightPlan.includes(memberName(type, member.id)));
  }
  assert.equal(apply(typed, 'replace-aircraft', context(0, 'ground')), true);
  assert.equal(current(typed, 0).aircraft, assignment.spare);
  assert.equal(current(typed, 1).type, type);
  assert.equal(cached(typed, context()).aircraft, assignment.original);
}
assert.deepEqual(
  [dutySchedule('il76').report, dutySchedule('il76').finish, dutySchedule('il76').duration],
  ['07:05', '17:00', 595],
);
const checkinTime = '2027-01-18T07:11:00.000Z';
assert.equal(applyDutyCheckin('il76', 'ground', 'report', 'mark', checkinTime), false);
assert.equal(applyDutyCheckin('il76', 'tech1', 'report', 'mark', checkinTime), false);
assert.equal(applyDutyCheckin('il76', 'captain', 'invalid-step', 'mark', checkinTime), false);
assert.equal(applyDutyCheckin('il76', 'captain', 'offblock-1', 'mark', checkinTime), true);
assert.equal(applyDutyCheckin('il76', 'captain', 'offblock-1', 'mark', 'later'), false);
assert.equal(dutyCheckins.il76['offblock-1'].captain, checkinTime);
assert.equal(dutyCheckins.il76['offblock-2'], undefined);
assert.equal(dutyCheckins.an124['offblock-1'], undefined);
assert.equal(applyDutyCheckin('il76', 'firstOfficer', 'offblock-1', 'undo', checkinTime), false);
assert.equal(applyDutyCheckin('il76', 'firstOfficer', 'offblock-1', 'mark', checkinTime), true);
assert.equal(applyDutyCheckin('il76', 'captain', 'offblock-1', 'undo', checkinTime), true);
assert.equal(dutyCheckins.il76['offblock-1'].captain, undefined);
assert.equal(dutyCheckins.il76['offblock-1'].firstOfficer, checkinTime);
const prepState = createState();
const prepPack = current(prepState, 0);
assert.equal(applyPreparationCheck(prepPack, 0, 'ground', 'package', 'mark', checkinTime), false);
assert.equal(applyPreparationCheck(prepPack, 0, 'firstOfficer', 'performance', 'mark', checkinTime), false);
for (const id of ['package', 'ofp', 'meteo']) {
  assert.equal(applyPreparationCheck(prepPack, 0, 'captain', id, 'mark', checkinTime), true);
  assert.equal(preparationItem(prepPack, 0, 'captain', id).marked, checkinTime);
}
assert.equal(preparationItem(prepPack, 1, 'captain', 'package').marked, null);
assert.equal(preparationItem(prepPack, 0, 'firstOfficer', 'package').marked, null);
assert.equal(applyPreparationCheck(prepPack, 0, 'captain', 'ofp', 'mark', 'later'), false);
assert.equal(apply(prepState, 'load-revision', context(0, 'ground')), true);
const updatedPrep = current(prepState, 0);
assert.ok(preparationItem(updatedPrep, 0, 'captain', 'package').revisit);
assert.equal(preparationItem(updatedPrep, 0, 'captain', 'ofp').marked, null);
assert.equal(applyPreparationCheck(updatedPrep, 0, 'captain', 'ofp', 'mark', checkinTime), false);
assert.equal(preparationItem(updatedPrep, 0, 'captain', 'meteo').marked, checkinTime);
assert.equal(applyPreparationCheck(updatedPrep, 0, 'captain', 'meteo', 'undo', checkinTime), true);
assert.equal(preparationItem(updatedPrep, 0, 'captain', 'meteo').marked, null);
const oldAn = createState('an124');
const oldPacket = current(oldAn, 0);
oldPacket.aircraft = 'ДЕМО-02';
oldPacket.detail = 'Борт ДЕМО-01 заменён на ДЕМО-02.';
oldAn.devices.captain.legs[0].snapshot.aircraft = 'ДЕМО-01';
const oldJourney = [{ basis: { aircraft: 'ДЕМО-01', version: 1 } }];
const oldPlanner = [{ source: { aircraft: 'ДЕМО-02', number: 2 } }, null];
migrateAircraftDesignation('an124', oldAn, oldJourney, oldPlanner);
assert.equal(oldPacket.aircraft, 'ДЕМО-12');
assert.equal(oldPacket.detail, 'Борт ДЕМО-11 заменён на ДЕМО-12.');
assert.equal(cached(oldAn, context()).aircraft, 'ДЕМО-11');
assert.equal(oldJourney[0].basis.aircraft, 'ДЕМО-11');
assert.equal(oldPlanner[0].source.aircraft, 'ДЕМО-12');
migrateAircraftDesignation('an124', oldAn, oldJourney, oldPlanner);
assert.equal(oldPacket.aircraft, 'ДЕМО-12');
console.log('PASS: 4 types, both legs, named crew assignments, duty, crew check-ins, and versioned preparation checks, 23 templates, fuel/cargo arithmetic, offline and revision safeguards');
