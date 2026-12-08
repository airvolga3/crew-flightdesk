const plannerView = { selection: null, point: null, adding: false, editing: false, message: '' };
const plannerRouteColors = {
  day: { issued: '#185643', north: '#255caa', south: '#723f80', draft: '#745023' },
  night: { issued: '#bcedd2', north: '#99bcff', south: '#e0aded', draft: '#f5cb91' },
  winter: { issued: '#185643', north: '#255caa', south: '#723f80', draft: '#745023' },
};
const plannerFormat = new Intl.NumberFormat('ru-RU');
const plannerNumber = value => plannerFormat.format(value);
const plannerDelta = value => (value > 0 ? '+' : '') + plannerNumber(value);
const plannerPointLabel = point => '<strong>' + escapeText(point.name) + '</strong> <small>' +
  point.lat.toFixed(4) + '°N · ' + point.lon.toFixed(4) + '°E</small>';
const plannerButton = (action, label, extra = '') => '<button type="button" class="action" data-planner="' +
  action + '" ' + extra + '>' + label + '</button>';

function resetPlannerView() {
  Object.assign(plannerView, { selection: null, point: null, adding: false, editing: false, message: '' });
}

function plannerData(model = details()) {
  const draft = plannerDrafts[view.type][view.leg] ?? newPlannerDraft(view.type, view.leg, model.pack);
  const variants = plannerVariants(view.leg, draft);
  const available = variants.slice(1, 3).filter(option => !draft.closed || !option.crosses)
    .sort((a, b) => a.estimate.nm - b.estimate.nm);
  const active = variants.find(option => option.id === plannerView.selection) ?? available[0] ?? variants[0];
  return { draft, variants, available, active };
}

function plannerDraftForWrite() {
  return plannerDrafts[view.type][view.leg] ??= newPlannerDraft(view.type, view.leg, details().pack);
}

function plannerSection(model) {
  if (!storageReady) return '<p class="hint">Открываем черновики на устройстве…</p>';
  const { draft, variants, active, available } = plannerData(model);
  const base = variants[0].estimate;
  const isDraft = active.id === 'draft';
  const dirtySource = draft.source.number !== model.pack.number || draft.source.aircraft !== model.pack.aircraft;
  const unavailable = model.pack.docs.find(doc => doc.id === 'ofp')?.status !== 'issued';
  const stale = dirtySource ? notice('Источник черновика изменился', 'Черновик создан из пакета ' + ver(draft.source.number) +
    ' для борта ' + escapeText(draft.source.aircraft) + '. Сверьте его с текущим пакетом перед разбором.', 'danger') : '';
  const publishedStatus = unavailable ? notice('OFP в текущем пакете ожидает выпуска или сверки',
    'Линия из пакета показана как справочная геометрия учебного плеча.', 'danger') : '';
  const cards = variants.map(option => {
    const { nm, minutes, fuel } = option.estimate;
    const stateLabel = option.crosses && draft.closed ? 'Пересекает зону' :
      available[0]?.id === option.id ? 'Кратчайший из обходов' : 'Без пересечения зоны';
    return '<button type="button" class="action planner-variant" data-planner="select" data-variant="' + option.id +
      '" aria-pressed="' + (active.id === option.id) + '"><span class="planner-variant-title"><i class="plan-line ' + option.id +
      '"></i><strong>' + option.name + '</strong></span><span class="planner-variant-data">' + plannerNumber(nm) + ' NM · ' +
      plannerNumber(minutes) + ' мин · ' + plannerNumber(fuel) + ' кг</span><small>' +
      (option.id === 'issued' ? 'База сравнения' :
        plannerDelta(nm - base.nm) + ' NM · ' + plannerDelta(minutes - base.minutes) + ' мин · ' +
        plannerDelta(fuel - base.fuel) + ' кг к базе') + '</small>' + (draft.closed ?
      '<small class="' + (option.crosses ? 'planner-blocked' : '') + '">' + stateLabel + '</small>' : '') + '</button>';
  }).join('');
  const selectedPoint = active.route.find(point => point.key === plannerView.point);
  const airportKeys = Object.keys(points).filter(key => points[key].kind === 'alternate');
  const alternateKey = isDraft ? draft.alternate : routes[view.leg].alternate;
  const alternate = points[alternateKey];
  const alternateLength = distance(active.route.at(-1), alternate);
  const rows = active.estimate.rows.map(({ point, nm, track, elapsed, eta }, index) => {
    const fixed = index === 0 || index === active.route.length - 1;
    return '<li><button type="button" class="action planner-fix" data-planner="point" data-fix="' + point.key +
      '" aria-pressed="' + (point.key === plannerView.point) + '"><span>' + plannerPointLabel(point) +
      '</span><span class="planner-fix-values">' + (fixed && index === 0 ? 'Вылет' : nm + ' NM · ' + track) +
      '<strong>' + eta + ' UTC</strong><small>+' + elapsed + ' мин</small></span></button></li>';
  }).join('');
  const editable = isDraft && selectedPoint && !['airport', 'alternate'].includes(selectedPoint.kind);
  const index = editable ? active.route.indexOf(selectedPoint) : -1;
  const pointControls = editable ? '<div class="planner-actions">' +
    plannerButton('edit', 'Координаты') + plannerButton('up', '↑ Раньше', index > 1 ? '' : 'disabled') +
    plannerButton('down', '↓ Позже', index < active.route.length - 2 ? '' : 'disabled') +
    plannerButton('remove', 'Удалить точку') + '</div>' : '';
  const fields = plannerView.editing && editable ? selectedPoint : null;
  const coordForm = (isDraft && (plannerView.adding || fields)) ? '<form id="planner-point-form" class="ops-form">' +
    '<div class="planner-fields"><label>Имя точки<input name="name" maxlength="24" placeholder="Например, ОБХ-1" value="' +
    escapeText(fields?.name) + '"></label><label>Широта, °N<input name="lat" type="number" step="any" min="38" max="63" required value="' +
    (fields?.lat ?? '') + '"></label><label>Долгота, °E<input name="lon" type="number" step="any" min="29" max="115" required value="' +
    (fields?.lon ?? '') + '"></label></div><div class="planner-actions">' +
    '<button type="submit" class="action primary">' + (fields ? 'Сохранить точку' : 'Добавить по координатам') + '</button>' +
    plannerButton('cancel', 'Закрыть ввод') + '</div></form>' : '';
  const replacesDraft = Boolean(plannerDrafts[view.type][view.leg]) &&
    JSON.stringify(draft.route) !== JSON.stringify(active.route);
  const copyAction = isDraft ? plannerButton('add', 'Добавить точку', 'aria-pressed="' + plannerView.adding + '"') :
    replacesDraft ? plannerButton('confirm-copy', 'Заменить точки черновика…') :
      plannerButton('copy', 'Взять за основу черновика');
  return stale + publishedStatus + routeProposalSection(model, view.leg, true, active.id) +
    '<div class="planner-intro"><p class="hint">Учебные маршруты между теми же аэродромами. Расчёт времени и расхода использует одинаковую путевую скорость и часовой расход для всех линий.</p>' +
    plannerButton('zone', draft.closed ? 'Учебная зона закрыта' : 'Учебная зона открыта', 'aria-pressed="' + draft.closed + '"') + '</div>' +
    '<div class="planner-variants" role="group" aria-label="Сравнение маршрутов">' + cards + '</div>' +
    '<div class="map-view planner-chart"><div class="planner-chart-top">' +
    '<div><h3>' + active.name + '</h3><span class="hint">' +
    (plannerView.adding ? 'Нажмите свободное место карты, чтобы добавить точку' : 'Перемещайте и масштабируйте карту · нажмите точку') +
    '</span></div>' + expandMapButton('planner') + mapZoomButtons('planner-map') + '</div>' +
    '<canvas id="planner-map" class="interactive-map' + (plannerView.adding ? ' map-adding' : '') +
    '" tabindex="0" aria-label="Карта вариантов. Стрелки перемещают, плюс и минус меняют масштаб. Точки также доступны списком."></canvas>' +
    '<div class="map-legend"><span><i class="legend-line alt"></i>На запасной</span>' +
    (draft.closed ? '<span><i class="planner-zone-symbol"></i>Учебная закрытая зона</span>' : '') + '</div></div>' +
    '<div class="planner-actions">' + copyAction +
    (isDraft ? plannerButton('export', 'Выгрузить черновик CSV') : '') + '</div>' +
    (plannerView.message === 'confirm' ? '<div class="notice info">Замена перезапишет точки текущего черновика. ' +
      plannerButton('copy', 'Подтвердить замену') + plannerButton('cancel', 'Отмена') + '</div>' : '') +
    '<p class="hint planner-feedback" role="status">' + (plannerView.message === 'confirm' ? '' : escapeText(plannerView.message)) + '</p>' +
    '<div class="planner-readout">' +
    '<form id="planner-conditions" class="ops-form"><h3>Вводные расчёта</h3><div class="planner-fields">' +
    '<label>Взлёт, UTC<input name="departure" type="time" required value="' + draft.departure + '"></label>' +
    '<label>Путевая скорость, уз<input name="speed" type="number" required min="100" max="800" value="' + draft.speed + '"></label>' +
    '<label>Часовой расход, кг/ч<input name="burn" type="number" required min="1" max="50000" value="' + draft.burn +
    '"></label></div><button type="submit" class="action">Пересчитать варианты</button></form>' +
    '<section class="alternates-panel planner-diversion"><h3>Запасной аэродром</h3>' +
    (isDraft ? '<label><span class="sr-only">Выбрать запасной</span><select id="planner-alternate">' + airportKeys.map(key =>
      '<option value="' + key + '"' + (alternateKey === key ? ' selected' : '') + '>' + points[key].name +
      '</option>').join('') + '</select></label>' : '<strong>' + alternate.name + '</strong>') +
    '<p class="hint">' + alternate.id + ' · ' + alternateLength + ' NM от пункта назначения</p>' +
    '<p class="hint">' + coords(alternate) + '</p></section></div>' +
    '<section class="planner-navlog"><h3>Точки выбранного маршрута</h3>' + pointControls + coordForm +
    '<ol class="planner-points">' + rows + '</ol></section>' +
    '<p class="hint planner-note">Расход указан только до пункта назначения. Ветер, резервы, реальные ограничения, погода и пригодность запасного в сравнении не проверяются. Географическая основа Natural Earth.</p>';
}

function plannerMapLayers(theme) {
  const { draft, variants, active } = plannerData();
  const colors = plannerRouteColors[theme];
  const alternateKey = active.id === 'draft' ? draft.alternate : routes[view.leg].alternate;
  const alternate = { key: alternateKey, ...points[alternateKey] };
  const bounds = [...variants.flatMap(item => item.route), { ...points.altB }, { ...points.altC }]
    .filter(point => point.kind !== 'alternate' || point.id === points[routes[view.leg].alternate].id || point.id === alternate.id);
  const shown = variants.filter(item => item.id !== active.id && item.id !== 'draft');
  const lines = [...shown, active].map(item => ({ points: item.route, color: colors[item.id],
    width: item.id === active.id ? 3.2 : 1.7, dash: item.id === active.id || item.id === 'issued' ? [] : [5, 4], label: item.name }));
  lines.push({ points: [active.route.at(-1), alternate], color: mapPalettes[theme].alternate, width: 2, dash: [6, 4] });
  return { bounds, lines, markers: [...active.route, alternate], zone: draft.closed ? plannerAreas[view.leg] : null,
    route: active.route, alternate };
}

function renderPlannerMap() {
  const canvas = byId('planner-map');
  if (!canvas) return;
  const camera = mapCamera('planner-' + view.type + '-' + view.leg);
  const draw = () => {
    const theme = document.documentElement.dataset.viewTheme;
    const width = Math.max(220, Math.round(canvas.clientWidth));
    const height = width < 500 ? 250 : 345;
    canvas.style.height = height + 'px';
    return routeMapCanvas(canvas, view.leg, 'leg', plannerView.point, width, height, window.devicePixelRatio || 1, theme, false, {
      ...plannerMapLayers(theme), camera,
    });
  };
  bindRouteMap(canvas, camera, draw, (x, y, scene) => {
    if (!scene) return;
    const hit = chartPicked(scene, x, y);
    if (hit) {
      plannerView.point = hit.key;
      plannerView.editing = false;
      if (hit.alternate) plannerView.message = hit.point.name + ' · ' + coords(hit.point);
    } else if (plannerView.adding) {
      const { lat, lon } = scene.toGeo(x, y);
      addPlannerPoint('', Number(lat.toFixed(4)), Number(lon.toFixed(4)));
    } else {
      return;
    }
    refreshPlanner();
  });
  draw();
}

function refreshPlanner() {
  const focused = document.activeElement;
  const plan = focused?.dataset?.planner;
  const param = focused?.dataset?.variant ?? focused?.dataset?.fix;
  const id = focused?.id;
  renderContent(details());
  const next = id ? byId(id) : plan ? [...document.querySelectorAll('button[data-planner]')].find(button =>
    button.dataset.planner === plan && (button.dataset.variant ?? button.dataset.fix) === param) : null;
  next?.focus({ preventScroll: true });
}

function addPlannerPoint(name, lat, lon) {
  if (!plannerContains(lat, lon)) {
    plannerView.message = 'Учебная область: 38–63°N и 29–115°E.';
    return;
  }
  const draft = plannerDraftForWrite();
  const editing = plannerView.editing ? draft.route.find(point => point.key === plannerView.point) : null;
  if (!editing && draft.route.length >= 25) {
    plannerView.message = 'В черновик помещается до 25 точек, включая аэродромы.';
    return;
  }
  if (draft.route.some(point => point !== editing && Math.abs(point.lat - lat) < 0.00005 && Math.abs(point.lon - lon) < 0.00005)) {
    plannerView.message = 'Точка с такими координатами уже есть.';
    return;
  }
  if (editing) {
    Object.assign(editing, { name: name || editing.id, lat, lon });
  } else {
    const number = draft.next++;
    const id = 'Ч-' + number;
    const point = { key: 'custom-' + number, id, name: name || id, lat, lon };
    const selected = draft.route.findIndex(item => item.key === plannerView.point);
    const insert = selected >= 0 && selected < draft.route.length - 1 ? selected + 1 : draft.route.length - 1;
    draft.route.splice(insert, 0, point);
    plannerView.point = point.key;
  }
  plannerView.adding = false;
  plannerView.editing = false;
  plannerView.message = editing ? 'Координаты обновлены.' : 'Точка добавлена в черновик.';
  void persistCrew();
}

function exportPlannerDraft(draft, variant) {
  const alternate = points[draft.alternate];
  const data = [
    ['УЧЕБНЫЙ ЧЕРНОВИК МАРШРУТА', flightLabel(view.flightId), 'Источник', 'Пакет ' + ver(draft.source.number), draft.source.aircraft],
    ['Плечо', view.leg + 1], ['Взлёт UTC', draft.departure], ['Путевая скорость, уз', draft.speed],
    ['Часовой расход, кг/ч', draft.burn], ['Общая дистанция, NM', variant.estimate.nm],
    ['Время, мин', variant.estimate.minutes], ['Расход на полёт, кг', variant.estimate.fuel],
    ['Запасной', alternate.name, alternate.lat, alternate.lon, distance(variant.route.at(-1), alternate)],
    ['Учебная закрытая зона', !draft.closed ? 'выключена' : variant.crosses ? 'маршрут пересекает' : 'маршрут вне зоны'],
    ['Точка', 'Широта', 'Долгота', 'От предыдущей, NM', 'Истинный путевой угол', 'Минут от взлёта', 'Расчётное UTC'],
    ...variant.estimate.rows.map(row => [row.point.name, row.point.lat, row.point.lon, row.nm, row.track, row.elapsed, row.eta]),
  ].map(row => row.map(plannerCsvCell).join(';')).join('\r\n');
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(new Blob(['\ufeff', data], { type: 'text/csv;charset=utf-8' }));
  anchor.href = url;
  anchor.download = view.flightId + '-leg' + (view.leg + 1) + '-route-draft.csv';
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

document.addEventListener('click', event => {
  const button = event.target.closest('button[data-planner]');
  if (!button || !storageReady) return;
  const { planner: action, variant, fix } = button.dataset;
  const { active, draft } = plannerData();
  const selected = draft.route.findIndex(point => point.key === plannerView.point);
  plannerView.message = '';
  if (action === 'export') {
    if (active.id === 'draft') exportPlannerDraft(draft, active);
    return;
  }
  if (action === 'select') {
    resetPlannerView();
    plannerView.selection = variant;
  } else if (action === 'point') {
    plannerView.point = fix;
    plannerView.editing = false;
  } else if (action === 'add' || action === 'edit' || action === 'cancel') {
    plannerView.adding = action === 'add' && !plannerView.adding;
    plannerView.editing = action === 'edit';
  } else if (action === 'confirm-copy') {
    plannerView.message = 'confirm';
  } else if (action === 'copy') {
    const target = plannerDraftForWrite();
    target.route = active.route.map(point => ({ ...point }));
    const pack = details().pack;
    target.source = { number: pack.number, aircraft: pack.aircraft };
    resetPlannerView();
    plannerView.selection = 'draft';
    plannerView.message = 'Вариант скопирован в черновик.';
    void persistCrew();
  } else if (action === 'zone') {
    plannerDraftForWrite().closed = !draft.closed;
    void persistCrew();
  } else if (active.id === 'draft' && selected > 0 && selected < draft.route.length - 1) {
    const route = plannerDraftForWrite().route;
    const target = selected + (action === 'up' ? -1 : 1);
    if (action === 'remove') {
      route.splice(selected, 1);
      plannerView.point = null;
    } else if (target > 0 && target < route.length - 1) {
      [route[selected], route[target]] = [route[target], route[selected]];
    }
    void persistCrew();
  }
  refreshPlanner();
});

document.addEventListener('change', event => {
  if (event.target.id !== 'planner-alternate' || points[event.target.value]?.kind !== 'alternate') return;
  plannerDraftForWrite().alternate = event.target.value;
  void persistCrew();
  refreshPlanner();
});

document.addEventListener('submit', event => {
  if (!['planner-conditions', 'planner-point-form'].includes(event.target.id)) return;
  event.preventDefault();
  if (!event.target.reportValidity()) return;
  const data = new FormData(event.target);
  if (event.target.id === 'planner-conditions') {
    Object.assign(plannerDraftForWrite(), {
      speed: Number(data.get('speed')), burn: Number(data.get('burn')), departure: data.get('departure'),
    });
    plannerView.message = 'Все варианты пересчитаны.';
    void persistCrew();
  } else {
    addPlannerPoint(data.get('name').trim(), Number(data.get('lat')), Number(data.get('lon')));
  }
  refreshPlanner();
});
