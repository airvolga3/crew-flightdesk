const newBriefingDecision = () => ({ assignment: null, confirmations: [] });
const briefingDecisions = Object.fromEntries(Object.keys(fleet).map(type => [
  type, legs.map(newBriefingDecision),
]));
const pilotRoles = ['captain', 'firstOfficer'];

function assignPilotDuties(type, leg, actor, pf, at) {
  const decision = briefingDecisions[type]?.[leg];
  if (!decision || actor !== 'captain' || !pilotRoles.includes(pf) || decision.assignment?.pf === pf) return false;
  const pm = pilotRoles.find(role => role !== pf);
  decision.assignment = { pf, pm, at, revision: (decision.assignment?.revision ?? 0) + 1 };
  return true;
}

function pilotDuty(type, leg, role) {
  const assignment = briefingDecisions[type]?.[leg]?.assignment;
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

function currentOfpConfirmation(pack, leg) {
  const record = briefingDecisions[pack.type][leg].confirmations.at(-1);
  return ofpDocument(pack)?.status === 'issued' && record?.key === ofpKey(pack, leg) ? record : null;
}

function mayConfirmOfp(model, actor) {
  return actor === 'captain' && model.device?.online && !model.old && !model.loadUpdate &&
    ofpDocument(model.pack)?.status === 'issued';
}

function confirmBriefingOfp(model, leg, actor, openKey, at) {
  if (!mayConfirmOfp(model, actor) || openKey !== ofpKey(model.pack, leg) ||
      currentOfpConfirmation(model.pack, leg)) return false;
  const { pack } = model;
  briefingDecisions[pack.type][leg].confirmations.push({
    key: openKey, actor, at, aircraft: pack.aircraft, package: pack.number, revision: ofpDocument(pack).version,
  });
  return true;
}

function pfPmSection(type, leg) {
  const assignment = briefingDecisions[type][leg].assignment;
  const card = (code, description, role) => '<div><dt>' + code + ' · ' + description + '</dt><dd>' +
    (role ? memberName(type, role) : 'Ожидает назначения') + '</dd>' +
    (role ? '<span>' + (role === 'captain' ? 'КВС' : 'Второй пилот') + '</span>' : '') + '</div>';
  const form = view.role === 'captain' ?
    '<form class="ops-form pf-pm-form" id="assign-pilot-duties"><label>Кто выполняет роль PF<select name="pilot" required>' +
    '<option value="">Выберите пилота</option>' +
    pilotRoles.map(role => '<option value="' + role + '"' + (assignment?.pf === role ? ' selected' : '') + '>' +
      memberLabel(type, role) + '</option>').join('') + '</select></label>' +
    '<p class="hint">Второй участник пары получает роль PM.</p><button type="submit" class="action primary"' + (storageReady ? '' : ' disabled') + '>Сохранить назначение</button></form>' : '';
  return '<section class="briefing-decision pf-pm-section"><h3>PF и PM на плече ' + (leg + 1) + '</h3>' +
    '<dl class="pf-pm-pair">' + card('PF', 'пилотирует', assignment?.pf) +
    card('PM', 'контролирует', assignment?.pm) + '</dl>' +
    (assignment ? '<p class="hint">Назначено КВС · ' + shortUTC(assignment.at) + ' UTC</p>' :
      '<p class="hint">Назначение появится после брифинга КВС.</p>') + form + '</section>';
}

function ofpConfirmationSection(model, leg, inDocument = false) {
  const { pack } = model;
  const doc = ofpDocument(pack);
  const record = currentOfpConfirmation(pack, leg);
  const last = briefingDecisions[pack.type][leg].confirmations.at(-1);
  const offline = !model.dispatch && !model.device.online;
  const stale = model.old || model.loadUpdate;
  const approved = record && !stale;
  const label = stale ? 'Пакет требует синхронизации' : doc.status !== 'issued' ?
    'Ожидается выпущенный OFP' : approved ? (offline ? 'Подтверждён в сохранённой копии' : 'Подтверждён КВС') :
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
  if (!storageReady || view.phase !== 'briefing' || view.tab !== 'overview' || !form.reportValidity()) return;
  if (!assignPilotDuties(view.type, view.leg, view.role, form.elements.pilot.value, new Date().toISOString())) return;
  renderContent(details());
  byId('assign-pilot-duties').querySelector('button').focus({ preventScroll: true });
  byId('feedback').textContent = 'PF и PM назначены для этого плеча.';
  void persistCrew();
}

function saveOfpConfirmation() {
  const dialog = byId('document-dialog');
  if (!storageReady || !dialog.open) return;
  const model = details();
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
