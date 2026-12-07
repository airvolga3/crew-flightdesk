const plannerDrafts = Object.fromEntries(Object.keys(fleet).map(type => [type, [null, null]]));
const plannerAreas = [
  { south: 52.3, north: 55, west: 53.1, east: 56.4 },
  { south: 48, north: 50.5, west: 85, east: 88.2 },
];
const plannerBypasses = [
  { north: [[55.85, 50.5], [56.2, 57.8]], south: [[50.9, 51.8], [50.75, 58.2]] },
  { north: [[51.35, 83.3], [51.6, 90.1]], south: [[46.45, 82.4], [46.3, 90.9]] },
];
const plannerRegion = { south: 38, north: 63, west: 29, east: 115 };
const plannerNames = { issued: 'Маршрут из OFP', north: 'Северный обход', south: 'Южный обход', draft: 'Черновик' };

function plannerIssued(leg) {
  return routes[leg].fixes.map(key => ({ key, ...points[key] }));
}

function newPlannerDraft(type, leg, pack) {
  const issued = plannerIssued(leg);
  const duration = routes[leg].minutes.at(-1);
  const sum = issued.slice(1).reduce((total, point, index) => total + distance(issued[index], point), 0);
  return {
    route: issued, alternate: routes[leg].alternate, departure: routes[leg].takeoff,
    speed: Math.round(sum * 60 / duration), burn: Math.round(fuelPlan(type, leg).trip * 60 / duration),
    closed: true, source: { number: pack.number, aircraft: pack.aircraft }, next: 1,
  };
}

function plannerEstimate(route, { speed, burn, departure }) {
  const [hours, minutes] = departure.split(':').map(Number);
  let total = 0;
  let elapsed = 0;
  const rows = route.map((point, index) => {
    const from = route[index - 1];
    const nm = from ? distance(from, point) : 0;
    total += nm;
    elapsed = Math.round(total * 60 / speed);
    const day = Math.floor((hours * 60 + minutes + elapsed) / 1440);
    return { point, nm, track: nm ? track(from, point) : '—', elapsed,
      eta: timePlus(departure, elapsed) + (day ? ' +' + day : '') };
  });
  return { rows, nm: total, minutes: elapsed, fuel: Math.round(total * burn / speed) };
}

function plannerCrosses(route, zone) {
  // Clip each line segment to the same latitude/longitude rectangle drawn on the chart.
  return route.slice(1).some((to, index) => {
    const from = route[index];
    let entry = 0;
    let exit = 1;
    const axes = [
      [from.lat, to.lat - from.lat, zone.south, zone.north],
      [from.lon, to.lon - from.lon, zone.west, zone.east],
    ];
    for (const [origin, change, low, high] of axes) {
      if (change === 0) {
        if (origin < low || origin > high) return false;
        continue;
      }
      const first = (low - origin) / change;
      const second = (high - origin) / change;
      entry = Math.max(entry, Math.min(first, second));
      exit = Math.min(exit, Math.max(first, second));
      if (entry > exit) return false;
    }
    return true;
  });
}

function plannerVariants(leg, draft) {
  const issued = plannerIssued(leg);
  const make = (id, route) => ({
    id, name: plannerNames[id], route,
    crosses: plannerCrosses(route, plannerAreas[leg]),
    estimate: plannerEstimate(route, draft),
  });
  const bypass = direction => {
    const prefix = direction === 'north' ? 'С' : 'Ю';
    const middle = plannerBypasses[leg][direction].map(([lat, lon], index) => {
      const id = prefix + (index + 1);
      return { key: direction + (index + 1), id, name: id, lat, lon };
    });
    return [issued[0], issued[1], ...middle, issued[3], issued.at(-1)];
  };
  return [make('issued', issued), make('north', bypass('north')), make('south', bypass('south')), make('draft', draft.route)];
}

function plannerContains(lat, lon) {
  return Number.isFinite(lat) && Number.isFinite(lon) &&
    lat >= plannerRegion.south && lat <= plannerRegion.north &&
    lon >= plannerRegion.west && lon <= plannerRegion.east;
}

function plannerCsvCell(value) {
  const text = String(value);
  const safe = typeof value === 'string' && /^[=+@\-\s]/.test(text) ? "'" + text : text;
  return '"' + safe.replaceAll('"', '""') + '"';
}
