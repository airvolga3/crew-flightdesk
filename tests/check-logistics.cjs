const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const code = ['flight-data.js', 'calendar-data.js', 'crew-logistics.js']
  .map(file => fs.readFileSync('src/' + file, 'utf8')).join('\n');
vm.runInNewContext(code + `
const international = calendarFlights.find(flight => flight.id === 'DEMO125');
const plan = crewLogisticsPlan(international);
const events = plan.groups.flatMap(group => group.events);
const step = id => events.find(event => event.id === id);
assert.ok(step('positioning-out').at < step('origin-hotel').at);
assert.ok(step('origin-hotel').at < step('origin-transfer').at);
assert.ok(step('origin-report').at === international.report);
assert.ok(step('origin-transfer').at < international.report);
assert.ok(step('destination-transfer').at > international.end);
assert.ok(step('destination-hotel').at < step('hotel-checkout').at);
assert.ok(step('hotel-checkout').at <= step('return-transfer').at);
assert.ok(events.some(event => event.id === 'transit-meal-1'));
assert.ok(canOpenCalendarFlight(international, { role: 'radio', name: 'Марина Белова' }));
assert.ok(canOpenCalendarFlight(international, { role: 'tech1', name: 'Кирилл Туманов' }));
assert.ok(!canOpenCalendarFlight(international, { role: 'captain', name: 'Андрей Ветров' }));
assert.ok(calendarFlights.every(flight => canOpenCalendarFlight(flight, { role: 'ground' })));
assert.ok(calendarFlights.every(flight => canOpenCalendarFlight(flight, { role: 'flightOffice' })));
assert.ok(!canOpenCalendarFlight(international, { role: 'ground', room: 'DEMO747' }));
for (const flight of calendarFlights) {
  const steps = crewLogisticsPlan(flight).groups.flatMap(group => group.events);
  assert.equal(new Set(steps.map(event => event.id)).size, steps.length);
  assert.ok(steps.every((event, index) => !index || event.at >= steps[index - 1].at), flight.id);
  assert.ok(steps.every(event => event.station.zone && event.location && event.detail), flight.id);
  assert.ok(steps.some(event => event.id === 'destination-meal'), flight.id);
  const stations = crewContactStations(flight);
  assert.equal(new Set(stations.map(station => station.id)).size, stations.length, flight.id);
  for (const leg of flight.legs) {
    for (const airport of [leg.origin, leg.destination, leg.alternate]) {
      const station = stations.find(station => station.id === airport.id);
      assert.ok(station, flight.id + ' ' + airport.name);
      for (const service of ['handling', 'airport', 'security', 'cargo', 'agent', 'hotel', 'transfer']) {
        const contact = station.contacts.find(contact => contact.id === service);
        assert.ok(contact?.extension && contact.email.endsWith('.invalid'), airport.name + ' ' + service);
      }
    }
  }
  for (const event of steps) {
    const station = stations.find(station => station.id === event.station.id);
    assert.ok(station?.contacts.some(contact => contact.id === event.service), flight.id + ' ' + event.id);
  }
}
assert.equal(step('origin-hotel').service, 'hotel');
assert.equal(step('destination-transfer').service, 'transfer');
assert.equal(step('transit-meal-1').service, 'catering');
const contactStations = crewContactStations(international);
assert.ok(contactStations.some(station => station.name === 'База экипажа'));
assert.ok(contactStations.find(station => station.name === 'Каспийский').roles.includes('Техпосадка'));
assert.ok(contactStations.find(station => station.name === 'Долинный').roles.includes('Запасной'));
assert.match(crewContactDirectory(international, { station: 'Д-КС' }), /data-contact-station="Д-КС" open/);
assert.match(crewContactDirectory(international, { expanded: true }), /Служба авиационной безопасности/);
`, { assert });
console.log('PASS: 32 crew itineraries and station directories, alternates, airport services and event contacts');
