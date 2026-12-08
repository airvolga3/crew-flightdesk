const calendarStatuses = { planned: 'Запланирован', active: 'В работе', completed: 'Выполнен' };
const calendarDay = '2027-01-18';

function calendarAirport(id, name, country, zone, lat, lon, weather) {
  return { id, name, country, zone, lat, lon, weather, key: id, kind: 'airport' };
}

const calendarAirports = {
  polar: calendarAirport('Д-ПЛ', 'Полярный', 'Россия', 'Europe/Moscow', 66.4, 33.2, 'snow'),
  taiga: calendarAirport('Д-ТГ', 'Таёжный', 'Россия', 'Asia/Yekaterinburg', 62.2, 60.8, 'snow'),
  yenisei: calendarAirport('Д-ЕН', 'Енисейский', 'Россия', 'Asia/Krasnoyarsk', 59.4, 91.2, 'clear'),
  tundra: calendarAirport('Д-ТН', 'Тундровый', 'Россия', 'Asia/Yekaterinburg', 64.8, 63.5, 'cloud'),
  cedar: calendarAirport('Д-КД', 'Кедровый', 'Россия', 'Asia/Krasnoyarsk', 56.9, 87.6, 'cloud'),
  volga: calendarAirport('Д-ВЛ', 'Волжский', 'Россия', 'Europe/Samara', 53.1, 50.2, 'cloud'),
  river: calendarAirport('Д-РЧ', 'Речной', 'Россия', 'Europe/Samara', 53.7, 48.8, 'clear'),
  caspian: calendarAirport('Д-КС', 'Каспийский', 'Казахстан', 'Asia/Aqtau', 44.1, 51.3, 'wind'),
  oasis: calendarAirport('Д-ОА', 'Оазис', 'Узбекистан', 'Asia/Tashkent', 40.1, 64.0, 'clear'),
  plateau: calendarAirport('Д-ПТ', 'Плато', 'Казахстан', 'Asia/Aqtau', 45.7, 54.0, 'clear'),
  valley: calendarAirport('Д-ДЛ', 'Долинный', 'Узбекистан', 'Asia/Tashkent', 39.5, 66.2, 'cloud'),
  baltic: calendarAirport('Д-БЛ', 'Балтийский', 'Россия', 'Europe/Moscow', 59.7, 30.3, 'cloud'),
  lake: calendarAirport('Д-ПО', 'Приозёрный', 'Беларусь', 'Europe/Minsk', 54.1, 27.9, 'snow'),
  forest: calendarAirport('Д-ЛС', 'Лесной', 'Беларусь', 'Europe/Minsk', 53.7, 30.7, 'cloud'),
  ridge: calendarAirport('Д-ГР', 'Горный', 'Кыргызстан', 'Asia/Bishkek', 43.0, 74.4, 'wind'),
  glacier: calendarAirport('Д-ЛД', 'Ледниковый', 'Кыргызстан', 'Asia/Bishkek', 42.6, 77.0, 'snow'),
  pacific: calendarAirport('Д-ТО', 'Тихоокеанский', 'Россия', 'Asia/Vladivostok', 44.2, 132.1, 'cloud'),
  coastal: calendarAirport('Д-ПР', 'Приморский', 'Россия', 'Asia/Vladivostok', 45.9, 134.2, 'clear'),
  gulf: calendarAirport('Д-ЗЛ', 'Южный залив', 'Вьетнам', 'Asia/Ho_Chi_Minh', 21.3, 106.3, 'rain'),
  delta: calendarAirport('Д-ДТ', 'Дельта', 'Вьетнам', 'Asia/Ho_Chi_Minh', 20.0, 105.5, 'cloud'),
};

function calendarCorridor(origin, destination, alternate, minutes, fixes) {
  const from = calendarAirports[origin];
  const to = calendarAirports[destination];
  return { origin: from, destination: to, alternate: { ...calendarAirports[alternate], kind: 'alternate' }, minutes,
    points: [from, ...fixes.map(([id, name, lat, lon]) => ({ id, key: id, name, lat, lon })), to] };
}

const calendarLegacyAirport = (point, zone, weather) => ({ ...point, key: point.id, country: 'Учебная зона', zone, weather });
const calendarLegacyStations = {
  start: calendarLegacyAirport(points.start, 'Europe/Moscow', 'cloud'),
  stop: calendarLegacyAirport(points.stop, 'Asia/Almaty', 'snow'),
  end: calendarLegacyAirport(points.end, 'Asia/Ulaanbaatar', 'clear'),
  altB: calendarLegacyAirport(points.altB, 'Asia/Almaty', 'cloud'),
  altC: calendarLegacyAirport(points.altC, 'Asia/Ulaanbaatar', 'clear'),
};
const calendarRehearsalLegs = routes.map(route => {
  const [origin, destination] = [route.fixes[0], route.fixes.at(-1)].map(key => calendarLegacyStations[key]);
  return { origin, destination, alternate: calendarLegacyStations[route.alternate], minutes: route.minutes.at(-1),
    points: route.fixes.map(key => calendarLegacyStations[key] ?? { ...points[key], key: points[key].id }) };
});

const calendarProfiles = {
  il76: [
    { id: 'northern', positioning: true, cargo: 27100, mission: 'Оборудование для северной станции', focus: 'Навигационный журнал штурмана, снег на техпосадке и сверка остатка топлива.',
      legs: [
        calendarCorridor('polar', 'taiga', 'tundra', 125, [['Д-С11', 'Полюс', 65.5, 41.0], ['Д-С12', 'Ледовый', 64.8, 48.6], ['Д-С13', 'Рубеж', 63.2, 56.0]]),
        calendarCorridor('taiga', 'yenisei', 'cedar', 136, [['Д-С21', 'Кромка', 61.6, 70.0], ['Д-С22', 'Сосна', 60.8, 79.0], ['Д-С23', 'Омут', 60.3, 86.0]]),
      ] },
    { id: 'mountain', cargo: 20300, mission: 'Станционное оборудование', focus: 'Международное прибытие и передача груза местной службе.',
      legs: [calendarCorridor('volga', 'ridge', 'glacier', 124, [['Д-Г11', 'Заволжье', 51.6, 56.8], ['Д-Г12', 'Меридиан', 48.9, 63.5], ['Д-Г13', 'Гряда', 45.5, 70.4]])] },
  ],
  an124: [
    { id: 'caspian', positioning: true, cargo: 78500, mission: 'Крупногабаритный энергетический модуль', focus: 'План связи бортрадиста, техпосадка и координация рампы с технической командой.',
      legs: [
        calendarCorridor('volga', 'caspian', 'plateau', 82, [['Д-К11', 'Перелесок', 50.4, 49.6], ['Д-К12', 'Берег', 47.3, 50.5]]),
        calendarCorridor('caspian', 'oasis', 'valley', 88, [['Д-К21', 'Коса', 43.4, 55.1], ['Д-К22', 'Пески', 41.9, 60.2]]),
      ] },
    { id: 'heavy-north', cargo: 63800, mission: 'Промышленная турбина', focus: 'Сверка мест крепления и готовности наземного оборудования.',
      legs: [calendarCorridor('volga', 'taiga', 'tundra', 100, [['Д-Т11', 'Ключи', 56.2, 53.0], ['Д-Т12', 'Северный склон', 59.0, 56.9], ['Д-Т13', 'Хребет', 61.1, 58.8]])] },
  ],
  b737: [
    { id: 'baltic', cargo: 14300, mission: 'Экспресс-груз и комплектующие', focus: 'Короткий международный оборот и сверка ведомости при позднем изменении загрузки.',
      legs: [
        calendarCorridor('baltic', 'lake', 'forest', 64, [['Д-Б11', 'Мыс', 58.0, 29.0], ['Д-Б12', 'Роща', 56.0, 28.1]]),
        calendarCorridor('lake', 'volga', 'river', 107, [['Д-Б21', 'Луг', 54.4, 34.0], ['Д-Б22', 'Заря', 54.0, 40.8], ['Д-Б23', 'Пойма', 53.6, 46.5]]),
      ] },
    { id: 'regional', cargo: 12600, mission: 'Региональная почта и запчасти', focus: 'Быстрый выпуск пакета и сверка заправочного чека.',
      legs: [calendarCorridor('baltic', 'volga', 'river', 100, [['Д-Р11', 'Ольха', 57.8, 35.6], ['Д-Р12', 'Волна', 55.7, 42.2], ['Д-Р13', 'Бор', 54.3, 47.3]])] },
  ],
  b747: [
    { id: '747-rehearsal', cargo: 22400, mission: 'Магистральный грузовой чартер', focus: 'Уточнение документа в архиве и снятие учебного ULD на втором плече.',
      legs: calendarRehearsalLegs },
    { id: 'pacific', positioning: true, cargo: 68200, mission: 'Магистральная перевозка контейнеров ULD', focus: 'Ночное плечо, прибытие по местному времени и передача борта на зарубежной станции.',
      legs: [calendarCorridor('pacific', 'gulf', 'delta', 238, [['Д-В11', 'Прибой', 37.7, 127.0], ['Д-В12', 'Пролив', 31.7, 121.8], ['Д-В13', 'Южная дуга', 24.9, 114.2]])] },
  ],
};

const calendarSeries = [
  { type: 'il76', featured: 711, history: [703, 705, 709], active: 713, future: [715, 717, 719] },
  { type: 'an124', featured: 125, history: [118, 120, 122], active: 127, future: [129, 131, 133] },
  { type: 'b737', featured: 739, history: [731, 733, 735], active: 741, future: [743, 745, 749] },
  { type: 'b747', featured: 747, history: [751, 753, 755], active: 757, future: [759, 761, 763] },
];

const calendarRelief = [
  ['Александр Руденко', 'Ольга Карелина'],
  ['Николай Савельев', 'Ксения Лаврова'],
  ['Игорь Белов', 'Софья Маркова'],
  ['Владимир Зайцев', 'Анна Новикова'],
];

const calendarOffset = (iso, minutes) => new Date(Date.parse(iso) + minutes * 60000).toISOString();
const calendarUtcTime = iso => iso.slice(11, 16);

function buildCalendarFlight(series, group, number, date, status, index, featured = false) {
  const { type } = series;
  const assignment = flightForType(type);
  const profiles = calendarProfiles[type];
  const profile = featured ? profiles[0] : type === 'b747' ? profiles[1] : profiles[(index + group) % 2];
  const rehearsal = number === 747;
  const start = rehearsal ? '08:40' : profile.id === 'pacific' ? '22:40' : ['08:10', '09:35', '11:20'][index % 3];
  const firstOffblock = date + 'T' + start + ':00.000Z';
  let offblock = firstOffblock;
  const cargo = rehearsal ? profile.cargo : profile.cargo + (index % 3 - 1) * 650;
  const legs = profile.legs.map((corridor, legIndex) => {
    if (rehearsal) offblock = date + 'T' + timePlus(routes[legIndex].takeoff, -4) + ':00.000Z';
    const takeoff = calendarOffset(offblock, rehearsal ? 4 : 12);
    const landing = calendarOffset(takeoff, corridor.minutes);
    const onblock = calendarOffset(landing, rehearsal ? 4 : 8);
    const modelFuel = fuelPlan(type, legIndex);
    const trip = rehearsal ? modelFuel.trip : Math.round(modelFuel.trip * corridor.minutes / routes[legIndex].minutes.at(-1) / 10) * 10;
    const block = rehearsal ? modelFuel.block : trip + Math.round(trip * .05) + modelFuel.taxi + modelFuel.alternate + modelFuel.reserve;
    const leg = { ...corridor, offblock, takeoff, landing, onblock, fuel: { block, trip }, cargo,
      level: rehearsal ? routes[legIndex].level : ['FL300', 'FL320', 'FL340', 'FL350'][group] };
    offblock = calendarOffset(onblock, type === 'an124' ? 100 : 75);
    return leg;
  });
  const countryCount = new Set(legs.flatMap(leg => [leg.origin.country, leg.destination.country])).size;
  const report = calendarOffset(firstOffblock, rehearsal ? -100 : type === 'an124' ? -120 : -85);
  const end = calendarOffset(legs.at(-1).onblock, rehearsal ? 65 : 45);
  const crew = { ...assignment.crew };
  if (!featured && index % 2 === 0) {
    const [captain, firstOfficer] = calendarRelief[group];
    Object.assign(crew, { captain, firstOfficer });
  }
  const actual = status === 'completed' ? {
    report: calendarOffset(report, index % 3 - 2),
    end: calendarOffset(end, 11 + index * 6),
    legs: legs.map((leg, legIndex) => {
      const delay = 8 + index * 5 + legIndex * 3;
      return { offblock: calendarOffset(leg.offblock, delay), onblock: calendarOffset(leg.onblock, delay + 4),
        fuel: leg.fuel.trip + 120 + index * 70 + legIndex * 40, cargo: leg.cargo };
    }),
    debrief: ['Ожидание выпуска со стоянки. Уточнить время готовности перрона.', 'Задержка при передаче груза. Проверить окно приёмки станции.', 'Уточнить плановое время наземного обслуживания.'][index % 3],
  } : null;
  return { id: 'DEMO' + number, date, type, status, featured, profile, legs, crew, report, end, actual,
    board: featured || index % 2 ? assignment.original : assignment.spare, international: countryCount > 1 };
}

const calendarFlights = calendarSeries.flatMap((series, group) => {
  const add = (number, day, status, index, featured) => buildCalendarFlight(series, group, number,
    '2027-01-' + String(day).padStart(2, '0'), status, index, featured);
  return [
    ...series.history.map((number, index) => add(number, 7 + group + index * 3, 'completed', index)),
    add(series.featured, 18, 'planned', 3, true),
    add(series.active, 18, 'active', 4),
    ...series.future.map((number, index) => add(number, 20 + group + index * 3, 'planned', index + 5)),
  ];
}).sort((first, second) => first.date.localeCompare(second.date) || first.legs[0].offblock.localeCompare(second.legs[0].offblock) || first.id.localeCompare(second.id));

function filterCalendar({ date, number, type, status, international, person } = {}, available = calendarFlights) {
  const query = (number ?? '').replace(/[^a-z0-9]/gi, '').toUpperCase();
  return available.filter(flight => (!date || flight.date === date) &&
    (!query || flight.id.includes(query)) && (!type || flight.type === type) &&
    (!status || flight.status === status) && (!international || flight.international) &&
    (!person || Object.values(flight.crew).includes(person)));
}

function canOpenCalendarFlight(flight, actor) {
  if (!actor) return true;
  if (actor.room) return actor.room === flight.id;
  if (isPlanningRole(actor.role)) return true;
  return Boolean(actor.role && actor.name && flight.crew[actor.role] === actor.name);
}

const calendarWeatherTemplates = {
  clear: [280, 8, '', '9999', 'SCT030', -4, -7, 1021, 'Хорошая видимость.'],
  cloud: [250, 11, '', '9999', 'BKN022', -3, -6, 1015, 'Облачность с нижней границей 2200 футов.'],
  snow: [310, 14, '', '4500 -SN', 'BKN015', -9, -12, 1017, 'Слабый снег. В сценарии обсудить противообледенительную обработку.'],
  rain: [90, 9, '', '6500 -RA', 'BKN018', 20, 18, 1009, 'Слабый дождь.'],
  wind: [50, 19, 'G29', '9999', 'SCT028', -1, -6, 1018, 'Порывы ветра в учебном прогнозе.'],
};

function calendarStationWeather(airport, reference) {
  const [direction, speed, gust, visibility, clouds, temp, dew, qnh, forecast] = calendarWeatherTemplates[airport.weather];
  const pad = (value, size) => String(value).padStart(size, '0');
  const wxTemperature = value => (value < 0 ? 'M' : '') + pad(Math.abs(value), 2);
  const observed = calendarOffset(reference, -40).slice(0, 13) + ':00:00.000Z';
  const until = calendarOffset(observed, 540);
  const validity = value => value.slice(8, 10) + value.slice(11, 13);
  const base = pad(direction, 3) + pad(speed, 2) + gust + 'KT ' + visibility + ' ' + clouds;
  return {
    obs: calendarUtcTime(observed), wind: direction + '° / ' + speed + ' уз' + (gust ? ' · порывы до ' + gust.slice(1) : ''),
    visibility: visibility.startsWith('9999') ? '10 км и более' : (Number(visibility.slice(0, 4)) / 1000).toLocaleString('ru-RU') + ' км',
    clouds, temp: temp + ' / ' + dew + ' °C', qnh, forecast,
    metar: validity(observed) + '00Z ' + base + ' ' + wxTemperature(temp) + '/' + wxTemperature(dew) + ' Q' + qnh,
    taf: validity(observed) + '00Z ' + validity(observed) + '/' + validity(until) + ' ' + base,
    validity: calendarUtcTime(observed) + '–' + calendarUtcTime(until) + ' UTC',
  };
}

function buildCalendarWorkspace(flight) {
  const template = flightForType(flight.type);
  const data = {
    assignment: {
      id: flight.id, type: flight.type, original: flight.board,
      spare: template.original === flight.board ? template.spare : template.original,
      crew: { ...template.crew, ...flight.crew }, mission: flight.profile.mission, exercise: flight.profile.focus,
      actual: flight.actual,
    },
    points: {}, routes: [], legs: [], meteo: {},
  };
  flight.legs.forEach((leg, index) => {
    const travelled = leg.points.map((point, position) => position ? distance(leg.points[position - 1], point) : 0);
    const total = travelled.reduce((sum, item) => sum + item, 0);
    let elapsed = 0;
    for (const point of [...leg.points, leg.alternate]) data.points[point.key] = point;
    data.routes.push({
      fixes: leg.points.map(point => point.key), alternate: leg.alternate.key,
      minutes: travelled.map(segment => { elapsed += segment; return Math.round(leg.minutes * elapsed / total); }),
      takeoff: calendarUtcTime(leg.takeoff), level: leg.level,
    });
    data.legs.push({
      ...leg, origin: leg.origin.name, destination: leg.destination.name,
      from: leg.origin.id, to: leg.destination.id,
      depart: calendarUtcTime(leg.offblock), arrive: calendarUtcTime(leg.onblock),
      release: calendarUtcTime(calendarOffset(flight.report, -30 + index * 4)),
      purpose: index < flight.legs.length - 1 ? 'Техническая посадка' : 'Передача груза принимающей станции',
    });
    data.meteo[index] = {
      [leg.origin.key]: calendarStationWeather(leg.origin, leg.takeoff),
      [leg.destination.key]: calendarStationWeather(leg.destination, leg.landing),
      [leg.alternate.key]: calendarStationWeather(leg.alternate, leg.landing),
    };
  });
  data.assignment.legs = data.legs;
  return data;
}
