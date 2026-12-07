const briefingLinks = {
  ofp: 'OFP', performance: 'Взлёт и посадка', loadsheet: 'Ведомость загрузки',
  mel: 'MEL / CDL', airports: 'Аэродромы и схемы', notam: 'NOTAM', fpl: 'План ОВД',
};

function navigatorBriefing(model) {
  const { pack } = model;
  const alternate = points[routes[view.leg].alternate];
  const summary = '<p class="hint">Запасной · ' + alternate.name + ' · ' + coords(alternate) + '</p>';
  if (!planUsable(model, pack)) {
    return summary + '<p class="hint">Для сверки точек и времени нужен актуальный выпущенный OFP.</p>';
  }
  const route = routes[view.leg];
  const recorded = new Map(journeyFor(pack.type, view.leg).entries
    .filter(entry => entry.kind === 'waypoint' && entry.point).map(entry => [entry.point, entry]));
  const rows = navLog(pack.type, view.leg).map((row, index) => {
    const actual = recorded.get(route.fixes[index]);
    const delta = actual ? minutesBetween(demoISO + 'T' + row.eta, actual.at) : null;
    const fact = actual ? actual.at.startsWith(demoISO) ? actual.at.slice(11, 16) : shortUTC(actual.at) : '—';
    return [row.point.id + ' ' + row.point.name, row.track, row.eta, fact,
      delta === null ? '—' : (delta > 0 ? '+' : '') + delta];
  });
  return summary + table(['Точка', 'ИПУ', 'План UTC', 'Факт UTC', 'Δ мин'], rows, 'Навигационный журнал плеча');
}

function roleBriefing(model) {
  const { pack } = model;
  let title;
  let note;
  let links;
  let extra = '';
  if (view.role === 'firstOfficer') {
    title = 'Рабочие данные второго пилота';
    note = 'Сверка редакций OFP и загрузочной ведомости, исходные данные для взлёта и посадки, погода, NOTAM и ограничения по борту. Распределение PF/PM задаётся на брифинге.';
    links = ['ofp', 'loadsheet', 'performance', 'mel', 'notam'];
    const revisions = [['ofp', 'OFP'], ['loadsheet', 'Ведомость']].map(([id, label]) => {
      const doc = pack.docs.find(document => document.id === id);
      return label + ' · ред. ' + doc.version + ' · ' + (doc.status === 'issued' ? doc.at + ' UTC' : docStatus(doc));
    });
    extra = '<p class="hint">' + revisions.join(' / ') + '</p>';
  } else if (view.role === 'navigator') {
    title = 'Рабочие данные штурмана';
    note = 'Точки и путевые углы из OFP, плановое и фактическое время пролёта, запасной и аэронавигационные извещения.';
    links = ['ofp', 'airports', 'notam'];
    extra = navigatorBriefing(model);
  } else if (view.role === 'radio') {
    title = 'Рабочие данные бортрадиста';
    note = 'Позывной из учебного FPL, план связи по плечу и полученные сообщения с отметкой UTC.';
    links = ['fpl', 'notam'];
    const entries = journeyFor(pack.type, view.leg).entries.filter(entry => entry.kind === 'radio');
    extra = communicationPlan(pack, view.leg) + (entries.length ?
      table(['UTC', 'Участник', 'Сообщение'], [...entries].sort((a,b) => a.at.localeCompare(b.at)).map(entry =>
        [shortUTC(entry.at), escapeText(entry.author), escapeText(entry.note)]), 'Сообщения этого плеча') :
      '<p class="hint">В бортжурнале пока нет записей по связи.</p>');
  } else {
    return '';
  }
  const shortcuts = links.map(id => {
    const doc = pack.docs.find(item => item.id === id);
    return '<button type="button" class="action" data-doc="' + id + '">' + briefingLinks[id] +
      (doc.status === 'issued' ? '' : '<small>' + docStatus(doc) + '</small>') + '</button>';
  }).join('');
  return '<section class="role-briefing"><h3>' + title + '</h3><p class="hint">' + note + '</p>' + extra +
    '<div class="role-links">' + shortcuts +
    (view.role === 'radio' ? '<button type="button" class="action" data-doc="contacts">Служебные контакты</button>' :
      '<button type="button" class="action" data-tab="weather">METAR / TAF</button>') +
    (view.role === 'navigator' ? '<button type="button" class="action" data-tab="route">Карта и точки</button>' : '') +
    (view.role !== 'firstOfficer' ? '<button type="button" class="action" data-phase="airborne">Запись в бортжурнал</button>' : '') +
    '</div></section>';
}
