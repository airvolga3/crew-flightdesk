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

const dutyCheckins = Object.fromEntries(Object.keys(fleet).map(type => [type, {}]));

function dutyStepKey(row) {
  return row.record ? row.id + '-' + (row.record.leg + 1) : row.id;
}

function applyDutyCheckin(type, role, key, action, at, steps = dutyCheckins[type]) {
  if (!fleet[type]?.flight?.some(member => member.id === role)) return false;
  const valid = dutySchedule(type).groups.some(group => group.rows.some(row => dutyStepKey(row) === key));
  if (!valid) return false;
  if (action === 'mark' && !steps[key]?.[role]) {
    (steps[key] ??= {})[role] = at;
    return true;
  }
  if (action === 'undo' && steps[key]?.[role]) {
    delete steps[key][role];
    if (!Object.keys(steps[key]).length) delete steps[key];
    return true;
  }
  return false;
}

function dutySchedule(type) {
  const scheduled = workspaceAssignment?.type === type;
  const profile = scheduled ? { ...dutyProfiles[type], report: calendarUtcTime(workspaceFlight.report), finishAtAircraft: 10, debrief: 15 } : dutyProfiles[type];
  const start = legs[0].origin;
  const stop = legs[0].destination;
  const destination = legs.at(-1).destination;
  const medicalStart = timePlus(profile.report, 5);
  const medicalEnd = timePlus(medicalStart, profile.medical);
  const briefingStart = timePlus(medicalEnd, 5);
  const briefingEnd = timePlus(briefingStart, profile.briefing);
  const transferStart = timePlus(briefingEnd, 5);
  const atAircraft = timePlus(transferStart, profile.drive);
  const onBlock = legs.at(-1).arrive;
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
    duration: scheduled ? minutesBetween(workspaceFlight.report.slice(0, 16), workspaceFlight.end.slice(0, 16)) : dutyMinutes(finish) - dutyMinutes(profile.report),
    airborne: routes.reduce((sum, route) => sum + route.minutes.at(-1), 0),
    block: legs.reduce((sum, leg) => sum + (leg.onblock ? minutesBetween(leg.offblock.slice(0, 16), leg.onblock.slice(0, 16)) : dutyMinutes(leg.arrive) - dutyMinutes(leg.depart)), 0),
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
      ...(legs[1] ? [{ title: 'Техническая посадка · ' + stop, rows: [
        event('turnaround', 'Работы на стоянке', timePlus(legs[0].arrive, 5), timePlus(legs[0].arrive, 35),
          'Координация заправки, обслуживания и загрузки по заданию станции'),
        event('briefing-leg2', 'Брифинг второго плеча', turnaroundBriefing, turnaroundBriefingEnd,
          'На борту · обновления OFP, погоды, NOTAM и запасного'),
        event('ready-leg2', 'Подготовка к продолжению рейса', turnaroundBriefingEnd, legs[1].depart,
          'Стоянка · сверка документов и готовности'),
      ] }, legGroup(1)] : []),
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
  const at = journeyFor(type, leg).actual[field];
  if (!at) return null;
  const planned = legs[leg][field]?.slice(0, 16) ?? demoISO + 'T' + row.from;
  const offset = minutesBetween(planned, at);
  const when = at.slice(0, 10) === demoISO ? at.slice(11, 16) : shortUTC(at);
  return when + ' UTC · ' + (offset > 0 ? '+' : '') + offset + ' мин';
}

function dutyCheckinTime(value) {
  return shortUTC(value) + ' UTC';
}

function dutyMarksFor(type) {
  return sharedFlight?.type === type ? sharedFlight.duty ?? {} : dutyCheckins[type];
}

function dutyProgress(type, steps, own) {
  const members = fleet[type].flight;
  const marks = dutyMarksFor(type);
  const checked = row => own ? Boolean(marks[dutyStepKey(row)]?.[view.role]) :
    members.every(member => marks[dutyStepKey(row)]?.[member.id]);
  const count = steps.filter(checked).length;
  const next = own ? steps.find(row => !checked(row)) : null;
  const label = own ? 'Мои отметки' : 'Шаги с отметками всего экипажа';
  return '<section class="duty-progress"><div><strong>' + label + '</strong><span>' +
    count + ' из ' + steps.length + '</span></div><progress value="' + count + '" max="' + steps.length +
    '" aria-label="' + label + '"></progress>' + (next ?
      '<p class="hint">Следующий шаг по графику · ' + next.from + ' UTC · ' + next.label + '</p>' :
      own ? '<p class="hint">Вы отметились на всех шагах.</p>' : '') + '</section>';
}

function dutyCheckControls(type, row, own, showTeam) {
  const key = dutyStepKey(row);
  const marks = dutyMarksFor(type)[key] ?? {};
  const members = fleet[type].flight;
  const total = members.filter(member => marks[member.id]).length;
  const stamp = own && marks[view.role];
  const phaseLabel = row.record ? row.label + ', плечо ' + (row.record.leg + 1) : row.label;
  const control = (action, label) => '<button type="button" class="action duty-check-button" data-duty-check="' +
    action + '" aria-label="' + label + ' · ' + phaseLabel + '"' + (storageReady && teamCanWrite() ? '' : ' disabled') + '>' + label + '</button>';
  const personal = own ? stamp ?
    '<div class="duty-personal"><span class="duty-checked">✓ Моя отметка · ' + dutyCheckinTime(stamp) + '</span>' +
    control('undo', 'Снять отметку') + '</div>' :
    '<div class="duty-personal">' + control('mark', 'Отметиться') + '</div>' : '';
  const count = 'Экипаж · ' + total + ' из ' + members.length;
  const team = showTeam ?
    '<details class="duty-crew"><summary>' + count + '</summary><ul class="duty-members">' + members.map(member => {
      const time = marks[member.id];
      return '<li><span>' + assignedMemberLabel(type, member) + '</span><small>' +
        (time ? '✓ ' + dutyCheckinTime(time) : 'Ожидает отметки') + '</small></li>';
    }).join('') + '</ul></details>' : '<small class="duty-team-count">' + count + '</small>';
  return personal + team;
}

function dutyPane(model) {
  const type = model.pack.type;
  const plan = dutySchedule(type);
  const own = !workspaceReadOnly && fleet[type].flight.some(member => member.id === view.role);
  const showTeam = model.dispatch || view.role === 'captain';
  const steps = plan.groups.flatMap(group => group.rows);
  return '<dl class="duty-totals">' +
    '<div><dt>Плановое рабочее время</dt><dd>' + dutyDuration(plan.duration) +
    '</dd><span>' + dutyWindow(plan.report, plan.finish) + ' UTC</span></div>' +
    '<div><dt>В воздухе</dt><dd>' + dutyDuration(plan.airborne) + '</dd><span>По OFP</span></div>' +
    '<div><dt>От колодок до колодок</dt><dd>' + dutyDuration(plan.block) + '</dd><span>По рейсу</span></div></dl>' +
    crewLogisticsPreview(type) + dutyProgress(type, steps, own) +
    '<p class="hint duty-note">Учебный график лётного экипажа на ' + demoDay + '. Все часы указаны в UTC. ' +
    (own ? 'Отмечайтесь после каждого шага. Фиксируется время отметки. ' : '') +
    (teamSession ? (teamSession.connected ? 'Отметки видны участникам общего рейса. ' : 'Показаны сохранённые отметки. Для новой отметки нужна связь. ') : '') +
    'Фактические времена полёта берутся из бортжурнала.</p>' +
    plan.groups.map(group => '<section class="duty-group"><h3>' + group.title + '</h3><ol class="duty-timeline">' +
      group.rows.map(row => {
        const actual = dutyActual(type, row);
        const key = dutyStepKey(row);
        const marks = dutyMarksFor(type)[key] ?? {};
        const marked = own ? marks[view.role] : fleet[type].flight.every(member => marks[member.id]);
        return '<li class="' + (marked ? 'duty-is-checked' : '') + '" data-duty-event="' + row.id +
          '" data-duty-step="' + key + '"><span class="duty-time numeric">' + dutyWindow(row.from, row.to) +
          '</span><div><strong>' + row.label + '</strong><p class="hint">' + row.detail + '</p>' +
          (actual ? '<small class="duty-actual">Факт ' + actual + '</small>' : '') +
          dutyCheckControls(type, row, own, showTeam) + '</div></li>';
      }).join('') + '</ol></section>').join('') +
    '<div class="inline-actions duty-actions">' + (view.role === 'flightOffice' ? '' :
      '<button type="button" class="action" data-phase="airborne">' + (workspaceReadOnly ? 'Открыть бортжурнал' : 'Внести фактические времена') + '</button>' +
      '<button type="button" class="action" data-phase="review">Открыть итоги рейса</button>') +
    '<button type="button" class="action" data-doc="contacts">Служебные контакты</button></div>';
}

function changeDutyCheckin(control) {
  if (!storageReady || !teamCanWrite() || view.phase !== 'schedule') return;
  const row = control.closest('[data-duty-step]');
  const key = row.dataset.dutyStep;
  const action = control.dataset.dutyCheck;
  if (teamSession) {
    if (!teamCanWrite()) return;
    const previous = dutyMarksFor(view.type)[key]?.[view.role] ?? null;
    control.disabled = true;
    void sendTeamOperation({ kind: 'duty-checkin', id: key, action, previous }).finally(() => {
      const currentButton = document.querySelector('[data-duty-step="' + key + '"] button[data-duty-check]');
      if (currentButton) { currentButton.disabled = !teamCanWrite(); currentButton.focus({ preventScroll: true }); }
    });
    return;
  }
  if (!applyDutyCheckin(view.type, view.role, key, action, new Date().toISOString())) return;

  const expanded = [...document.querySelectorAll('.duty-crew[open]')]
    .map(details => details.closest('[data-duty-step]').dataset.dutyStep);
  renderJourney(details());
  for (const step of expanded) {
    document.querySelector('[data-duty-step="' + step + '"] .duty-crew').open = true;
  }
  const button = document.querySelector('[data-duty-step="' + key + '"] button[data-duty-check]');
  button?.focus({ preventScroll: true });
  byId('feedback').textContent = action === 'mark' ? 'Отметка поставлена.' : 'Отметка снята.';
  void persistCrew();
}

function dutyReadinessSection(type, index) {
  const keys = index === 0 ? ['report', 'medical', 'briefing', 'prepare'] : ['turnaround', 'briefing-leg2', 'ready-leg2'];
  const labels = Object.fromEntries(dutySchedule(type).groups.flatMap(group => group.rows).map(row => [dutyStepKey(row), row.label]));
  const marks = dutyMarksFor(type);
  const crew = fleet[type].flight;
  const rows = keys.map(key => {
    const pending = crew.filter(member => !marks[key]?.[member.id]);
    return [labels[key], (crew.length - pending.length) + ' из ' + crew.length,
      pending.length ? pending.map(member => escapeText(memberName(type, member.id))).join(', ') : 'Все отметились'];
  });
  return '<section class="briefing-decision" aria-label="Готовность по графику"><h3>Готовность по графику</h3>' +
    table(['Этап', 'Отметились', 'Ожидаются'], rows, 'Отметки лётного экипажа') + '</section>';
}

function dutyReport(plan, type) {
  const marks = type ? dutyMarksFor(type) : null;
  return '<section><h2>График лётного экипажа · UTC</h2><p>Плановое рабочее время ' + dutyDuration(plan.duration) +
    ' · ' + dutyWindow(plan.report, plan.finish) + ' UTC</p>' +
    table(['UTC по плану', 'Этап', 'Где и что предусмотрено', ...(marks ? ['Отметки экипажа'] : [])],
      plan.groups.flatMap(group => group.rows.map(row => [dutyWindow(row.from, row.to), row.label, row.detail, ...(marks ? [
        fleet[type].flight.filter(member => marks[dutyStepKey(row)]?.[member.id]).map(member =>
          escapeText(memberName(type, member.id)) + ' · ' + dutyCheckinTime(marks[dutyStepKey(row)][member.id])).join('<br>') || '—',
      ] : [])])),
      'От явки до передачи итогов') + '</section>';
}
