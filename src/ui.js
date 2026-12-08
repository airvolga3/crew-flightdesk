const view = { flightId: workspaceFlight?.id ?? 'DEMO707', get type() {
  return workspaceAssignment?.id === this.flightId ? workspaceAssignment.type : demoFlights[this.flightId].type;
}, leg: 0, role: workspacePersonalRole ?? 'captain', phase: workspacePersonalRole === 'flightOffice' ? 'logistics' : workspaceReadOnly ? 'review' : 'briefing',
tab: initialCalendarParams.get('live-weather') === '1' ? 'weather' : 'overview', mapScope: 'leg', point: null };
const sessions = new Map([[view.type, createState(view.type)]]);
let state = sessions.get(view.type);
seedArchivedCalendarJourneys(view.type, state);
const tabs = { overview: 'Сводка', route: 'Маршрут', planner: 'Планировщик', weather: 'Погода', documents: 'Документы', changes: 'Изменения' };
const byId = id => document.getElementById(id);
const ver = number => 'v' + number;
const mass = value => new Intl.NumberFormat('ru-RU').format(value) + ' кг';
const appearanceKey = 'demo707-appearance-season';
const appearanceColors = { day: '#ecf1ea', night: '#0e1e1a', winter: '#f0e9db' };
const button = (action, label, options = {}) =>
  '<button type="button" class="action' + (options.primary ? ' primary' : '') + '" data-action="' + action + '"' +
  (options.disabled ? ' disabled' : '') + '>' + label + '</button>';
const tag = (text, tone = '') => '<span class="tag ' + tone + '">' + text + '</span>';
const notice = (title, body, tone = '') => '<div class="notice ' + tone + '"><strong>' + title + '</strong><p>' + body + '</p></div>';

function activeBriefing() { return sharedFlight?.briefing ?? state; }
function details() { return briefingModel(activeBriefing(), view.role === 'flightOffice' ? 'ground' : view.role, view.leg); }

function renderNavigation() {
  const spec = fleet[view.type];
  const option = (id, label, active) => '<option value="' + id + '"' + (active === id ? ' selected' : '') + '>' + label + '</option>';
  const roleOptions = list => list.map(member => option(member.id, assignedMemberLabel(view.type, member), view.role)).join('');
  const lock = teamSession || workspacePersonalRole ? ' disabled' : '';
  const flightOptions = workspaceAssignment ? '<span class="tag neutral">' + flightLabel(view.flightId) + ' · ' + spec.type + '</span>' : '<label>Учебный рейс<select id="choose-flight"' + lock + '>' +
    Object.values(demoFlights).map(flight => option(flight.id, flightLabel(flight.id) + ' · ' + fleet[flight.type].type, view.flightId)).join('') +
    '</select></label>';
  const roleLabel = teamSession ? 'Роль по приглашению' : 'Рабочее место в демо';
  byId('roles').innerHTML = flightOptions + '<label>' + roleLabel + '<select id="choose-role"' + lock + '><optgroup label="Лётный экипаж этого рейса">' +
    roleOptions(spec.flight) + '</optgroup>' + (spec.technical.length ?
      '<optgroup label="Техническая команда">' + roleOptions(spec.technical) + '</optgroup>' : '') +
    '<optgroup label="Наземные службы">' + Object.entries(planningRoles).map(([id, label]) => option(id, label, view.role)).join('') + '</optgroup></select></label>' +
    (!teamSession && workspacePersonalRole ? '<button type="button" class="action" data-demo-role-change>Сменить роль в демо</button>' : '');
  byId('legs').innerHTML = legs.map((leg, index) =>
    '<button type="button" class="leg" data-leg="' + index + '" aria-pressed="' + (view.leg === index) + '">' +
    '<span class="leg-head">Плечо ' + (index + 1) + ' из ' + legs.length + '</span>' +
    '<span class="leg-name">' + leg.origin + ' → ' + leg.destination + '</span>' +
    '<span class="leg-time">' + leg.depart + ' — ' + leg.arrive + ' UTC' +
    (leg.onblock && !leg.onblock.startsWith(leg.offblock.slice(0, 10)) ? ' (+1 день)' : '') + '</span></button>'
  ).join('');
  const roleShortcut = byId('pilot-roles-shortcut');
  const assignment = decisionsFor(view.type)[view.leg]?.assignment;
  roleShortcut.hidden = view.role === 'flightOffice';
  roleShortcut.innerHTML = '<div><strong>PF/PM · плечо ' + (view.leg + 1) + '</strong><span>' +
    (assignment ? 'PF · ' + memberName(view.type, assignment.pf) + ' / PM · ' + memberName(view.type, assignment.pm) : 'Распределение ещё не записано') +
    '</span></div><button type="button" class="action" data-open-pilot-roles>' +
    (view.role === 'captain' && !workspaceReadOnly ? 'Распределить PF/PM' : 'Посмотреть PF/PM') + '</button>';
  byId('tabs').innerHTML = Object.entries(tabs).map(([id, label]) =>
    '<button type="button" data-tab="' + id + '" aria-pressed="' + (view.tab === id) + '">' + label +
    (id === 'documents' ? ' · ' + docCatalog.length : '') + '</button>'
  ).join('');
  const visiblePhases = view.role === 'flightOffice' ? ['schedule', 'logistics'] : Object.keys(phases);
  byId('phases').innerHTML = visiblePhases.map(id =>
    '<button type="button" data-phase="' + id + '" aria-pressed="' + (view.phase === id) + '">' + phases[id] + '</button>'
  ).join('');
}

function packageNotice(model) {
  if (model.dispatch) return '';
  if (!model.device.online) {
    return notice('Нет связи · открыта сохранённая копия ' + ver(model.pack.number),
      'Последняя синхронизация ' + model.receipt.checkedAt + ' UTC. Актуальность пакета и статусов сейчас неизвестна.');
  }
  if (model.old) {
    return notice('На устройстве осталась предыдущая версия',
      'Сохранена ' + ver(model.pack.number) + '. ЦУП опубликовал ' + ver(model.latest.number) + '. Синхронизируйте пакет этого плеча.', 'danger');
  }
  if (model.loadUpdate) {
    return notice('Изменился статус фактической загрузки',
      'Синхронизируйте пакет, чтобы получить последнюю запись службы загрузки.');
  }
  return '';
}

function stationChangeSection(model) {
  const { dispatch, latest } = model;
  const available = dispatch || (model.device.online && (!teamSession || teamSession.connected));
  const pack = available ? latest : model.pack;
  if (!pack.stationChange) {
    if (!dispatch || !canStartStationChange(pack, view.leg) || sharedFlight?.journeys?.[view.leg]?.closed) return '';
    return '<section class="briefing-decision station-change" aria-label="Техпосадка"><h3>Позднее изменение загрузки</h3>' +
      '<p class="hint">Степной · учебная отработка на втором плече</p>' +
      button('station-change', 'Зарегистрировать снятие ' + stationUld.id, { disabled: !teamCanWrite() }) + '</section>';
  }
  const captain = activeBriefing().devices.captain.legs[view.leg];
  const loaded = pack.load.confirmedAt;
  const captainHasPacket = captain.snapshot.number === pack.number && captain.snapshot.load?.confirmedAt === loaded;
  const accepted = stationAcceptance(pack, captain);
  const confirmed = currentOfpConfirmation(pack, view.leg);
  const status = (done, text) => tag(text, done ? '' : 'warn');
  const step = (title, state) => '<li><span>' + title + '</span>' + state + '</li>';
  const documents = [['loadsheet', 'Loadsheet'], ['notoc', 'NOTOC'], ['performance', 'Исходные данные взлёта'], ['ofp', 'OFP']];
  const docLinks = documents.map(([id, label]) => {
    const doc = pack.docs.find(item => item.id === id);
    return '<button type="button" class="action" data-doc="' + id + '"' +
      (!dispatch && (model.old || model.loadUpdate) && available ? ' disabled' : '') + '>' + label + ' · ред. ' + doc.version +
      (doc.status === 'review-needed' ? ' · ждёт сверки' : '') + '</button>';
  }).join('');
  const locked = !teamCanWrite();
  const actions = dispatch ? [
    !loaded ? button('confirm-load', 'Зафиксировать факт загрузки', { disabled: locked || !canConfirmLoad(pack) }) : '',
    !stationDocsIssued(pack) ? button('release-station-docs', 'Опубликовать NOTOC и исходные данные взлёта', { disabled: locked }) : '',
    ofpDocument(pack).status === 'review-needed' ? button('release-ofp', 'Выпустить OFP после сверки', { disabled: locked || !canReleaseOfp(pack) }) : '',
  ].join('') : view.role === 'captain' && !accepted ?
    button('accept-station-load', 'Подтвердить сверку комплекта загрузки', { disabled: locked || !canAcceptStationLoad(model, view.role) }) : '';
  return '<section class="briefing-decision station-change" aria-label="Изменение загрузки на техпосадке">' +
    '<h3>На техпосадке снят ' + stationUld.id + '</h3><p class="hint">Служба загрузки · ' + pack.stationChange.at +
    ' UTC · пакет ' + ver(pack.number) + (available ? '' : ' · сохранённая копия') + '</p>' +
    '<p class="station-mass numeric">' + kg(pack.stationChange.massBefore) + ' → ' + kg(pack.cargoMass) +
    ' <span>−' + kg(pack.stationChange.massBefore - pack.cargoMass) + '</span></p>' +
    '<ul class="station-steps">' +
    step('Факт загрузки', status(loaded, loaded ? loaded + ' UTC' : 'Ожидается')) +
    step('Пакет у КВС', status(captainHasPacket, captainHasPacket ? 'Получен · ' + captain.checkedAt + ' UTC' : 'Ожидает синхронизации')) +
    step('Сверка комплекта загрузки', status(accepted, accepted ? 'КВС · ' + accepted.at + ' UTC' : 'Ожидает КВС')) +
    step('OFP после изменения', status(confirmed, confirmed ? 'Подтверждён КВС' : 'Ожидает подтверждения')) + '</ul>' +
    (!dispatch && available && (model.old || model.loadUpdate) ? '<p class="hint">Синхронизируйте плечо, чтобы открыть актуальные документы.</p>' : '') +
    '<div class="inline-actions">' + docLinks + '</div>' + (actions ? '<div class="inline-actions">' + actions + '</div>' : '') +
    '</section>';
}

function replacementSection(model) {
  const { dispatch, pack, latest } = model;
  const online = dispatch || (model.device.online && (!teamSession || teamSession.connected));
  const shown = online ? latest : pack;
  const { original, spare } = flightForType(shown.type);
  if (shown.aircraft !== spare || shown.stationChange) return '';
  const ordered = ['aircraft', 'mel', 'lir', 'loadsheet', 'loadcheck', 'notoc', 'performance', 'ofp'];
  const rows = ordered.map(id => {
    const doc = shown.docs.find(item => item.id === id);
    return [doc.short, doc.version, docStatus(doc)];
  });
  let action = '';
  if (dispatch && !journeyFor(view.type, view.leg).closed) {
    const availability = { disabled: !teamCanWrite() };
    if (canReleaseReplacementDocs(shown)) action = button('release-replacement-docs', 'Выпустить документы для нового борта', availability);
    else if (canConfirmLoad(shown)) action = button('confirm-load', 'Имитировать подтверждение фактической загрузки', availability);
    else if (canReleaseOfp(shown)) action = button('release-ofp', 'Выпустить новую редакцию учебного OFP', availability);
  }
  const confirmation = currentOfpConfirmation(shown, view.leg);
  return '<section class="briefing-decision" aria-label="Замена борта"><h3>Замена борта на плече ' + (view.leg + 1) + '</h3>' +
    '<p>' + original + ' → ' + spare + ' · пакет ' + ver(shown.number) + '</p>' +
    (!online ? '<p class="hint">Показана последняя сохранённая копия.</p>' : '') +
    table(['Документ', 'Редакция', 'Статус'], rows, 'Документы нового борта') +
    '<p class="hint">' + (confirmation ? 'КВС подтвердил OFP для этого борта и пакета.' : 'Для передачи итогов требуется подтверждение OFP для этого борта и пакета.') + '</p>' +
    '<div class="inline-actions">' + action + '<button type="button" class="action" data-tab="documents">Открыть пакет документов</button></div></section>';
}

function overview(model) {
  const { pack, dispatch } = model;
  const leg = legs[view.leg];
  const waiting = pack.docs.filter(doc => doc.status === 'withdrawn');
  const review = pack.number > 1 ? notice(pack.reason, pack.detail, 'info') : '';
  const pending = waiting.length ? notice('Ожидаются документы для нового борта',
    waiting.map(doc => doc.title).join(', ') + '.', 'danger') : '';
  const planCheck = !pack.stationChange && ofpDocument(pack).status === 'review-needed' ?
    notice('Ожидается сверка полётного плана', 'После изменения загрузки диспетчер проверяет применимость выпущенного OFP.') : '';
  const crew = fleet[pack.type];
  const flight = flightForType(pack.type);
  const duty = dutySchedule(pack.type);
  const names = group => group.map(member => '<li><strong>' + memberName(pack.type, member.id) +
    '</strong><span>' + member.label + '</span></li>').join('');
  const technicalCrew = crew.technical.length ?
    '<details class="crew-extra"><summary>Техническое сопровождение · ' + crew.technical.length +
    '</summary><ul class="crew-roles">' + names(crew.technical) + '</ul></details>' : '';
  const load = pack.load;
  const loadText = load ? '<p>Загрузочная ведомость <strong>' + ver(load.revision) +
    '</strong> · плановая масса груза <strong class="numeric">' + mass(load.mass) + '</strong></p>' +
    (load.confirmedAt ? '<p class="hint">Факт загрузки зафиксировала служба загрузки в <strong class="numeric">' + load.confirmedAt +
      ' UTC</strong> по ведомости ' + ver(load.revision) + '.</p>' : '<p class="hint">Ожидается подтверждение фактической загрузки от службы загрузки.</p>') :
    '<p class="hint">Ожидается ведомость для борта ' + pack.aircraft + '.</p>';
  return replacementSection(model) + stationChangeSection(model) + technicalHandoverSection(model, true) + review + pending + planCheck +
    '<div class="quick-links briefing-quick-links"><button class="action" data-tab="route">Карта и точки</button>' +
    '<button class="action" data-tab="weather">Погода</button><button class="action" data-tab="documents">Документы рейса</button>' +
    '<button class="action" data-doc="contacts">Контакты рейса</button></div>' +
    '<div class="duty-preview"><span>Рабочее время · <strong>' + dutyWindow(duty.report, duty.finish) + ' UTC</strong></span>' +
    '<button type="button" class="action" data-phase="schedule">Открыть график экипажа</button></div>' +
    '<div class="briefing-decisions">' + pfPmSection(pack.type, view.leg) + ofpConfirmationSection(model, view.leg) + '</div>' +
    crewLogisticsPreview(pack.type) + scheduledInternationalOverview(view.leg) +
    (teamSession ? dutyReadinessSection(pack.type, view.leg) + fuelOrderPreview(view.leg, model) + routeProposalSection(model, view.leg) : '') +
    '<dl class="facts"><div><dt>Борт по полётному заданию</dt><dd>' + pack.aircraft + '<br>' + crew.type +
    '</dd></div><div><dt>Лётный экипаж</dt><dd>' + crew.flight.length + '</dd></div><div><dt>Задача станции</dt><dd>' +
    leg.purpose + '</dd></div></dl><p class="assignment-mission"><strong>' + flight.mission + '</strong> · ' + flight.exercise + '</p><section class="crew-assignment" aria-label="Состав экипажа">' +
    '<h3>Лётный экипаж по заданию штаба</h3><p class="hint">Состав назначил ' + flightCrewAuthority + '.</p>' +
    '<ul class="crew-roles">' + names(crew.flight) + '</ul>' + technicalCrew +
    '<button type="button" class="action" data-doc="crew">Открыть состав по заданию</button></section>' +
    roleBriefing(model) +
    '<div class="load"><h3>Загрузка</h3>' + loadText +
    '<p class="hint">В сценарии есть груз с батареей. Уведомление командиру доступно в документах с отметкой о статусе.</p></div>' +
    (dispatch ? '<div class="load"><h3>Ответственные</h3><p class="hint">Штаб лётной службы назначает экипаж. ЦУП выпускает пакет. Служба загрузки фиксирует фактическую загрузку.</p></div>' : '');
}

function docStatus(doc) {
  return { withdrawn: 'Отозван', 'review-needed': 'Ожидает сверки', pending: 'Ожидается', issued: 'Демо выпущен' }[doc.status];
}

function documentList(model) {
  const groups = [...new Set(model.pack.docs.map(doc => doc.group))];
  const items = groups.map(group => '<section class="document-group"><h3>' + group + '</h3><ul class="docs">' +
    model.pack.docs.filter(doc => doc.group === group).map(presentedDocument).map(doc =>
      '<li><button type="button" class="doc" data-doc="' + doc.id + '"><span><strong>' + doc.title +
      '</strong><small>' + doc.owner + ' · v' + doc.version + ' · ' + doc.at + ' UTC</small></span>' +
      tag(docStatus(doc), doc.status === 'withdrawn' ? 'danger' : doc.status === 'issued' ? 'neutral' : 'warn') +
      '</button></li>').join('') + '</ul></section>');
  return '<a class="action download package-download" id="download-package" download>Скачать весь комплект плеча</a>' + items.join('');
}

function mapSection() {
  const indices = view.mapScope === 'leg' ? [view.leg] : routes.map((_,index) => index);
  const keys = [...new Set(indices.flatMap(index => routes[index].fixes))];
  const alternates = indices.map(index => {
    const key = routes[index].alternate;
    return '<button class="action alternate-card" type="button" data-point="' + key +
      '" aria-pressed="' + (view.point === key) + '"><span class="alt-symbol" aria-hidden="true"></span><span>' +
      routePointText(key) + '<small>Плечо ' + (index + 1) + ' · пункт назначения ' + legs[index].destination + '</small></span></button>';
  }).join('');
  return '<div class="map-view"><div class="map-controls" role="group" aria-label="Область карты">' +
    '<button type="button" class="action" data-scope="leg" aria-pressed="' + (view.mapScope === 'leg') + '">Это плечо</button>' +
    '<button type="button" class="action" data-scope="all" aria-pressed="' + (view.mapScope === 'all') + '">Весь рейс</button>' +
    '<button type="button" class="action primary" data-tab="planner">Сравнить маршруты</button></div>' +
    '<div class="planner-chart-top"><span class="hint">Нажмите карту, чтобы раскрыть её</span>' +
    expandMapButton('issued') + mapZoomButtons('flight-map') + '</div>' +
    '<canvas id="flight-map" class="interactive-map" tabindex="0" aria-label="Карта маршрута. Стрелки перемещают, плюс и минус меняют масштаб. Точки также доступны списком."></canvas>' +
    '<p class="hint map-selected" role="status">' + (view.point ? routePointText(view.point) : '') + '</p>' +
    '<div class="map-legend"><span><i class="legend-line"></i>Выбранное плечо</span>' +
    '<span><i class="legend-line alt"></i>Маршрут на запасной</span><span>Географическая основа Natural Earth</span></div>' +
    '<section class="alternates-panel" aria-label="Запасные аэродромы"><h3>Запасные аэродромы</h3>' +
    '<div class="alternate-list">' + alternates + '</div></section>' +
    '<div class="fix-list">' + keys.map(key => '<button class="action" type="button" data-point="' + key +
      '" aria-pressed="' + (view.point === key) + '">' + routePointText(key) + '</button>').join('') + '</div></div>' +
    '<p class="hint">Точки и аэродромы вымышлены. Карта для учебного разбора маршрута.</p>';
}

function renderMap() {
  const canvas = byId('flight-map');
  if (!canvas) return;
  const camera = mapCamera('issued-' + view.leg + '-' + view.mapScope);
  const draw = () => {
    const width = Math.max(220, Math.round(canvas.clientWidth));
    const height = width < 500 ? 240 : 320;
    canvas.style.height = height + 'px';
    return routeMapCanvas(canvas, view.leg, view.mapScope, view.point, width, height,
      window.devicePixelRatio || 1, document.documentElement.dataset.viewTheme, false, { camera });
  };
  bindRouteMap(canvas, camera, draw, (x, y, scene) => {
    const marker = chartPicked(scene, x, y);
    if (marker) {
      view.point = marker.key;
      document.querySelectorAll('button[data-point]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.point === marker.key));
      });
      document.querySelector('.map-selected').innerHTML = routePointText(marker.key);
      draw();
    }
    openRouteMap('issued', canvas);
  });
  draw();
}

function renderHeroMap() {
  const chart = byId('hero-map');
  const host = chart.parentElement;
  if (!host.clientWidth || !host.clientHeight) return;
  const mode = document.documentElement.dataset.viewTheme === 'winter' ? 'winterCover' : 'night';
  routeMapCanvas(chart,view.leg,'all',null,host.clientWidth,host.clientHeight,window.devicePixelRatio || 1,mode,true);
}

function renderMaps() {
  renderHeroMap();
  renderMap();
  renderPlannerMap();
}

function setAppearance(theme) {
  if (!Object.hasOwn(appearanceColors,theme)) return;
  document.documentElement.dataset.viewTheme = theme;
  document.querySelectorAll('[data-appearance]').forEach(button => {
    button.setAttribute('aria-pressed',String(button.dataset.appearance === theme));
  });
  document.querySelector('meta[name="theme-color"]').content = appearanceColors[theme];
  try { localStorage.setItem(appearanceKey,theme); } catch { /* The theme remains available in this session. */ }
  renderMaps();
}

function changeLog(model) {
  const history = activeBriefing().versions[view.leg].filter(version => version.number <= model.pack.number).slice().reverse();
  return '<ol class="timeline">' + history.map(version =>
    '<li><strong>' + version.reason + '</strong><p class="hint"><time>' + version.at + ' UTC</time> · ЦУП · пакет ' +
    ver(version.number) + '</p><p>' + version.detail + '</p></li>'
  ).join('') + '</ol>';
}

function renderContent(model) {
  const leg = legs[view.leg];
  const heading = view.tab === 'overview' ? 'Плечо ' + (view.leg + 1) + '. ' + leg.origin + ' → ' + leg.destination : tabs[view.tab];
  const old = model.old || (!model.dispatch && !model.device.online);
  const body = { overview, route: mapSection, planner: plannerSection,
    weather: () => liveWeatherPanel() + '<button type="button" class="action" data-doc="notam">NOTAM и маршрутный бюллетень</button>' +
      weatherReport(view.leg), documents: documentList,
    changes: () => replacementSection(model) + stationChangeSection(model) + changeLog(model) };
  byId('content').innerHTML = '<div class="content-heading"><div><h2>' + heading + '</h2><p class="hint">Пакет выпустил ЦУП в ' +
    model.pack.at + ' UTC</p></div>' + tag('Пакет ' + ver(model.pack.number), old ? 'warn' : 'neutral') + '</div>' +
    packageNotice(model) + body[view.tab](model);
  renderMap();
  renderPlannerMap();
  const packLink = byId('download-package');
  if (packLink) makeDownload(packLink, model, model.pack.docs);
  if (view.tab === 'weather') refreshVisibleWeather();
}

function groundStatus(model) {
  function memberRow(member) {
    const device = activeBriefing().devices[member.id];
    const item = device.legs[view.leg];
    const received = item.snapshot.number;
    return '<div class="ground-row"><strong>' + memberName(model.pack.type, member.id) + '</strong><p class="hint">' +
      member.label + ' · ' + member.code + '</p><p class="hint">Получена ' + ver(received) +
      ' в ' + item.receivedAt + ' UTC' + (received < model.pack.number ? ' · новая версия не скачана' : '') +
      '</p><p class="hint">' + (item.reviewed ? 'Ознакомился с ' + ver(item.reviewed) + ' в ' + item.reviewedAt + ' UTC' :
        'Ознакомление ещё не зафиксировано') + '</p></div>';
  }
  const crew = fleet[view.type];
  return '<section class="side-panel"><h2>Пакет у экипажа</h2><p class="hint">У каждого назначенного участника свой пакет и статус.</p>' +
    '<div class="roster"><div class="roster-group"><h3>Лётный экипаж · ' + crew.flight.length + '</h3>' +
    crew.flight.map(memberRow).join('') + '</div>' + (crew.technical.length ?
    '<details class="roster-group"><summary>Техническая команда · ' + crew.technical.length + '</summary>' +
    crew.technical.map(memberRow).join('') + '</details>' : '') + '</div></section>';
}

function deviceStatus(model) {
  const { device, receipt, pack, old } = model;
  const reviewed = receipt.reviewed === pack.number;
  const change = device.online ? 'offline' : 'online';
  const status = device.online ? 'Связь включена' : 'Нет связи';
  const actions = button('sync', 'Синхронизировать это плечо', { primary: old || model.loadUpdate, disabled: !device.online }) +
    button('review', 'Ознакомился с пакетом ' + ver(pack.number), { primary: device.online && !old && !model.loadUpdate && !reviewed, disabled: !device.online || old || reviewed }) +
    (teamSession ? '' : button(change, device.online ? 'Имитировать потерю связи' : 'Восстановить связь'));
  return '<section class="side-panel"><h2>Устройство · ' + memberLabel(view.type, view.role) + '</h2><p class="hint">' +
    status + '</p><dl class="side-data"><div><dt>Версия на устройстве</dt><dd>' + ver(pack.number) +
    '</dd></div><div><dt>Синхронизация</dt><dd>' + receipt.checkedAt + ' UTC</dd></div>' +
    '<div><dt>Ознакомление</dt><dd>' + (receipt.reviewed ? ver(receipt.reviewed) + ' · ' + receipt.reviewedAt + ' UTC' : 'Ожидается') +
    '</dd></div></dl><div class="actions">' + actions +
    '<p class="hint">Ознакомление фиксирует просмотр версии пакета. Для выпуска рейса действуют отдельные процедуры.</p></div></section>';
}

function scenarios(model) {
  if (workspaceReadOnly) return '<section class="side-panel scenario"><h2>Архивная запись</h2><p>Учебный рейс выполнен, итоги приняты ЦУП.</p></section>';
  const completed = Boolean(journeyFor(view.type, view.leg).closed);
  const { original } = flightForType(model.pack.type);
  let controls = teamSession || workspacePersonalRole ? '' : button('show-ground', 'Перейти в ЦУП');
  if (model.dispatch) {
    const alsoNext = view.leg === 0 && !journeyFor(view.type, 1).closed && current(activeBriefing(), 1).aircraft === original;
    const station = model.pack.stationChange || canStartStationChange(model.pack, view.leg);
    const replacement = model.pack.aircraft !== original && ofpDocument(model.pack).status !== 'issued';
    controls = completed ? '<p class="hint">Итоги переданы. Пакет этого плеча зафиксирован.</p>' :
      button('replace-aircraft', alsoNext ? 'Заменить борт на обоих плечах' : 'Заменить борт на этом плече',
        { disabled: !teamCanWrite() || model.pack.aircraft !== original }) +
      (station || replacement ? '' :
        button('load-revision', 'Выпустить новую ведомость на этом плече', { disabled: !teamCanWrite() || model.pack.loadChange }) +
        (canReleaseOfp(model.pack) ? button('release-ofp', 'Выпустить новую редакцию учебного OFP', { disabled: !teamCanWrite() }) : '') +
        (model.pack.aircraft === original ? button('confirm-load', 'Имитировать подтверждение факта загрузки',
          { disabled: !teamCanWrite() || !canConfirmLoad(model.pack) }) : ''));
  }
  return '<section class="side-panel scenario"><h2>Сценарии проверки</h2><p class="hint">' +
    (model.dispatch ? 'ЦУП меняет борт в пределах назначенного типа ВС. Экипаж получает новую версию пакета.' :
      'В ЦУП можно заменить борт или выпустить новую ведомость. Затем вернитесь к экипажу и проверьте его пакет.') +
    '</p><div class="actions">' + controls + (teamSession ? '' : button('reset', 'Сбросить сценарий брифинга')) + '</div></section>';
}

function render() {
  queueMicrotask(cancelDetachedCrewDictation);
  if (renderStationDesk()) return;
  const model = details();
  const briefing = view.phase === 'briefing';
  renderNavigation();
  byId('tabs').hidden = !briefing;
  byId('app-shell').classList.toggle('compact-route', !briefing);
  const type = model.pack.type;
  const aircraft = fleet[type].type;
  const illustration = byId('winter-aircraft');
  illustration.dataset.aircraft = type;
  illustration.setAttribute('aria-label', 'Фетровая иллюстрация · ' + aircraft);
  illustration.querySelector('figcaption').textContent = aircraft;
  const flight = flightLabel(view.flightId);
  byId('workspace-date').textContent = demoDay + ' · UTC';
  byId('open-team').hidden = Boolean(workspaceAssignment || view.role === 'flightOffice');
  byId('workspace-status').textContent = workspaceReadOnly ? 'Выполнен · архивная запись' : workspaceFlight ? calendarStatuses[workspaceFlight.status] : '';
  byId('open-calendar').textContent = !teamSession && isPlanningRole(view.role) ? 'Календарь рейсов' : 'Мой график';
  byId('active-flight').textContent = flight;
  byId('route-title').textContent = aircraft;
  byId('flight-footer').textContent = flight + ' · плеч: ' + legs.length;
  if (!document.documentElement.dataset.calendarPage) document.title = 'Электронный рейс · ' + flight;
  const leg = legs[view.leg];
  const offline = !model.dispatch && !model.device.online;
  byId('route-active').textContent = leg.origin + ' → ' + leg.destination;
  byId('route-status').innerHTML = tag('Борт ' + model.pack.aircraft, 'neutral') + ' ' + tag('Пакет ' + ver(model.pack.number) +
    (offline ? ' · без связи' : model.old ? ' · доступна ' + ver(model.latest.number) : ''),offline || model.old ? 'warn' : 'neutral');
  byId('hero-alternates').innerHTML = '<strong>Запасные</strong>' + routes.map((route,index) =>
    '<span class="hero-alternate' + (view.leg === index ? ' current' : '') + '"><i class="alt-symbol" aria-hidden="true"></i>' +
    points[route.alternate].name + '</span>').join('');
  renderHeroMap();
  if (briefing) renderContent(model);
  else renderJourney(model);
  byId('side').innerHTML = briefing ? (model.dispatch ? groundStatus(model) : deviceStatus(model)) + scenarios(model) :
    view.phase === 'logistics' || view.role === 'flightOffice' ? crewLogisticsSidebar() : journeySidebar(model);
  showStorage();
  renderTeamStatus();
  watchTechnicalPhotos();
}

const messages = {
  sync: 'Пакет плеча синхронизирован.',
  review: 'Ознакомление с версией зафиксировано.',
  offline: 'Связь отключена. Доступна сохранённая копия.',
  online: 'Связь восстановлена.',
  'replace-aircraft': 'Замена борта зарегистрирована. Откройте сводку, чтобы перевыпустить документы.',
  'release-replacement-docs': 'Учебные документы для нового борта опубликованы.',
  'station-change': 'Изменение загрузки зарегистрировано для второго плеча.',
  'release-station-docs': 'Редакции NOTOC и исходных данных взлёта опубликованы.',
  'accept-station-load': 'КВС подтвердил сверку комплекта загрузки.',
  'load-revision': 'Загрузочная ведомость опубликована для выбранного плеча.',
  'release-ofp': 'Новая редакция учебного OFP опубликована.',
  'confirm-load': 'Служба загрузки подтвердила факт загрузки в демонстрации.',
  reset: 'Начальное состояние восстановлено.',
};

function docMetadata(doc, pack, legIndex) {
  const leg = legs[legIndex];
  return '<p class="hint">' + flightLabel(flightForType(pack.type).id) + ' · ' + demoDay + ' · плечо ' + (legIndex + 1) + ', ' + leg.origin + ' → ' + leg.destination +
    '</p><p class="hint">' + fleet[pack.type].type + ' · ' + pack.aircraft + ' · пакет ' + ver(pack.number) +
    '</p><p class="hint">' + doc.owner + ' · редакция ' + doc.version + ' · ' + doc.at + ' UTC · ' + docStatus(doc) + '</p>';
}

function documentSection(doc, pack, legIndex) {
  const rendered = doc.id === 'route' ?
    '<img class="export-map" src="' + exportedMap(legIndex) + '" alt="Учебная карта плеча с точками и запасным аэродромом">' +
    '<p class="hint">Географическая основа Natural Earth.</p>' : '';
  const confirmation = doc.id === 'ofp' ? currentOfpConfirmation(pack, legIndex) : null;
  const confirmationNote = doc.id === 'ofp' ? '<p class="hint">' +
    (confirmation ? 'Учебное подтверждение OFP · КВС ' + memberName(pack.type, confirmation.actor) +
      ' · ' + shortUTC(confirmation.at) + ' UTC' : 'Учебная отметка КВС для этой редакции отсутствует.') + '</p>' : '';
  return '<section class="page"><p class="demo">Учебные данные · для разбора на земле · ' + doc.short + '</p><h2>' + doc.title + '</h2>' +
    docMetadata(doc, pack, legIndex) + confirmationNote + rendered + '<div class="document-body">' +
    documentBody(doc, pack, legIndex, { expanded: true }) + '</div></section>';
}

let mapExportCache = new Map();
function exportedMap(legIndex) {
  if (!mapExportCache.has(legIndex)) {
    const canvas = document.createElement('canvas');
    routeMapCanvas(canvas, legIndex, 'leg', null, 880, 320, 1);
    mapExportCache.set(legIndex, canvas.toDataURL('image/png'));
  }
  return mapExportCache.get(legIndex);
}

function makeDownload(anchor, model, docs) {
  const { pack } = model;
  const presented = docs.map(presentedDocument);
  const title = presented.length === 1 ? presented[0].title : 'Комплект документов плеча ' + (view.leg + 1);
  const content = presented.map(doc => documentSection(doc, pack, view.leg)).join('');
  const packageLabel = model.dispatch ? 'Снимок выпуска ЦУП.' : !model.device.online ?
    'Сохранённая копия без связи. Последняя синхронизация ' + model.receipt.checkedAt + ' UTC.' :
    model.old ? 'Предыдущая копия. На момент выгрузки ЦУП уже выпустил ' + ver(model.latest.number) + '.' :
    'Снимок пакета на устройстве. Последняя синхронизация ' + model.receipt.checkedAt + ' UTC.' +
    (model.loadUpdate ? ' После этого изменился статус подтверждения загрузки.' : '');
  const html = '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<title>' + title + '</title><style>body{max-width:920px;margin:20px auto;padding:0 12px;color:#172a39;font:15px/1.45 system-ui,sans-serif}' +
    'h2{margin:.5em 0}p{margin:.35em 0}.hint{color:#4c6270}.demo{color:#794306;font-weight:bold}' +
    '.page{margin:18px 0;padding:16px;border:1px solid #d3ddd9}.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse;margin:10px 0}' +
    'td,th{border:1px solid #c5d2ce;text-align:left;vertical-align:top;padding:6px;overflow-wrap:anywhere}th{background:#e3f0e9}caption{text-align:left;font-weight:bold;padding:6px 0}' +
    'dl{display:flex;flex-wrap:wrap;gap:12px}dd{margin:0}.wx-code strong{display:block}.export-map{display:block;width:100%;margin-top:10px}code{overflow-wrap:anywhere}' +
    '.crew-contact-list,.crew-contact-entry span{display:block}.crew-contact-entry{padding:5px 0;border-bottom:1px solid #d3ddd9;break-inside:avoid}.crew-contact-entry dt{font-weight:bold}' +
    '@media print{button{display:none}.page{border:0;break-before:page}.page:first-of-type{break-before:auto}tr{break-inside:avoid}body{font-size:11pt}}</style>' +
    '<body><button onclick="window.print()">Печать / сохранить в PDF</button><p>' + packageLabel + '</p>' + content + '</body></html>';
  anchor.href = 'data:text/html;charset=utf-8,' + encodeURIComponent(html);
  anchor.download = flightForType(pack.type).id + '-leg' + (view.leg + 1) + '-v' + pack.number + '-' + (docs.length === 1 ? docs[0].id : 'package') + '.html';
}

function renderDocument(id, options) {
  const model = details();
  const doc = presentedDocument(model.pack.docs.find(item => item.id === id));
  const note = doc.status === 'withdrawn' ? notice('Документ отозван', 'Ожидается документ для борта ' + model.pack.aircraft + '.', 'danger') :
    model.old ? notice('Предыдущая копия', 'Синхронизируйте пакет, чтобы открыть новую версию.', 'danger') :
    doc.status === 'review-needed' ? notice('Ожидается сверка документа', 'Дождитесь выпуска редакции для новой загрузки.') :
    !model.dispatch && !model.device.online ? notice('Локальная копия', 'Актуальность документа без связи неизвестна.') : '';
  const routeImage = doc.id === 'route' ? '<img style="display:block;width:100%;margin-top:12px" src="' +
    exportedMap(view.leg) + '" alt="Учебная карта плеча">' : '';
  byId('document-detail').innerHTML = tag('Учебный документ · ' + doc.short, 'neutral') + '<h2 id="document-title">' +
    doc.title + '</h2>' + docMetadata(doc, model.pack, view.leg) + note + routeImage +
    '<div class="document-body">' + (id === 'weather' ? liveWeatherPanel() : id === 'notam' ? liveNotamPanel() : '') +
    documentBody(doc, model.pack, view.leg, options) + '</div>' +
    (id === 'ofp' ? ofpConfirmationSection(model, view.leg, true) : '');
  makeDownload(byId('download-document'), model, [doc]);
  byId('document-dialog').toggleAttribute('data-contact-directory', id === 'contacts');
  byId('document-dialog').dataset.ofpKey = id === 'ofp' ? ofpKey(model.pack, view.leg) : '';
  byId('confirm-current-ofp').hidden = id !== 'ofp' || !storageReady || !teamCanWrite() ||
    !mayConfirmOfp(model, view.role) || Boolean(currentOfpConfirmation(model.pack, view.leg));
}

function openDocument(id, station, service) {
  renderDocument(id, { station });
  const dialog = byId('document-dialog');
  dialog.showModal();
  if (id === 'weather') refreshVisibleWeather();
  if (station && service) {
    const contact = dialog.querySelector('.crew-contact-station[open] [data-contact-service="' + service + '"]');
    contact?.focus();
    contact?.scrollIntoView({ block: 'center' });
  } else if (id === 'contacts') dialog.scrollTop = 0;
}

document.addEventListener('submit', event => {
  if (event.target.id !== 'assign-pilot-duties') return;
  event.preventDefault();
  savePilotDuties(event.target);
});

document.addEventListener('change', event => {
  if (event.target.name === 'pilot' && event.target.form?.id === 'assign-pilot-duties') {
    updatePilotMonitoring(event.target.form);
    return;
  }
  const { id, value } = event.target;
  if ((teamSession || workspacePersonalRole) && (id === 'choose-flight' || id === 'choose-role')) return;
  if (id === 'choose-flight' && Object.hasOwn(demoFlights, value)) {
    view.flightId = value;
    if (!sessions.has(view.type)) sessions.set(view.type, createState(view.type));
    state = sessions.get(view.type);
    const role = isPlanningRole(view.role) ? view.role : 'captain';
    Object.assign(view, { leg: 0, role, phase: role === 'flightOffice' ? 'logistics' : 'briefing', tab: 'overview', mapScope: 'leg', point: null });
    resetPlannerView();
  } else if (id === 'choose-role' && (isPlanningRole(value) || state.devices[value])) {
    view.role = value;
    if (value === 'flightOffice') view.phase = 'logistics';
  } else {
    return;
  }
  render();
  byId(id).focus({ preventScroll: true });
});

document.addEventListener('click', event => {
  const clicked = event.target.closest('button');
  if (!clicked) return;
  if (clicked.hasAttribute('data-demo-role-change') && !teamSession) {
    changeCalendarWorkspace(workspaceFlight?.id);
    return;
  }
  if (clicked.hasAttribute('data-open-pilot-roles') && view.role !== 'flightOffice' && !isStationRole(view.role)) {
    Object.assign(view, { phase: 'briefing', tab: 'overview' });
    render();
    const roles = byId('pilot-roles');
    roles?.scrollIntoView({ block: 'center' });
    roles?.focus({ preventScroll: true });
    return;
  }
  if (clicked.hasAttribute('data-ofp-confirm')) { saveOfpConfirmation(); return; }
  if (clicked.dataset.dutyCheck) { changeDutyCheckin(clicked); return; }
  if (clicked.dataset.prepCheck) { changePreparationCheck(clicked); return; }
  const { leg, tab, doc, action, scope, point, phase, appearance } = clicked.dataset;
  if (appearance) { setAppearance(appearance); return; }
  if (view.role === 'flightOffice' && (action || tab || (doc && doc !== 'contacts') || (phase && !['schedule', 'logistics'].includes(phase)))) return;
  if (doc) { openDocument(doc, clicked.dataset.contactStation, clicked.dataset.contactService); return; }
  if (!(leg || tab || action || scope || point || phase)) return;
  if (action && (!storageReady || workspaceReadOnly || (workspacePersonalRole && action === 'show-ground'))) return;
  if (action && teamSession) {
    void sendTeamOperation({ kind: 'briefing', action, leg: view.leg, package: details().pack.number });
    return;
  }

  if (leg !== undefined) { view.leg = Number(leg); view.point = null; resetPlannerView(); }
  if (tab) { view.tab = tab; view.phase = 'briefing'; }
  if (phase) view.phase = phase;
  if (scope) { view.mapScope = scope; view.point = null; }
  if (point) view.point = point;
  if (action === 'reset') {
    resetPlannerView();
    state = createState(view.type);
    sessions.set(view.type, state);
    briefingDecisions[view.type] = legs.map(newBriefingDecision);
    Object.assign(view, { leg: 0, role: workspacePersonalRole ?? 'captain', phase: 'briefing', tab: 'overview', mapScope: 'leg', point: null });
  } else if (action === 'show-ground') {
    view.role = 'ground';
  } else if (action && !apply(state, action, view)) {
    return;
  }

  if (action && action !== 'show-ground') void persistCrew();
  render();
  if (action) byId('feedback').textContent = messages[action] || '';
  const selector = leg !== undefined ? '[data-leg="' + leg + '"]' : tab ? '#tabs [data-tab="' + tab + '"]' :
    phase ? '#phases [data-phase="' + phase + '"]' :
    scope ? '[data-scope="' + scope + '"]' : point ? '[data-point="' + point + '"]' :
    '[data-action="' + action + '"]:not(:disabled)';
  const target = document.querySelector(selector) ||
    document.querySelector('[data-action="' + (action === 'offline' ? 'online' : 'offline') + '"]') ||
    byId('choose-role');
  target?.focus({ preventScroll: true });
  if (clicked.closest('.role-briefing, .duty-preview, .duty-actions') || ['schedule', 'logistics'].includes(phase)) byId('content').scrollIntoView({ block:'start' });
});

window.addEventListener('resize', renderMaps);
try { setAppearance(localStorage.getItem(appearanceKey)); } catch { /* Default appearance remains usable. */ }
render();
void startCrewStorage().then(restoreTeamSession);
