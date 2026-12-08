const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

assert.ok(fs.existsSync('src/calendar-data.js'), 'The demo calendar data must be part of the app');
const src = ['flight-data.js', 'calendar-data.js'].map(file => fs.readFileSync('src/' + file, 'utf8')).join('\n');
vm.runInNewContext(src + `
assert.equal(calendarFlights.length, 32);
assert.equal(new Set(calendarFlights.map(flight => flight.id)).size, 32);
assert.equal(new Set(calendarFlights.filter(flight => flight.featured).map(flight => flight.profile.id)).size, 4);
assert.equal(filterCalendar({ status: 'completed' }).length, 12);
assert.equal(filterCalendar({ status: 'active' }).length, 4);
assert.equal(filterCalendar({ status: 'planned' }).length, 16);
assert.ok(filterCalendar({ international: true }).length >= 8);
assert.equal(filterCalendar({ date: '2027-01-18', number: 'demo 747' })[0].id, 'DEMO747');
for (const type of Object.keys(fleet)) assert.equal(filterCalendar({type}).length, 8);
for (const flight of calendarFlights) {
  assert.equal(Boolean(flight.actual), flight.status === 'completed');
  assert.equal(Object.keys(flight.crew).length, fleet[flight.type].flight.length);
  assert.ok(flight.legs.length >= 1);
  assert.equal(flight.international, new Set(flight.legs.flatMap(leg => [leg.origin.country, leg.destination.country])).size > 1);
  for (const leg of flight.legs) {
    assert.equal(leg.points[0], leg.origin);
    assert.equal(leg.points.at(-1), leg.destination);
    assert.notEqual(leg.alternate.name, leg.destination.name);
    assert.ok(leg.onblock > leg.offblock);
    assert.ok(leg.fuel.block > leg.fuel.trip);
    assert.ok(leg.cargo > 0);
  }
  if (flight.actual) assert.ok(flight.actual.end >= flight.legs.at(-1).offblock);
}
const rehearsal = calendarFlights.find(flight => flight.id === 'DEMO747');
assert.equal(rehearsal.legs[0].origin.name, 'Северный');
assert.equal(rehearsal.legs[0].destination.name, 'Степной');
assert.equal(rehearsal.legs[0].cargo, 22400);
assert.equal(rehearsal.legs[0].offblock, '2027-01-18T08:40:00.000Z');
const captain = { role: 'captain', name: 'Сергей Кедров' };
assert.ok(calendarFlights.some(flight => canOpenCalendarFlight(flight, captain)));
assert.ok(!calendarFlights.some(flight => flight.type === 'b747' && canOpenCalendarFlight(flight, captain)));
assert.ok(!canOpenCalendarFlight(rehearsal, captain));
assert.ok(canOpenCalendarFlight(rehearsal, { role: 'captain', name: 'Константин Мерзляков' }));
assert.ok(!canOpenCalendarFlight(rehearsal, { role: 'firstOfficer', name: 'Константин Мерзляков' }));
assert.ok(!canOpenCalendarFlight(rehearsal, { room: 'DEMO707' }));
assert.ok(canOpenCalendarFlight(rehearsal, { room: 'DEMO747' }));
const distinct = calendarFlights.find(flight => flight.id === 'DEMO125');
const prepared = buildCalendarWorkspace(distinct);
assert.equal(prepared.assignment.crew.captain, 'Сергей Кедров');
assert.equal(prepared.legs[0].origin, 'Волжский');
assert.equal(prepared.legs.at(-1).destination, 'Оазис');
assert.equal(prepared.routes[0].alternate, 'Д-ПТ');
assert.equal(prepared.legs[0].cargo, distinct.legs[0].cargo);
const overnight = calendarFlights.find(flight => flight.id === 'DEMO751');
const pacific = buildCalendarWorkspace(overnight);
assert.equal(pacific.legs.length, 1);
assert.equal(pacific.legs[0].onblock.slice(0, 10), '2027-01-11');
`, { assert, URLSearchParams });
console.log('PASS: calendar counts, filters, four detailed routes, leg data and DEMO 747 compatibility');

const core = ['documents.js', 'model.js', 'scheduled-workspace.js', 'journey-model.js', 'duty-schedule.js', 'planner-model.js']
  .map(file => fs.readFileSync('src/' + file, 'utf8')).join('\n');
const ids = vm.runInNewContext(src + '\ncalendarFlights.map(flight => flight.id)', {});
for (const id of ids) {
  vm.runInNewContext(src + '\n' + core + `
assert.equal(workspaceFlight.id, expectedId);
const briefing = createState(workspaceFlight.type);
const schedule = dutySchedule(workspaceFlight.type);
assert.ok(Number.isFinite(schedule.duration) && schedule.duration > 0);
assert.equal(schedule.report, calendarUtcTime(workspaceFlight.report));
assert.equal(schedule.finish, calendarUtcTime(workspaceFlight.end));
assert.equal(briefing.versions.length, workspaceFlight.legs.length);
assert.equal(flightForType(workspaceFlight.type).crew.captain, workspaceFlight.crew.captain);
for (const [index, leg] of workspaceFlight.legs.entries()) {
  const pack = current(briefing, index);
  const basis = makeBasis(pack, index);
  assert.equal(pack.cargoMass, leg.cargo);
  assert.equal(basis.onblock, leg.onblock.slice(0, 16));
  assert.equal(basis.block, leg.fuel.block);
  assert.ok(ofpContents(pack, index).includes(leg.destination.name));
  assert.ok(weatherReport(index).includes(leg.alternate.name));
  const variants = plannerVariants(index, newPlannerDraft(workspaceFlight.type, index, pack));
  assert.ok(variants.every(item => item.route.at(-1).name === leg.destination.name));
}
const journeys = {};
seedArchivedCalendarJourneys(workspaceFlight.type, briefing);
if (workspaceReadOnly) {
  assert.equal(journeys[workspaceFlight.type].length, workspaceFlight.legs.length);
  assert.ok(journeys[workspaceFlight.type].every(leg => leg.closed && leg.receipt && leg.actual.onblock));
}
`, { assert, URLSearchParams, structuredClone, location: { search: '?flight=' + id, hash: '' },
    sessionStorage: { getItem: () => null }, expectedId: id });
}
console.log('PASS: 32 full workplaces with flight-specific crew, legs, plans, weather and archived actuals');
