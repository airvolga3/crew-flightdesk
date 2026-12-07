const dutyProfiles = {
  il76: { report: '07:05', medical: 10, briefing: 20, vehicle: 'Микроавтобус перрона · DEMO VAN-1', returnVehicle: 'Микроавтобус принимающей станции · DEMO EAST-1',
    drive: 10, finishAtAircraft: 15, debrief: 20 },
  an124: { report: '06:45', medical: 15, briefing: 25, vehicle: 'Автобус перрона · DEMO BUS-2', returnVehicle: 'Автобус принимающей станции · DEMO EAST-2',
    drive: 15, finishAtAircraft: 25, debrief: 25 },
  b737: { report: '07:15', medical: 10, briefing: 15, vehicle: 'Микроавтобус перрона · DEMO VAN-3', returnVehicle: 'Микроавтобус принимающей станции · DEMO EAST-3',
    drive: 10, finishAtAircraft: 10, debrief: 15 },
  b747: { report: '07:00', medical: 10, briefing: 25, vehicle: 'Микроавтобус перрона · DEMO VAN-4', returnVehicle: 'Микроавтобус принимающей станции · DEMO EAST-4',
    drive: 10, finishAtAircraft: 20, debrief: 25 },
};

const dutyMinutes = time => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};
const dutyDuration = minutes => Math.floor(minutes / 60) + ' ч ' + String(minutes % 60).padStart(2, '0') + ' мин';
const dutyWindow = (start, end) => end ? start + '–' + end : start;

function dutySchedule(type) {
  const profile = dutyProfiles[type];
  const start = legs[0].origin;
  const stop = legs[0].destination;
  const destination = legs[1].destination;
  const medicalStart = timePlus(profile.report, 5);
  const medicalEnd = timePlus(medicalStart, profile.medical);
  const briefingStart = timePlus(medicalEnd, 5);
  const briefingEnd = timePlus(briefingStart, profile.briefing);
  const transferStart = timePlus(briefingEnd, 5);
  const atAircraft = timePlus(transferStart, profile.drive);
  const onBlock = legs[1].arrive;
  const leaveAircraft = timePlus(onBlock, profile.finishAtAircraft);
  const debriefStart = timePlus(leaveAircraft, 10);
  const debriefEnd = timePlus(debriefStart, profile.debrief);
  const finish = timePlus(debriefEnd, 10);
  const turnaroundBriefing = timePlus(legs[0].arrive, 40);
  const turnaroundBriefingEnd = timePlus(turnaroundBriefing, 15);
  const event = (id, label, from, to, detail, record = null) => ({ id, label, from, to, detail, record });
  const legGroup = index => {
    const leg = legs[index];
    const route = routes[index];
    const touchdown = timePlus(route.takeoff, route.minutes.at(-1));
    return {
      title: 'Плечо ' + (index + 1) + ' · ' + leg.origin + ' → ' + leg.destination,
      rows: [
        event('offblock', 'От колодок', leg.depart, null, leg.origin, { leg: index, field: 'offblock' }),
        event('takeoff', 'Взлёт', route.takeoff, null, 'По учебному OFP', { leg: index, field: 'takeoff' }),
        event('landing', 'Посадка', touchdown, null, leg.destination + ' · по учебному OFP', { leg: index, field: 'landing' }),
        event('onblock', 'Прибытие на стоянку', leg.arrive, null, leg.destination, { leg: index, field: 'onblock' }),
      ],
    };
  };
  return {
    report: profile.report, finish, debriefStart, debriefEnd, briefingStart, turnaroundBriefing, medicalStart, transferStart,
    vehicle: profile.vehicle,
    duration: dutyMinutes(finish) - dutyMinutes(profile.report),
    airborne: routes.reduce((sum, route) => sum + route.minutes.at(-1), 0),
    block: legs.reduce((sum, leg) => sum + dutyMinutes(leg.arrive) - dutyMinutes(leg.depart), 0),
    groups: [
      { title: 'До вылета · ' + start, rows: [
        event('arrival', 'Прибытие в аэропорт', timePlus(profile.report, -10), null, 'Проходная экипажей · ориентир для прибытия'),
        event('report', 'Явка и начало работы', profile.report, null, 'Стойка ЦУП · регистрация экипажа'),
        event('medical', 'Предполётный медосмотр', medicalStart, medicalEnd, 'Медпункт экипажей'),
        event('briefing', 'Предполётный брифинг', briefingStart, briefingEnd, 'Комната брифинга ЦУП · пакет рейса и распределение задач'),
        event('transfer-to-aircraft', 'Выезд к ВС', transferStart, atAircraft,
          'Выход экипажей → стоянка · ' + profile.vehicle),
        event('prepare', 'Прибытие к ВС и подготовка', atAircraft, legs[0].depart,
          'Стоянка · осмотр, документы и готовность борта'),
      ] },
      legGroup(0),
      { title: 'Техническая посадка · ' + stop, rows: [
        event('turnaround', 'Работы на стоянке', timePlus(legs[0].arrive, 5), timePlus(legs[0].arrive, 35),
          'Координация заправки, обслуживания и загрузки по заданию станции'),
        event('briefing-leg2', 'Брифинг второго плеча', turnaroundBriefing, turnaroundBriefingEnd,
          'На борту · обновления OFP, погоды, NOTAM и запасного'),
        event('ready-leg2', 'Подготовка к продолжению рейса', turnaroundBriefingEnd, legs[1].depart,
          'Стоянка · сверка документов и готовности'),
      ] },
      legGroup(1),
      { title: 'По прибытии · ' + destination, rows: [
        event('postflight', 'Работы у ВС', onBlock, leaveAircraft, 'Зафиксировать времена, остаток топлива и замечания. Передать борт и документы по заданию станции.'),
        event('transfer-from-aircraft', 'Выезд со стоянки', leaveAircraft, debriefStart,
          'Стоянка → комната экипажей · ' + profile.returnVehicle),
        event('debrief', 'Послеполётный разбор', debriefStart, debriefEnd,
          'Комната экипажей · отклонения план–факт и замечания для передачи'),
        event('handoff', 'Оформление и передача итогов', debriefEnd, finish,
          'Собрать отчёт и вложения для ЦУП. В демо предусмотрена локальная выгрузка.'),
        event('finish', 'Окончание работы', finish, null, 'После завершения предусмотренных заданием работ'),
      ] },
    ],
  };
}

function dutyActual(type, row) {
  if (!row.record) return null;
  const { leg, field } = row.record;
  const at = journeys[type][leg].actual[field];
  if (!at) return null;
  const offset = minutesBetween(demoISO + 'T' + row.from, at);
  const when = at.slice(0, 10) === demoISO ? at.slice(11, 16) : shortUTC(at);
  return when + ' UTC · ' + (offset > 0 ? '+' : '') + offset + ' мин';
}

function dutyPane(model) {
  const type = model.pack.type;
  const plan = dutySchedule(type);
  return '<dl class="duty-totals">' +
    '<div><dt>Плановое рабочее время</dt><dd>' + dutyDuration(plan.duration) +
    '</dd><span>' + dutyWindow(plan.report, plan.finish) + ' UTC</span></div>' +
    '<div><dt>В воздухе</dt><dd>' + dutyDuration(plan.airborne) + '</dd><span>Два плеча по OFP</span></div>' +
    '<div><dt>От колодок до колодок</dt><dd>' + dutyDuration(plan.block) + '</dd><span>Сумма двух плеч</span></div></dl>' +
    '<p class="hint duty-note">Учебный график лётного экипажа на ' + demoDay + '. Все часы указаны в UTC. Фактические отметки вылета и прибытия берутся из бортжурнала.</p>' +
    plan.groups.map(group => '<section class="duty-group"><h3>' + group.title + '</h3><ol class="duty-timeline">' +
      group.rows.map(row => {
        const actual = dutyActual(type, row);
        return '<li data-duty-event="' + row.id + '"><span class="duty-time numeric">' + dutyWindow(row.from, row.to) +
          '</span><div><strong>' + row.label + '</strong><p class="hint">' + row.detail + '</p>' +
          (actual ? '<small class="duty-actual">Факт ' + actual + '</small>' : '') + '</div></li>';
      }).join('') + '</ol></section>').join('') +
    '<div class="inline-actions duty-actions"><button type="button" class="action" data-phase="airborne">Внести фактические времена</button>' +
    '<button type="button" class="action" data-phase="review">Открыть итоги рейса</button>' +
    '<button type="button" class="action" data-doc="contacts">Служебные контакты</button></div>';
}

function dutyReport(plan) {
  return '<section><h2>График лётного экипажа · UTC</h2><p>Плановое рабочее время ' + dutyDuration(plan.duration) +
    ' · ' + dutyWindow(plan.report, plan.finish) + ' UTC</p>' +
    table(['UTC по плану', 'Этап', 'Где и что предусмотрено'],
      plan.groups.flatMap(group => group.rows.map(row => [dutyWindow(row.from, row.to), row.label, row.detail])),
      'От явки до передачи итогов') + '</section>';
}
