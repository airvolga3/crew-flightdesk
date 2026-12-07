const technicalOperations = new Set(['technical-send', 'technical-receive', 'technical-read']);

function aircraftForTechnicalEntry(briefing, trip, leg, entry) {
  if (entry.aircraft) return entry.aircraft;
  if (trip.basis?.aircraft) return trip.basis.aircraft;
  const history = briefing.versions[leg];
  const aircraft = history[0].aircraft;
  return history.every(pack => pack.aircraft === aircraft) ? aircraft : null;
}

function technicalRecords(briefing, trip, leg) {
  return trip.entries.filter(entry => entry.kind === 'tech').map(entry => ({
    entry,
    aircraft: aircraftForTechnicalEntry(briefing, trip, leg, entry),
    tracking: briefing.technical?.[leg]?.[entry.id] ?? { revision: 0 },
  }));
}

function applyTechnicalOperation(briefing, trip, actor, operation, at) {
  const { kind, id, leg, previous } = operation;
  if (!technicalOperations.has(kind) || (kind === 'technical-read' ? actor !== 'captain' : actor !== 'ground')) return false;
  const record = technicalRecords(briefing, trip, leg).find(item => item.entry.id === id);
  if (!record?.aircraft || record.tracking.revision !== previous) return false;
  const next = { ...record.tracking };
  const stamp = { actor, at };
  if (kind === 'technical-send' && !next.sent) {
    next.sent = stamp;
    next.revision++;
  } else if (kind === 'technical-receive' && next.sent && !next.received) {
    next.received = stamp;
    next.revision++;
  } else if (kind === 'technical-read' && legs[leg + 1] && next.sent && next.review?.revision !== next.revision) {
    const model = briefingModel(briefing, actor, leg + 1);
    if (!model.device.online || model.old || model.pack.aircraft !== record.aircraft) return false;
    next.review = { ...stamp, revision: next.revision, package: model.pack.number };
  } else return false;
  const tracking = briefing.technical ??= legs.map(() => ({}));
  tracking[leg][id] = next;
  return true;
}
