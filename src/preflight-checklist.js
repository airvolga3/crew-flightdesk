const preparationChecks = Object.fromEntries(Object.keys(fleet).map(type => [type, [{}, {}]]));
const checksFor = type => sharedFlight?.type === type ? sharedFlight.checks : preparationChecks[type];

const preparationTasks = {
  package: ['Сверить задание и свою роль', 'Проверьте номер рейса, плечо, борт, версию пакета и состав экипажа по заданию штаба.', ['dispatch', 'crew']],
  pfDeparture: ['PF · Подготовить брифинг вылета', 'Сформулируйте план вылета по OFP и материалам аэродрома.', ['ofp', 'airports']],
  pfRoute: ['PF · Обсудить план маршрута и запасной', 'Выделите точки, условия и ограничения, которые обсудите с PM.', ['route', 'weather', 'notam']],
  pmCrosscheck: ['PM · Перекрёстно сверить план ОВД и OFP', 'Сопоставьте идентификатор рейса, маршруты и запасной перед брифингом.', ['fpl', 'ofp']],
  pmUpdates: ['PM · Сверить поздние изменения', 'Сопоставьте последнюю ведомость, NOTAM и изменения полётного задания с данными, которые обсуждает экипаж.', ['dispatch', 'loadsheet', 'notam']],
  ofp: ['Сверить OFP и топливный план', 'Сопоставьте маршрут, запасной и топливные данные в двух документах.', ['ofp', 'fuel']],
  meteo: ['Сверить погоду и NOTAM', 'Откройте сводки вылета, назначения и запасного для плановых времён.', ['weather', 'notam']],
  load: ['Проверить редакцию загрузки и NOTOC', 'Сверьте борт, номер ведомости и уведомление командиру.', ['loadsheet', 'notoc']],
  tech: ['Просмотреть технический статус и ограничения', 'Сверьте борт, записи техслужбы и актуальную сводку MEL/CDL по пакету.', ['aircraft', 'mel']],
  pilotRoute: ['Сопоставить план ОВД и OFP', 'Сверьте идентификатор рейса, аэродромы вылета и назначения, маршрут и запасной.', ['fpl', 'ofp']],
  performance: ['Проверить наличие расчёта взлёта и посадки', 'Сверьте применимость расчёта к борту и текущей загрузке. В демо показаны исходные поля.', ['performance', 'loadsheet']],
  navLog: ['Подготовить навигационный журнал', 'Сверьте точки, путевые углы и расчётные времена в навигационной части OFP и на карте.', ['ofp', 'route']],
  alternates: ['Просмотреть материалы вылета, назначения и запасного', 'Сверьте карточки аэродромов, метеосводку и ограничения по маршруту.', ['airports', 'weather', 'notam']],
  radioId: ['Сверить позывной рейса', 'Сопоставьте идентификатор FPL с карточкой связи этого плеча.', ['fpl', 'contacts']],
  radioPlan: ['Просмотреть план связи по участкам', 'Сверьте обозначения основных и резервных учебных каналов вылета, маршрута, прибытия и запасного.', ['contacts', 'airports']],
  radioUpdates: ['Уточнить порядок передачи обновлений экипажу', 'Проверьте контакты ЦУП и источники актуализации погоды и извещений.', ['contacts', 'weather', 'notam']],
  fuel: ['Сверить топливную заявку', 'Сопоставьте плановую заправку и топливо на взлёте с учебным OFP.', ['fuel', 'ofp']],
  loadingFact: ['Проверить статус фактической загрузки', 'Сверьте редакцию ведомости с записью службы загрузки перед передачей информации экипажу.', ['loadsheet', 'loadcheck']],
  equipment: ['Просмотреть замечания по своему направлению', 'Откройте технический журнал, сводку ограничений и реестр документации борта.', ['aircraft', 'mel', 'onboard']],
  station: ['Сверить своё задание на стоянке', 'Проверьте задачу станции, борт и контакт координатора.', ['handling', 'contacts']],
  cargo: ['Сверить комплект документов на загрузку', 'Откройте действующие редакции схемы загрузки и ведомости назначенного борта.', ['lir', 'loadsheet']],
};

const preparationRoles = {
  captain: ['ofp', 'meteo', 'load', 'tech'],
  firstOfficer: ['meteo', 'load', 'performance'],
  navigator: ['navLog', 'alternates', 'pilotRoute'],
  radio: ['radioId', 'radioPlan', 'radioUpdates'],
  engineer: ['tech', 'fuel', 'loadingFact'],
  electrical: ['equipment', 'station'],
  loadOperator: ['station', 'cargo', 'loadingFact'],
  technician: ['station', 'equipment'],
};

const pilotPreparation = { PF: ['pfDeparture', 'pfRoute'], PM: ['pmCrosscheck', 'pmUpdates'] };

function preparationItems(type, role, leg = 0, decisions = decisionsFor(type)) {
  const member = members(type).find(candidate => candidate.id === role);
  if (!member) return [];
  const profile = preparationRoles[role] ??
    (member.label.startsWith('Бортоператор') ? preparationRoles.loadOperator : preparationRoles.technician);
  const duty = pilotDuty(type, leg, role, decisions);
  return ['package', ...profile, ...(pilotPreparation[duty] ?? [])];
}

function preparationItem(pack, leg, role, id, checks = checksFor(pack.type), decisions = decisionsFor(pack.type)) {
  const [label, hint, sourceIds] = preparationTasks[id];
  const sources = sourceIds.map(source => pack.docs.find(doc => doc.id === source));
  const pending = sources.filter(doc => doc?.status !== 'issued');
  const source = [pack.aircraft, id === 'package' ? pack.number : null,
    ...sources.map(doc => doc ? [doc.id, doc.version, doc.status, doc.at] : null)];
  if (/^(pf|pm)/.test(id)) {
    const assignment = decisions[leg].assignment;
    source.push(assignment?.revision, assignment?.at);
  }
  const revision = JSON.stringify(source);
  const saved = checks[leg][role]?.[id];
  return { id, label, hint, sources: sources.filter(Boolean), pending, revision,
    marked: saved && saved.revision === revision && !pending.length ? saved.at : null,
    revisit: Boolean(saved && saved.revision !== revision) };
}

function applyPreparationCheck(pack, leg, role, id, action, at, checks = checksFor(pack.type), decisions = decisionsFor(pack.type)) {
  if (!preparationItems(pack.type, role, leg, decisions).includes(id)) return false;
  const item = preparationItem(pack, leg, role, id, checks, decisions);
  const crew = checks[leg];
  if (action === 'mark' && !item.marked && !item.pending.length) {
    (crew[role] ??= {})[id] = { revision: item.revision, at };
    return true;
  }
  if (action === 'undo' && item.marked) {
    delete crew[role][id];
    return true;
  }
  return false;
}

function preparationTeam(pack, leg, open) {
  const membersForLeg = members(pack.type);
  return '<details class="prep-team"' + (open ? ' open' : '') + '><summary>Чек-листы экипажа</summary><ul class="prep-roster">' +
    membersForLeg.map(member => {
      const tasks = preparationItems(pack.type, member.id, leg).map(id => preparationItem(pack, leg, member.id, id));
      const duty = pilotDuty(pack.type, leg, member.id);
      return '<li><span>' + assignedMemberLabel(pack.type, member) + (duty ? ' · ' + duty : '') + '</span><strong>' +
        tasks.filter(task => task.marked).length + ' из ' + tasks.length + '</strong></li>';
    }).join('') + '</ul></details>';
}

function preparationChecklist(model, leg, teamOpen = false) {
  const { pack } = model;
  const tasks = preparationItems(pack.type, view.role, leg).map(id => preparationItem(pack, leg, view.role, id));
  const done = tasks.filter(task => task.marked).length;
  const duty = pilotDuty(pack.type, leg, view.role);
  const outdated = model.old || model.loadUpdate;
  const team = model.dispatch || view.role === 'captain' ? preparationTeam(pack, leg, teamOpen || model.dispatch) : '';
  return '<section class="prep-checklist" aria-labelledby="prep-heading"><div class="prep-heading">' +
    '<h3 id="prep-heading">Чек-лист подготовки</h3><a href="#fuel-request-heading">К топливной заявке</a></div>' +
    '<p class="hint">Учебная сверка по пакету ' + ver(pack.number) + '. Штатные процедуры выполняются по документации эксплуатанта.</p>' +
    (pilotRoles.includes(view.role) && !duty ?
      '<p class="hint">После записи распределения PF и PM на брифинге откроются пункты по вашей задаче на этом плече.</p>' : '') +
    (tasks.length ? '<div class="duty-progress"><div><strong>' + memberLabel(pack.type, view.role) + (duty ? ' · ' + duty : '') +
    '</strong><span>' +
    done + ' из ' + tasks.length + '</span></div><progress value="' + done + '" max="' + tasks.length +
    '" aria-label="Прогресс подготовки"></progress></div>' : '') +
    (outdated ? '<p class="hint">Получите актуальный пакет этого плеча для новых отметок.</p>' : '') +
    (tasks.length ? '<ol class="prep-items">' + tasks.map(task => {
      const status = task.pending.length ? '<span class="tag warn">Ожидает документа · ' +
        task.pending.map(doc => doc?.short ?? 'материал пакета').join(', ') + '</span>' : task.revisit ?
        '<span class="tag warn">Повторить сверку</span>' : '';
      const button = task.marked ? '<span class="duty-checked">✓ Сверено · ' + shortUTC(task.marked) + ' UTC</span>' : '';
      const action = task.marked ? 'undo' : 'mark';
      const actionText = task.marked ? 'Снять отметку' : 'Отметить сверку';
      return '<li class="' + (task.marked ? 'prep-complete' : '') + '" data-prep-item="' + task.id + '">' +
        '<div><strong>' + task.label + '</strong><p class="hint">' + task.hint + '</p><div class="prep-sources">' +
        task.sources.map(doc => '<button type="button" class="action" data-doc="' + doc.id + '">' +
          doc.short + '</button>').join('') + '</div></div><div class="prep-control">' + status + button +
        '<button type="button" class="action" data-prep-check="' + action + '" aria-label="' + actionText + ' · ' + task.label +
        '"' + (!storageReady || !teamCanWrite() || outdated || task.pending.length ? ' disabled' : '') + '>' + actionText + '</button></div></li>';
    }).join('') + '</ol>' : '') + team + '</section>';
}

function changePreparationCheck(control) {
  if (!storageReady || view.phase !== 'preparation') return;
  const model = details();
  if (model.dispatch || model.old || model.loadUpdate) return;
  const checklist = control.closest('.prep-checklist');
  const id = control.closest('[data-prep-item]').dataset.prepItem;
  const action = control.dataset.prepCheck;
  if (teamSession) {
    const item = preparationItem(model.pack, view.leg, view.role, id);
    void sendTeamOperation({ kind: 'check', leg: view.leg, id, action,
      source: item.revision, previous: item.marked });
    return;
  }
  if (!applyPreparationCheck(model.pack, view.leg, view.role, id, action, new Date().toISOString())) return;

  // Refresh only the checklist so unsaved entries in the fuel form stay in place.
  checklist.outerHTML = preparationChecklist(model, view.leg, Boolean(checklist.querySelector('.prep-team[open]')));
  document.querySelector('[data-prep-item="' + id + '"] [data-prep-check]')?.focus({ preventScroll: true });
  byId('feedback').textContent = action === 'mark' ? 'Пункт отмечен.' : 'Отметка снята.';
  void persistCrew();
}
