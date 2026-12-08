const fullMapDialog = byId('full-map-dialog');
const fullMapCanvas = byId('full-map-canvas');
const fullMapCamera = { zoom: 1, x: 0, y: 0 };
const fullMapLegControl = byId('full-map-leg');
const fullMapPointControl = byId('full-map-point');
let fullMapView = null;
const mapCoordinateNumber = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

function fullMapCoordinates(point) {
  const part = (value, positive, negative) => mapCoordinateNumber.format(Math.abs(value)) + '° ' + (value < 0 ? negative : positive);
  return part(point.lat, 'с. ш.', 'ю. ш.') + ' · ' + part(point.lon, 'в. д.', 'з. д.');
}

function fullMapScene() {
  const current = fullMapView;
  const scene = routeChartData(current.legs, current.scope, current.leg, current.theme);
  return current.planner ? { ...scene, ...current.planner } : scene;
}

function drawFullMap() {
  if (!fullMapDialog.open || !fullMapView) return;
  const { scope, theme, point } = fullMapView;
  const width = Math.round(fullMapCanvas.clientWidth);
  const height = Math.round(fullMapCanvas.clientHeight);
  if (width < 100 || height < 100) return;
  return routeMapCanvas(fullMapCanvas, 0, scope, point, width, height, window.devicePixelRatio || 1, theme, false, {
    ...fullMapScene(), camera: fullMapCamera, detail: true,
  });
}

function updateFullMapPoint(scene) {
  const current = fullMapView;
  const point = scene.markers.find(marker => marker.key === current.point);
  if (!point) return;
  fullMapPointControl.value = point.key;
  const leg = current.scope === 'all' ? current.legs.find(item => item.alternate.key === point.key) : current.legs[current.leg];
  const alternate = leg?.alternate.key === point.key;
  const note = alternate ? '<span>' + distance(leg.points.at(-1), point) + ' NM от пункта назначения</span>' : '';
  byId('full-map-point-info').innerHTML = '<span class="hint">' + scene.kinds.get(point.key) + '</span><strong>' +
    escapeText(point.name) + ' · ' + escapeText(point.id) + '</strong><span>' + fullMapCoordinates(point) + '</span>' + note;
}

function updateFullMap() {
  const current = fullMapView;
  const scene = fullMapScene();
  const first = current.scope === 'all' ? current.legs[0] : current.legs[current.leg];
  const last = current.scope === 'all' ? current.legs.at(-1) : first;
  if (!scene.kinds.has(current.point)) current.point = first.points[0].key;
  byId('full-map-route').textContent = flightLabel(current.id) + ' · ' + first.points[0].name + ' → ' + last.points.at(-1).name;
  fullMapPointControl.innerHTML = scene.markers.map(point =>
    '<option value="' + escapeText(point.key) + '">' + escapeText(point.id) + ' · ' + escapeText(point.name) +
    (point.kind === 'alternate' ? ' (запасной)' : '') + '</option>').join('');
  byId('full-map-distance').textContent = 'По точкам маршрута · ' + (current.scope === 'all' ? 'весь рейс · ' : '') +
    new Intl.NumberFormat('ru-RU').format(scene.distance) + ' NM';
  const lines = current.planner ? scene.lines.filter(line => line.label).map(line =>
    '<span><i class="full-map-variant" style="--variant:' + line.color + '"></i>' + escapeText(line.label) + '</span>').join('') :
    '<span><i class="full-map-main-line"></i>Маршрут</span>';
  byId('full-map-legend').innerHTML = lines +
    '<span><i class="full-map-alt-line"></i>На запасной</span>' +
    '<span><i class="full-map-departure"></i>Вылет</span><span><i class="full-map-arrival"></i>Назначение</span>' +
    '<span><i class="full-map-alternate"></i>Запасной</span>';
  updateFullMapPoint(scene);
  drawFullMap();
}

function openRouteMap(source, trigger) {
  if (fullMapDialog.open) return;
  const theme = document.documentElement.dataset.viewTheme ?? 'night';
  const inCalendar = source === 'calendar';
  const planner = source === 'planner' ? plannerMapLayers(theme) : null;
  const legs = planner ? [{ points: planner.route, alternate: planner.alternate }] :
    inCalendar ? selectedCalendarFlight.legs : issuedChartLegs();
  const leg = planner ? 0 : inCalendar ? calendarLegIndex : view.leg;
  const scope = !planner && (trigger.dataset.mapScope === 'all' || (!inCalendar && view.mapScope === 'all')) ? 'all' : 'leg';
  const point = planner ? plannerView.point : inCalendar ? calendarMapPoint : view.point;
  fullMapView = { source, trigger, theme, legs, leg, scope, point, planner, id: inCalendar ? selectedCalendarFlight.id : view.flightId };
  Object.assign(fullMapCamera, { zoom: 1, x: 0, y: 0 });
  byId('full-map-leg-control').hidden = legs.length < 2;
  fullMapLegControl.innerHTML = '<option value="all">Весь рейс</option>' +
    legs.map((item, index) => '<option value="' + index + '">Плечо ' + (index + 1) + ' · ' +
      escapeText(item.points[0].name) + ' → ' + escapeText(item.points.at(-1).name) + '</option>').join('');
  fullMapLegControl.value = scope === 'all' ? 'all' : String(leg);
  updateFullMap();
  document.documentElement.classList.add('map-modal-open');
  fullMapDialog.showModal();
  drawFullMap();
}

function selectFullMapPoint(key) {
  fullMapView.point = key;
  updateFullMapPoint(fullMapScene());
  drawFullMap();
}

byId('full-map-zoom').innerHTML = mapZoomButtons('full-map-canvas');
bindRouteMap(fullMapCanvas, fullMapCamera, drawFullMap, (x, y, scene) => {
  const marker = chartPicked(scene, x, y);
  if (marker) selectFullMapPoint(marker.key);
});
fullMapLegControl.addEventListener('change', () => {
  const value = fullMapLegControl.value;
  fullMapView.scope = value === 'all' ? 'all' : 'leg';
  if (value !== 'all') fullMapView.leg = Number(value);
  Object.assign(fullMapCamera, { zoom: 1, x: 0, y: 0 });
  updateFullMap();
});
fullMapPointControl.addEventListener('change', () => selectFullMapPoint(fullMapPointControl.value));
fullMapDialog.addEventListener('close', () => {
  document.documentElement.classList.remove('map-modal-open');
  const previous = fullMapView;
  fullMapView = null;
  const opener = previous?.trigger.isConnected ? previous.trigger :
    document.querySelector('[data-expand-map="' + previous?.source + '"]');
  opener?.focus({ preventScroll: true });
});

document.addEventListener('click', event => {
  const trigger = event.target.closest('button[data-expand-map]');
  if (trigger) openRouteMap(trigger.dataset.expandMap, trigger);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Enter' && event.target.id === 'flight-map') {
    event.preventDefault();
    openRouteMap('issued', event.target);
  }
});
if (typeof ResizeObserver === 'function') new ResizeObserver(drawFullMap).observe(fullMapCanvas);
else window.addEventListener('resize', drawFullMap);
