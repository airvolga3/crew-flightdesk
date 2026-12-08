const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const files = ['flight-data.js', 'calendar-data.js', 'map-base.js', 'map.js'];
const code = files.map(file => fs.readFileSync('src/' + file, 'utf8')).join('\n');
vm.runInNewContext(code + `
const demo = calendarFlights.find(flight => flight.id === 'DEMO125');
const both = routeChartData(demo.legs, 'all', 0, 'night');
const later = routeChartData(demo.legs, 'leg', 1, 'night');
assert.equal(both.markers.filter(item => item.kind === 'alternate').length, 2);
assert.equal(both.markers.filter(item => item.kind === 'airport').length, 3);
assert.equal(both.lines.length, 4);
assert.equal(both.kinds.get(demo.legs[0].origin.key), 'Вылет');
assert.equal(both.kinds.get(demo.legs[1].destination.key), 'Назначение');
assert.equal(later.kinds.get(demo.legs[1].alternate.key), 'Запасной');
assert.equal(later.distance, demo.legs[1].points.slice(1).reduce((sum, item, i) => sum + distance(demo.legs[1].points[i], item), 0));
assert.equal(chartGridStep(20, 600), 5);
assert.equal(chartGridStep(2, 600), 0.5);
assert.deepEqual(chartScaleBar(12), { nm: 400, pixels: 80 });
assert.ok(baseGeography.land.some(([, rings]) => rings.slice(1).some(ring =>
  ring.some(([lon, lat]) => lon > 48 && lon < 54 && lat > 38 && lat < 46))));
assert.ok(baseGeography.places.some(([, , , city]) => city === 'Астана'));
`, { assert });
console.log('PASS: route scope, point types, alternates, route distance, grid and scale bar');
