function archiveSource(item) {
  return item.aircraft + ' · пакет v' + item.package + ' · ' + item.author + ' · ' + shortUTC(item.created) + ' UTC';
}

function sharedArchiveReport(index) {
  const records = sharedFlight?.archives?.[index] ?? [];
  return records.map(item => {
    const prior = records.find(record => record.id === item.replaces);
    return '<li>' + escapeText(item.name) + ' · ' + archiveKinds[item.category] + ' · ' + escapeText(archiveSource(item)) +
      (item.afterClosure ? ' · дополнение после передачи итогов' : '') +
      (prior ? ' · уточняет «' + escapeText(prior.name) + '»' : '') + (item.note ? '<p>' + escapeText(item.note) + '</p>' : '') + '</li>';
  }).join('');
}

function sharedArchivePane(model, index) {
  const records = sharedFlight.archives?.[index] ?? [];
  const names = new Map(records.map(item => [item.id, item.name]));
  const superseded = new Set(records.map(item => item.replaces));
  const revisions = Object.fromEntries(records.filter(item => !superseded.has(item.id)).map(item => [item.id,
    escapeText(archiveKinds[item.category] + ' · ' + item.name)]));
  const closed = Boolean(journeyFor(view.type, index).closed);
  const ready = storageReady && teamCanWrite() && !model.old;
  const list = records.length ? '<ul class="file-list">' + [...records].reverse().map(item => {
    const status = [item.afterClosure ? 'Дополнение после передачи итогов' : '',
      superseded.has(item.id) ? 'Есть уточнённая редакция' : '', item.replaces ? 'Уточняет «' + names.get(item.replaces) + '»' : '',
    ].filter(Boolean).join(' · ');
    return '<li><div><strong>' + escapeText(item.name) + '</strong><small>' + archiveKinds[item.category] + ' · ' +
      Math.max(1, Math.round(item.size / 1024)) + ' КБ · ' + escapeText(archiveSource(item)) + '</small>' +
      (status ? '<p class="hint">' + escapeText(status) + '</p>' : '') + (item.note ? '<p>' + escapeText(item.note) + '</p>' : '') +
      '</div><button type="button" class="action" data-shared-file="' + item.id + '" aria-label="Открыть оригинал · ' + escapeText(item.name) +
      '"' + (teamSession.connected ? '' : ' disabled') + '>Открыть</button></li>';
  }).join('') + '</ul>' : '<p class="hint">На этом плече ещё нет общих оригиналов.</p>';
  let upload = '';
  if (!closed || (model.dispatch && Object.keys(revisions).length)) {
    const formats = Object.keys(safeFileTypes).map(extension => '.' + extension).join(',');
    const correction = Object.keys(revisions).length ? choose('replaces', 'Уточняет оригинал', revisions,
      closed ? 'Выберите оригинал' : 'Новый оригинал') : '';
    const label = closed ? 'Добавить уточнение' : 'Добавить в общий архив';
    upload = '<form class="ops-form" data-form="shared-attachment" data-team-draft data-package="' + model.pack.number + '">' +
      '<div class="input-grid">' + choose('category', 'Раздел общего архива', archiveKinds) + correction +
      '<label>Файл оригинала<input type="file" name="original" accept="' + formats + '"></label>' +
      '<label>Сфотографировать оригинал<input type="file" name="scan" accept="image/*" capture="environment"></label></div>' +
      textarea('note', 'Примечание или причина уточнения', '', 500) + '<p class="hint">Приложите один учебный PDF или скан до 10 МБ.</p>' +
      (ready ? submit(label) : '<button type="submit" class="action primary" disabled>' + label + '</button>') + closeDraft + formMessage + '</form>';
  }
  return '<section class="ops-section" aria-labelledby="shared-archive-title"><h3 id="shared-archive-title">Оригиналы общего рейса</h3>' +
    (!teamSession.connected ? '<p class="hint">Открытие и загрузка общих оригиналов доступны после восстановления связи.</p>' : '') +
    (model.old ? '<p class="hint">Перед загрузкой синхронизируйте действующий пакет.</p>' : '') +
    (closed ? '<p class="hint">Плечо передано в ЦУП. Предыдущие редакции доступны для просмотра.</p>' : '') + upload + list + '</section>';
}

const sharedArchiveUrl = (session, leg, id) => teamApi + '/v1/rooms/' + session.id + '/attachments/' + leg + '/' + encodeURIComponent(id);

async function saveSharedAttachment(form) {
  const session = teamSession;
  if (!session || !teamCanWrite() || form.dataset.uploading || !canUseFlightArchive(view.type, view.role)) return;
  const leg = view.leg;
  const submitButton = form.querySelector('button[type=submit]');
  const model = details();
  try {
    const { original, scan, category, replaces, note } = form.elements;
    const file = original.files[0] ?? scan.files[0];
    if (!file) throw new Error('Выберите оригинал документа.');
    const mime = archiveMime(file.name);
    if (!mime || !file.size || file.size > archiveFileLimit) throw new Error('Выберите PDF или изображение до 10 МБ.');
    if (Number(form.dataset.package) !== model.latest.number || model.old) throw new Error('Синхронизируйте пакет и откройте общую форму заново.');
    const meta = { name: file.name, category: category.value, note: note.value, package: Number(form.dataset.package), replaces: replaces?.value || null };
    const trip = journeyFor(view.type, leg);
    if (trip.closed && !meta.replaces) throw new Error('Выберите оригинал, который нужно уточнить.');
    if (meta.replaces && !meta.note.trim()) throw new Error('Укажите причину уточнения.');
    const id = form.dataset.entryId ||= localId();
    form.dataset.uploading = 'true';
    submitButton.disabled = true;
    session.sending = true;
    renderTeamStatus();
    badgeStatus(form, 'Загружаем оригинал…');
    const response = await fetch(sharedArchiveUrl(session, leg, id), {
      method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(60000),
      headers: { Authorization: 'Bearer ' + session.token, 'Content-Type': mime,
        'X-Flightdesk-Attachment': encodeURIComponent(JSON.stringify(meta)) }, body: file,
    });
    if (teamSession !== session) return;
    const snapshot = await response.json();
    session.sending = false;
    if (response.status === 401 || response.status === 403) { leaveTeam(snapshot.error); return; }
    if (!response.ok) {
      if (snapshot.flight) applyTeamSnapshot(session, snapshot, true);
      throw new Error(snapshot.error || 'Сервер не подтвердил загрузку.');
    }
    delete form.dataset.unsaved;
    applyTeamSnapshot(session, snapshot, true);
    teamMessage('Оригинал добавлен в общий архив.');
  } catch (error) {
    badgeStatus(form, error instanceof TypeError || error.name === 'TimeoutError' ? 'Проверьте связь и повторите загрузку этого файла.' : error.message);
  } finally {
    delete form.dataset.uploading;
    session.sending = false;
    if (submitButton.isConnected) submitButton.disabled = !teamCanWrite();
    if (teamSession === session) { renderTeamStatus(); scheduleTeamPoll(); }
  }
}

async function openSharedAttachment(id, leg) {
  const session = teamSession;
  const item = sharedFlight?.archives?.[leg]?.find(record => record.id === id);
  if (!session || !item) return;
  await presentAttachment(item, archiveKinds[item.category] + ' · ' + archiveSource(item), async () => {
    const response = await fetch(sharedArchiveUrl(session, leg, id), { headers: { Authorization: 'Bearer ' + session.token },
      credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error('Общий оригинал сейчас недоступен. Проверьте связь и приглашение.');
    return response.blob();
  });
}

document.addEventListener('change', event => {
  const field = event.target;
  const form = field.form;
  if (!form || !['attachment', 'shared-attachment'].includes(form.dataset.form)) return;
  form.dataset.unsaved = '';
  if (form.dataset.form !== 'shared-attachment') return;
  delete form.dataset.entryId;
  if (field.type === 'file' && field.files.length) form.elements[field.name === 'original' ? 'scan' : 'original'].value = '';
  if (field.name === 'replaces' && field.value) {
    const previous = sharedFlight.archives[view.leg].find(item => item.id === field.value);
    if (previous) form.elements.category.value = previous.category;
  }
});

document.addEventListener('input', event => {
  if (event.target.form?.dataset.form === 'shared-attachment') delete event.target.form.dataset.entryId;
});
