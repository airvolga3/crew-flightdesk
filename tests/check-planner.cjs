const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const files = ['flight-data.js', 'planner-model.js'];
const code = files.map(file => fs.readFileSync('src/' + file, 'utf8')).join('\n');
vm.runInNewContext(code + `
for (let leg = 0; leg < routes.length; leg++) {
  const draft = newPlannerDraft('il76', leg, {number: 1, aircraft: 'DEMO'});
  const variants = plannerVariants(leg, draft);
  assert.equal(variants.length, 4);
  assert.equal(variants[0].crosses, true);
  assert.equal(variants[1].crosses, false);
  assert.equal(variants[2].crosses, false);
  assert.equal(variants[0].route[0].key, variants[1].route[0].key);
  assert.equal(variants[0].route.at(-1).key, variants[2].route.at(-1).key);
  assert.equal(variants[0].estimate.rows[0].eta, routes[leg].takeoff);
  assert.equal(variants[0].estimate.fuel, Math.round(variants[0].estimate.nm * draft.burn / draft.speed));
  draft.route = variants[2].route.map(point => ({ ...point }));
  draft.route[1].lat = 0;
  assert.notEqual(plannerVariants(leg, draft)[2].route[1].lat, 0);
  assert.deepEqual(plannerVariants(leg, draft)[0].route.map(point => point.key), routes[leg].fixes);
  assert.ok(plannerEstimate(variants[0].route, { ...draft, speed: 100, departure: '23:50' }).rows.at(-1).eta.includes('+1'));
}
const zone = { south: 0, north: 2, west: 0, east: 2 };
assert.ok(plannerCrosses([{ lat: 1, lon: -1 }, { lat: 1, lon: 3 }], zone));
assert.ok(plannerCrosses([{ lat: 2, lon: 2 }, { lat: 1, lon: 3 }], zone));
assert.ok(!plannerCrosses([{ lat: 3, lon: 0 }, { lat: 3, lon: 3 }], zone));
assert.ok(!plannerCrosses([{ lat: 1, lon: 3 }, { lat: 1, lon: 4 }], zone));
assert.equal(plannerCsvCell('=2+2').charCodeAt(1), 39);
`, {assert});
console.log('PASS: both legs, true comparison baseline, closure intersection, draft isolation, rollover and export');
