const pilots = [
  { id: 'captain', label: 'КВС', code: 'FL-01' },
  { id: 'firstOfficer', label: 'Второй пилот', code: 'FL-02' },
];
const navigator = { id: 'navigator', label: 'Штурман', code: 'FL-03' };
const engineer = { id: 'engineer', label: 'Бортинженер', code: 'FL-04' };

function techTeam(size, operators = false) {
  return Array.from({ length: size }, (_, i) => ({
    id: 'tech' + (i + 1), code: 'TX-0' + (i + 1),
    label: operators && i < 2 ? 'Бортоператор №' + (i + 1) : 'Техспециалист №' + (i + 1),
  }));
}

const fleet = {
  il76: { type: 'Ил-76ТД-90ВД', flight: [...pilots, navigator, engineer], technical: techTeam(4), trip: [26400, 20100], taxi: 450, alternate: 2300, reserve: 2800 },
  an124: { type: 'Ан-124-100', flight: [
    ...pilots, navigator, { ...engineer, label: 'Старший бортинженер' },
    { id: 'electrical', label: 'Бортинженер по АО', code: 'FL-05' }, { id: 'radio', label: 'Бортрадист', code: 'FL-06' },
  ], technical: techTeam(7, true), trip: [35200, 26700], taxi: 700, alternate: 3500, reserve: 4200 },
  b737: { type: 'Boeing 737-800BCF', flight: pilots, technical: [], trip: [8400, 6400], taxi: 210, alternate: 880, reserve: 1100 },
  b747: { type: 'Boeing 747-400F', flight: pilots, technical: [], trip: [38800, 29500], taxi: 650, alternate: 3700, reserve: 4500 },
};

const demoFlights = {
  DEMO707: {
    id: 'DEMO707', type: 'il76', original: 'ДЕМО-01', spare: 'ДЕМО-02',
    crew: {
      captain: 'Андрей Ветров', firstOfficer: 'Михаил Синицын', navigator: 'Ирина Крылова',
      engineer: 'Павел Берестов', tech1: 'Денис Яров', tech2: 'Олег Баранов',
      tech3: 'Никита Платонов', tech4: 'Антон Шестаков',
    },
    mission: 'Промышленное оборудование с технической посадкой',
    exercise: 'Сверка навигационного журнала и метеоусловий на техпосадке.',
  },
  DEMO124: {
    id: 'DEMO124', type: 'an124', original: 'ДЕМО-11', spare: 'ДЕМО-12',
    crew: {
      captain: 'Сергей Кедров', firstOfficer: 'Алексей Рощин', navigator: 'Роман Озеров',
      engineer: 'Виктор Нестеров', electrical: 'Григорий Фомин', radio: 'Марина Белова',
      tech1: 'Кирилл Туманов', tech2: 'Артём Грачёв', tech3: 'Илья Мельников',
      tech4: 'Евгений Лукин', tech5: 'Владимир Руднев', tech6: 'Станислав Зорин',
      tech7: 'Андрей Тихонов',
    },
    mission: 'Крупногабаритный груз и техническое сопровождение',
    exercise: 'Распределение работы между пилотами, штурманом, бортрадистом и технической командой.',
  },
  DEMO737: {
    id: 'DEMO737', type: 'b737', original: 'ДЕМО-21', spare: 'ДЕМО-22',
    crew: { captain: 'Елена Соколова', firstOfficer: 'Дмитрий Поляков' },
    mission: 'Доставка комплектующих',
    exercise: 'Позднее изменение загрузки и сверка редакций ведомости и OFP.',
  },
  DEMO747: {
    id: 'DEMO747', type: 'b747', original: 'ДЕМО-31', spare: 'ДЕМО-32',
    crew: { captain: 'Константин Мерзляков', firstOfficer: 'Наталья Ильина' },
    mission: 'Магистральный грузовой чартер',
    exercise: 'Позднее изменение загрузки, передача замечаний и замена борта на техпосадке.',
  },
};
const flightLabel = id => id.replace('DEMO', 'DEMO ');
let workspaceAssignment = null;
const flightForType = type => workspaceAssignment?.type === type ? workspaceAssignment : Object.values(demoFlights).find(flight => flight.type === type);

function members(type) { return [...fleet[type].flight, ...fleet[type].technical]; }
function memberName(type, id) { return flightForType(type).crew[id]; }
function assignedMemberLabel(type, member) {
  return member.label + ' · ' + memberName(type, member.id);
}
const stationRoles = { maintenance: 'Техслужба', fueler: 'Служба заправки' };
const isStationRole = role => Object.hasOwn(stationRoles, role);
const planningRoles = { ground: 'ЦУП', flightOffice: 'Штаб лётной службы' };
const isPlanningRole = role => Object.hasOwn(planningRoles, role);

function memberLabel(type, role) {
  if (isPlanningRole(role)) return planningRoles[role];
  if (isStationRole(role)) return stationRoles[role];
  const member = members(type).find(entry => entry.id === role);
  if (member) return assignedMemberLabel(type, member);
}
let demoISO = '2027-01-18';
let demoDay = '18.01.2027';
let points = {
  start: { id: 'Д-А', name: 'Северный', lat: 54.80, lon: 39.25, kind: 'airport' },
  bel: { id: 'Д-Т01', name: 'Белая', lat: 54.50, lon: 46.50 },
  vet: { id: 'Д-Т02', name: 'Ветер', lat: 53.55, lon: 54.60 },
  sed: { id: 'Д-Т03', name: 'Седло', lat: 52.15, lon: 64.15 },
  stop: { id: 'Д-Б', name: 'Степной', lat: 51.45, lon: 73.10, kind: 'airport' },
  kurg: { id: 'Д-Т04', name: 'Курган', lat: 50.85, lon: 79.05 },
  sol: { id: 'Д-Т05', name: 'Солёный', lat: 49.20, lon: 86.45 },
  val: { id: 'Д-Т06', name: 'Вал', lat: 48.10, lon: 94.05 },
  end: { id: 'Д-В', name: 'Восточный', lat: 47.15, lon: 102.00, kind: 'airport' },
  altB: { id: 'Д-З1', name: 'Луговой', lat: 48.90, lon: 71.00, kind: 'alternate' },
  altC: { id: 'Д-З2', name: 'Озёрный', lat: 49.65, lon: 104.00, kind: 'alternate' },
};
let routes = [
  { fixes: ['start','bel','vet','sed','stop'], alternate: 'altB', minutes: [0,42,93,151,202], takeoff: '08:44', level: 'FL310' },
  { fixes: ['stop','kurg','sol','val','end'], alternate: 'altC', minutes: [0,32,71,114,152], takeoff: '13:29', level: 'FL330' },
];

function coords(point) {
  return point.lat.toFixed(2) + '° с. ш. / ' + point.lon.toFixed(2) + '° в. д.';
}
const radians = degrees => degrees * Math.PI / 180;
function distance(a, b) {
  const part = Math.sin(radians(b.lat - a.lat) / 2) ** 2 +
    Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(radians(b.lon - a.lon) / 2) ** 2;
  return Math.round(3440.065 * 2 * Math.atan2(Math.sqrt(part), Math.sqrt(1 - part)));
}
function track(a, b) {
  const delta = radians(b.lon - a.lon);
  const x = Math.sin(delta) * Math.cos(radians(b.lat));
  const y = Math.cos(radians(a.lat)) * Math.sin(radians(b.lat)) - Math.sin(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.cos(delta);
  return String((Math.round(Math.atan2(x, y) * 180 / Math.PI) + 360) % 360).padStart(3, '0') + '°';
}
function timePlus(time, minutes) {
  const [hours, mins] = time.split(':').map(Number);
  const total = (hours * 60 + mins + minutes) % 1440;
  return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0');
}
function fuelPlan(type, leg) {
  const spec = fleet[type];
  const trip = workspaceAssignment?.type === type ? workspaceAssignment.legs[leg].fuel.trip : spec.trip[leg];
  const contingency = Math.round(trip * .05);
  const block = spec.taxi + trip + contingency + spec.alternate + spec.reserve;
  return { taxi: spec.taxi, trip, contingency, alternate: spec.alternate, reserve: spec.reserve, block, takeoff: block - spec.taxi };
}
function navLog(type, leg) {
  const route = routes[leg];
  const fuel = fuelPlan(type, leg);
  const total = route.minutes.at(-1);
  return route.fixes.map((key, index) => {
    const point = points[key];
    const elapsed = route.minutes[index];
    const previous = index ? points[route.fixes[index - 1]] : null;
    return {
      point, elapsed, distance: previous ? distance(previous, point) : 0,
      track: previous ? track(previous, point) : '—', eta: timePlus(route.takeoff, elapsed),
      remaining: fuel.takeoff - Math.round(fuel.trip * elapsed / total),
    };
  });
}
let meteo = {
  start: { obs: '06:00', wind: '250° / 9 уз', visibility: '10 км и более', clouds: 'BKN 2 400 футов', temp: '-08 / -12 °C', qnh: 1018, metar: '180600Z 25009KT 9999 BKN024 M08/M12 Q1018', taf: '180500Z 1806/1818 25010KT 9999 BKN025', forecast: 'Ветер 250° 10 уз, видимость ≥10 км, BKN 2 500 футов.' },
  stop: { obs: '06:00', wind: '290° / 12 уз', visibility: '6 км', clouds: 'BKN 1 800 футов', temp: '-11 / -14 °C', qnh: 1014, metar: '180600Z 29012KT 6000 -SN BKN018 M11/M14 Q1014', taf: '180500Z 1806/1818 29012KT 8000 BKN020 TEMPO 1811/1814 3000 -SN BKN010', forecast: '11:00–14:00 UTC временами снег, видимость 3 км, BKN 1 000 футов.' },
  end: { obs: '06:00', wind: '310° / 8 уз', visibility: '10 км и более', clouds: 'SCT 3 000 футов', temp: '-09 / -16 °C', qnh: 1020, metar: '180600Z 31008KT 9999 SCT030 M09/M16 Q1020', taf: '180500Z 1806/1818 31008KT 9999 SCT030', forecast: 'Ветер 310° 8 уз, видимость ≥10 км, SCT 3 000 футов.' },
  altB: { obs: '06:00', wind: '280° / 7 уз', visibility: '8 км', clouds: 'SCT 2 200 футов', temp: '-10 / -13 °C', qnh: 1016, metar: '180600Z 28007KT 8000 SCT022 M10/M13 Q1016', taf: '180500Z 1806/1818 28008KT 9999 SCT025', forecast: 'Ветер 280° 8 уз, видимость ≥10 км, SCT 2 500 футов.' },
  altC: { obs: '06:00', wind: '320° / 6 уз', visibility: '10 км и более', clouds: 'FEW 3 500 футов', temp: '-12 / -18 °C', qnh: 1022, metar: '180600Z 32006KT 9999 FEW035 M12/M18 Q1022', taf: '180500Z 1806/1818 32007KT 9999 FEW035', forecast: 'Ветер 320° 7 уз, видимость ≥10 км, FEW 3 500 футов.' },
};
