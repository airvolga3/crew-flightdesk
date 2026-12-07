function teamRecordScope(session) {
  return 'team-flight:' + session.id + ':' + session.role + ':';
}

function writeTeamRecord(key, value) {
  if (!crewDatabase) return Promise.reject(new Error('Хранилище устройства недоступно.'));
  return new Promise((resolve, reject) => {
    const transaction = crewDatabase.transaction('state', 'readwrite');
    const store = transaction.objectStore('state');
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error || new Error('Запись не сохранилась на устройстве.'));
    if (value) store.put(value, key);
    else store.delete(key);
  });
}

async function loadTeamJournal(session) {
  const prefix = teamRecordScope(session) + 'journal:';
  try {
    if (crewDatabase) {
      const range = IDBKeyRange.bound(prefix, prefix + '\uffff');
      session.journalQueue = await crewReadAll('state', range);
    }
  } catch {
    session.journalStoreFault = true;
  }
  if (teamSession !== session) return;
  session.journalReady = true;
  if (view.phase === 'airborne' || view.phase === 'review') updateTeamView();
  void flushTeamJournal(session);
}

async function queueTeamJournal(operation) {
  const session = teamSession;
  if (!session?.journalReady) throw new Error('Подождите загрузки очереди записей.');
  if (session.journalQueue.length >= 40) throw new Error('В очереди уже 40 записей. Дождитесь отправки.');
  const key = teamRecordScope(session) + 'journal:' + operation.id;
  const item = { key, operation, queuedAt: new Date().toISOString() };
  try {
    if (session.journalStoreFault) throw new Error('Хранилище устройства недоступно.');
    await writeTeamRecord(key, item);
  } catch {
    if (teamSession !== session || !teamCanWrite()) throw new Error('Запись не сохранена. Проверьте связь и хранилище устройства.');
    const response = await sendTeamOperation(operation);
    if (response?.status !== 200) throw new Error(response?.body?.error || 'Сервер не подтвердил запись.');
    return 'Запись принята сервером.';
  }
  session.journalQueue.push(item);
  if (teamSession === session) setTimeout(() => { void flushTeamJournal(session); }, 0);
  return 'Запись сохранена на устройстве и ждёт отправки.';
}

function pendingTeamJournal(leg) {
  return teamSession?.journalQueue?.filter(item => item.operation.leg === leg) ?? [];
}

async function flushTeamJournal(session) {
  if (teamSession !== session || !session.journalReady || session.flushing || !teamCanWrite()) return;
  session.flushing = true;
  try {
    while (teamSession === session && teamCanWrite()) {
      const item = session.journalQueue.find(entry => !entry.error);
      if (!item) break;
      const response = await sendTeamOperation(item.operation, { quiet: true });
      if (!response || response.body?.retryable || ![200, 400, 409, 413].includes(response.status)) break;
      if (response.status === 200) {
        session.journalQueue = session.journalQueue.filter(entry => entry.key !== item.key);
        try { await writeTeamRecord(item.key, null); } catch { /* The same event ID is safe to retry. */ }
        if (teamSession === session && view.phase === 'airborne') teamMessage('Запись появилась в общем бортжурнале.');
      } else {
        item.error = response.body?.error || 'Сервер отклонил запись. Она сохранена на устройстве.';
        try { await writeTeamRecord(item.key, item); } catch { /* Keep the rejected entry available in this tab. */ }
      }
      if (teamSession === session && ['airborne', 'review'].includes(view.phase)) updateTeamView();
    }
  } finally {
    session.flushing = false;
  }
}

function pendingJournalSection(leg) {
  const pending = pendingTeamJournal(leg);
  if (!pending.length) return '';
  return '<h3>Записи на этом устройстве</h3><ol class="timeline">' + pending.map(item => {
    const { values } = item.operation;
    return '<li><strong>' + journalEntryLabel(values) + ' · ' + shortUTC(values.at) + ' UTC</strong><p>' +
      escapeText(item.error || 'Ожидает отправки') + '</p>' + (values.point ? '<p>Точка ' + escapeText(points[values.point]?.name) + '</p>' : '') +
      (values.fuel == null ? '' : '<p>Остаток ' + kg(values.fuel) + '</p>') +
      (values.note ? '<p>' + escapeText(values.note) + '</p>' : '') +
      technicalEntryPhoto(item.operation, leg) + '</li>';
  }).join('') + '</ol>';
}

async function saveSharedJourneyForm(form, kind, leg, values, trip, photoData) {
  const session = teamSession;
  const isCurrent = () => teamSession === session && view.leg === leg;
  if (kind === 'journal') {
    const row = readJournal(values, leg);
    const source = row.kind === 'tech' ? { package: trip.basis?.version ?? details().pack.number } : {};
    const message = await queueTeamJournal({ kind: 'journal', leg, id: localId(), values: row, ...source, ...(photoData ? { photoData } : {}) });
    if (isCurrent()) {
      const currentForm = document.querySelector('[data-form="journal"]');
      if (currentForm) delete currentForm.dataset.unsaved;
      updateTeamView();
      teamMessage(message);
    }
    return;
  }
  if (!teamCanWrite()) throw new Error('Для записи факта или комментария нужна связь с сервером.');
  const previous = Number(form.dataset.revision);
  if (previous !== trip.revision) throw new Error('Откройте свежие общие данные перед сохранением.');
  const operation = kind === 'actual' ? { kind: 'journey-actual', package: Number(form.dataset.package), values: readActual(values) } :
    { kind: 'journey-debrief', text: cleanNote(values.debrief, 1600) };
  const response = await sendTeamOperation({ ...operation, leg, previous }, {
    onSuccess() {
      if (!isCurrent()) return;
      const currentForm = document.querySelector('[data-form="' + kind + '"]');
      if (currentForm && [...new FormData(currentForm)].every(([name, value]) => value === values[name])) {
        delete currentForm.dataset.unsaved;
      }
    },
  });
  if (!response) throw new Error('Сервер не подтвердил запись. Дождитесь восстановления связи.');
}
