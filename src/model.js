let legs = [
  { origin: 'Северный', destination: 'Степной', from: 'А', to: 'Б', depart: '08:40', arrive: '12:10', purpose: 'Техническая посадка', release: '06:20' },
  { origin: 'Степной', destination: 'Восточный', from: 'Б', to: 'В', depart: '13:25', arrive: '16:05', purpose: 'Выгрузка в пункте назначения', release: '06:24' },
];

function initialLoad(index) {
  const leg = workspaceAssignment?.legs[index];
  return { revision: 1, mass: leg?.cargo ?? 22400, source: 'Служба загрузки',
    confirmedAt: leg && (index === 0 || workspaceAssignment.actual) ? leg.release : index === 0 ? '06:19' : null };
}

function createState(type = 'il76') {
  const { original } = flightForType(type);
  const versions = legs.map((leg, index) => [{
    number: 1, at: leg.release, aircraft: original, type, load: initialLoad(index), cargoMass: leg.cargo ?? 22400,
    docs: documents(index, leg.release), reason: 'Исходный пакет опубликован',
    detail: 'ЦУП опубликовал учебный комплект для этого плеча.', loadChange: false,
  }]);
  const newDevice = () => ({
    online: true,
    legs: versions.map(history => ({
      snapshot: structuredClone(history[0]),
      checkedAt: workspaceAssignment ? timePlus(history[0].at, 8) : '06:28',
      receivedAt: workspaceAssignment ? timePlus(history[0].at, 8) : '06:28', reviewed: 0, reviewedAt: null,
    })),
  });
  const devices = Object.fromEntries(members(type).map(member => [member.id, newDevice()]));
  return { versions, devices, minute: workspaceAssignment ? timeSinceSix(legs[0].release) + 8 : 28 };
}

// Older demo packets used the same two tail identifiers for all types.
function migrateAircraftDesignation(type, briefing, trips = [], drafts = []) {
  const { original, spare } = flightForType(type);
  if (type === 'il76') return;
  const rename = { 'ДЕМО-01': original, 'ДЕМО-02': spare };
  const packets = briefing ? [
    ...briefing.versions.flat(),
    ...Object.values(briefing.devices).flatMap(device => device.legs.map(leg => leg.snapshot)),
  ] : [];
  const records = [...packets, ...trips.map(trip => trip?.basis), ...drafts.map(draft => draft?.source)];
  for (const record of records) {
    if (!record || !Object.hasOwn(rename, record.aircraft)) continue;
    record.aircraft = rename[record.aircraft];
    if (record.detail) record.detail = record.detail.replace(/ДЕМО-0[12]/g, board => rename[board]);
  }
}

function current(state, index) {
  const history = state.versions[index];
  return history.find(pack => pack.number === state.finalizedPackages?.[index]) ?? history.at(-1);
}
function cached(state, context) { return state.devices[context.role].legs[context.leg].snapshot; }
function briefingModel(state, role, leg) {
  const dispatch = role === 'ground';
  const latest = current(state, leg);
  const device = state.devices[role];
  const receipt = device?.legs[leg];
  const pack = dispatch ? latest : receipt.snapshot;
  return {
    dispatch, device, receipt, pack, latest,
    old: !dispatch && device.online && pack.number !== latest.number,
    loadUpdate: !dispatch && device.online && pack.number === latest.number && pack.load?.confirmedAt !== latest.load?.confirmedAt,
    stationAccepted: stationAcceptance(latest, state.devices.captain.legs[leg]),
  };
}

const stationUld = { id: 'DEMO-ULD-04', mass: 900 };
const stationReviewDocs = ['notoc', 'performance'];

function canStartStationChange(pack, leg) {
  return pack.type === 'b747' && leg === 1 && pack.load?.mass === 22400 && !pack.loadChange &&
    pack.docs.some(doc => doc.id === 'ofp' && doc.status === 'issued');
}

function stationDocsIssued(pack) {
  return stationReviewDocs.every(id => pack.docs.some(doc => doc.id === id && doc.status === 'issued'));
}

function canReleaseOfp(pack) {
  return pack.docs.some(doc => doc.id === 'ofp' && doc.status === 'review-needed') &&
    (!pack.stationChange || stationDocsIssued(pack)) &&
    (pack.aircraft === flightForType(pack.type).original || Boolean(pack.load?.confirmedAt));
}

function canReleaseReplacementDocs(pack) {
  return pack.aircraft === flightForType(pack.type).spare && pack.docs.some(doc => doc.id === 'ofp' && doc.status === 'withdrawn');
}

function stationLoadKey(pack) {
  if (!pack.stationChange || !pack.load?.confirmedAt || !stationDocsIssued(pack)) return null;
  return JSON.stringify([pack.aircraft, pack.stationChange.at, pack.load.revision, pack.load.confirmedAt,
    ...stationReviewDocs.map(id => pack.docs.find(doc => doc.id === id).version)]);
}

function stationAcceptance(pack, receipt) {
  const key = stationLoadKey(pack);
  return key && receipt.stationAcceptance?.key === key ? receipt.stationAcceptance : null;
}

function canAcceptStationLoad(model, role) {
  return role === 'captain' && model.device.online && !model.old && !model.loadUpdate &&
    Boolean(stationLoadKey(model.pack)) && !model.stationAccepted;
}

function canConfirmLoad(pack) {
  return Boolean(pack.load && !pack.load.confirmedAt && pack.docs.some(doc => doc.id === 'lir' && doc.status === 'issued'));
}

function nextTime(state) {
  state.minute += 2;
  return timePlus('06:00', state.minute);
}

function apply(state, action, context) {
  const { leg, role } = context;
  const latest = current(state, leg);
  if (role === 'ground') {
    if (state.finalizedPackages?.[leg]) return false;
    const { original, spare } = flightForType(latest.type);
    if (action === 'replace-aircraft' && latest.aircraft === original) {
      if (leg === 1) state.minute = Math.max(state.minute, timeSinceSix(legs[0].arrive));
      const time = nextTime(state);
      state.versions.forEach((history, index) => {
        if (index < leg || state.finalizedPackages?.[index]) return;
        const previous = current(state, index);
        if (previous.aircraft !== original) return;
        const docs = previous.docs.map(doc => {
          return doc.bound ? { ...doc, status: 'withdrawn', at: time } : { ...doc };
        });
        history.push({
          ...previous, number: previous.number + 1, at: time, aircraft: spare, load: null, docs,
          reason: 'Замена борта на плече ' + (index + 1),
          detail: 'Борт ' + original + ' заменён на ' + spare + '. Документы, выпущенные для прежнего борта, отозваны.',
          loadChange: false, stationChange: null,
        });
      });
      return true;
    }
    if (action === 'release-replacement-docs' && canReleaseReplacementDocs(latest)) {
      const time = nextTime(state);
      const docs = latest.docs.map(doc => {
        if (doc.id === 'ofp') return { ...doc, status: 'review-needed' };
        if (!doc.bound) return doc;
        return { ...doc, version: doc.version + 1, at: time, status: doc.id === 'loadcheck' ? 'pending' : 'issued' };
      });
      const revision = docs.find(doc => doc.id === 'loadsheet').version;
      const load = { revision, mass: latest.cargoMass, source: 'Служба загрузки', confirmedAt: null };
      state.versions[leg].push({ ...latest, number: latest.number + 1, at: time, docs, load,
        reason: 'Перевыпущены документы для нового борта',
        detail: 'Учебные документы выпущены для борта ' + latest.aircraft + '. Остались подтверждение фактической загрузки и выпуск OFP.' });
      return true;
    }
    const station = action === 'station-change' && canStartStationChange(latest, leg);
    if (station || (action === 'load-revision' && !latest.loadChange && !canReleaseReplacementDocs(latest))) {
      if (station) state.minute = Math.max(state.minute, timeSinceSix(legs[0].arrive));
      const time = nextTime(state);
      const oldSheet = latest.docs.find(doc => doc.id === 'loadsheet');
      const revision = oldSheet.version + 1;
      const load = { revision, mass: station ? latest.cargoMass - stationUld.mass : 21500,
        source: 'Служба загрузки', confirmedAt: null };
      const stationChange = station ? { at: time, massBefore: latest.cargoMass } : null;
      const docs = latest.docs.map(doc => {
        if (doc.id === 'ofp' && doc.status === 'issued') return { ...doc, status: 'review-needed' };
        if (station && stationReviewDocs.includes(doc.id)) return { ...doc, status: 'review-needed' };
        if (doc.id === 'loadcheck' && doc.status !== 'withdrawn') {
          return { ...doc, version: doc.version + 1, at: time, status: 'pending' };
        }
        if (doc.id === 'loadsheet' || (['lir', 'manifest', 'awb'].includes(doc.id) && doc.status === 'issued')) {
          return { ...doc, version: doc.version + 1, at: time, status: 'issued' };
        }
        return { ...doc };
      });
      const detail = station ? 'Служба загрузки сообщила о снятии ' + stationUld.id + '. Масса груза уменьшилась на ' + kg(stationUld.mass) + '.' :
        latest.load ? 'Плановая масса груза изменена с 22 400 до 21 500 кг.' :
        'Ведомость для борта ' + latest.aircraft + ' выпущена с плановой массой груза 21 500 кг.';
      state.versions[leg].push({
        ...latest, number: latest.number + 1, at: time, load, cargoMass: load.mass, docs, loadChange: true, stationChange,
        reason: station ? 'Позднее изменение загрузки на техпосадке' : 'Выпущена новая загрузочная ведомость',
        detail,
      });
      return true;
    }
    if (action === 'release-station-docs' && latest.stationChange && !stationDocsIssued(latest)) {
      const time = nextTime(state);
      const docs = latest.docs.map(doc => stationReviewDocs.includes(doc.id) ?
        { ...doc, version: doc.version + 1, at: time, status: 'issued' } : doc);
      state.versions[leg].push({
        ...latest, number: latest.number + 1, at: time, docs,
        reason: 'Перевыпущены документы после снятия ULD',
        detail: 'В брифинге доступны новая редакция NOTOC и обновлённые исходные данные для взлётного расчёта.',
      });
      return true;
    }
    if (action === 'release-ofp' && canReleaseOfp(latest)) {
      const previousOfp = latest.docs.find(doc => doc.id === 'ofp');
      const time = nextTime(state);
      const docs = latest.docs.map(doc => doc === previousOfp ?
        { ...doc, version: doc.version + 1, at: time, status: 'issued' } : { ...doc });
      state.versions[leg].push({
        ...latest, number: latest.number + 1, at: time, docs,
        reason: 'Выпущена новая редакция учебного OFP',
        detail: 'ЦУП повторно выпустил учебный OFP после сверки загрузки. Расчётные параметры сценария сохранены.',
      });
      return true;
    }
    if (action === 'confirm-load' && canConfirmLoad(latest)) {
      latest.load.confirmedAt = nextTime(state);
      latest.docs = latest.docs.map(doc => doc.id === 'loadcheck' ? {
        ...doc, version: doc.version + 1, at: latest.load.confirmedAt, status: 'issued',
      } : doc);
      return true;
    }
    return false;
  }

  const device = state.devices[role];
  if (!device) return false;
  const receipt = device.legs[leg];
  if (action === 'offline' || action === 'online') {
    device.online = action === 'online';
    return true;
  }
  if (!device.online) return false;
  if (action === 'sync') {
    const time = nextTime(state);
    if (receipt.snapshot.number !== latest.number) receipt.receivedAt = time;
    receipt.snapshot = structuredClone(latest);
    receipt.checkedAt = time;
    return true;
  }
  if (action === 'accept-station-load' && canAcceptStationLoad(briefingModel(state, role, leg), role)) {
    receipt.stationAcceptance = { key: stationLoadKey(latest), at: nextTime(state) };
    return true;
  }
  if (action === 'review' && receipt.snapshot.number === latest.number && receipt.reviewed !== latest.number) {
    receipt.reviewed = latest.number;
    receipt.reviewedAt = nextTime(state);
    return true;
  }
  return false;
}

function timeSinceSix(time) {
  const [hour, minute] = time.split(':').map(Number);
  return (hour - 6) * 60 + minute;
}
