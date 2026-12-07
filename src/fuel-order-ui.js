function fuelOrderStatus(order, currentSource) {
  if (!order) return 'Заявка не отправлена';
  if (order.source !== currentSource) return 'Заявка по прежнему пакету';
  if (order.verification) return 'Экипаж сверил заправку';
  if (order.delivery) return 'Факт заправки внесён';
  if (order.received) return 'ЦУП принял заявку';
  return 'Ожидается приёмка ЦУП';
}

function fuelOrderPreview(index, model) {
  const order = journeyFor(view.type, index).fuelOrders?.at(-1);
  const pack = model.latest;
  return '<div class="duty-preview"><span>Заправка · <strong>' + fuelOrderStatus(order, ofpKey(pack, index)) + '</strong></span>' +
    '<button type="button" class="action" data-phase="preparation">Открыть топливную заявку</button></div>';
}

function fuelOrderStamps(order, type) {
  return [['Экипаж отправил', order.submitted], ['ЦУП принял', order.received],
    [order.delivery?.actor === 'fueler' ? 'Данные чека внесла служба заправки' : 'ЦУП внёс данные чека', order.delivery], ['Экипаж сверил', order.verification]]
    .filter(([, stamp]) => stamp).map(([label, stamp]) =>
      label + ' · ' + escapeText(memberLabel(type, stamp.actor)) + ' · ' + shortUTC(stamp.at) + ' UTC');
}

function fuelOrderReport(trip, pack, index) {
  if (!trip.fuelOrders?.length) return '';
  const source = ofpKey(pack, index);
  const last = trip.fuelOrders.at(-1);
  const rows = trip.fuelOrders.map(order => ['№ ' + order.number + ' · ' + order.aircraft + ' · пакет v' + order.package + ' · OFP ред. ' + order.ofp,
    kg(order.uplift), order.delivery ? kg(order.delivery.amount) + ' · чек ' + escapeText(order.delivery.receipt) : '—',
    (order === last ? fuelOrderStatus(order, source) : 'Заменена новой заявкой') + '<br>' + fuelOrderStamps(order, pack.type).join('<br>')]);
  return '<h3>Топливные заявки</h3>' + table(['Заявка', 'К заправке', 'Выдано', 'Статус и отметки UTC'], rows, 'История заправки');
}

function teamFuelSection(model, index, trip) {
  const pack = model.latest;
  const order = trip.fuelOrders?.at(-1);
  const source = ofpKey(pack, index);
  const stale = Boolean(order && order.source !== source);
  const pilot = pilotRoles.includes(view.role);
  const available = storageReady && teamCanWrite() && !trip.closed;
  const action = (kind, label) => '<button type="button" class="action primary" data-fuel-action="' + kind +
    '" data-fuel-number="' + order.number + '"' + (available ? '' : ' disabled') + '>' + label + '</button>';
  const form = (kind, body, label) => '<form class="ops-form" data-team-draft data-form="operational-fuel-' + kind +
    '" data-revision="' + (order?.number ?? 0) + '" data-package="' + pack.number + '">' + body +
    (available ? submit(label) : '<button type="submit" class="action primary" disabled>' + label + '</button>') + closeDraft + formMessage + '</form>';

  let controls = '';
  if (!trip.closed && order && !stale) {
    if (model.dispatch && !order.received) controls = action('fuel-receive', 'Принять заявку в ЦУП');
    if (model.dispatch && order.received && !order.delivery) {
      controls = sharedFlight.stationServices?.fueler ? '<p class="hint">Заявка доступна службе заправки. Ожидаются данные чека.</p>' :
        form('deliver', '<div class="input-grid">' + kgInput('amount', 'Выдано по чеку, кг', '') +
        input('receipt', 'Номер учебного чека', '', 'text', 'required maxlength="64"') + '</div>', 'Внести факт заправки');
    }
    if (pilot && order.delivery && !order.verification && !model.old && !model.loadUpdate) controls = action('fuel-verify', 'Сверил заправку');
  }
  if (!trip.closed && pilot) {
    const editable = planUsable(model, model.pack) && !model.loadUpdate;
    const previous = editable && order && !stale ? order : {};
    const request = editable ? form('submit', '<div class="input-grid">' +
      kgInput('onBoard', 'Остаток до заправки, кг', previous.onBoard) + kgInput('extra', 'Дополнительное топливо, кг', previous.extra) + '</div>' +
      textarea('reason', 'Обоснование дополнительного топлива', previous.reason, 500),
      order ? 'Отправить новую редакцию заявки' : 'Отправить заявку в ЦУП') :
      '<p class="hint">Для заявки синхронизируйте действующий пакет с выпущенным OFP.</p>';
    controls += order && !stale && editable ? '<details data-operational-draft><summary>Обновить топливную заявку</summary>' + request + '</details>' : request;
  }

  const ordered = order ? [
    ['Борт и план заявки', order.aircraft + ' · пакет v' + order.package + ' · OFP ред. ' + order.ofp],
    ['План на стоянке', kg(order.block)], ['Остаток до заправки', kg(order.onBoard)],
    ['Дополнительно', kg(order.extra) + (order.reason ? ' · ' + escapeText(order.reason) : '')],
    ['Требуемый остаток', kg(order.target)], ['К заправке', kg(order.uplift)],
  ] : [['План на стоянке', kg(fuelPlan(pack.type, index).block)]];
  if (order?.delivery) {
    const delta = order.delivery.amount - order.uplift;
    ordered.push(['Выдано по чеку', kg(order.delivery.amount) + ' · ' + escapeText(order.delivery.receipt)],
      ['Выдано минус заявлено', (delta > 0 ? '+' : '') + kg(delta)]);
  }
  const status = '<strong>' + fuelOrderStatus(order, source) + '</strong>' +
    (stale ? '<p class="hint">Для действующего пакета нужна новая заявка.</p>' : '');
  return '<section class="briefing-decision" aria-labelledby="fuel-request-heading"><h3 id="fuel-request-heading">Топливная заявка по OFP</h3>' +
    status + fields(ordered, 'Заправка перед вылетом') +
    (order ? '<ol class="timeline">' + fuelOrderStamps(order, pack.type).map(text => '<li>' + text + '</li>').join('') + '</ol>' : '') +
    (!teamSession.connected ? '<p class="hint">Показана последняя сохранённая копия. Для обновления нужна связь.</p>' : '') +
    controls + (trip.fuelOrders?.length > 1 ? '<details><summary>История заявок</summary>' + fuelOrderReport(trip, pack, index) + '</details>' : '') + '</section>';
}

async function saveTeamFuelForm(form) {
  const session = teamSession;
  if (!session || !teamCanWrite()) return;
  const leg = view.leg;
  const model = details();
  const order = journeyFor(view.type, leg).fuelOrders?.at(-1);
  const previous = Number(form.dataset.revision);
  const delivery = form.dataset.form === 'operational-fuel-deliver';
  const button = form.querySelector('button[type=submit]');
  try {
    if (previous !== (order?.number ?? 0) || Number(form.dataset.package) !== model.latest.number) {
      throw new Error('Откройте свежие общие данные перед сохранением.');
    }
    const formValues = Object.fromEntries(new FormData(form));
    const values = delivery ? readFuelDelivery(formValues) : readFuelOrderRequest(formValues);
    const kind = delivery ? 'fuel-deliver' : 'fuel-submit';
    button.disabled = true;
    await sendTeamOperation({ kind, leg, previous, values, source: ofpKey(model.latest, leg) }, {
      onSuccess() { delete form.dataset.unsaved; },
    });
  } catch (error) {
    badgeStatus(form, error.message);
  } finally { if (button.isConnected) button.disabled = !teamCanWrite(); }
}

document.addEventListener('click', async event => {
  const control = event.target.closest('button[data-fuel-action]');
  if (!control || !teamSession || !teamCanWrite()) return;
  control.disabled = true;
  try { await sendTeamOperation({ kind: control.dataset.fuelAction, leg: view.leg, previous: Number(control.dataset.fuelNumber) }); }
  finally { if (control.isConnected) control.disabled = !teamCanWrite(); }
});
