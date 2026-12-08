const actualTimes = [
  ['offblock', 'От колодок'], ['takeoff', 'Взлёт'],
  ['landing', 'Посадка'], ['onblock', 'На колодках'],
];
const actualNumbers = [
  ['offblockFuel', 'Топливо от колодок, кг'], ['takeoffFuel', 'Топливо на взлёте, кг'],
  ['landingFuel', 'Топливо на посадке, кг'], ['onblockFuel', 'Топливо на стоянке, кг'], ['cargo', 'Фактический груз, кг'],
];
const journalKinds = {
  fuel: 'Контроль топлива', waypoint: 'Прохождение точки', route: 'Маршрут и ОВД',
  weather: 'Погода', radio: 'Сообщение по связи', tech: 'Техническая запись', delay: 'Задержка', note: 'Другая запись',
};
const technicalCategories = {
  'cargo-door': 'Грузолюк или грузовая дверь',
  'cargo-restraint': 'Крепление груза или грузовая система',
  'flight-deck': 'Приборы или индикация в кабине',
  'radio-navigation': 'Связь или навигация',
  'fluid-leak': 'Следы утечки жидкости',
  'exterior-damage': 'Повреждение или следы удара',
  'lighting': 'Наружное или кабинное освещение',
  'other': 'Другое техническое замечание',
};
const technicalPhotoLimit = 320 * 1024;
const archiveKinds = {
  fuel: 'Чек заправки', load: 'Загрузка и груз', flight: 'Полетный документ',
  handling: 'Наземное обслуживание', technical: 'Технический документ', other: 'Прочее',
};

function newJourney() {
  return { basis: null, request: {}, actual: {}, entries: [], attachments: [], debrief: '', updated: null };
}

function makeBasis(pack, index) {
  const planned = navLog(pack.type, index);
  const fuel = fuelPlan(pack.type, index);
  const movement = legs[index];
  return {
    type: pack.type, version: pack.number, aircraft: pack.aircraft, index, ofp: pack.docs?.find(doc => doc.id === 'ofp')?.version ?? 1,
    ...fuel, cargo: pack.cargoMass,
    offblock: movement.offblock?.slice(0, 16) ?? demoISO + 'T' + movement.depart,
    takeoffAt: movement.takeoff?.slice(0, 16) ?? demoISO + 'T' + routes[index].takeoff,
    landing: movement.landing?.slice(0, 16) ?? demoISO + 'T' + planned.at(-1).eta,
    onblock: movement.onblock?.slice(0, 16) ?? demoISO + 'T' + movement.arrive,
    atLanding: planned.at(-1).remaining,
  };
}

function actualAircraftFor(trip, briefing, leg) {
  if (trip.actualAircraft || trip.basis?.aircraft) return trip.actualAircraft ?? trip.basis.aircraft;
  // Earlier drafts lacked an aircraft field. Only infer it if every package names the same aircraft.
  const history = briefing.versions[leg];
  const aircraft = history[0].aircraft;
  return history.every(pack => pack.aircraft === aircraft) ? aircraft : null;
}

function journeyHandoverBlock(trip, briefing, leg, decisions) {
  const pack = current(briefing, leg);
  if (!currentOfpConfirmation(pack, leg, decisions)) {
    return 'КВС должен подтвердить актуальный OFP по борту ' + pack.aircraft + ', пакет v' + pack.number + '.';
  }
  if (actualTimes.some(([key]) => !trip.actual[key]) || trip.actual.takeoffFuel == null || trip.actual.landingFuel == null) {
    return 'Внесите четыре времени движения и топливо на взлёте и посадке.';
  }
  if (actualAircraftFor(trip, briefing, leg) !== pack.aircraft) {
    return 'Сверьте фактические данные по борту ' + pack.aircraft + ' и сохраните их в бортжурнале.';
  }
  return '';
}

function utcTime(value) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw new Error('Проверьте дату и время UTC.');
  const milliseconds = Date.parse(value + ':00Z');
  if (!Number.isFinite(milliseconds) || new Date(milliseconds).toISOString().slice(0, 16) !== value) {
    throw new Error('Проверьте дату и время UTC.');
  }
  return value;
}

function readKilograms(value) {
  if (value === '' || value === null || value === undefined) return null;
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < 0) throw new Error('Массу вводите целым неотрицательным числом в кг.');
  return number;
}

function minutesBetween(start, end) {
  return start && end ? (Date.parse(end + ':00Z') - Date.parse(start + ':00Z')) / 60000 : null;
}

function readActual(values) {
  const actual = Object.fromEntries([
    ...actualTimes.map(([key]) => [key, utcTime(values[key])]),
    ...actualNumbers.map(([key]) => [key, readKilograms(values[key])]),
  ]);
  const recordedTimes = actualTimes.map(([key]) => actual[key]).filter(Boolean);
  if (recordedTimes.some((value, index) => index > 0 && value < recordedTimes[index - 1])) {
    throw new Error('Проверьте последовательность времени UTC. После полуночи укажите следующую дату.');
  }
  const fuel = actualNumbers.slice(0, 4).map(([key]) => actual[key]).filter(value => value !== null);
  if (fuel.some((value, index) => index > 0 && value > fuel[index - 1])) {
    throw new Error('Проверьте топливо по фазам: в пределах плеча остаток не должен увеличиваться.');
  }
  return actual;
}

function fuelRequest(basis, request) {
  const extra = request.extra ?? 0;
  const target = basis.block + extra;
  return { target, extra, uplift: request.onBoard == null ? null : Math.max(0, target - request.onBoard) };
}

function readFuelOrderRequest(values) {
  const onBoard = readFuelOrderKg(values.onBoard);
  const extra = readFuelOrderKg(values.extra) ?? 0;
  const reason = typeof values.reason === 'string' ? cleanNote(values.reason, 500) : '';
  if (onBoard == null) throw new Error('Укажите остаток топлива на борту до заправки.');
  if (extra && !reason) throw new Error('Внесите обоснование дополнительного топлива.');
  return { onBoard, extra, reason };
}

function readFuelDelivery(values) {
  const amount = readFuelOrderKg(values?.amount);
  const receipt = typeof values?.receipt === 'string' ? cleanNote(values.receipt, 64) : '';
  if (amount == null || !receipt) throw new Error('Укажите фактически выданные килограммы и номер учебного чека.');
  return { amount, receipt };
}

function readFuelOrderKg(value) {
  if (value != null && typeof value !== 'number' && typeof value !== 'string') throw new Error('Укажите массу топлива в кг.');
  const amount = readKilograms(typeof value === 'string' ? value.trim() : value);
  if (amount > 1000000) throw new Error('Проверьте введённую массу топлива в кг.');
  return amount;
}

function metric(id, label, unit, planned, actual) {
  return { id, label, unit, planned: planned ?? null, actual, delta: planned == null || actual == null ? null :
    unit === 'utc' ? minutesBetween(planned, actual) : actual - planned };
}

function reviewMetrics(journey, basis = {}) {
  const actual = journey.actual;
  const timing = actualTimes.map(([id, label]) => metric(id, label, 'utc',
    id === 'takeoff' ? basis.takeoffAt : basis[id], actual[id] ?? null));
  return [
    ...timing,
    metric('blocktime', 'Время от колодок до колодок', 'мин', minutesBetween(basis.offblock,basis.onblock), minutesBetween(actual.offblock,actual.onblock)),
    metric('airtime', 'Время в воздухе', 'мин', minutesBetween(basis.takeoffAt,basis.landing), minutesBetween(actual.takeoff,actual.landing)),
    metric('trip', 'Расход от взлёта до посадки', 'кг', basis.trip,
      actual.takeoffFuel == null || actual.landingFuel == null ? null : actual.takeoffFuel - actual.landingFuel),
    metric('remaining', 'Остаток на посадке', 'кг', basis.atLanding, actual.landingFuel ?? null),
    metric('ramp', 'Топливо от колодок', 'кг', basis.block, actual.offblockFuel ?? null),
    metric('cargo', 'Груз', 'кг', basis.cargo, actual.cargo ?? null),
  ];
}

function reviewAttention(journey, basis, currentBasis) {
  const remarks = [];
  if (basis.aircraft !== currentBasis.aircraft || basis.version !== currentBasis.version) {
    remarks.push('Сравнение привязано к ' + basis.aircraft + ', пакету v' + basis.version +
      '. Сейчас выбран пакет v' + currentBasis.version + ' для борта ' + currentBasis.aircraft + '.');
  }
  const metrics = reviewMetrics(journey,basis);
  const trip = metrics.find(item => item.id === 'trip');
  const onblock = metrics.find(item => item.id === 'onblock');
  const remaining = metrics.find(item => item.id === 'remaining');
  if (trip.actual == null) remarks.push('Заполните фактическое топливо на взлёте и на посадке для сравнения расхода.');
  else if (trip.delta) remarks.push('Расход в воздухе ' + (trip.delta > 0 ? 'выше' : 'ниже') + ' плана на ' + Math.abs(trip.delta) + ' кг. Причину можно добавить в итоговый комментарий.');
  if (onblock.actual == null) remarks.push('Время постановки на колодки ещё не внесено.');
  else if (onblock.delta) remarks.push('Фактическая постановка на колодки ' + (onblock.delta > 0 ? 'позже' : 'раньше') + ' плана на ' + Math.abs(onblock.delta) + ' мин.');
  if (remaining.actual != null && remaining.delta) {
    remarks.push('Остаток на посадке ' + (remaining.delta < 0 ? 'ниже' : 'выше') + ' планового на ' + Math.abs(remaining.delta) + ' кг.');
  }
  const logged = journey.entries.filter(entry => ['delay','route','tech','weather'].includes(entry.kind)).length;
  if (logged) remarks.push('В журнале ' + logged + ' записей о маршруте, погоде, задержках или технических замечаниях.');
  return remarks;
}

function flightAggregate(legsData, bases) {
  const perLeg = legsData.map((leg, index) => reviewMetrics(leg,bases[index] ?? {}));
  return ['blocktime','airtime','trip'].map(id => {
    const figures = perLeg.map(items => items.find(item => item.id === id));
    return metric(id, figures[0].label, figures[0].unit,
      figures.every(row => row.planned != null) ? figures.reduce((total,row) => total + row.planned, 0) : null,
      figures.every(row => row.actual != null) ? figures.reduce((total,row) => total + row.actual, 0) : null);
  });
}

function sampleFlight(basis, leg) {
  const delay = leg ? 16 : 9;
  const time = (value, add) => new Date(Date.parse(value + ':00Z') + add * 60000).toISOString().slice(0,16);
  const actual = {
    offblock: time(basis.offblock, delay), takeoff: time(basis.takeoffAt, delay),
    landing: time(basis.landing, delay + 8), onblock: time(basis.onblock, delay + 11),
    offblockFuel: basis.block + 180, takeoffFuel: basis.takeoff + 120,
    landingFuel: basis.takeoff + 120 - basis.trip - 320,
    onblockFuel: basis.takeoff + 40 - basis.trip - 320,
    cargo: basis.cargo,
  };
  return {
    actual,
    request: { extra: 300, onBoard: 7200, upliftActual: basis.block + 180 - 7200, reason: 'Учебный пример дополнительного топлива' },
    entry: { kind: 'fuel', at: time(actual.takeoff, 44), point: '', fuel: basis.takeoff + 120 - Math.round(basis.trip / 4), note: 'Учебная промежуточная запись по топливу.' },
  };
}

function readJournal(values, leg) {
  if (!Object.hasOwn(journalKinds, values.kind)) throw new Error('Выберите категорию записи.');
  const at = utcTime(values.at);
  if (!at) throw new Error('Укажите время записи UTC.');
  const point = values.point || '';
  if (point && !routes[leg].fixes.includes(point)) throw new Error('Точка должна относиться к выбранному плечу.');
  const fuel = readKilograms(values.fuel);
  if (values.kind === 'fuel' && fuel === null) throw new Error('Для контроля топлива укажите фактический остаток.');
  const note = cleanNote(values.note, 1600);
  if (values.kind === 'tech' && !note) throw new Error('Опишите техническое замечание.');
  if (values.kind === 'radio' && !note) throw new Error('Внесите адресата или отправителя, канал и содержание сообщения.');
  if (!note && !point && fuel === null) throw new Error('Добавьте точку, остаток топлива или запись экипажа.');
  const category = values.kind === 'tech' ? values.category : '';
  if (category && (typeof category !== 'string' || !Object.hasOwn(technicalCategories, category))) {
    throw new Error('Выберите типовое замечание из списка.');
  }
  return { kind: values.kind, at, point, fuel, note, ...(category ? { category } : {}) };
}

function cleanNote(value, limit) { return String(value ?? '').trim().slice(0,limit); }
