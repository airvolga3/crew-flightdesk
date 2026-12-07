function technicalResponseTimeline(tracking) {
  if (!tracking.responses?.length) return '';
  return '<ol class="timeline">' + tracking.responses.map(response => '<li><strong>' + technicalResponseStatuses[response.status] +
    '</strong><p>' + escapeText(response.note) + '</p><small class="hint">Техслужба · ' + shortUTC(response.at) + ' UTC</small></li>').join('') + '</ol>';
}

function technicalResponseReport(trip, leg) {
  const rows = technicalRecords(activeBriefing(), trip, leg).filter(record => record.tracking.responses?.length);
  return rows.length ? '<h3>Ответы технической службы</h3>' + rows.map(({ entry, aircraft, tracking }) =>
    '<h4>' + escapeText(aircraft) + ' · ' + journalEntryLabel(entry) + '</h4><p>' + escapeText(entry.note) + '</p>' +
    technicalResponseTimeline(tracking)).join('') : '';
}

function technicalHandoverSection(model, incoming) {
  const leg = incoming ? view.leg - 1 : view.leg;
  if (leg < 0) return '';
  const briefing = activeBriefing();
  const knownCurrent = model.dispatch || (model.device.online && (!teamSession || teamSession.connected));
  const nextAircraft = knownCurrent ? model.latest.aircraft : model.pack.aircraft;
  const records = technicalRecords(briefing, journeyFor(view.type, leg), leg);
  const visible = incoming ? records.filter(record => record.aircraft === nextAircraft) : records;
  if (!incoming && !visible.length) return '';
  const previousJournal = '<button type="button" class="action" data-leg="' + leg +
    '" data-phase="airborne">Открыть бортжурнал предыдущего плеча</button>';
  const action = (kind, label, entry, revision) => '<button type="button" class="action" data-tech-action="' + kind +
    '" data-source-leg="' + leg + '" data-entry="' + escapeText(entry) + '" data-revision="' + revision + '"' +
    (storageReady && teamCanWrite() ? '' : ' disabled') + '>' + label + '</button>';
  const renderRecord = ({ entry, aircraft, tracking }) => {
    const { sent, received, review, revision } = tracking;
    const maintenance = sharedFlight?.stationServices?.maintenance;
    const reviewed = review?.revision === revision;
    const marks = [
      sent ? 'Передал ЦУП · ' + shortUTC(sent.at) + ' UTC' : 'Ожидает передачи в техслужбу',
      received ? (received.actor === 'maintenance' ? 'Приняла техслужба · ' : 'ЦУП зарегистрировал получение техслужбой · ') + shortUTC(received.at) + ' UTC' :
        sent ? 'Ожидается подтверждение получения' : '',
      reviewed ? 'КВС ознакомился на следующем плече · ' + shortUTC(review.at) + ' UTC' :
        review ? 'Требуется повторное ознакомление КВС' : '',
    ].filter(Boolean);
    let controls = '';
    if (model.dispatch && aircraft) {
      if (!sent) controls = action('technical-send', maintenance ? 'Передать в техслужбу' : 'Отметить передачу в техслужбу', entry.id, revision);
      else if (!received && !maintenance) controls = action('technical-receive', 'Отметить получение техслужбой', entry.id, revision);
    } else if (incoming && view.role === 'captain' && sent && !reviewed && knownCurrent && !model.old) {
      controls = action('technical-read', 'Ознакомился на этом плече', entry.id, revision);
    }
    return '<li><strong>' + escapeText(aircraft ?? 'Борт не указан в ранее созданной записи') + '</strong>' +
      '<p class="hint">Плечо ' + (leg + 1) + (entry.package ? ' · пакет v' + entry.package : '') + ' · ' +
      'Учебное время события · ' + shortUTC(entry.at) + ' UTC · ' + escapeText(entry.author) + '</p>' +
      (entry.category ? '<p><strong>' + journalEntryLabel(entry) + '</strong></p>' : '') + '<p>' + escapeText(entry.note) + '</p>' +
      technicalEntryPhoto(entry, leg) +
      technicalResponseTimeline(tracking) +
      '<p class="hint">Отметки приложения</p><ul class="handover-marks">' +
      marks.map(mark => '<li>' + mark + '</li>').join('') + '</ul>' + (controls ? '<div class="inline-actions">' + controls + '</div>' : '') + '</li>';
  };
  const content = visible.length ? '<ul class="handover-records">' + visible.map(renderRecord).join('') + '</ul>' :
    '<p class="hint">За предыдущее плечо по борту ' + escapeText(nextAircraft) + ' технических записей в бортжурнале нет.</p>';
  return '<section class="briefing-decision technical-handover" aria-label="Передача технических замечаний"><h3>' +
    (incoming ? 'Передача борта на техпосадке' : 'Передача технических замечаний') + '</h3>' +
    (incoming && !knownCurrent ? '<p class="hint">Показана последняя сохранённая копия.</p>' : '') + content +
    (visible.length ? '<p class="hint">Учебные отметки обмена. Допуск ВС оформляется в техническом журнале.</p>' : '') +
    (incoming && records.length > visible.length ? '<p class="hint">В предыдущем бортжурнале есть записи по другому или неуказанному борту.</p>' : '') +
    (incoming ? '<div class="inline-actions">' + previousJournal + '</div>' : '') + '</section>';
}

document.addEventListener('click', async event => {
  const button = event.target.closest('button[data-tech-action]');
  if (!button || !storageReady) return;
  const { techAction, sourceLeg, entry, revision } = button.dataset;
  const operation = { kind: techAction, leg: Number(sourceLeg), id: entry, previous: Number(revision) };
  button.disabled = true;
  if (teamSession) {
    try { await sendTeamOperation(operation); }
    finally { if (button.isConnected) button.disabled = !teamCanWrite(); }
    return;
  }
  if (!applyTechnicalOperation(activeBriefing(), journeyFor(view.type, operation.leg), view.role, operation, localStamp())) {
    button.disabled = false;
    byId('feedback').textContent = 'Отметка не внесена. Проверьте борт, роль и текущую версию.';
    return;
  }
  await persistCrew();
  render();
  byId('feedback').textContent = 'Отметка о передаче замечания сохранена.';
});
