const mapPalettes = {
  day: {
    background: '#e9efe6', field: '#f0f3eb', grid: '#c4d2c5', axis: '#4d6557',
    coast: '#8faeaa', water: '#d1e0df', primary: '#175943', secondary: '#586e68',
    alternate: '#85531a', point: '#245846', outline: '#ffffff', label: '#163029',
  },
  night: {
    background: '#102d24', field: '#24483a', grid: '#36594c', axis: '#a5bdb0',
    coast: '#52786b', water: '#153b33', primary: '#bcedd2', secondary: '#83a997',
    alternate: '#edc181', point: '#d6f1dc', outline: '#244c3c', label: '#f0f5ed',
  },
  winter: {
    background: '#ebefe8', field: '#f7f5e9', grid: '#c3d1c6', axis: '#4d6557',
    coast: '#8faeaa', water: '#d3e2e4', primary: '#234c42', secondary: '#586e68',
    alternate: '#85531a', point: '#245846', outline: '#ffffff', label: '#163029',
  },
  winterCover: {
    background: '#183733', field: '#305248', grid: '#54756a', axis: '#c5d6c9',
    coast: '#71978a', water: '#274550', primary: '#e8ede1', secondary: '#a3c4b2',
    alternate: '#f1c585', point: '#f6eddb', outline: '#244c3c', label: '#f7f3e7',
  },
};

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
  const step = zoom >= 5 ? 1 : zoom >= 2.5 ? 2 : scope === 'all' ? 10 : 5;

  const colors = mapPalettes[theme];
  const field = ctx.createLinearGradient(0,0,width,height);
  field.addColorStop(0,colors.field);
  field.addColorStop(1,colors.background);
  ctx.fillStyle = field;
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = colors.grid;
  ctx.fillStyle = colors.axis;
  ctx.font = '10px ui-monospace, monospace';
  for (let lon = Math.ceil(northwest.lon / step) * step; lon < southeast.lon; lon += step) {
    const [x] = xy(lon, midLat);
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
    if (x + 29 < width && (!preview || width > 400)) ctx.fillText(lon + '°E', x + 3, 14);
  }
  for (let lat = Math.ceil(southeast.lat / step) * step; lat < northwest.lat; lat += step) {
    const [, y] = xy(midLon, lat);
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(width, y); ctx.stroke();
    if (y > 22 && (!preview || width > 400)) ctx.fillText(lat + '°N', 4, y - 3);
  }

  function path(coordinates) {
    ctx.beginPath();
    coordinates.forEach(([lon, lat], index) => {
      const pair = xy(lon, lat);
      if (index) ctx.lineTo(...pair);
      else ctx.moveTo(...pair);
    });
  }
  ctx.strokeStyle = colors.coast;
  ctx.fillStyle = colors.water;
  baseGeography.coast.forEach(coast => { path(coast); ctx.stroke(); });
  baseGeography.lakes.forEach(lake => { path(lake); ctx.closePath(); ctx.fill(); ctx.stroke(); });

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
    const indices = scope === 'all' ? [1 - leg, leg] : [leg];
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
    const radius = selected === key ? 9 : alternate ? 7 : airport ? 6 : 4.5;
    ctx.beginPath();
    if (alternate) {
      ctx.moveTo(x,y-radius);
      ctx.lineTo(x+radius,y);
      ctx.lineTo(x,y+radius);
      ctx.lineTo(x-radius,y);
      ctx.closePath();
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
  return { markers, toGeo };
}

function routePointText(key) {
  const point = points[key];
  return '<strong>' + point.id + ' · ' + point.name + '</strong> <span>' + coords(point) + '</span>';
}
