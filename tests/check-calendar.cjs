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
const query = search => new URLSearchParams(search);
assert.equal(readCalendarPage(query('?screen=calendar')).screen, 'calendar');
assert.equal(readCalendarPage(query('?flight=DEMO125')).flight.id, 'DEMO125');
assert.equal(readCalendarPage(query('?flight=DEMO751')).flight.status, 'completed');
assert.equal(readCalendarPage(query('?flight=DEMO747')).screen, 'rehearsal');
assert.equal(readCalendarPage(query('?flight=DEMO747'), 'DEMO707').screen, 'flight');
assert.equal(readCalendarPage(query('?flight=DEMO747'), 'DEMO747').screen, 'rehearsal');
assert.equal(readCalendarPage(query('?flight=invalid')).screen, 'workspace');
`, { assert, URLSearchParams });
console.log('PASS: calendar counts, filters, four detailed routes, leg data and DEMO 747 compatibility');
