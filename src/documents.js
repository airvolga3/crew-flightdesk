const flightCrewAuthority = 'Штаб лётной службы';
const crewRosterTitle = 'Состав экипажа и технической команды';

// Keep the labels current when opening a previously saved demo package.
function presentedDocument(doc) {
  return doc.id === 'crew' ? { ...doc, title: crewRosterTitle, owner: flightCrewAuthority } : doc;
}

const docCatalog = [
  ['dispatch','Задание на рейс','Рейс','Полёт','ЦУП'],
  ['ofp','Эксплуатационный план полёта','OFP','Полёт','Планирование полётов',true],
  ['fpl','План для органов ОВД','ATS FPL','Полёт','Полётный диспетчер',true],
  ['route','Карта маршрута и перечень точек','Маршрут','Полёт','Планирование полётов'],
  ['weather','Погода по аэродромам и маршруту','METAR / TAF','Полёт','Метеообеспечение'],
  ['notam','Аэронавигационные извещения','NOTAM','Полёт','Аэронавигационное обеспечение'],
  ['airports','Справки по аэродромам и комплект карт','Аэродромы','Полёт','Аэронавигационное обеспечение'],
  ['fuel','Расчёт и заявка на заправку','Fuel order','Полёт','Планирование полётов',true],
  ['performance','Данные для расчёта взлёта и посадки','Performance','Полёт','Лётная служба',true,true],
  ['crew',crewRosterTitle,'Экипаж','Борт и экипаж',flightCrewAuthority],
  ['aircraft','Технический статус и журнал ВС','Tech Log','Борт и экипаж','Техническая служба',true],
  ['mel','Сводка ограничений и отложенных дефектов','MEL / CDL','Борт и экипаж','Техническая служба',true],
  ['onboard','Реестр бортовых документов и руководств','Документы ВС','Борт и экипаж','Лётная служба',true],
  ['manifest','Грузовой манифест','Manifest','Груз и загрузка','Грузовая служба'],
  ['awb','Данные по авианакладным','AWB','Груз и загрузка','Грузовая служба'],
  ['lir','Инструкция и схема загрузки','LIR','Груз и загрузка','Служба загрузки',true],
  ['loadsheet','Загрузочная и центровочная ведомость','Loadsheet','Груз и загрузка','Служба загрузки',true],
  ['loadcheck','Подтверждение фактической загрузки','Факт загрузки','Груз и загрузка','Служба загрузки',true],
  ['notoc','Уведомление командиру об опасном грузе','NOTOC','Груз и загрузка','Служба опасных грузов',true],
  ['handling','Задание по наземному обслуживанию','Handling','Обслуживание','Координатор рейса'],
  ['permits','Разрешения и слоты','Permits / Slots','Обслуживание','Служба разрешений'],
  ['contacts','Служебные контакты и план связи','Связь','Обслуживание','ЦУП'],
  ['journey','Запись по итогам плеча','Journey Log','Обслуживание','Лётная служба',false,true],
];

function documents(index, time) {
  return docCatalog.map(([id, title, short, group, owner, bound, pending]) => ({
    id, title, short, group, owner, bound: Boolean(bound), version: 1,
    at: ({ weather: '06:15', notam: '06:16', aircraft: '06:17', loadsheet: index === 0 ? '06:18' : '06:22' })[id] ?? time,
    status: pending || (id === 'loadcheck' && index !== 0) ? 'pending' : 'issued',
  }));
}

const formatNumber = new Intl.NumberFormat('ru-RU');
const kg = value => formatNumber.format(value) + ' кг';
const textBlock = value => '<p>' + value + '</p>';
function table(headers, rows, caption) {
  return '<div class="table-wrap" tabindex="0" role="region" aria-label="' + (caption || 'Таблица учебного документа') +
    '"><table class="data-table">' + (caption ? '<caption>' + caption + '</caption>' : '') + '<thead><tr>' +
    headers.map(col => '<th scope="col">' + col + '</th>').join('') + '</tr></thead><tbody>' +
    rows.map(row => '<tr>' + row.map(value => '<td>' + value + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
}
const fields = (rows, caption) => table(['Поле', 'Учебные данные'], rows, caption);
const stationKeys = leg => [routes[leg].fixes[0], routes[leg].fixes.at(-1), routes[leg].alternate];

function weatherReport(leg) {
  const keys = stationKeys(leg);
  return textBlock('Для планового времени вылета и прилёта смотрите интервалы TAF. Все сводки созданы для учебного маршрута.') +
    '<div class="weather-list">' + keys.map((key, index) => {
      const station = points[key];
      const data = (meteo[leg] ?? meteo)[key];
      return '<section class="weather-station"><h3>' + station.name + ' <span>· ' +
        ['Вылет','Назначение','Запасной'][index] + '</span></h3><p class="hint">Наблюдение ' + data.obs + ' UTC</p><dl class="wx-values">' +
        [['Ветер',data.wind],['Видимость',data.visibility],['Облачность',data.clouds],['Темп. / точка росы',data.temp],['QNH',data.qnh + ' гПа']]
          .map(([label, value]) => '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>').join('') +
        '</dl><div class="wx-code"><strong>METAR · ' + station.id + '</strong><code>' + data.metar +
        '</code></div><div class="wx-code"><strong>TAF · ' + station.id + ' · ' + (data.validity ?? '06:00–18:00 UTC') + '</strong><code>' +
        data.taf + '</code></div><p>' + data.forecast + '</p></section>';
    }).join('') + '</div>' + fields([
      ['По маршруту', workspaceAssignment ? 'Сверка прогноза по учебному маршруту ' + legs[leg].origin + ' → ' + legs[leg].destination + '.' :
        leg === 0 ? 'Учебная зона облачности возле точки Д-Т03.' : 'Учебная зона турбулентности возле точки Д-Т05.'],
      ['Материалы SIGMET', 'Для примера действующие сообщения не загружены.'],
      ...(legs.length > 1 ? [['На техпосадке', 'Учебная сверка погоды и готовности станции.']] : []),
    ], 'Погодные условия по маршруту');
}

function ofpContents(pack, legIndex) {
  const leg = legs[legIndex];
  const route = routes[legIndex];
  const fuel = fuelPlan(pack.type, legIndex);
  const log = navLog(pack.type, legIndex);
  const alternate = points[route.alternate];
  const arrive = log.at(-1);
  return fields([
    ['Рейс', flightLabel(flightForType(pack.type).id) + ' · ' + demoDay + ' · плечо ' + (legIndex + 1) + ' из ' + legs.length],
    ['ВС', fleet[pack.type].type + ' · ' + pack.aircraft],
    ['Плановая масса груза', kg(pack.cargoMass)],
    ['Плановые времена UTC', 'От колодок ' + leg.depart + ' / взлёт ' + route.takeoff +
      ' / посадка ' + arrive.eta + ' / на колодках ' + leg.arrive],
    ['Расчётное время в воздухе', arrive.elapsed + ' мин'],
    ['Крейсерский эшелон', route.level + ' (условный)'],
    ['Длина маршрута', formatNumber.format(log.reduce((sum, row) => sum + row.distance, 0)) + ' NM'],
    ['Запасной аэродром', alternate.name + ' (' + alternate.id + ') · ' + distance(arrive.point, alternate) + ' NM от назначения'],
    ['Лётный экипаж', fleet[pack.type].flight.map(member => assignedMemberLabel(pack.type, member) + ' · ' + member.code).join('<br>')],
    ['Контрольные поля', 'Минимальные безопасные высоты, эксплуатационные минимумы и разрешение ОВД в учебном пакете не определяются.'],
  ], 'Параметры плеча') +
  table(['Точка', 'Участок, NM', 'ИПУ', 'С начала, мин', 'ETA UTC', 'Остаток, кг', 'Факт'],
    log.map(row => [row.point.id + ' ' + row.point.name, row.distance || '—', row.track, row.elapsed, row.eta,
      formatNumber.format(row.remaining), '—']), 'Навигационный журнал · план') +
  fields([
    ['Руление', kg(fuel.taxi)], ['Маршрутное', kg(fuel.trip)], ['Контингентное', kg(fuel.contingency)],
    ['На запасной', kg(fuel.alternate)], ['Финальный резерв', kg(fuel.reserve)],
    ['Плановая заправка на стоянке', kg(fuel.block)], ['На взлёте', kg(fuel.takeoff)],
    ['Плановый остаток на посадке', kg(arrive.remaining)], ['Подтверждение КВС', 'Учебное подтверждение этой редакции оформляется отдельным действием в карточке OFP.'],
  ], 'Баланс топлива · пример');
}

function cargoRows(load) {
  if (!load) return [];
  return [
    ['ДЕМО-A', workspaceAssignment?.mission ?? 'Упакованное промышленное оборудование', load.mass - 4800, 'П-01'],
    ['ДЕМО-B', 'Комплектующие и тара', 4400, 'П-02'],
    ['ДЕМО-C', 'Измерительный модуль с установленной батареей', 400, 'П-03'],
  ];
}

function communicationPlan(pack, legIndex) {
  const { origin, destination } = legs[legIndex];
  const alternate = points[routes[legIndex].alternate];
  const suffix = String(legIndex + 1);
  return textBlock('Позывной в учебном FPL · ' + flightForType(pack.type).id) +
    table(['Участок', 'Учебная станция', 'Основной канал', 'Резерв'], [
      ['Вылет', origin, 'DEP-' + suffix, 'DEP-R' + suffix],
      ['По маршруту', 'Учебный район ОВД', 'ENR-' + suffix, 'ENR-R' + suffix],
      ['Прибытие', destination, 'ARR-' + suffix, 'ARR-R' + suffix],
      ['Запасной', alternate.name, 'ALT-' + suffix, 'ALT-R' + suffix],
    ], 'План связи · условные идентификаторы') +
    textBlock('Рабочие частоты и применимость HF, SELCAL и CPDLC должны поступать из пакета навигационных данных и назначения борта. В демо доступны условные каналы.');
}

function documentBody(doc, pack, legIndex, options) {
  if (pack.stationChange && doc.status === 'review-needed' && stationReviewDocs.includes(doc.id)) {
    return textBlock('Ожидается обновление документа после снятия ' + stationUld.id + '.');
  }
  if (doc.status === 'withdrawn') return textBlock('Редакция ' + doc.version + ' отозвана. Ожидается выпущенный документ для борта ' + pack.aircraft + '.');
  const leg = legs[legIndex];
  const route = routes[legIndex];
  const spec = fleet[pack.type];
  const flight = flightForType(pack.type);
  const hasStationUld = pack.type === 'b747' && legIndex === 1 && pack.cargoMass === 22400 && !pack.stationChange;
  const cargo = cargoRows({ mass: pack.cargoMass - (hasStationUld ? stationUld.mass : 0) });
  if (hasStationUld) cargo.push([stationUld.id, 'Учебный контейнер с комплектующими', stationUld.mass, 'П-04']);
  const numCargo = cargo.map(([id, desc, value, position]) => [id, desc, kg(value), position]);
  const codes = route.fixes.map(key => points[key].id).join(' → ');
  const endpoints = leg.origin + ' → ' + leg.destination;
  const alt = points[route.alternate];
  const fuel = fuelPlan(pack.type, legIndex);
  const pendingCargo = textBlock('Данные ожидают выпуска после смены борта.');
  switch (doc.id) {
    case 'dispatch': {
      const duty = dutySchedule(pack.type);
      return fields([['Рейс', flightLabel(flight.id)], ['Задача', flight.mission], ['Учебная отработка', flight.exercise],
        ['Данное плечо', endpoints], ['Явка и окончание работы UTC', dutyWindow(duty.report, duty.finish) + ' · ' + dutyDuration(duty.duration)],
        ['Начало брифинга плеча UTC', legIndex ? duty.turnaroundBriefing + ' · на борту' : duty.briefingStart + ' · в комнате брифинга ЦУП'],
        ...(legIndex ? [] : [['Начало медосмотра UTC', duty.medicalStart + ' · медпункт экипажей'],
          ['Выезд к ВС UTC', duty.transferStart + ' · ' + duty.vehicle]]),
        ['Наземная задача', leg.purpose], ['Ответственный за публикацию', 'Дежурный ЦУП · DEMO OCC'],
        ['Адресаты', members(pack.type).length + ' назначенных получателей']]);
    }
    case 'ofp': return ofpContents(pack, legIndex);
    case 'fpl': return fields([['7 · идентификатор', flightForType(pack.type).id],['8 · условия','IFR / учебный чартер'],['9 · тип ВС',spec.type],['13 · вылет',leg.origin + ' / ' + leg.depart + ' UTC'],['15 · маршрут',codes],['16 · пункт назначения',leg.destination + ' / запасной ' + alt.name],['19 · дополнительные сведения','Состав на борту — по демонстрационному назначению экипажа.'],['Статус передачи','Учебная раскладка полей. План в систему ОВД не подан.']]);
    case 'route': return textBlock('Карта использует эти же точки и запасной аэродром. Координаты условных точек заданы для демонстрации интерфейса.') +
      table(['Идентификатор','Точка','Роль','Широта / долгота'], [...route.fixes, route.alternate].map((key,index) => [
        points[key].id,points[key].name,
        key === route.alternate ? 'Запасной аэродром' : index === 0 ? 'Вылет' : index === route.fixes.length - 1 ? 'Назначение' : 'Точка маршрута',
        coords(points[key]),
      ]), 'Точки плеча · географические координаты');
    case 'weather': return weatherReport(legIndex);
    case 'notam': return table(['Учебный номер','Где','Окно UTC','Содержание'], legIndex === 0 ? [
      ['DEMO/N01',leg.origin,'07:00–12:00','Условно ограничен проезд по участку рулёжной дорожки Т1.'],
      ['DEMO/N02',leg.destination,'10:00–14:00','Условно занят участок грузового перрона, координация через службу станции.'],
      ['DEMO/N03',alt.name,'06:00–18:00','Условно изменена точка встречи наземного обслуживания.'],
    ] : [
      ['DEMO/N02',leg.origin,'10:00–14:00','Условно занят участок грузового перрона.'],
      ['DEMO/N04',leg.destination,'14:00–18:00','Условно ограничено использование части грузовых стоянок.'],
      ['DEMO/N05',alt.name,'06:00–18:00','Учебное уведомление о работах за пределами рабочей зоны.'],
    ], 'Демонстрационные извещения · вне сети AIS');
    case 'airports': return table(['Роль','Аэродром','Что приложено в демонстрации'], stationKeys(legIndex).map((key,i) => [
      ['Вылет','Назначение','Запасной'][i], points[key].name + ' (' + points[key].id + ')',
      'Карточка станции, координаты и позиция на карте маршрута. Сертифицированные схемы SID, STAR, захода и руления в учебном наборе отсутствуют.',
    ]), 'Реестр аэронавигационных материалов');
    case 'fuel': return fields([['Заправщик','DEMO FUEL'],['Тип ВС',spec.type],['Плановый объём топлива на стоянке',kg(fuel.block)],['Топливо на взлёте',kg(fuel.takeoff)],['Источник','Учебный OFP этого плеча'],['Заявка','Демонстрационный расчёт. Подтверждение поставщика отсутствует.']]);
    case 'performance': return fields([['Входные данные','Учебный борт ' + pack.aircraft + ', ветер и QNH из учебной сводки'],
      ...(pack.stationChange ? [['Масса груза для сверки', kg(pack.cargoMass) + ' · ведомость v' + pack.load.revision]] : []),['ВПП / состояние / препятствия','Нет эксплуатационных входных данных'],['Взлётные скорости, дистанции, допустимые массы','Ожидаются от авторизованного расчётного приложения в рабочей версии'],['Статус','Форма входных данных для показа. Расчёт не выполнен.']]);
    case 'crew': return table(['Группа','Должность в демо','Имя и фамилия','Код получателя'], [
      ...spec.flight.map(m => ['Лётный экипаж',m.label,memberName(pack.type, m.id),m.code]),
      ...spec.technical.map(m => ['Техническая команда',m.label,memberName(pack.type, m.id),m.code]),
    ], 'Состав на плечо ' + (legIndex + 1)) +
      textBlock(flightCrewAuthority + ' назначает лётный экипаж. В этом сценарии показан готовый учебный состав с вымышленными именами.');
    case 'aircraft': return fields([['Борт',pack.aircraft],['Модификация',spec.type],['Запись о передаче смены','DEMO-TECH-' + (legIndex + 1)],['Пример записи','На техпосадке запланировано наземное сопровождение.'],['Подтверждение выпуска ВС','Демонстрационный журнал без записи о допуске к эксплуатации.']]);
    case 'mel': return fields([['Борт',pack.aircraft],['Сводка','Демонстрационная ведомость не содержит действующих отклонений.'],['Материалы','MEL, CDL и записи технического журнала в рабочем процессе проверяются на применимость к борту.'],['Решение','Эксплуатационное решение в этом документе отсутствует.']]);
    case 'onboard': return table(['Материал','Что показано'],[['Документы ВС','Учебный реестр: свидетельство о регистрации, лётная годность, радиостанция, страхование.'],['Лётная библиотека','Указатели на РЛЭ/AFM, QRH и РПП.'],['Редакции','Номера действующих редакций предоставляет оператор. Здесь показана структура реестра.']], 'Реестр материалов борта');
    case 'manifest': return table(['Место','Описание','Масса брутто'],numCargo.map(row => row.slice(0, 3)),'Грузовых мест: ' + numCargo.length + ' · ' + kg(pack.cargoMass));
    case 'awb': return fields([['Ссылка','DEMO-AWB-' + (legIndex + 1)],['Отправитель / получатель','Учебный отправитель / Учебный получатель'],['Аэропорты',endpoints],['Груз','Промышленное оборудование и комплектующие'],['Число мест',numCargo.length],['Масса брутто',kg(pack.cargoMass)],['Статус','Учебная выписка с условным номером авианакладной']]);
    case 'lir': return (pack.load ? table(['Место','Описание','Масса','Позиция схемы'],numCargo,'Учебное размещение груза') : pendingCargo) +
      textBlock('П-01 → П-02 → П-03 · условные позиции. Координаты, схема крепления и оборудование берутся из утверждённого плана загрузки рабочего рейса.');
    case 'loadsheet': return fields([['ВС',spec.type + ' · ' + pack.aircraft],['Плановая масса груза',pack.load ? kg(pack.load.mass) : 'Ожидается'],['Мест груза',pack.load ? numCargo.length : 'Ожидается'],['Плановое топливо на взлёте',kg(fuel.takeoff)],['Взлётная масса и индекс центровки','Нет сертифицированного расчёта в учебном пакете.'],['Фактическая загрузка','Отдельный документ службы загрузки.']]) +
      (pack.load ? table(['Место','Описание','Масса','Позиция'],numCargo,'Состав расчётной загрузки') : '');
    case 'loadcheck': return fields([['Ведомость',pack.load ? 'v' + pack.load.revision : 'Ожидается'],['Борт',pack.aircraft],['Ответственный','Демонстрационная служба загрузки'],['Статус',pack.load?.confirmedAt ? 'Подтверждено в учебном сценарии в ' + pack.load.confirmedAt + ' UTC' : 'Ожидается действие ответственного.'],['Замечания','При изменении ведомости требуется новое подтверждение фактической загрузки.']]);
    case 'notoc': return fields([['Кому', 'КВС · ' + memberName(pack.type, 'captain') + ' · ' + flightLabel(flight.id)],['Плечо',endpoints],
      ...(pack.stationChange ? [['Изменение на техпосадке', stationUld.id + ' снят. Позиция оставшегося места из NOTOC сверена в учебном пакете.']] : []),
      ['Пример позиции груза','ДЕМО-C / П-03 (условная позиция)'],['Учебное описание','Оборудование с установленной литий-ионной батареей; пример UN 3481, класс 9.'],['Место и масса','1 грузовое место; 400 кг брутто всего модуля. Количество опасного содержимого в учебном образце не задано.'],['Статус','Учебное уведомление без подписей и допуска к перевозке.']]);
    case 'handling': return fields([['Станция',leg.destination],['Задача',leg.purpose],['Приём борта','DEMO HANDLING · координатор площадки'],['Дополнительные работы',legIndex ? 'Сверить оборудование выгрузки и готовность принимающей стороны.' : 'Сверить план заправки, состояние перрона и готовность к продолжению маршрута.'],['Экипаж','Сопровождение экипажа по заявке координатора.']]);
    case 'permits': return table(['Документ','Учебный идентификатор','Статус'],[['Разрешение на посадку','DEMO-PERMIT-' + (legIndex + 1),'Условный пример записи'],['Слот вылета','DEMO-DEP','План ' + leg.depart + ' UTC'],['Слот прилёта','DEMO-ARR','План ' + leg.arrive + ' UTC'],['Разрешения на пролёт','DEMO-OVF','Требуются данные оператора для рабочего рейса.']], 'Реестр разрешений и слотов');
    case 'contacts': return crewContactDirectory(crewLogisticsFlight(pack.type), options) +
      table(['Служба','Основной','Резервный'], [
        ['Дежурный ЦУП','Старший диспетчер ЦУП','occ'],
        ['Служба загрузки','Начальник смены загрузки','load'],
        ['Метеообеспечение','Дежурный метеоролог службы','met'],
      ].map(([name, backup, mailbox], index) => {
        const contact = demoContactPair(name, backup, mailbox, 690 + index * 2);
        return [name, crewContactLinks(contact, 'Основной номер'), backup + crewContactLinks(contact.backup, 'Резервный номер')];
      }), 'Общие контакты рейса') + communicationPlan(pack, legIndex);
    case 'journey': return fields([['Плановый маршрут',endpoints],['Фактическое время от колодок / взлёта','Ожидается после выполнения'],['Фактическое время посадки / на колодках','Ожидается после выполнения'],['Остаток топлива по прибытии','Ожидается после выполнения'],['Отклонения и замечания','Поле для записи по результатам плеча']]);
    default: throw new Error('Unrecognized demo document: ' + doc.id);
  }
}
