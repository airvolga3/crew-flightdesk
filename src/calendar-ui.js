const calendarPage = document.getElementById('calendar-page');
const calendarForm = document.getElementById('calendar-filters');
const calendarDateLabel = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', weekday: 'short', timeZone: 'UTC' });
const calendarSummaryName = flight => flight.legs[0].origin.name + ' → ' + flight.legs.at(-1).destination.name;
const calendarDayText = date => calendarDateLabel.format(new Date(date + 'T12:00:00Z'));
const calendarTag = flight => tag(calendarStatuses[flight.status], flight.status === 'active' ? 'warn' : flight.status === 'planned' ? 'neutral' : '');
const calendarSearch = () => Object.fromEntries(new FormData(calendarForm));
let calendarActor = initialCalendarActor;
let previousCalendarFlight = null;
let currentCalendarScreen = initialCalendarParams.get('screen') === 'calendar';
let calendarRouteDenied = Boolean(requestedCalendarFlight && !workspaceFlight);
const calendarLauncher = document.getElementById('open-calendar');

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
    ' · прибытие ' + calendarUtc(final.onblock, flight) + ' UTC' + via + '</small>' +
    (flight.profile?.positioning ? '<small>Служебный перелёт к месту вылета накануне</small>' : '') + '</span>' +
    '<span class="calendar-flight-status">' + calendarTag(flight) + (flight.international ? '<small>Международный</small>' : '') +
    '<small class="calendar-open-label">Открыть рейс →</small></span></button></li>';
}

function renderCalendarList() {
  const personal = Boolean(calendarActor && (calendarActor.room || !isPlanningRole(calendarActor.role)));
  document.getElementById('calendar-person').disabled = personal;
  document.getElementById('calendar-person').closest('label').hidden = personal;
  const filters = calendarSearch();
  const day = filters.date;
  const assigned = calendarScheduledFlights();
  const flights = filterCalendar(filters, assigned);
  const monthFlights = filterCalendar({ ...filters, date: '' }, assigned);
  const featured = assigned.filter(flight => flight.featured);
  const title = personal ? 'Мой график' : 'Календарь рейсов';
  document.getElementById('calendar-title').textContent = title;
  document.title = title + ' · Crew Flightdesk';
  document.getElementById('calendar-scope').textContent = personal ? calendarActor.label + ' · ' + calendarActor.name :
    (calendarActor ? planningRoles[calendarActor.role] + ' · ' : '') + 'Все учебные назначения на январь 2027';
  document.getElementById('calendar-role-change').hidden = Boolean(teamSession || calendarActor?.room);
  document.getElementById('calendar-denied').hidden = !calendarRouteDenied;
  calendarPage.querySelector('[data-calendar-workspace]').hidden = calendarRouteDenied;
  document.getElementById('calendar-featured').parentElement.querySelector('[data-calendar-featured-title]').hidden = !featured.length;
  const days = new Map();
  for (const flight of flights) {
    if (!days.has(flight.date)) days.set(flight.date, []);
    days.get(flight.date).push(flight);
  }
  document.getElementById('calendar-month').innerHTML = calendarMonth(monthFlights, day);
  document.getElementById('calendar-count').textContent = flights.length + ' из ' + assigned.length + ' рейсов';
  document.getElementById('calendar-featured').innerHTML = featured.map(flight =>
    '<button type="button" class="action" data-calendar-flight="' + flight.id + '"><strong>' + flightLabel(flight.id) +
    '</strong><small>' + fleet[flight.type].type + '</small></button>').join('');
  document.getElementById('calendar-results').innerHTML = flights.length ? Array.from(days, ([date, rows]) =>
    '<section class="calendar-date-group"><h3>' + calendarDayText(date) + '</h3><ul>' + rows.map(calendarFlightRow).join('') + '</ul></section>').join('') :
    '<p class="notice info">' + (assigned.length ? 'Рейсов по этим фильтрам нет. Выберите другую дату или сбросьте фильтры.' :
      'В этом учебном графике нет назначений на ваше рабочее место.') + '</p>';
}

function activeCalendarActor() {
  if (!teamSession && isPlanningRole(view.role)) return { role: view.role, name: planningRoles[view.role] };
  const assignment = flightForType(view.type);
  const member = members(view.type).find(item => item.id === view.role);
  return {
    ...(teamSession ? { room: view.flightId } : {}),
    role: view.role, name: assignment.crew[view.role] ?? (view.role === 'ground' ? 'ЦУП' : memberLabel(view.type, view.role)),
    label: member?.label ?? 'Рабочее место',
  };
}

function rememberCalendarActor() {
  const next = activeCalendarActor();
  if (JSON.stringify(calendarActor) !== JSON.stringify(next)) previousCalendarFlight = null;
  calendarActor = next;
  calendarSessionWrite(calendarSessionActorKey, next);
}

function calendarRoomRecord() {
  if (!teamSession) return null;
  const own = calendarFlights.find(flight => flight.id === view.flightId);
  if (own) return own;
  const profile = flightForType(view.type);
  const schedule = dutySchedule(view.type);
  const iso = time => demoISO + 'T' + time + ':00.000Z';
  return {
    id: view.flightId, date: demoISO, type: view.type, status: 'active', crew: profile.crew, report: iso(schedule.report),
    legs: legs.map(leg => ({ origin: { name: leg.origin }, destination: { name: leg.destination }, offblock: iso(leg.depart), onblock: iso(leg.arrive) })),
  };
}

function calendarScheduledFlights() {
  if (teamSession) return [calendarRoomRecord()];
  if (calendarActor?.room) return [];
  return calendarFlights.filter(flight => canOpenCalendarFlight(flight, calendarActor));
}

function calendarFilterKey() {
  return calendarActor ? [calendarActor.room ?? '', calendarActor.role, calendarActor.name].join('|') : 'all';
}

function storeCalendarFilters() {
  const values = calendarSessionRead(calendarSessionFiltersKey) ?? {};
  values[calendarFilterKey()] = calendarSearch();
  calendarSessionWrite(calendarSessionFiltersKey, values);
}

function restoreCalendarFilters() {
  const data = (calendarSessionRead(calendarSessionFiltersKey) ?? {})[calendarFilterKey()] ?? {};
  calendarForm.reset();
  for (const [key, value] of Object.entries(data)) {
    const field = calendarForm.elements.namedItem(key);
    if (!field) continue;
    if (field.type === 'checkbox') field.checked = Boolean(value);
    else field.value = value;
  }
}

function showCalendarList() {
  calendarPage.hidden = false;
  document.documentElement.dataset.calendarPage = 'list';
  renderCalendarList();
  const previous = previousCalendarFlight && calendarPage.querySelector('button[data-calendar-flight="' + previousCalendarFlight + '"]');
  (previous || document.getElementById('calendar-title')).focus({ preventScroll: !previous });
}

function updateCalendarUrl(screen, flightId) {
  const url = new URL(location.href);
  url.searchParams.delete('screen');
  url.searchParams.delete('flight');
  url.searchParams.delete('notifications');
  if (screen) url.searchParams.set('screen', screen);
  if (flightId) url.searchParams.set('flight', flightId);
  return url;
}

function returnToCalendarWorkspace() {
  if (calendarRouteDenied) return;
  currentCalendarScreen = false;
  calendarPage.hidden = true;
  delete document.documentElement.dataset.calendarPage;
  const url = updateCalendarUrl(null, workspaceFlight?.id);
  if (location.protocol !== 'file:' && url.href !== location.href) history.pushState(null, '', url.pathname + url.search);
  renderMaps();
  document.title = 'Электронный рейс · ' + flightLabel(view.flightId);
  if (calendarLauncher.offsetWidth) calendarLauncher.focus({ preventScroll: true });
}

document.getElementById('calendar-type').insertAdjacentHTML('beforeend', Object.entries(fleet).map(([id, type]) =>
  '<option value="' + id + '">' + type.type + '</option>').join(''));
const calendarPeople = [...new Set(calendarFlights.flatMap(flight => Object.values(flight.crew)))].sort((a, b) => a.localeCompare(b, 'ru'));
document.getElementById('calendar-person').insertAdjacentHTML('beforeend', calendarPeople.map(name => '<option>' + name + '</option>').join(''));

calendarLauncher.addEventListener('click', () => {
  rememberCalendarActor();
  restoreCalendarFilters();
  if (location.protocol !== 'file:') {
    const url = updateCalendarUrl('calendar');
    history.pushState(null, '', url.pathname + url.search);
  }
  currentCalendarScreen = true;
  window.scrollTo(0, 0);
  showCalendarList();
});

window.addEventListener('popstate', () => {
  if (new URLSearchParams(location.search).get('screen') === 'calendar') {
    currentCalendarScreen = true;
    restoreCalendarFilters();
    showCalendarList();
  } else if (currentCalendarScreen && !calendarRouteDenied) {
    const url = new URLSearchParams(location.search);
    if (url.get('flight') === (workspaceFlight?.id ?? null)) {
      currentCalendarScreen = false;
      calendarPage.hidden = true;
      delete document.documentElement.dataset.calendarPage;
      document.title = 'Электронный рейс · ' + flightLabel(view.flightId);
      renderMaps();
    } else {
      location.reload();
    }
  }
});

document.addEventListener('team-session-change', () => {
  if (!teamSession && !calendarActor?.room) return;
  rememberCalendarActor();
  if (!currentCalendarScreen) return;
  restoreCalendarFilters();
  showCalendarList();
});

document.addEventListener('change', event => {
  if (!teamSession && ['choose-role', 'choose-flight'].includes(event.target.id)) rememberCalendarActor();
});

document.addEventListener('click', event => {
  if (!teamSession && event.target.closest('[data-action="show-ground"]') && view.role === 'ground') rememberCalendarActor();
});

calendarForm.addEventListener('submit', event => event.preventDefault());
calendarForm.addEventListener('input', () => { storeCalendarFilters(); renderCalendarList(); });

function openCalendarFlight(id) {
  const flight = calendarScheduledFlights().find(item => item.id === id);
  if (!flight || !canOpenCalendarFlight(flight, calendarActor)) return;
  previousCalendarFlight = id;
  if (teamSession && id === view.flightId) returnToCalendarWorkspace();
  else location.assign(updateCalendarUrl(null, id).href);
}

function changeCalendarWorkspace(flightId) {
  calendarSessionWrite(calendarSessionActorKey, null);
  location.assign(updateCalendarUrl(null, flightId).href);
}

calendarPage.addEventListener('click', event => {
  const node = event.target.closest('button');
  if (!node) return;
  const { calendarDate, calendarFlight } = node.dataset;
  if (calendarDate) {
    const dateInput = document.getElementById('calendar-date');
    dateInput.value = dateInput.value === calendarDate ? '' : calendarDate;
    storeCalendarFilters();
    renderCalendarList();
    calendarPage.querySelector('[data-calendar-date="' + calendarDate + '"]').focus({ preventScroll: true });
  }
  if (node.hasAttribute('data-calendar-reset')) {
    calendarForm.reset();
    previousCalendarFlight = null;
    storeCalendarFilters();
    renderCalendarList();
  }
  if (calendarFlight) openCalendarFlight(calendarFlight);
  if (node.hasAttribute('data-calendar-workspace')) returnToCalendarWorkspace();
  if (node.hasAttribute('data-calendar-role-change') && !teamSession) {
    changeCalendarWorkspace(workspaceFlight?.id);
  }
});

if (currentCalendarScreen || calendarRouteDenied) {
  currentCalendarScreen = true;
  restoreCalendarFilters();
  showCalendarList();
}
startCrewNotifications();
