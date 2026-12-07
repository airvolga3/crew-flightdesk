const routeDecisionLabels = { consider: 'Принял к проработке', decline: 'Отклонил' };

function routeProposalResponse(proposal) {
  const { response } = proposal;
  return response ? 'КВС ' + routeDecisionLabels[response.decision].toLowerCase() + ' · ' + shortUTC(response.at) + ' UTC' : 'Ожидается ответ КВС';
}

function routeProposalReport(trip) {
  if (!trip.routeProposals?.length) return '';
  return '<h3>Предложения по маршруту</h3>' + table(['Предложение ЦУП', 'Причина', 'Решение КВС'], trip.routeProposals.map(proposal => [
    plannerNames[proposal.option] + ' · ' + proposal.aircraft + ' · пакет v' + proposal.package + ' · ' + shortUTC(proposal.at) + ' UTC',
    escapeText(proposal.note), routeProposalResponse(proposal) + (proposal.response?.note ? '<br>' + escapeText(proposal.response.note) : ''),
  ]), 'История предложений по маршруту');
}

function routeProposalSection(model, index, planner = false, selection = '') {
  if (!teamSession) return '';
  const pack = model.latest;
  const trip = journeyFor(view.type, index);
  const proposal = trip.routeProposals?.at(-1);
  const currentSource = proposal?.source === ofpKey(pack, index);
  if (!proposal && (!planner || !model.dispatch || trip.closed)) return '';
  const writable = planner && storageReady && teamCanWrite() && !trip.closed;
  const form = (kind, body, label) => '<form class="ops-form" data-team-draft data-form="' + kind +
    '" data-revision="' + (proposal?.number ?? 0) + '" data-package="' + pack.number + '">' + body +
    (writable ? submit(label) : '<button type="submit" class="action primary" disabled>' + label + '</button>') + closeDraft + formMessage + '</form>';
  let controls = '';
  if (planner && model.dispatch && !trip.closed && ofpDocument(pack).status === 'issued') {
    controls = form('route-suggest', choose('option', 'Учебный обход', { north: plannerNames.north, south: plannerNames.south }, '',
      selection === 'south' ? 'south' : 'north') + textarea('note', 'Причина предложения', '', 500), 'Предложить маршрут КВС');
  } else if (planner && view.role === 'captain' && !trip.closed && currentSource && !proposal.response && !model.old && !model.loadUpdate) {
    controls = form('route-decide', choose('decision', 'Ответ КВС', routeDecisionLabels, 'Выберите ответ') +
      textarea('note', 'Комментарий к решению', '', 500), 'Записать решение');
  }
  const facts = proposal ? '<p><strong>' + plannerNames[proposal.option] + '</strong> · ' + proposal.aircraft + ' · пакет v' + proposal.package + '</p>' +
    '<p class="hint">Предложение ЦУП · ' + shortUTC(proposal.at) + ' UTC</p><p>' + escapeText(proposal.note) + '</p>' +
    '<p class="hint">' + plannerNumber(proposal.estimate.nm) + ' NM · ' + plannerNumber(proposal.estimate.minutes) + ' мин · ' +
    kg(proposal.estimate.fuel) + ' до назначения по вводным демосценария</p>' +
    '<p><strong>' + (currentSource ? routeProposalResponse(proposal) : 'Предложение по прежнему пакету') + '</strong></p>' +
    (proposal.response?.note ? '<p>' + escapeText(proposal.response.note) + '</p>' : '') +
    (planner ? '' : '<button type="button" class="action" data-tab="planner" data-open-proposal="' + proposal.option + '">Открыть вариант на карте</button>') : '';
  return '<section class="briefing-decision" aria-label="Предложение маршрута"><h3>Предложение маршрута</h3>' + facts + controls +
    '<p class="hint">Решение фиксирует разбор варианта. Действующий маршрут остаётся в выпущенном OFP.</p>' +
    (planner && trip.routeProposals?.length > 1 ? '<details><summary>История предложений</summary>' + routeProposalReport(trip) + '</details>' : '') + '</section>';
}

async function saveRouteProposalForm(form) {
  if (!teamSession || !teamCanWrite()) return;
  const leg = view.leg;
  const pack = details().latest;
  const proposal = journeyFor(view.type, leg).routeProposals?.at(-1);
  const previous = Number(form.dataset.revision);
  if (previous !== (proposal?.number ?? 0) || Number(form.dataset.package) !== pack.number) {
    badgeStatus(form, 'Откройте свежие общие данные перед сохранением.');
    return;
  }
  const values = Object.fromEntries(new FormData(form));
  const button = form.querySelector('button[type=submit]');
  button.disabled = true;
  try {
    await sendTeamOperation({ ...values, kind: form.dataset.form, leg, previous, source: ofpKey(pack, leg) }, {
      onSuccess() { delete form.dataset.unsaved; },
    });
  } finally { if (button.isConnected) button.disabled = !teamCanWrite(); }
}

document.addEventListener('click', event => {
  const control = event.target.closest('button[data-open-proposal]');
  if (control) plannerView.selection = control.dataset.openProposal;
});
