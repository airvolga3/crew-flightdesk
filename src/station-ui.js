function renderStationDesk() {
  const desk = byId('station-desk');
  const station = isStationRole(teamSession?.role);
  byId('roles').hidden = station;
  byId('app-shell').hidden = station;
  desk.hidden = !station;
  if (!station) {
    if (desk.hasChildNodes()) desk.replaceChildren();
    return false;
  }
  const { type } = sharedFlight;
  const role = teamSession.role;
  const flight = flightLabel(flightForType(type).id);
  if (!document.documentElement.dataset.calendarPage) document.title = memberLabel(type, role) + ' · ' + flight;
  desk.innerHTML = '<div class="training"><strong>Учебная демоверсия</strong><span id="station-connection" role="status"></span>' +
    '<button type="button" class="action" data-team-leave>Выйти из комнаты</button><span id="station-feedback" role="status"></span></div>' +
    '<section class="main-panel"><div class="content"><div class="content-heading"><div><h1>' + memberLabel(type, role) + '</h1><p class="hint">' +
    flight + ' · ' + fleet[type].type + ' · UTC</p></div></div>' + sharedFlight.station.map((data, leg) =>
      '<section class="ops-section" aria-labelledby="station-leg-' + leg + '"><h2 id="station-leg-' + leg + '">Плечо ' + (leg + 1) + ' · ' +
      legs[leg].origin + ' → ' + legs[leg].destination + '</h2>' +
      (role === 'maintenance' ? stationTechnicalCases(data.cases, leg) : stationFuelOrder(data, leg)) + '</section>').join('') + '</div></section>';
  renderTeamStatus();
  watchTechnicalPhotos();
  return true;
}

function stationForm(kind, leg, key, revision, body, label) {
  return '<form class="ops-form" data-team-draft data-form="' + kind + '" data-draft-key="' + escapeText(key) +
    '" data-source-leg="' + leg + '" data-revision="' + revision + '">' + body +
    (teamCanWrite() ? submit(label) : '<button type="submit" class="action primary" disabled>' + label + '</button>') + closeDraft + formMessage + '</form>';
}

function stationTechnicalCases(cases, leg) {
  if (!cases.length) return '<p class="hint">ЦУП ещё не передал замечания по этому плечу.</p>';
  return '<ul class="handover-records">' + cases.map(({ aircraft, entry, tracking }) => {
    const { sent, received, revision } = tracking;
    let control = '';
    if (!received) {
      control = '<button type="button" class="action primary" data-tech-action="technical-receive" data-source-leg="' + leg +
        '" data-entry="' + entry.id + '" data-revision="' + revision + '"' + (teamCanWrite() && storageReady ? '' : ' disabled') + '>Принять замечание</button>';
    } else {
      control = stationForm('technical-respond', leg, leg + ':' + entry.id, revision,
        choose('status', 'Статус работы', technicalResponseStatuses, 'Выберите статус') +
        textarea('note', 'Комментарий техслужбы', '', 1000), 'Отправить ответ техслужбы');
    }
    return '<li><h3>' + escapeText(aircraft) + ' · ' + journalEntryLabel(entry) + '</h3><p class="hint">Передал ЦУП · ' + shortUTC(sent.at) +
      ' UTC' + (entry.package ? ' · пакет записи v' + entry.package : '') + '</p><p>' + escapeText(entry.note) + '</p>' +
      technicalEntryPhoto(entry, leg) + (received ? '<p class="hint">Получение зарегистрировано · ' + shortUTC(received.at) + ' UTC</p>' : '') +
      technicalResponseTimeline(tracking) + control + '</li>';
  }).join('') + '</ul><p class="hint">Учебные ответы передаются экипажу и ЦУП. Допуск ВС оформляется в техническом журнале.</p>';
}

function stationFuelOrder({ closed, order }, leg) {
  if (!order) return '<p class="hint">Ожидается принятая ЦУП заявка по актуальному пакету.</p>';
  const rows = [['Заявка', '№ ' + order.number + ' · ' + order.aircraft + ' · пакет v' + order.package],
    ['К заправке', kg(order.uplift)], ['Требуемый остаток', kg(order.target)], ['Принял ЦУП', shortUTC(order.received.at) + ' UTC']];
  if (order.delivery) rows.push(['Выдано', kg(order.delivery.amount)], ['Номер учебного чека', escapeText(order.delivery.receipt)],
    ['Факт зарегистрирован', shortUTC(order.delivery.at) + ' UTC']);
  if (order.verification) rows.push(['Экипаж сверил', shortUTC(order.verification.at) + ' UTC']);
  const control = closed || order.delivery ? '' : stationForm('fuel-deliver', leg, String(leg), order.number,
    '<div class="input-grid">' + kgInput('amount', 'Выдано по чеку, кг', '') +
    input('receipt', 'Номер учебного чека', '', 'text', 'required maxlength="64"') + '</div>', 'Передать факт заправки');
  return fields(rows, 'Принятая топливная заявка') + control;
}

document.addEventListener('submit', async event => {
  const form = event.target;
  if (!isStationRole(teamSession?.role) || !form.closest('#station-desk')) return;
  event.preventDefault();
  if (!teamCanWrite()) return;
  const kind = form.dataset.form;
  const leg = Number(form.dataset.sourceLeg);
  const previous = Number(form.dataset.revision);
  const button = form.querySelector('button[type=submit]');
  try {
    const entry = Object.fromEntries(new FormData(form));
    const values = kind === 'fuel-deliver' ? readFuelDelivery(entry) : entry;
    if (kind === 'technical-respond' && (!Object.hasOwn(technicalResponseStatuses, values.status) || !values.note.trim())) {
      throw new Error('Выберите статус и добавьте комментарий техслужбы.');
    }
    button.disabled = true;
    const id = kind === 'technical-respond' ? form.dataset.draftKey.split(':')[1] : undefined;
    await sendTeamOperation({ kind, leg, previous, id, values }, { onSuccess() { delete form.dataset.unsaved; } });
  } catch (error) { badgeStatus(form, error.message); }
  finally { if (button.isConnected) button.disabled = !teamCanWrite(); }
});
