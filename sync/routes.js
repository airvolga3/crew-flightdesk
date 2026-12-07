const routeProposalOperations = new Set(['route-suggest', 'route-decide']);

function applyRouteProposal(room, actor, operation, at) {
  const { kind, leg, previous, option, decision } = operation;
  const trip = room.journeys[leg];
  if (trip.closed) throw new Error('Плечо передано в ЦУП. Предложения зафиксированы.');
  const proposals = trip.routeProposals;
  const last = proposals.at(-1);
  if (previous !== (last?.number ?? 0)) throw new Error('Откройте актуальное предложение ЦУП.');
  const model = briefingModel(room.briefing, actor, leg);
  const pack = model.latest;
  const source = ofpKey(pack, leg);
  const note = typeof operation.note === 'string' ? cleanNote(operation.note, 500) : '';

  if (kind === 'route-suggest') {
    if (actor !== 'ground' || !['north', 'south'].includes(option)) return false;
    if (!note) throw new Error('Укажите причину предложения маршрута.');
    if (operation.source !== source || ofpDocument(pack).status !== 'issued') throw new Error('ЦУП должен открыть действующий пакет с выпущенным OFP.');
    if (last?.source === source && last.option === option && last.note === note && !last.response) return 'unchanged';
    if (proposals.length >= 20) throw new Error('Достигнут предел учебных предложений для плеча.');
    const variants = plannerVariants(leg, newPlannerDraft(pack.type, leg, pack));
    const selected = variants.find(variant => variant.id === option);
    if (selected.crosses) throw new Error('Выберите вариант, который обходит учебную зону.');
    const { nm, minutes, fuel } = selected.estimate;
    proposals.push({ number: previous + 1, source, aircraft: pack.aircraft, package: pack.number, option, note, at,
      estimate: { nm, minutes, fuel }, route: selected.route.map(point => point.id) });
    return true;
  }

  if (actor !== 'captain' || !['consider', 'decline'].includes(decision) || !last || last.response) return false;
  if (!note && decision === 'decline') throw new Error('Укажите причину отказа.');
  if (last.source !== source || model.old || model.loadUpdate) throw new Error('Для ответа откройте предложение по действующему пакету.');
  last.response = { decision, note, at };
  return true;
}
