const calendarSessionActorKey = 'flightdesk-calendar-actor';
const calendarSessionFiltersKey = 'flightdesk-calendar-filters';

function calendarSessionRead(key) {
  try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; }
}

function calendarSessionWrite(key, value) {
  try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* Optional for local file previews. */ }
}

const initialCalendarParams = new URLSearchParams(location.search);
const initialCalendarActor = calendarSessionRead(calendarSessionActorKey);
const requestedCalendarFlight = location.hash.startsWith('#team=') || initialCalendarParams.get('screen') === 'calendar' ?
  null : calendarFlights.find(flight => flight.id === initialCalendarParams.get('flight'));
const workspaceFlight = requestedCalendarFlight && canOpenCalendarFlight(requestedCalendarFlight, initialCalendarActor) ?
  requestedCalendarFlight : null;
const workspaceReadOnly = Boolean(workspaceFlight?.actual);
const workspacePersonalRole = workspaceFlight && initialCalendarActor?.role &&
  canOpenCalendarFlight(workspaceFlight, initialCalendarActor) ? initialCalendarActor.role : null;

if (workspaceFlight && workspaceFlight.id !== 'DEMO747') {
  const profile = buildCalendarWorkspace(workspaceFlight);
  workspaceAssignment = profile.assignment;
  points = profile.points;
  routes = profile.routes;
  legs = profile.legs;
  meteo = profile.meteo;
  demoISO = workspaceFlight.date;
  demoDay = demoISO.split('-').reverse().join('.');
}

function seedArchivedCalendarJourneys(type, briefing) {
  if (!workspaceReadOnly) return;
  const { actual } = workspaceFlight;
  journeys[type] = legs.map((leg, index) => {
    const plan = makeBasis(current(briefing, index), index);
    const fact = actual.legs[index];
    const offblockDelta = Date.parse(fact.offblock) - Date.parse(leg.offblock);
    const landingDelta = Date.parse(fact.onblock) - Date.parse(leg.onblock);
    const at = (time, delta) => new Date(Date.parse(time) + delta).toISOString().slice(0, 16);
    const takeoffFuel = plan.takeoff;
    return {
      ...newJourney(), basis: plan,
      actual: {
        offblock: fact.offblock.slice(0, 16), takeoff: at(leg.takeoff, offblockDelta),
        landing: at(leg.landing, landingDelta), onblock: fact.onblock.slice(0, 16),
        offblockFuel: plan.block, takeoffFuel, landingFuel: takeoffFuel - fact.fuel,
        onblockFuel: takeoffFuel - fact.fuel, cargo: fact.cargo,
      },
      debrief: actual.debrief,
      closed: { at: actual.end, revision: 1 },
      receipt: { at: calendarOffset(actual.end, 8), revision: 1 },
    };
  });
}

function scheduledInternationalOverview(index) {
  if (!workspaceAssignment || !workspaceFlight.international) return '';
  const leg = workspaceFlight.legs[index];
  const localTime = (time, airport) => new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset', timeZone: airport.zone,
  }).format(new Date(time));
  return '<section class="briefing-decision" aria-label="Международный рейс"><h3>Международный рейс</h3>' +
    '<p class="hint">' + leg.origin.country + ' → ' + leg.destination.country + '</p>' +
    fields([['Вылет по местному времени', localTime(leg.offblock, leg.origin)],
      ['Прибытие по местному времени', localTime(leg.onblock, leg.destination)],
      ['Документы станции', 'Учебная сверка списка экипажа, грузовых документов, разрешений и формальностей на станции.']], 'Станция и местное время') + '</section>';
}
