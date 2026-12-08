function awcTime(value) {
  const timestamp = typeof value === 'number' ? value * 1000 : Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function awcTerminalReports(rows, kind) {
  const knownStations = new Set(liveWeatherSample.stations.map(station => station.id));
  const latest = new Map();
  for (const row of rows) {
    const raw = kind === 'metar' ? row.rawOb : row.rawTAF;
    const issued = awcTime(kind === 'metar' ? row.obsTime : row.issueTime);
    if (!knownStations.has(row.icaoId) || typeof raw !== 'string' || !raw.trim() || !issued) continue;
    if ((latest.get(row.icaoId)?.issued ?? '') >= issued) continue;
    latest.set(row.icaoId, { station: row.icaoId, raw, issued, ...(kind === 'taf' ? {
      from: awcTime(row.validTimeFrom), to: awcTime(row.validTimeTo),
    } : {}) });
  }
  return Array.from(latest.values());
}

function awcRegionalSigmets(features, now) {
  return features.flatMap(({ properties }) => {
    const { firId, rawSigmet, validTimeFrom, validTimeTo } = properties ?? {};
    const from = awcTime(validTimeFrom);
    const to = awcTime(validTimeTo);
    if (!liveWeatherSample.firs.includes(firId) || !from || !to || Date.parse(to) <= now ||
      typeof rawSigmet !== 'string' || !rawSigmet.trim()) return [];
    return [{ fir: firId, raw: rawSigmet, from, to }];
  });
}

function createWeatherSampleFeed(fetcher = fetch, clock = Date.now) {
  const cacheDuration = 60000;
  const ids = liveWeatherSample.stations.map(station => station.id).join(',');
  let expires = 0;
  let cache;
  let inFlight;
  const load = async kind => {
    const sigmet = kind === 'sigmet';
    const query = sigmet ? 'format=geojson' : 'format=json&ids=' + ids;
    const url = 'https://aviationweather.gov/api/data/' + kind + '?' + query;
    try {
      const response = await fetcher(url, { signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'CrewFlightdesk/1.0' } });
      if (!response.ok) return { ok: false };
      const received = clock();
      const checkedAt = new Date(received).toISOString();
      if (response.status === 204) return { ok: true, checkedAt, items: [] };
      const body = await response.json();
      const items = sigmet ? awcRegionalSigmets(body.features, received) : awcTerminalReports(body, kind);
      return { ok: true, checkedAt, items };
    } catch { return { ok: false }; }
  };
  return () => {
    if (clock() < expires) return Promise.resolve(cache);
    if (!inFlight) {
      inFlight = Promise.all(liveWeatherSample.products.map(async kind => [kind, await load(kind)])).then(results => {
        cache = Object.fromEntries(results);
        expires = clock() + cacheDuration;
        return cache;
      }).finally(() => { inFlight = null; });
    }
    return inFlight;
  };
}

const weatherSampleFeed = createWeatherSampleFeed();
