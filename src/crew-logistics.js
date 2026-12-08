const crewBaseAirport = { id: 'Д-БЗ', name: 'База экипажа', zone: 'Europe/Moscow' };
const crewHotelName = station => 'Гостиница «Экипаж · ' + station.name + '»';
const crewContactServices = {
  handling: ['Хендлинг', 'Руководитель смены · встреча борта, перрон и наземное обслуживание', 'Диспетчер перрона хендлинга'],
  airport: ['Аэропортовая служба', 'Дежурный аэропорта · терминал, стоянка и служебные входы', 'Диспетчер терминала'],
  security: ['Служба авиационной безопасности', 'Пропуска экипажа и проход в контролируемую зону', 'Начальник смены авиационной безопасности'],
  medical: ['Медпункт аэропорта', 'Дежурная медицинская служба терминала', 'Старший медработник смены'],
  cargo: ['Карго-терминал', 'Грузовая смена · приём, выдача, склад и документы', 'Диспетчер грузового склада'],
  agent: ['Представитель авиакомпании / агент', 'Координация рейса на станции и связь с местными службами', 'Резервный представитель на станции'],
  fuel: ['Топливозаправочная служба', 'Дежурный координатор заправки', 'Начальник смены заправки'],
  catering: ['Служба питания', 'Заказ ланч-боксов, питьевой воды и доставка на борт', 'Старший смены кухни'],
  hotel: ['Гостиница', 'Стойка регистрации · размещение, питание и ранний выезд', 'Дежурный администратор гостиницы'],
  transfer: ['Трансфер', 'Диспетчер транспорта · машина, водитель и точка встречи', 'Дежурный координатор перевозчика'],
  border: ['Пограничная служба', 'Порядок прохождения контроля экипажем', 'Начальник пограничной смены'],
  customs: ['Таможенная служба', 'Документы экипажа и координация оформления груза', 'Старший таможенной смены'],
};

function demoContactPair(name, backupName, mailbox, index) {
  // NANPA reserves 555-0100 through 555-0199 for fictional, non-working numbers.
  const phone = number => '+1' + [202, 212, 312, 415, 617, 646, 650][Math.floor(number / 100)] +
    '5550' + (100 + number % 100);
  return {
    name, phone: phone(index), email: mailbox + '@crew-demo.invalid',
    backup: { name: backupName, phone: phone(index + 1), email: mailbox + '.backup@crew-demo.invalid' },
  };
}

function crewContactLinks(contact, branch) {
  const number = contact.phone.replace(/^(\+1)(\d{3})(\d{3})(\d{4})$/, '$1 $2 $3 $4');
  return '<span class="crew-contact-methods"><a class="crew-contact-call numeric" href="tel:' + contact.phone +
    '" aria-label="' + branch + ' · позвонить ' + number + '">' + number + '</a>' +
    '<a href="mailto:' + contact.email + '">' + contact.email + '</a></span>';
}

function crewContactStations(flight) {
  const stations = new Map();
  const first = flight.legs[0].origin;
  const last = flight.legs.at(-1).destination;
  const addStation = (airport, role) => {
    if (!stations.has(airport.id)) stations.set(airport.id, { ...airport, roles: [] });
    const { roles } = stations.get(airport.id);
    if (!roles.includes(role)) roles.push(role);
  };
  addStation(first, 'Вылет');
  flight.legs.slice(0, -1).forEach(leg => addStation(leg.destination, 'Техпосадка'));
  addStation(last, 'Назначение');
  flight.legs.forEach(leg => addStation(leg.alternate, 'Запасной'));
  addStation(crewBaseAirport, 'Служебные перелёты');

  const knownStations = [...Object.values(calendarAirports), ...Object.values(calendarLegacyStations), crewBaseAirport];
  return Array.from(stations.values(), station => {
    const stationIndex = knownStations.findIndex(airport => airport.id === station.id);
    const code = String(stationIndex + 1).padStart(2, '0');
    const hotelPlanned = station.id === last.id || (flight.profile?.positioning && station.id === first.id);
    const contacts = Object.entries(crewContactServices).flatMap(([id, [label, purpose, backup]], index, services) => {
      if (!flight.international && (id === 'border' || id === 'customs')) return [];
      return [{
        id, label, ...demoContactPair(id === 'hotel' ? crewHotelName(station) : label, backup, id + '.' + code,
          (stationIndex * services.length + index) * 2),
        purpose: purpose + (id === 'hotel' && !hotelPlanned ? '. При необходимости размещение подтверждает агент.' : ''),
      }];
    });
    return { ...station, contacts };
  });
}

function crewContactDirectory(flight, { station: selected, expanded = false } = {}) {
  const sections = crewContactStations(flight);
  const contacts = sections.map(station => {
    const heading = station.name + ' (' + station.id + ') · ' + station.roles.join(' / ');
    const rows = station.contacts.map(contact => '<div class="crew-contact-entry" data-contact-service="' + contact.id +
      '" tabindex="-1"><dt>' + contact.label + '</dt><dd>' +
      (contact.id === 'hotel' ? '<span>' + contact.name + '</span>' : '') + '<span>' + contact.purpose + '</span>' +
      '<span class="crew-contact-branch"><strong>Основной</strong>' + crewContactLinks(contact, 'Основной номер') + '</span>' +
      '<span class="crew-contact-branch"><strong>Резервный</strong> · ' + contact.backup.name +
      crewContactLinks(contact.backup, 'Резервный номер') + '</span></dd></div>').join('');
    return expanded ? '<section><h4>' + heading + '</h4><dl class="crew-contact-list">' + rows + '</dl></section>' :
      '<details class="crew-contact-station" data-contact-station="' + station.id + '"' +
      (station.id === (selected ?? sections[0].id) ? ' open' : '') + '><summary>' + heading +
      '</summary><dl class="crew-contact-list">' + rows + '</dl></details>';
  }).join('');
  return '<section aria-label="Контакты по станциям"><h3>Контакты по станциям</h3>' +
    '<p class="hint">Учебные номера демонстрируют запуск звонка. Если основной контакт не отвечает, выберите резервный. Затем обращайтесь к агенту станции или ЦУП.</p>' +
    contacts + '</section>';
}

function crewLogisticsPlan(flight) {
  const first = flight.legs[0];
  const last = flight.legs.at(-1);
  const origin = first.origin;
  const destination = last.destination;
  const routeNumber = flight.id.replace('DEMO', '');
  const reposition = flight.profile?.positioning;
  const outHotel = crewHotelName(origin);
  const inHotel = crewHotelName(destination);
  const outHotelAddress = 'Учебный адрес: Терминальная ул., 1';
  const inHotelAddress = 'Учебный адрес: Перронная ул., 7';
  const vehicle = suffix => 'Микроавтобус экипажа DEMO VAN-' + routeNumber + '-' + suffix;
  const event = (id, label, at, station, location, detail, service = 'airport') => ({ id, label, at, station, location, detail, service });
  const shifted = (reference, minutes) => calendarOffset(reference, minutes);
  const atReport = (id, label, minutes, location, detail, service) =>
    event(id, label, shifted(flight.report, minutes), origin, location, detail, service);
  const atEnd = (id, label, minutes, location, detail, service) =>
    event(id, label, shifted(flight.end, minutes), destination, location, detail, service);
  const outTicket = 'DEMO-P' + routeNumber + '-OUT';
  const returnTicket = 'DEMO-P' + routeNumber + '-BACK';
  const priorDate = shifted(flight.report, -24 * 60).slice(0, 10);
  const priorLanding = priorDate + 'T13:40:00.000Z';
  const home = crewBaseAirport;
  const boarding = reposition ? [
    event('positioning-out', 'Сбор на служебный перелёт', shifted(priorLanding, -220), home, 'Базовый аэропорт · зал вылета экипажей',
      'Место регистрации — стойка Crew. Учебный билет ' + outTicket + ' до станции «' + origin.name + '».'),
    event('positioning-departure', 'Вылет пассажирским рейсом', shifted(priorLanding, -160), home, 'Базовый аэропорт · учебный выход B4',
      'Перелёт до места начала задания. Прибытие и встреча указаны по местному времени станции.'),
    event('positioning-arrival', 'Встреча в аэропорту вылета', shifted(priorLanding, 25), origin, 'Зал прилёта · стойка Crew',
      'Встречает координатор транспорта. ' + vehicle('A') + ' до гостиницы.', 'transfer'),
    event('origin-hotel', 'Размещение перед рейсом', shifted(priorLanding, 60), origin, outHotel + ' · ' + outHotelAddress,
      'На стойке регистрации — список экипажа по номеру рейса. Размещение и завтрак по заявке компании.', 'hotel'),
    atReport('origin-meal', 'Завтрак или питание с собой', -95, outHotel + ' · ресторан у стойки регистрации',
      'Завтрак включён в учебную заявку. При раннем выезде заберите ланч-бокс на стойке.', 'hotel'),
    atReport('origin-checkout', 'Выезд из гостиницы', -55, outHotel + ' · стойка регистрации',
      'Сдайте ключ и проверьте багаж. Сбор в лобби за 10 минут до выезда.', 'hotel'),
  ] : [
    atReport('origin-meal', 'Питание перед явкой', -75, 'Экипажный центр · стойка питания',
      'Доступен учебный завтрак или ланч-бокс по заявке компании.', 'catering'),
  ];
  boarding.push(
    atReport('origin-transfer', 'Трансфер в аэропорт вылета', -45, reposition ? outHotel + ' · лобби' : 'Экипажный центр · вход Б',
      vehicle('B') + '. Пункт высадки — служебный вход терминала «' + origin.name + '».', 'transfer'),
    atReport('origin-terminal', 'Прибытие в терминал', -15, origin.name + ' · служебный вход терминала',
      'Пройдите к стойке экипажей. Координатор сообщит выход и точку встречи после контроля.'),
    atReport('origin-report', 'Явка экипажа', 0, origin.name + ' · стойка регистрации экипажей',
      'С этого места начинается график подготовки к рейсу.'),
  );
  if (flight.aircraftTransfer) boarding.push(event('origin-aircraft', 'Выезд от терминала к самолёту', flight.aircraftTransfer.at,
    origin, 'Терминал · служебный выход экипажей', flight.aircraftTransfer.vehicle + ' до стоянки ВС.', 'handling'));
  const transit = flight.legs.slice(0, -1).map((leg, index) => ({
    title: 'На техпосадке · ' + leg.destination.name,
    events: [event('transit-meal-' + (index + 1), 'Питание на техпосадке', shifted(leg.onblock, 20), leg.destination,
      'Стоянка ВС · передача экипажу через агента станции',
      'Ланч-боксы и питьевая вода доставляются к самолёту. Трансфер с перрона согласовывает координатор станции.', 'catering')],
  }));
  const after = [
    event('station-meet', 'Встреча после посадки', shifted(last.onblock, 8), destination, destination.name + ' · стоянка ВС',
      'Встречает агент принимающей станции. Выезд экипажа запланирован после послеполётных работ.', 'agent'),
    atEnd('destination-transfer', 'Трансфер из аэропорта в гостиницу', 10, destination.name + ' · выход экипажей № 2',
      vehicle('C') + '. Агент сопровождает экипаж от стойки встречи к транспорту.', 'transfer'),
    atEnd('destination-hotel', 'Заселение после рейса', 45, inHotel + ' · ' + inHotelAddress,
      'На стойке регистрации — список экипажа. Размещение и питание по учебной заявке компании.', 'hotel'),
    atEnd('destination-meal', 'Питание после заселения', 65, inHotel + ' · ресторан, первый этаж',
      'Горячее питание по заявке. Если сменился график прибытия, время и способ выдачи уточняет принимающая станция.', 'hotel'),
  ];
  const pickup = shifted(after[2].at, 18 * 60 + 10);
  const returning = [
    event('hotel-checkout', 'Выезд из гостиницы', shifted(pickup, -10), destination, inHotel + ' · стойка регистрации',
      'Сдайте ключ и получите питание с собой по заявке. Багаж заберите до сбора.', 'hotel'),
    event('return-transfer', 'Обратный трансфер в аэропорт', pickup, destination, inHotel + ' · лобби',
      vehicle('D') + '. Пункт высадки — зал вылета «' + destination.name + '».', 'transfer'),
    event('return-positioning', 'Сбор на обратный перелёт', shifted(pickup, 55), destination, destination.name + ' · зал вылета, стойка Crew',
      'Регистрация на служебный перелёт. Учебный билет ' + returnTicket + '.'),
    event('return-departure', 'Вылет на базу', shifted(pickup, 125), destination, destination.name + ' · учебный выход A2',
      'Пассажирский перелёт по заявке компании.'),
  ];
  return {
    groups: [{ title: 'До вылета · ' + origin.name, events: boarding }, ...transit,
      { title: 'После рейса · ' + destination.name, events: after }, { title: 'Возвращение на базу', events: returning }],
    coordination: 'Дежурный ЦУП и координатор транспорта в служебном канале ' + flightLabel(flight.id) +
      '. На принимающей станции — представитель авиакомпании или агент.',
  };
}

function crewLogisticsFlight(type) {
  const assignment = flightForType(type);
  const schedule = dutySchedule(type);
  const stamp = time => demoISO + 'T' + time + ':00.000Z';
  const aircraftTransfer = { at: stamp(schedule.transferStart), vehicle: schedule.vehicle };
  if (workspaceFlight?.id === assignment.id) return { ...workspaceFlight, aircraftTransfer };
  return {
    id: assignment.id, report: stamp(schedule.report), end: stamp(schedule.finish), aircraftTransfer,
    legs: legs.map((leg, index) => ({
      origin: calendarLegacyStations[routes[index].fixes[0]],
      destination: calendarLegacyStations[routes[index].fixes.at(-1)],
      alternate: calendarLegacyStations[routes[index].alternate],
      onblock: stamp(leg.arrive),
    })),
  };
}

function crewLogisticsTimes(value, station) {
  const local = new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    timeZoneName: 'shortOffset', timeZone: station.zone,
  }).format(new Date(value));
  return '<time datetime="' + value + '">' + local + '</time><small>' + shortUTC(value) + ' UTC</small>';
}

function crewLogisticsPreview(type) {
  const flight = crewLogisticsFlight(type);
  const plan = crewLogisticsPlan(flight);
  const first = plan.groups[0].events.find(event => event.id === (flight.profile?.positioning ? 'positioning-out' : 'origin-transfer'));
  return '<div class="duty-preview"><span><strong>' + first.label + '</strong> · ' + shortUTC(first.at) +
    ' UTC</span><button type="button" class="action" data-phase="logistics">Трансфер и размещение</button></div>';
}

function crewLogisticsPane(model) {
  const flight = crewLogisticsFlight(model.pack.type);
  const plan = crewLogisticsPlan(flight);
  return '<p class="hint">Учебный план поездки для всех участников этого рейса. Основное время указано по месту события, ниже показано UTC.</p>' +
    '<p class="crew-logistics-contact"><strong>Координатор.</strong> ' + plan.coordination +
    ' При переносе рейса, отсутствии машины или изменении размещения свяжитесь с координатором через ЦУП. ' +
    '<button type="button" class="action" data-doc="contacts">Все контакты рейса</button></p>' +
    plan.groups.map(group => '<section class="duty-group"><h3>' + group.title + '</h3><ol class="duty-timeline crew-logistics-timeline">' +
      group.events.map(item => '<li><div class="duty-time numeric crew-logistics-time">' + crewLogisticsTimes(item.at, item.station) +
        '</div><div><strong>' + item.label + '</strong><p>' + item.location + '</p><p class="hint">' + item.detail +
        '</p><button type="button" class="action crew-contact-link" data-doc="contacts" data-contact-station="' +
        item.station.id + '" data-contact-service="' + item.service + '">' + crewContactServices[item.service][0] + ' · контакт</button></div></li>').join('') +
      '</ol></section>').join('');
}

function crewLogisticsSidebar() {
  return '<section class="side-panel flight-summary"><h2>' + memberLabel(view.type, view.role) +
    '</h2><p class="hint">' + flightLabel(view.flightId) + ' · ' + fleet[view.type].type + '</p></section>';
}
