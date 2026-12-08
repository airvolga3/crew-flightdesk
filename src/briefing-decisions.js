const newBriefingDecision = () => ({ assignment: null, confirmations: [] });
const briefingDecisions = Object.fromEntries(Object.keys(fleet).map(type => [
  type, legs.map(newBriefingDecision),
]));
let sharedFlight = null;
const decisionsFor = type => sharedFlight?.type === type ? sharedFlight.decisions : briefingDecisions[type];
const pilotRoles = ['captain', 'firstOfficer'];

function assignPilotDuties(type, leg, actor, pf, at, decisions = decisionsFor(type)) {
  const decision = decisions?.[leg];
  if (!decision || actor !== 'captain' || !pilotRoles.includes(pf) || decision.assignment?.pf === pf) return false;
  const pm = pilotRoles.find(role => role !== pf);
  decision.assignment = { pf, pm, at, revision: (decision.assignment?.revision ?? 0) + 1 };
  return true;
}

function pilotDuty(type, leg, role, decisions = decisionsFor(type)) {
  const assignment = decisions?.[leg]?.assignment;
  if (assignment?.pf === role) return 'PF';
  if (assignment?.pm === role) return 'PM';
  return null;
}

function ofpDocument(pack) { return pack.docs.find(doc => doc.id === 'ofp'); }

function ofpKey(pack, leg) {
  const ofp = ofpDocument(pack);
  return JSON.stringify([pack.type, leg, pack.aircraft, pack.number, ofp?.version, ofp?.at, ofp?.status,
    pack.load?.revision ?? null, pack.cargoMass]);
}

function currentOfpConfirmation(pack, leg, decisions = decisionsFor(pack.type)) {
  if (ofpDocument(pack)?.status !== 'issued') return null;
  const key = ofpKey(pack, leg);
  return decisions[leg].confirmations.findLast(record => record.key === key) ?? null;
}

function mayConfirmOfp(model, actor) {
  return actor === 'captain' && model.device?.online && !model.old && !model.loadUpdate &&
    ofpDocument(model.pack)?.status === 'issued' && (!model.pack.stationChange || model.stationAccepted);
}

function confirmBriefingOfp(model, leg, actor, openKey, at, decisions = decisionsFor(model.pack.type)) {
  if (!mayConfirmOfp(model, actor) || openKey !== ofpKey(model.pack, leg) ||
      currentOfpConfirmation(model.pack, leg, decisions)) return false;
  const { pack } = model;
  decisions[leg].confirmations.push({
    key: openKey, actor, at, aircraft: pack.aircraft, package: pack.number, revision: ofpDocument(pack).version,
  });
  return true;
}

function pfPmSection(type, leg) {
  const assignment = decisionsFor(type)[leg].assignment;
  const card = (code, description, role) => '<div><dt>' + code + ' · ' + description + '</dt><dd>' +
    (role ? memberName(type, role) : 'Уточняется на брифинге') + '</dd>' +
    (role ? '<span>' + (role === 'captain' ? 'КВС' : 'Второй пилот') + '</span>' : '') + '</div>';
  const form = view.role === 'captain' && !workspaceReadOnly ?
    '<form class="ops-form pf-pm-form" id="assign-pilot-duties"><label>PF · кто пилотирует<select name="pilot" required>' +
    '<option value="">Выберите КВС или второго пилота</option>' +
    pilotRoles.map(role => '<option value="' + role + '"' + (assignment?.pf === role ? ' selected' : '') + '>' +
      memberLabel(type, role) + '</option>').join('') + '</select></label>' +
    '<p class="hint">PM · контролирует <output name="monitoring">' + (assignment ? memberName(type, assignment.pm) : 'после выбора PF') +
    '</output></p><button type="submit" class="action primary"' + (storageReady && teamCanWrite() ? '' : ' disabled') + '>Записать распределение PF/PM</button></form>' : '';
  return '<section class="briefing-decision pf-pm-section" id="pilot-roles" tabindex="-1" aria-labelledby="pilot-roles-title">' +
    '<h3 id="pilot-roles-title">PF/PM · плечо ' + (leg + 1) + '</h3>' +
    '<dl class="pf-pm-pair">' + card('PF', 'пилотирует', assignment?.pf) +
    card('PM', 'контролирует', assignment?.pm) + '</dl>' +
    (assignment ? '<p class="hint">Распределение записал КВС · ' + shortUTC(assignment.at) + ' UTC</p>' :
      '<p class="hint">Состав экипажа назначает штаб. На брифинге КВС записывает распределение функций на этом плече.</p>') +
    form + '</section>';
}

function updatePilotMonitoring(form) {
  const pf = form.elements.pilot.value;
  const pm = pilotRoles.find(role => role !== pf);
  form.elements.monitoring.value = pilotRoles.includes(pf) ? memberName(view.type, pm) : 'после выбора PF';
}

function ofpConfirmationSection(model, leg, inDocument = false) {
  const { pack } = model;
  const doc = ofpDocument(pack);
  const record = currentOfpConfirmation(pack, leg);
  const last = decisionsFor(pack.type)[leg].confirmations.at(-1);
  const offline = !model.dispatch && !model.device.online;
  const stale = model.old || model.loadUpdate;
  const approved = record && !stale;
  const label = stale ? 'Пакет требует синхронизации' : doc.status !== 'issued' ?
    'Ожидается выпущенный OFP' : pack.stationChange && !model.stationAccepted ?
    'Ожидается сверка комплекта загрузки КВС' : approved ? (offline ? 'Подтверждён в сохранённой копии' : 'Подтверждён КВС') :
    last ? 'Требуется новое подтверждение' : 'Ожидается подтверждение КВС';
  const stamped = approved ? 'КВС · ' + memberName(pack.type, record.actor) + ' · ' + shortUTC(record.at) + ' UTC' :
    last ? 'Предыдущее подтверждение · пакет ' + ver(last.package) + ' · OFP ред. ' + last.revision +
      ' · ' + last.aircraft + ' · ' + shortUTC(last.at) + ' UTC' : '';
  const control = inDocument ? '' : '<button type="button" class="action" data-doc="ofp">Открыть OFP</button>';
  return '<section class="briefing-decision ofp-decision" aria-label="Подтверждение OFP"><h3>Подтверждение OFP</h3>' +
    '<p class="hint">Плечо ' + (leg + 1) + ' · пакет ' + ver(pack.number) + ' · OFP ред. ' + doc.version + ' · ' +
    pack.aircraft + '</p><strong class="' + (approved ? 'ofp-confirmed' : '') + '">' + label + '</strong>' +
    (stamped ? '<p class="hint">' + stamped + '</p>' : '') +
    (offline && inDocument ? '<p class="hint">Для новой отметки КВС нужна связь с ЦУП.</p>' : '') +
    (control ? '<div class="inline-actions">' + control + '</div>' : '') + '</section>';
}

function savePilotDuties(form) {
  if (!storageReady || !teamCanWrite() || view.phase !== 'briefing' || view.tab !== 'overview' || !form.reportValidity()) return;
  if (teamSession) {
    void sendTeamOperation({ kind: 'assignment', leg: view.leg, pf: form.elements.pilot.value,
      previous: decisionsFor(view.type)[view.leg].assignment?.revision ?? 0 });
    return;
  }
  if (!assignPilotDuties(view.type, view.leg, view.role, form.elements.pilot.value, new Date().toISOString())) return;
  render();
  byId('assign-pilot-duties').querySelector('button').focus({ preventScroll: true });
  byId('feedback').textContent = 'Распределение PF/PM для этого плеча записано.';
  void persistCrew();
}

function saveOfpConfirmation() {
  const dialog = byId('document-dialog');
  if (!storageReady || !teamCanWrite() || !dialog.open) return;
  const model = details();
  if (teamSession) {
    void sendTeamOperation({ kind: 'ofp', leg: view.leg, key: dialog.dataset.ofpKey });
    return;
  }
  if (!confirmBriefingOfp(model, view.leg, view.role, dialog.dataset.ofpKey, new Date().toISOString())) {
    renderDocument('ofp');
    return;
  }
  render();
  renderDocument('ofp');
  dialog.querySelector('form button').focus({ preventScroll: true });
  byId('feedback').textContent = 'КВС подтвердил актуальный OFP.';
  void persistCrew();
}
