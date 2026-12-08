const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = ['src/weather-sample.js', 'sync/weather.js'].map(file => fs.readFileSync(file, 'utf8')).join('\n');
const requested = [];
let failMetar = false;
const now = Date.parse('2026-12-08T12:15:00Z');
const fetcher = async address => {
  const url = new URL(address);
  requested.push(url);
  if (url.pathname.endsWith('/metar')) {
    if (failMetar) return new Response(null, { status: 503 });
    return Response.json([
      { icaoId: 'EHAM', rawOb: 'EHAM TEST OLDER', obsTime: now / 1000 - 7200 },
      { icaoId: 'EHAM', rawOb: 'EHAM TEST NEWER', obsTime: now / 1000 - 600 },
      { icaoId: 'KJFK', rawOb: 'KJFK NOT IN THIS SAMPLE', obsTime: now / 1000 },
    ]);
  }
  if (url.pathname.endsWith('/taf')) return new Response(null, { status: 204 });
  return Response.json({ type: 'FeatureCollection', features: [
    { properties: { firId: 'EHAA', rawSigmet: 'SAMPLE ACTIVE', validTimeFrom: '2026-12-08T12:00:00Z', validTimeTo: '2026-12-08T14:00:00Z' } },
    { properties: { firId: 'EHAA', rawSigmet: 'SAMPLE EXPIRED', validTimeFrom: '2026-12-08T10:00:00Z', validTimeTo: '2026-12-08T12:00:00Z' } },
    { properties: { firId: 'KZNY', rawSigmet: 'OUTSIDE EXAMPLE', validTimeFrom: '2026-12-08T12:00:00Z', validTimeTo: '2026-12-08T14:00:00Z' } },
  ] });
};

(async () => {
  const create = vm.runInNewContext(source + '\ncreateWeatherSampleFeed', { fetch: fetcher, URL, AbortSignal });
  let clock = now;
  const feed = create(fetcher, () => clock);
  const [first, concurrent] = await Promise.all([feed(), feed()]);
  assert.equal(first, concurrent);
  assert.equal(requested.length, 3);
  assert.equal(requested.find(request => request.pathname.endsWith('/metar')).searchParams.get('ids'), 'EHAM,EDDF,EBBR');
  assert.equal(first.metar.items.length, 1);
  assert.equal(first.metar.items[0].raw, 'EHAM TEST NEWER');
  assert.equal(first.metar.checkedAt, '2026-12-08T12:15:00.000Z');
  assert.equal(first.taf.ok, true);
  assert.equal(first.taf.items.length, 0);
  assert.equal(first.sigmet.items.length, 1);
  assert.equal(first.sigmet.items[0].raw, 'SAMPLE ACTIVE');
  await feed();
  assert.equal(requested.length, 3);
  clock += 61000;
  failMetar = true;
  const partial = await feed();
  assert.equal(requested.length, 6);
  assert.equal(partial.metar.ok, false);
  assert.equal(partial.metar.checkedAt, undefined);
  assert.equal(partial.taf.ok, true);
  console.log('PASS: real-source request scope, observation freshness, selected FIRs, deduplication, and partial feed failures');
})().catch(error => { console.error(error); process.exitCode = 1; });
