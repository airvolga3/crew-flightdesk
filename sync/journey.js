const journeyOperations = new Set(['journal', 'journey-actual', 'journey-debrief', 'journey-close', 'journey-receive']);
const journalLimit = 80;
const journeyEditLimit = 50;
const journalIdPattern = /^[a-zA-Z0-9-]{12,64}$/;

function newSharedJourney() {
  return { ...newJourney(), revision: 0, closed: null, receipt: null };
}

function confirmedJourneyBasis(room, leg) {
  const confirmation = room.decisions[leg].confirmations.at(-1);
  const used = confirmation && room.briefing.versions[leg].find(pack => ofpKey(pack, leg) === confirmation.key);
  return used ? makeBasis(used, leg) : null;
}

function recordSharedJournal(trip, operation, leg, stamp) {
  const { id, values, photo } = operation;
  if (typeof id !== 'string' || !journalIdPattern.test(id) || !values || typeof values !== 'object') return false;
  const row = readJournal(values, leg);
  const existing = trip.entries.find(entry => entry.id === id);
  if (existing) return existing.actor === stamp.actor &&
    Object.entries(row).every(([key, value]) => existing[key] === value) &&
    existing.category === row.category && existing.photo === photo &&
    (operation.package === undefined || existing.package === stamp.package) ? 'unchanged' : false;
  if (trip.closed) throw new Error('Плечо передано в ЦУП. Новая запись осталась на вашем устройстве.');
  if (trip.entries.length >= journalLimit) throw new Error('Достигнут предел учебного бортжурнала. Запись осталась на вашем устройстве.');
  trip.entries.push({ ...row, id, actor: stamp.actor, author: stamp.author, enteredAt: stamp.at,
    ...(photo ? { photo } : {}),
    ...(stamp.aircraft ? { aircraft: stamp.aircraft, package: stamp.package } : {}) });
  return true;
}

function applyJourneyOperation(room, actor, operation, at) {
  const { kind, leg } = operation;
  const trip = room.journeys[leg];
  if (kind === 'journey-receive') {
    if (actor !== 'ground' || !trip.closed || trip.closed.revision !== operation.revision) return false;
    if (trip.receipt) return 'unchanged';
    trip.receipt = { actor, at, revision: trip.closed.revision };
    return true;
  }
  if (actor === 'ground') return false;
  const author = memberLabel(room.type, actor);
  if (kind === 'journal') {
    const stamp = { actor, at, author };
    if (operation.values?.kind === 'tech' && operation.package !== undefined) {
      const briefing = room.briefing;
      const seen = briefing.devices[actor].legs[leg].snapshot.number;
      const used = briefing.versions[leg].find(pack => pack.number === operation.package);
      if (!used || used.number > seen && used.number !== trip.basis?.version) {
        throw new Error('Проверьте борт и редакцию пакета в технической записи.');
      }
      stamp.aircraft = used.aircraft;
      stamp.package = used.number;
    }
    const result = recordSharedJournal(trip, operation, leg, stamp);
    if (result === true) {
      trip.revision++;
      trip.updated = { name: author, at };
    }
    return result;
  }
  if (!pilotRoles.includes(actor) || operation.previous !== trip.revision) return false;
  if (kind === 'journey-close' && actor === 'captain') {
    if (trip.closed) return 'unchanged';
    const latest = current(room.briefing, leg);
    if (latest.stationChange && !currentOfpConfirmation(latest, leg, room.decisions)) {
      throw new Error('Для передачи второго плеча подтвердите OFP после изменения загрузки.');
    }
    const basis = latest.stationChange ? makeBasis(latest, leg) : trip.basis || confirmedJourneyBasis(room, leg);
    if (!basis) throw new Error('Для передачи нужен OFP, подтверждённый КВС.');
    if (actualTimes.some(([key]) => !trip.actual[key]) || trip.actual.takeoffFuel == null || trip.actual.landingFuel == null) {
      throw new Error('Перед передачей внесите четыре времени движения и топливо на взлёте и посадке.');
    }
    trip.basis = basis;
    trip.closed = { actor, at, revision: trip.revision };
    return true;
  }
  if (trip.closed) throw new Error('Плечо уже передано в ЦУП. Итог зафиксирован.');
  if (kind === 'journey-actual') {
    if (!operation.values || typeof operation.values !== 'object') return false;
    const next = readActual(operation.values);
    const fields = [...actualTimes, ...actualNumbers].filter(([key]) => (trip.actual[key] ?? null) !== next[key]);
    if (!fields.length) return 'unchanged';
    const changes = trip.actualChanges ??= [];
    if (changes.length >= journeyEditLimit) throw new Error('Достигнут предел изменений факта учебного плеча.');
    changes.push({ author, at, fields: fields.map(([key, label]) => ({ label, prior: trip.actual[key] ?? null, next: next[key] })) });
    trip.actual = next;
    trip.basis ||= confirmedJourneyBasis(room, leg);
  } else if (kind === 'journey-debrief') {
    if (typeof operation.text !== 'string') return false;
    const text = cleanNote(operation.text, 1600);
    if (text === trip.debrief) return 'unchanged';
    trip.debrief = text;
  } else return false;
  trip.updated = { name: author, at };
  trip.revision++;
  return true;
}
