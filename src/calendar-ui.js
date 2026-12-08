const calendarPage = document.getElementById('calendar-page');
const calendarDetails = document.getElementById('calendar-detail');
const calendarForm = document.getElementById('calendar-filters');
const calendarDateLabel = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', weekday: 'short', timeZone: 'UTC' });
const calendarLocalFormats = new Map();
const calendarSummaryName = flight => flight.legs[0].origin.name + ' → ' + flight.legs.at(-1).destination.name;
const calendarMinutes = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 60000);
const calendarDayText = date => calendarDateLabel.format(new Date(date + 'T12:00:00Z'));
const calendarTag = flight => tag(calendarStatuses[flight.status], flight.status === 'active' ? 'warn' : flight.status === 'planned' ? 'neutral' : '');
const calendarSearch = () => Object.fromEntries(new FormData(calendarForm));
let selectedCalendarFlight = null;
let calendarLegIndex = 0;
let calendarMapPoint = null;
let calendarMapZoom = 1;
let calendarMapState = null;
let previousCalendarFlight = null;

function calendarLocalTime(date, airport) {
  if (!calendarLocalFormats.has(airport.zone)) {
    calendarLocalFormats.set(airport.zone, new Intl.DateTimeFormat('ru-RU', {
      day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset', timeZone: airport.zone,
    }));
  }
  return calendarLocalFormats.get(airport.zone).format(new Date(date));
}

function calendarUtc(date, flight) {
  return calendarUtcTime(date) + (date.startsWith(flight.date) ? '' : ' (+1 день)');
}

function calendarMonth(flights, date) {
  const counts = new Map();
  flights.forEach(flight => counts.set(flight.date, (counts.get(flight.date) ?? 0) + 1));
  const names = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
  return '<div class="calendar-month" aria-label="Январь 2027">' +
    names.map(name => '<span>' + name + '</span>').join('') + '<div aria-hidden="true"></div>'.repeat(4) +
    Array.from({ length: 31 }, (_, index) => {
      const day = index + 1;
      const key = '2027-01-' + String(day).padStart(2, '0');
      const count = counts.get(key) ?? 0;
      return '<button type="button" class="calendar-day" data-calendar-date="' + key + '" aria-pressed="' + (key === date) +
        '" aria-label="' + calendarDayText(key) + ', рейсов: ' + count + '"' + (key === calendarDay ? ' aria-current="date"' : '') +
        '><strong>' + day + '</strong><small>' + (count || '') + '</small></button>';
    }).join('') + '</div>';
}

function calendarFlightRow(flight) {
  const first = flight.legs[0];
  const final = flight.legs.at(-1);
  const via = flight.legs.length > 1 ? ' · через ' + first.destination.name : '';
  return '<li><button type="button" class="calendar-flight-row" data-calendar-flight="' + flight.id + '">' +
    '<span class="calendar-flight-number"><strong>' + flightLabel(flight.id) + '</strong><small>' + fleet[flight.type].type + '</small></span>' +
    '<span class="calendar-flight-route"><strong>' + calendarSummaryName(flight) + '</strong><small>Явка ' + calendarUtc(flight.report, flight) +
    ' · прибытие ' + calendarUtc(final.onblock, flight) + ' UTC' + via + '</small></span>' +
    '<span class="calendar-flight-status">' + calendarTag(flight) + (flight.international ? '<small>Международный</small>' : '') +
    '<small class="calendar-open-label">Открыть рейс →</small></span></button></li>';
}

function renderCalendarList() {
  const filters = calendarSearch();
  const day = filters.date;
  const flights = filterCalendar(filters);
  const monthFlights = filterCalendar({ ...filters, date: '' });
  const featured = calendarFlights.filter(flight => flight.featured);
  const days = new Map();
  for (const flight of flights) {
    if (!days.has(flight.date)) days.set(flight.date, []);
    days.get(flight.date).push(flight);
  }
  document.getElementById('calendar-month').innerHTML = calendarMonth(monthFlights, day);
  document.getElementById('calendar-count').textContent = flights.length + ' из ' + calendarFlights.length + ' рейсов';
  document.getElementById('calendar-featured').innerHTML = featured.map(flight =>
    '<button type="button" class="action" data-calendar-flight="' + flight.id + '"><strong>' + flightLabel(flight.id) +
    '</strong><small>' + fleet[flight.type].type + '</small></button>').join('');
  document.getElementById('calendar-results').innerHTML = flights.length ? Array.from(days, ([date, rows]) =>
    '<section class="calendar-date-group"><h3>' + calendarDayText(date) + '</h3><ul>' + rows.map(calendarFlightRow).join('') + '</ul></section>').join('') :
    '<p class="notice info">Рейсов по этим фильтрам нет. Выберите другую дату или сбросьте фильтры.</p>';
}

function calendarAlternateDistance(leg) {
  return distance(leg.destination, leg.alternate) + ' NM';
}

function calendarRouteRows(flight, leg) {
  const segments = leg.points.map((point, index) => index ? distance(leg.points[index - 1], point) : 0);
  const total = segments.reduce((sum, segment) => sum + segment, 0);
  let covered = 0;
  return leg.points.map((point, index) => {
    covered += segments[index];
    const eta = calendarOffset(leg.takeoff, Math.round(leg.minutes * covered / total));
    return [
      '<button class="action" type="button" data-calendar-point="' + point.key + '" aria-pressed="' + (point.key === calendarMapPoint) + '">' + point.id + ' · ' + point.name + '</button>',
      segments[index] || '—', index ? track(leg.points[index - 1], point) : '—', calendarUtc(eta, flight),
    ];
  });
}

function calendarWeather(flight, leg) {
  if (flight.id === 'DEMO747') return weatherReport(calendarLegIndex);
  const scenarios = {
    clear: ['28008KT', '9999', 'SCT030', 'M04/M07', '1021', 'Хорошая видимость.'],
    cloud: ['25011KT', '9999', 'BKN022', 'M03/M06', '1015', 'Облачность с нижней границей 2200 футов.'],
    snow: ['31014KT', '4500 -SN', 'BKN015', 'M09/M12', '1017', 'Слабый снег. В сценарии обсудить противообледенительную обработку.'],
    rain: ['09009KT', '6500 -RA', 'BKN018', '20/18', '1009', 'Слабый дождь.'],
    wind: ['05019G29KT', '9999', 'SCT028', 'M01/M06', '1018', 'Порывы ветра в учебном прогнозе.'],
  };
  return [leg.origin, leg.destination, leg.alternate].map((airport, index) => {
    const reference = index ? leg.landing : leg.takeoff;
    const obs = calendarOffset(reference, -40).slice(0, 13);
    const valid = obs.slice(8, 10) + obs.slice(11, 13);
    const until = calendarOffset(obs + ':00:00.000Z', 540);
    const [day, hour] = [until.slice(8, 10), until.slice(11, 13)];
    const [wind, vis, cloud, temperature, qnh, summary] = scenarios[airport.weather];
    return '<div class="weather-station"><h4>' + airport.name + ' · ' + ['Вылет', 'Назначение', 'Запасной'][index] +
      '</h4><div class="wx-code"><strong>METAR · ' + airport.id + '</strong><code>' + valid + '00Z ' + wind + ' ' + vis + ' ' + cloud + ' ' + temperature + ' Q' + qnh +
      '</code></div><div class="wx-code"><strong>TAF · ' + airport.id + '</strong><code>' + valid + '00Z ' + valid + '/' + day + hour + ' ' + wind + ' ' + vis + ' ' + cloud +
      '</code></div><p>' + summary + '</p></div>';
  }).join('');
}

function calendarInternational(flight) {
  if (!flight.international) return '';
  const overnight = flight.legs.at(-1).onblock.slice(0, 10) !== flight.date;
  const items = ['Список экипажа и агентское подтверждение', 'Пакет грузовых и таможенных документов', 'Сверка разрешений и уведомлений для этого маршрута',
    'Пограничные формальности и трансфер на иностранной станции'];
  return '<section class="calendar-section"><h3>Международное плечо</h3>' +
    '<p class="hint">' + (overnight ? 'Прибытие на следующие сутки UTC. ' : '') +
    'Отметки приведены для учебного маршрута. Применимость проверяется для страны, станции и конкретного рейса.</p>' +
    '<ul class="calendar-items">' + items.map((item, index) => '<li><span>' + item + '</span>' +
      tag(flight.status === 'completed' ? 'В архиве' : index < 2 ? 'В пакете' : 'На сверке', index >= 2 && flight.status !== 'completed' ? 'warn' : '') + '</li>').join('') + '</ul></section>';
}

function calendarActual(flight) {
  if (!flight.actual) return '<section class="calendar-section" id="calendar-review"><h2>Итоги рейса</h2><p class="hint">' +
    (flight.status === 'active' ? 'Смена открыта. Итоги появятся после передачи в ЦУП.' : 'Итоги появятся после выполнения рейса.') + '</p></section>';
  const actual = flight.actual;
  const signed = difference => (difference > 0 ? '+' : '') + difference;
  const rows = flight.legs.flatMap((leg, index) => {
    const fact = actual.legs[index];
    return [
      ['Плечо ' + (index + 1) + ' · от колодок', calendarUtc(leg.offblock, flight), calendarUtc(fact.offblock, flight), signed(calendarMinutes(leg.offblock, fact.offblock)) + ' мин'],
      ['Плечо ' + (index + 1) + ' · на колодках', calendarUtc(leg.onblock, flight), calendarUtc(fact.onblock, flight), signed(calendarMinutes(leg.onblock, fact.onblock)) + ' мин'],
      ['Плечо ' + (index + 1) + ' · расход', mass(leg.fuel.trip), mass(fact.fuel), signed(fact.fuel - leg.fuel.trip) + ' кг'],
    ];
  });
  rows.unshift(['Начало работы', calendarUtc(flight.report, flight), calendarUtc(actual.report, flight), signed(calendarMinutes(flight.report, actual.report)) + ' мин']);
  rows.push(['Окончание работы', calendarUtc(flight.end, flight), calendarUtc(actual.end, flight), signed(calendarMinutes(flight.end, actual.end)) + ' мин']);
  return '<section class="calendar-section" id="calendar-review"><h2>Итоги рейса</h2><h3>План и факт · UTC</h3>' +
    table(['Показатель', 'План', 'Факт', 'Разница'], rows, 'Итоги переданы в ЦУП') + '<p><strong>Послеполётный разбор.</strong> ' + actual.debrief + '</p>' +
    '<button class="action" type="button" data-calendar-download="report">Экспорт итогов</button></section>';
}

function renderCalendarLeg() {
  const flight = selectedCalendarFlight;
  const leg = flight.legs[calendarLegIndex];
  const alternate = leg.alternate;
  document.getElementById('calendar-leg-view').innerHTML =
    '<div class="calendar-leg-tabs" aria-label="Плечо рейса">' + flight.legs.map((item, index) =>
      '<button class="action" type="button" aria-pressed="' + (index === calendarLegIndex) + '" data-calendar-leg="' + index +
      '">' + (index + 1) + ' · ' + item.origin.name + ' → ' + item.destination.name + '</button>').join('') + '</div>' +
    '<div class="calendar-leg-metrics"><span><small>От колодок · UTC / местное</small><strong>' + calendarUtc(leg.offblock, flight) + ' UTC</strong><small>' +
    calendarLocalTime(leg.offblock, leg.origin) + '</small></span><span><small>На колодках · UTC / местное</small><strong>' +
    calendarUtc(leg.onblock, flight) + ' UTC</strong><small>' + calendarLocalTime(leg.onblock, leg.destination) + '</small></span>' +
    '<span><small>Запасной аэродром</small><strong>' + alternate.name + '</strong><small>' + alternate.id + ' · ' + calendarAlternateDistance(leg) + ' от назначения</small></span></div>' +
    '<div class="calendar-map-actions"><span>Маршрут по точкам и запасной</span><button class="action" type="button" data-calendar-zoom="-1" aria-label="Уменьшить карту">−</button>' +
    '<button class="action" type="button" data-calendar-zoom="1" aria-label="Увеличить карту">+</button>' +
    '<button class="action" type="button" data-calendar-zoom="0">Весь маршрут</button></div>' +
    '<button type="button" class="calendar-map-preview" data-expand-map="calendar" aria-label="Открыть карту на весь экран">' +
    '<canvas id="calendar-map" class="calendar-map" aria-hidden="true"></canvas><span class="calendar-map-expand">На весь экран ↗</span></button>' +
    '<p id="calendar-map-selection" class="hint" role="status"></p>' +
    table(['Точка', 'Участок, NM', 'ИПУ', 'ETA UTC'], calendarRouteRows(flight, leg), 'Навигационный журнал') +
    '<details class="calendar-weather"><summary>Учебная погода METAR / TAF</summary><div class="weather-list">' + calendarWeather(flight, leg) + '</div></details>';
  document.getElementById('calendar-documents').innerHTML = '<h2>Документы</h2><p class="hint">Плечо ' + (calendarLegIndex + 1) + ' · ' +
    leg.origin.name + ' → ' + leg.destination.name + '</p><div class="calendar-downloads">' +
    '<button class="action" type="button" data-calendar-download="ofp">Скачать учебный OFP</button>' +
    '<button class="action" type="button" data-calendar-download="load">Скачать загрузочную ведомость</button></div>';
  drawCalendarMap();
}

function drawCalendarMap() {
  const canvas = document.getElementById('calendar-map');
  if (calendarDetails.hidden || !canvas || !selectedCalendarFlight) return;
  const leg = selectedCalendarFlight.legs[calendarLegIndex];
  const markers = [...leg.points, leg.alternate];
  const selected = markers.find(point => point.key === calendarMapPoint);
  const theme = document.documentElement.dataset.viewTheme ?? 'night';
  const drawOptions = { ...routeChartData(selectedCalendarFlight.legs, 'leg', calendarLegIndex, theme), camera: { zoom: calendarMapZoom } };
  calendarMapState = routeMapCanvas(canvas, 0, 'leg', calendarMapPoint, Math.max(canvas.clientWidth, 240), canvas.clientHeight || 240,
    window.devicePixelRatio || 1, mapPalettes[theme] ? theme : 'night', false, drawOptions);
  document.getElementById('calendar-map-selection').textContent = selected ?
    selected.id + ' · ' + selected.name + ' · ' + coords(selected) + (selected.kind === 'alternate' ? ' · запасной' : '') :
    'Выберите точку на карте или в навигационном журнале.';
  calendarDetails.querySelectorAll('[data-calendar-point]').forEach(button =>
    button.setAttribute('aria-pressed', String(button.dataset.calendarPoint === calendarMapPoint)));
}

function renderCalendarFlight(flight) {
  selectedCalendarFlight = flight;
  calendarLegIndex = 0;
  calendarMapPoint = null;
  calendarMapZoom = 1;
  const names = fleet[flight.type].flight.map(member => [member.label, flight.crew[member.id]]);
  const international = flight.international ? ' · ' + [...new Set(flight.legs.flatMap(leg => [leg.origin.country, leg.destination.country]))].join(' → ') : '';
  const sections = [['calendar-overview', 'Сводка'], ['calendar-route', 'Маршрут и погода'], ['calendar-documents', 'Документы'], ['calendar-roster', 'Экипаж'], ['calendar-review', 'Итоги']];
  calendarDetails.innerHTML = '<section class="calendar-surface">' +
    '<button class="action calendar-back" type="button" data-calendar-back>← К календарю</button>' +
    '<header class="calendar-flight-header"><h1 tabindex="-1" id="calendar-flight-title">' + flightLabel(flight.id) + ' · ' + calendarSummaryName(flight) + '</h1>' +
    '<p class="calendar-meta">' + calendarTag(flight) + '<span>' + calendarDayText(flight.date) + ' · ' + fleet[flight.type].type + ' · борт ' + flight.board + international + '</span></p>' +
    '</header><nav class="calendar-section-nav" aria-label="Разделы рейса">' + sections.map(([id, label]) =>
      '<button class="action" type="button" data-calendar-section="' + id + '">' + label + '</button>').join('') + '</nav>' +
    '<section class="calendar-section" id="calendar-overview"><h2>Сводка рейса</h2><p><strong>' + flight.profile.mission + '.</strong> ' + flight.profile.focus + '</p>' +
    '<div class="calendar-leg-metrics"><span><small>Явка, UTC</small><strong>' + calendarUtc(flight.report, flight) + '</strong></span>' +
    '<span><small>Окончание работ, UTC</small><strong>' + calendarUtc(flight.end, flight) + '</strong></span>' +
    '<span><small>Плановая смена</small><strong>' + dutyDuration(calendarMinutes(flight.report, flight.end)) + '</strong></span></div></section>' +
    '<section class="calendar-section" id="calendar-route"><h2>Маршрут и погода</h2><div id="calendar-leg-view"></div></section>' +
    '<section class="calendar-section" id="calendar-documents"></section>' + calendarInternational(flight) +
    '<section class="calendar-section" id="calendar-roster"><h2>Экипаж</h2>' + table(['Должность', 'Учебный участник'], names, 'Состав по назначению штаба') +
    (fleet[flight.type].technical.length ? '<p class="hint">Техническое сопровождение · ' + fleet[flight.type].technical.length + ' по заданию.' : '') + '</section>' +
    calendarActual(flight) + '</section>';
  renderCalendarLeg();
}

function downloadCalendarDocument(kind) {
  const flight = selectedCalendarFlight;
  const leg = flight.legs[calendarLegIndex];
  const titles = { ofp: 'Учебный OFP', load: 'Учебная загрузочная ведомость', report: 'Учебный итоговый отчёт' };
  const nav = calendarRouteRows(flight, leg).map(([label, ...values]) => [label.replace(/<[^>]*>/g, ''), ...values]);
  const content = kind === 'report' ? calendarActual(flight).replace(/<button[^>]*>[^<]*<\/button>/g, '') :
    kind === 'load' ? table(['Груз', 'Масса'], [[flight.profile.mission, mass(leg.cargo)]], 'Плановая загрузка') :
      table(['Элемент', 'План'], [
        ['От колодок, UTC', calendarUtc(leg.offblock, flight)], ['Взлёт, UTC', calendarUtc(leg.takeoff, flight)],
        ['Посадка, UTC', calendarUtc(leg.landing, flight)], ['На колодках, UTC', calendarUtc(leg.onblock, flight)], ['Эшелон', leg.level],
        ['Запасной', leg.alternate.name + ' · ' + calendarAlternateDistance(leg)], ['Топливо на стоянке', mass(leg.fuel.block)],
        ['Маршрутное топливо', mass(leg.fuel.trip)],
      ], 'Учебные параметры плеча') + table(['Точка', 'Участок, NM', 'ИПУ', 'ETA UTC'], nav, 'Навигационный журнал');
  const html = '<!doctype html><html lang="ru"><meta charset="utf-8"><title>' + titles[kind] + '</title><style>body{font:16px/1.5 system-ui;max-width:950px;margin:2em auto;padding:0 1em;color:#18342b}table{border-collapse:collapse;width:100%;margin:1em 0}th,td{text-align:left;padding:.45em;border:1px solid #aebfb5}caption{text-align:left;font-weight:bold}</style>' +
    '<h1>' + titles[kind] + '</h1><p>Учебные данные для работы на земле.</p><p><strong>' + flightLabel(flight.id) + ' · ' + flight.date + ' · ' + fleet[flight.type].type + ' · ' + flight.board +
    '</strong></p><p>' + (kind === 'report' ? calendarSummaryName(flight) : 'Плечо ' + (calendarLegIndex + 1) + ' · ' + leg.origin.name + ' → ' + leg.destination.name) + '</p>' + content + '</html>';
  const anchor = document.createElement('a');
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
  anchor.href = url;
  anchor.download = flight.id + (kind === 'report' ? '' : '-L' + (calendarLegIndex + 1)) + '-' + kind + '.html';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.getElementById('calendar-type').insertAdjacentHTML('beforeend', Object.entries(fleet).map(([id, type]) =>
  '<option value="' + id + '">' + type.type + '</option>').join(''));
const calendarPeople = [...new Set(calendarFlights.flatMap(flight => Object.values(flight.crew)))].sort((a, b) => a.localeCompare(b, 'ru'));
document.getElementById('calendar-person').insertAdjacentHTML('beforeend', calendarPeople.map(name => '<option>' + name + '</option>').join(''));

const calendarLauncher = document.getElementById('open-calendar');
let localCalendarParams = null;

function showCalendarPage({ focus = true, openRehearsal = false } = {}) {
  const params = localCalendarParams ?? new URLSearchParams(location.search);
  const roomFlight = teamSession ? view.flightId : null;
  const { screen, flight } = location.hash.startsWith('#team=') ? { screen: 'workspace' } : readCalendarPage(params, roomFlight);
  calendarPage.hidden = screen !== 'calendar';
  calendarDetails.hidden = screen !== 'flight';
  calendarLauncher.textContent = screen === 'rehearsal' ? '← К календарю' : 'Календарь рейсов';
  window.scrollTo(0, 0);

  if (screen === 'flight') {
    document.documentElement.dataset.calendarPage = 'flight';
    document.title = flightLabel(flight.id) + ' · Электронный рейс';
    renderCalendarFlight(flight);
    if (focus) document.getElementById('calendar-flight-title').focus({ preventScroll: true });
    return;
  }
  selectedCalendarFlight = null;
  if (screen === 'calendar') {
    document.documentElement.dataset.calendarPage = 'list';
    document.title = 'Календарь рейсов · Crew Flightdesk';
    renderCalendarList();
    const previous = previousCalendarFlight && document.getElementById(previousCalendarFlight.list)
      .querySelector('[data-calendar-flight="' + previousCalendarFlight.id + '"]');
    if (focus) (previous || document.getElementById('calendar-title')).focus({ preventScroll: !previous });
    return;
  }

  delete document.documentElement.dataset.calendarPage;
  if (screen === 'rehearsal' && !teamSession && view.flightId !== flight.id) {
    const control = document.getElementById('choose-flight');
    control.value = flight.id;
    control.dispatchEvent(new Event('change', { bubbles: true }));
  } else if (screen === 'rehearsal' && openRehearsal && !isStationRole(teamSession?.role)) {
    Object.assign(view, { leg: 0, phase: 'briefing', tab: 'overview', mapScope: 'leg', point: null });
    resetPlannerView();
    render();
  } else {
    const name = isStationRole(teamSession?.role) ? memberLabel(view.type, teamSession.role) : 'Электронный рейс';
    document.title = name + ' · ' + flightLabel(view.flightId);
    requestAnimationFrame(renderMaps);
  }
  if (focus) {
    const title = document.getElementById(isStationRole(teamSession?.role) ? 'station-desk' : 'route-title');
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  }
}

function navigateCalendar(screen, flightId) {
  const url = new URL(location.href);
  url.searchParams.delete('screen');
  url.searchParams.delete('flight');
  if (screen === 'calendar') url.searchParams.set('screen', 'calendar');
  if (flightId) url.searchParams.set('flight', flightId);
  if (location.protocol === 'file:') localCalendarParams = url.searchParams;
  else if (url.href !== location.href) history.pushState(null, '', url.pathname + url.search + url.hash);
  showCalendarPage({ openRehearsal: Boolean(flightId) });
}

calendarLauncher.addEventListener('click', () => navigateCalendar('calendar'));
window.addEventListener('popstate', () => showCalendarPage());

document.addEventListener('change', event => {
  if (event.target.id !== 'choose-flight' || teamSession || view.flightId === 'DEMO747') return;
  const url = new URL(location.href);
  const params = localCalendarParams ?? url.searchParams;
  if (params.get('flight') !== 'DEMO747') return;
  params.delete('flight');
  if (!localCalendarParams) history.replaceState(history.state, '', url.pathname + url.search + url.hash);
  calendarLauncher.textContent = 'Календарь рейсов';
});

document.addEventListener('team-session-change', () => {
  if ((localCalendarParams ?? new URLSearchParams(location.search)).get('flight') === 'DEMO747') showCalendarPage({ focus: false });
});

calendarForm.addEventListener('submit', event => event.preventDefault());
calendarForm.addEventListener('input', renderCalendarList);
window.addEventListener('resize', drawCalendarMap);

calendarPage.addEventListener('click', event => {
  const node = event.target.closest('button');
  if (!node) return;
  const { calendarDate, calendarFlight } = node.dataset;
  if (calendarDate) {
    const dateInput = document.getElementById('calendar-date');
    dateInput.value = dateInput.value === calendarDate ? '' : calendarDate;
    renderCalendarList();
    calendarPage.querySelector('[data-calendar-date="' + calendarDate + '"]').focus({ preventScroll: true });
  }
  if (node.hasAttribute('data-calendar-reset')) {
    calendarForm.reset();
    previousCalendarFlight = null;
    renderCalendarList();
  }
  if (calendarFlight) {
    previousCalendarFlight = { id: calendarFlight, list: node.closest('#calendar-results') ? 'calendar-results' : 'calendar-featured' };
    navigateCalendar('flight', calendarFlight);
  }
  if (node.hasAttribute('data-calendar-workspace')) navigateCalendar('workspace');
});

calendarDetails.addEventListener('click', event => {
  const node = event.target.closest('button');
  if (event.target.id === 'calendar-map' && calendarMapState) {
    const bounds = event.target.getBoundingClientRect();
    const marker = calendarMapState.markers.find(item => Math.hypot(item.x - event.clientX + bounds.left, item.y - event.clientY + bounds.top) <= item.radius + 6);
    if (marker) { calendarMapPoint = marker.key; drawCalendarMap(); }
  }
  if (!node) return;
  const { calendarLeg, calendarPoint, calendarZoom, calendarDownload, calendarSection } = node.dataset;
  if (node.hasAttribute('data-calendar-back')) {
    navigateCalendar('calendar');
    return;
  }
  if (calendarSection) {
    const heading = document.getElementById(calendarSection).querySelector('h2');
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
    heading.scrollIntoView({ block: 'start' });
  }
  if (calendarLeg !== undefined) {
    calendarLegIndex = Number(calendarLeg);
    calendarMapPoint = null;
    calendarMapZoom = 1;
    renderCalendarLeg();
    calendarDetails.querySelector('[data-calendar-leg="' + calendarLeg + '"]').focus({ preventScroll: true });
  }
  if (calendarPoint) {
    calendarMapPoint = calendarPoint;
    drawCalendarMap();
  }
  if (calendarZoom !== undefined) {
    calendarMapZoom = calendarZoom === '0' ? 1 : Math.max(1, Math.min(3, calendarMapZoom + Number(calendarZoom) * .5));
    if (calendarZoom === '0') calendarMapPoint = null;
    drawCalendarMap();
  }
  if (calendarDownload) downloadCalendarDocument(calendarDownload);
});

document.querySelector('.appearance').addEventListener('click', () => requestAnimationFrame(drawCalendarMap));
if (location.search && !location.hash.startsWith('#team=')) showCalendarPage({ focus: false });
