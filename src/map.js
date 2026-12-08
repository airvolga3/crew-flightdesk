const mapPalettes = {
  day: {
    background: '#e9efe6', field: '#f0f3eb', grid: '#c4d2c5', axis: '#4d6557',
    coast: '#8da6a0', water: '#d1e3e7', river: '#85abb6', place: '#49675f', primary: '#175943', secondary: '#586e68',
    alternate: '#85531a', point: '#245846', outline: '#ffffff', label: '#163029',
  },
  night: {
    background: '#102d24', field: '#24483a', grid: '#36594c', axis: '#a5bdb0',
    coast: '#557b72', water: '#112c38', river: '#4f7782', place: '#9ab6ad', primary: '#bcedd2', secondary: '#83a997',
    alternate: '#edc181', point: '#d6f1dc', outline: '#244c3c', label: '#f0f5ed',
  },
  winter: {
    background: '#ebefe8', field: '#f7f5e9', grid: '#c3d1c6', axis: '#4d6557',
    coast: '#8faeaa', water: '#d3e2e4', river: '#85aab1', place: '#4d6862', primary: '#234c42', secondary: '#586e68',
    alternate: '#85531a', point: '#245846', outline: '#ffffff', label: '#163029',
  },
  winterCover: {
    background: '#183733', field: '#305248', grid: '#54756a', axis: '#c5d6c9',
    coast: '#71978a', water: '#274550', river: '#678d98', place: '#b3c9c1', primary: '#e8ede1', secondary: '#a3c4b2',
    alternate: '#f1c585', point: '#f6eddb', outline: '#244c3c', label: '#f7f3e7',
  },
};

function issuedChartLegs() {
  return routes.map(route => ({
    points: route.fixes.map(key => ({ key, ...points[key] })),
    alternate: { key: route.alternate, ...points[route.alternate] },
  }));
}

function routeChartData(legs, scope, activeLeg, theme) {
  const colors = mapPalettes[theme];
  const selected = scope === 'all' ? legs : [legs[activeLeg]];
  const markers = new Map();
  const kinds = new Map();
  for (const leg of selected) {
    for (const point of [...leg.points, leg.alternate]) {
      markers.set(point.key, point);
      kinds.set(point.key, point.kind === 'alternate' ? 'Запасной' : point.kind === 'airport' ? 'Промежуточный аэродром' : 'Точка маршрута');
    }
  }
  kinds.set(selected[0].points[0].key, 'Вылет');
  kinds.set(selected.at(-1).points.at(-1).key, 'Назначение');
  const drawOrder = [...selected.filter(item => item !== legs[activeLeg]), legs[activeLeg]];
  const lines = drawOrder.flatMap(leg => {
    const active = leg === legs[activeLeg];
    return [
      { points: leg.points, color: active ? colors.primary : colors.secondary, width: active ? 3.8 : 2.7 },
      { points: [leg.points.at(-1), leg.alternate], color: colors.alternate, width: 2.4, dash: [7, 5] },
    ];
  });
  const routeDistance = selected.reduce((total, leg) => total + leg.points.slice(1).reduce((sum, point, index) => sum + distance(leg.points[index], point), 0), 0);
  return { markers: [...markers.values()], kinds, lines, distance: routeDistance };
}

function chartGridStep(span, pixels) {
  const target = span / Math.max(2, Math.floor(pixels / 130));
  return [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 20, 30, 45, 90].find(step => step >= target) ?? 90;
}

function chartScaleBar(units) {
  const target = 85 * 60 / units;
  const magnitude = 10 ** Math.floor(Math.log10(target));
  const nm = magnitude * [5, 4, 2, 1].find(value => value * magnitude <= target);
  return { nm, pixels: nm / 60 * units };
}

function routeMapCanvas(canvas, leg, scope, selected, width, height, ratio = 1, theme = 'day', preview = false, options = {}) {
  const scale = Math.min(ratio, 2);
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(scale, scale);

  const keys = scope === 'all' ? [...new Set(routes.flatMap(route => [...route.fixes, route.alternate]))] :
    [...routes[leg].fixes, routes[leg].alternate];
  const markerPoints = options.markers ?? keys.map(key => ({ key, ...points[key] }));
  const coordinates = options.bounds ?? markerPoints;
  const { zoom = 1, x: panX = 0, y: panY = 0 } = options.camera ?? {};
  const lowLat = Math.min(...coordinates.map(point => point.lat));
  const highLat = Math.max(...coordinates.map(point => point.lat));
  const lowLon = Math.min(...coordinates.map(point => point.lon));
  const highLon = Math.max(...coordinates.map(point => point.lon));
  const midLat = (lowLat + highLat) / 2;
  const midLon = (lowLon + highLon) / 2;
  const cosine = Math.cos(radians(midLat));
  const units = zoom * Math.min((width - 72) / ((highLon - lowLon + 2) * cosine), (height - 56) / (highLat - lowLat + 2));
  const xy = (lon, lat) => [width / 2 + panX + (lon - midLon) * units * cosine, height / 2 + panY - (lat - midLat) * units];
  const toGeo = (x, y) => ({
    lon: midLon + (x - width / 2 - panX) / (units * cosine),
    lat: midLat - (y - height / 2 - panY) / units,
  });
  const northwest = toGeo(0, 0);
  const southeast = toGeo(width, height);
  const detailed = Boolean(options.detail);
  const lonSpan = southeast.lon - northwest.lon;
  const latitudeStep = detailed ? chartGridStep(northwest.lat - southeast.lat, height) : zoom >= 5 ? 1 : zoom >= 2.5 ? 2 : scope === 'all' ? 10 : 5;
  const longitudeStep = detailed ? chartGridStep(lonSpan, width) : latitudeStep;
  const inFrame = ([west, south, east, north]) => east >= northwest.lon && west <= southeast.lon && north >= southeast.lat && south <= northwest.lat;
  const degree = (value, positive, negative) => Math.abs(Number(value.toFixed(2))) + '°' + (value < 0 ? negative : positive);

  const colors = mapPalettes[theme];
  const field = ctx.createLinearGradient(0,0,width,height);
  field.addColorStop(0,colors.field);
  field.addColorStop(1,colors.background);
  ctx.fillStyle = colors.water;
  ctx.fillRect(0, 0, width, height);

  function trace(coordinates) {
    coordinates.forEach(([lon, lat], index) => {
      const pair = xy(lon, lat);
      if (index) ctx.lineTo(...pair);
      else ctx.moveTo(...pair);
    });
  }
  const path = coordinates => { ctx.beginPath(); trace(coordinates); };
  const paintPolygons = (shapes, color) => {
    ctx.fillStyle = color;
    ctx.strokeStyle = colors.coast;
    ctx.lineWidth = .65;
    for (const [bounds, rings] of shapes) {
      if (!inFrame(bounds)) continue;
      ctx.beginPath();
      for (const ring of rings) { trace(ring); ctx.closePath(); }
      ctx.fill('evenodd');
      ctx.stroke();
    }
  };
  paintPolygons(baseGeography.land, field);
  paintPolygons(baseGeography.lakes, colors.water);
  if (!preview) {
    ctx.strokeStyle = colors.river;
    ctx.lineWidth = .65;
    const limit = lonSpan < 22 ? 8 : lonSpan < 45 ? 6 : 4;
    for (const [rank, bounds, coordinates] of baseGeography.rivers) {
      if (rank > limit || !inFrame(bounds)) continue;
      path(coordinates);
      ctx.stroke();
    }
  }

  ctx.lineWidth = .65;
  ctx.strokeStyle = colors.grid;
  ctx.fillStyle = colors.axis;
  ctx.font = '10px ui-monospace, monospace';
  for (let lon = Math.ceil(northwest.lon / longitudeStep) * longitudeStep; lon < southeast.lon; lon += longitudeStep) {
    const [x] = xy(lon, midLat);
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
    if (x + 37 < width && (!preview || width > 400)) ctx.fillText(degree(lon, 'E', 'W'), x + 3, 14);
  }
  for (let lat = Math.ceil(southeast.lat / latitudeStep) * latitudeStep; lat < northwest.lat; lat += latitudeStep) {
    const [, y] = xy(midLon, lat);
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    if (y > 22 && (!preview || width > 400)) ctx.fillText(degree(lat, 'N', 'S'), 4, y - 3);
  }

  if (options.zone) {
    const { west, north, east, south } = options.zone;
    const [left, top] = xy(west, north);
    const [right, bottom] = xy(east, south);
    ctx.fillStyle = theme === 'night' ? '#e4885b35' : '#9d4c3933';
    ctx.fillRect(left, top, right - left, bottom - top);
    ctx.strokeStyle = theme === 'night' ? '#f0a275' : '#93452e';
    ctx.setLineDash([3, 3]);
    ctx.strokeRect(left, top, right - left, bottom - top);
    ctx.setLineDash([]);
  }
  const polyline = (line, color, size, dash = []) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = size;
    ctx.setLineDash(dash);
    path(line.map(point => [point.lon, point.lat]));
    ctx.stroke();
    ctx.setLineDash([]);
  };
  if (options.lines) {
    for (const line of options.lines) {
      polyline(line.points, line.color, line.width, line.dash);
    }
  } else {
    const indices = scope === 'all' ? [...routes.keys()].filter(index => index !== leg).concat(leg) : [leg];
    indices.forEach(index => {
      const route = routes[index];
      const main = route.fixes.map(key => points[key]);
      const active = leg === index;
      polyline(main, active ? colors.primary : colors.secondary, active ? 3 : 2);
      polyline([main.at(-1), points[route.alternate]], colors.alternate, active ? 2.5 : 1.7, [6, 4]);
    });
  }

  const markers = markerPoints.map(point => {
    const { key } = point;
    const [x, y] = xy(point.lon, point.lat);
    const airport = point.kind === 'airport';
    const alternate = point.kind === 'alternate';
    const kind = options.kinds?.get(key);
    const radius = selected === key ? 9 : alternate ? 7 : airport ? 6 : 4.5;
    ctx.beginPath();
    if (alternate) {
      ctx.moveTo(x,y-radius);
      ctx.lineTo(x+radius,y);
      ctx.lineTo(x,y+radius);
      ctx.lineTo(x-radius,y);
      ctx.closePath();
    } else if (kind === 'Назначение') {
      ctx.rect(x - radius, y - radius, radius * 2, radius * 2);
    } else {
      ctx.arc(x, y, radius, 0, 2 * Math.PI);
    }
    ctx.fillStyle = alternate ? colors.alternate : colors.point;
    ctx.fill();
    ctx.strokeStyle = colors.outline;
    ctx.lineWidth = selected === key ? 3 : 1.5;
    ctx.stroke();
    return { key, point, x, y, airport, alternate, radius };
  });

  const occupied = markers.map(({x,y,radius}) => [x-radius-2,y-radius-2,x+radius+2,y+radius+2]);
  if (detailed) occupied.push([6, height - 38, 118, height - 3]);
  const priority = marker => marker.key === selected ? 0 : marker.alternate ? 1 : marker.airport ? 2 : 3;
  const fits = box => box[0] >= 1 && box[1] >= 1 && box[2] <= width-1 && box[3] <= height-1 &&
    occupied.every(rect => box[0] >= rect[2] || box[2] <= rect[0] || box[1] >= rect[3] || box[3] <= rect[1]);
  [...markers].sort((a,b) => priority(a) - priority(b)).forEach(({key,point,x,y,airport,alternate,radius}) => {
    if (preview && !airport && !alternate) return;
    ctx.font = ((airport || alternate || selected === key) ? 'bold ' : '') + (width < 450 ? '11px' : '12px') + ' sans-serif';
    const label = airport || alternate || selected === key ? point.name : point.id;
    for (const candidate of alternate ? [label,point.id] : [label]) {
      const labelWidth = ctx.measureText(candidate).width;
      const dx = Math.min(Math.max(x - labelWidth / 2, 4), width - labelWidth - 4);
      const above = [dx,y-radius-8];
      const below = [dx,y+radius+17];
      const sides = [[x+radius+6,y+4],[x-labelWidth-radius-6,y+4]];
      const positions = [above,below,...sides];
      const labelBounds = ([ax,ay]) => [ax-3,ay-12,ax+labelWidth+3,ay+4];
      const location = positions.find(position => fits(labelBounds(position)));
      if (!location) continue;
      occupied.push(labelBounds(location));
      ctx.strokeStyle = colors.background;
      ctx.lineWidth = 3.5;
      ctx.strokeText(candidate, ...location);
      ctx.fillStyle = alternate ? colors.alternate : colors.label;
      ctx.fillText(candidate, ...location);
      break;
    }
  });
  if (detailed) {
    ctx.textAlign = 'left';
    ctx.font = '11px sans-serif';
    const limit = lonSpan < 18 ? 5 : lonSpan < 36 ? 4 : 2;
    let remaining = width > 700 ? 13 : 7;
    for (const [lon, lat, rank, name] of baseGeography.places) {
      if (!remaining || rank > limit) break;
      if (!inFrame([lon, lat, lon, lat])) continue;
      const [x, y] = xy(lon, lat);
      const box = [x - 3, y - 12, x + ctx.measureText(name).width + 11, y + 4];
      if (!fits(box)) continue;
      occupied.push(box);
      ctx.fillStyle = colors.place;
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
      ctx.strokeStyle = colors.background;
      ctx.lineWidth = 3;
      ctx.strokeText(name, x + 6, y + 3);
      ctx.fillText(name, x + 6, y + 3);
      remaining--;
    }
    const { nm, pixels } = chartScaleBar(units);
    ctx.fillStyle = colors.background;
    ctx.fillRect(8, height - 34, pixels + 16, 29);
    ctx.fillStyle = colors.label;
    ctx.fillText(nm + ' NM', 15, height - 20);
    ctx.strokeStyle = colors.label;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(15, height - 16); ctx.lineTo(15, height - 10);
    ctx.lineTo(15 + pixels, height - 10); ctx.lineTo(15 + pixels, height - 16);
    ctx.stroke();
  }
  return { markers, toGeo };
}

function routePointText(key) {
  const point = points[key];
  return '<strong>' + point.id + ' · ' + point.name + '</strong> <span>' + coords(point) + '</span>';
}
