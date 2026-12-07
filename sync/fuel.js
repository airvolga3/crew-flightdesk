const fuelOperations = new Set(['fuel-submit', 'fuel-receive', 'fuel-deliver', 'fuel-verify']);
const fuelOrderLimit = 20;

function applyFuelOperation(room, actor, operation, at) {
  const { kind, leg, previous, values } = operation;
  const trip = room.journeys[leg];
  if (trip.closed) throw new Error('Плечо передано в ЦУП. Топливная заявка зафиксирована.');
  const orders = trip.fuelOrders;
  const order = orders.at(-1);
  if (previous !== (order?.number ?? 0)) throw new Error('Откройте актуальную топливную заявку.');
  const stamp = { actor, at };
  const model = actor === 'fueler' ? null : briefingModel(room.briefing, actor, leg);
  const pack = current(room.briefing, leg);
  const source = ofpKey(pack, leg);

  if (kind === 'fuel-submit') {
    if (!pilotRoles.includes(actor) || !values || typeof values !== 'object') return false;
    if (model.old || model.loadUpdate || ofpDocument(pack).status !== 'issued' || operation.source !== source) {
      throw new Error('Для заявки синхронизируйте действующий пакет с выпущенным OFP.');
    }
    const request = readFuelOrderRequest(values);
    if (order?.source === source && Object.entries(request).every(([key, value]) => order[key] === value)) return 'unchanged';
    if (orders.length >= fuelOrderLimit) throw new Error('Достигнут предел учебных редакций заявки.');
    const { block } = fuelPlan(pack.type, leg);
    const { target, uplift } = fuelRequest({ block }, request);
    orders.push({ ...request, number: previous + 1, source, aircraft: pack.aircraft, package: pack.number, ofp: ofpDocument(pack).version,
      block, target, uplift, submitted: stamp });
    return true;
  }

  if (!order || order.source !== source || ofpDocument(pack).status !== 'issued') {
    throw new Error('Ожидается заявка по актуальному OFP.');
  }
  if (kind === 'fuel-receive' && actor === 'ground' && !order.received) {
    order.received = stamp;
  } else if (kind === 'fuel-deliver' && actor === (room.stationServices.fueler ? 'fueler' : 'ground') && order.received && !order.delivery) {
    order.delivery = { ...readFuelDelivery(values), ...stamp };
  } else if (kind === 'fuel-verify' && pilotRoles.includes(actor) && !model.old && !model.loadUpdate && order.delivery && !order.verification) {
    order.verification = stamp;
  } else return false;
  return true;
}
