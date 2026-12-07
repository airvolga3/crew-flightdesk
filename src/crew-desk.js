const phases = {
  schedule: 'График экипажа', briefing: 'Брифинг', preparation: 'Задание и топливо',
  airborne: 'Бортжурнал', archive: 'Архив', review: 'Итоги',
};
const escapeText = value => String(value ?? '').replace(/[&<>"']/g, char => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
})[char]);
const localStamp = () => new Date().toISOString();
const shortUTC = value => value ? value.slice(8,10) + '.' + value.slice(5,7) + ' · ' + value.slice(11,16) : '—';
const input = (name,label,value,kind = 'text',attributes = '') => '<label>' + label +
  '<input type="' + kind + '" name="' + name + '" value="' + escapeText(value) + '" ' + attributes + '></label>';
const kgInput = (name,label,value) => input(name,label,value,'number','min="0" step="1" inputmode="numeric"');
const utcInput = (name,label,value,required = false) => input(name,label,value,'datetime-local',required ? 'required' : '');
const textarea = (name,label,value,limit = 1600) => '<label>' + label + '<textarea name="' + name + '" rows="3" maxlength="' +
  limit + '">' + escapeText(value) + '</textarea></label>';
const choose = (name,label,options, empty = '', selected = '') => '<label>' + label + '<select name="' + name + '">' +
  (empty ? '<option value="">' + empty + '</option>' : '') +
  Object.entries(options).map(([k,v]) => '<option value="' + k + '"' + (k === selected ? ' selected' : '') + '>' + v + '</option>').join('') + '</select></label>';
const submit = label => '<button class="action primary" type="submit">' + label + '</button>';
const formMessage = '<p class="form-message" role="status" hidden></p>';

function journeyContext(model, index = view.leg) {
  const trip = journeys[view.type][index];
  const pack = index === view.leg ? model.pack : model.dispatch ? current(activeBriefing(),index) : cached(activeBriefing(),{ role:view.role, leg:index });
  const active = makeBasis(pack,index);
  const knownOld = !model.dispatch && model.device.online && pack.number !== current(activeBriefing(),index).number;
  const comparable = Boolean(trip.basis || (!knownOld && pack.docs.some(doc => doc.id === 'ofp' && doc.status === 'issued')));
  return { trip, pack, active, basis: trip.basis || active, comparable };
}
const reportBasis = context => context.comparable ? context.basis : null;

function canWrite(model) { return !model.dispatch && storageReady; }
function planUsable(model, pack) {
  return !model.old && pack.docs.some(doc => doc.id === 'ofp' && doc.status === 'issued');
}

function preparationPane(model, index) {
  const { trip, pack, basis } = journeyContext(model,index);
  const target = fuelRequest(basis,trip.request);
  const leg = legs[index];
  const initialDraftAllowed = trip.basis || planUsable(model,pack);
  const planNotice = !initialDraftAllowed ? notice('Ожидается выпущенный OFP',
    'Сверьте пакет после обновления. Топливная заявка привязывается к выпущенному плану.') : '';
  return '<div class="quick-links"><button class="action" data-doc="dispatch">Полетное задание</button>' +
    '<button class="action" data-doc="ofp">Открыть OFP</button><button class="action" data-doc="fuel">Расчёт из брифинга</button></div>' +
    '<dl class="facts"><div><dt>Задача</dt><dd>' + leg.purpose + '</dd></div><div><dt>От колодок UTC</dt><dd>' +
    leg.depart + '</dd></div><div><dt>Борт и план</dt><dd>' + basis.aircraft + ' · пакет v' + basis.version +
    '</dd></div></dl>' + planNotice + preparationChecklist(model, index) +
    '<h3 id="fuel-request-heading">Топливная заявка по OFP</h3>' +
    fields([['Плановое топливо на стоянке',kg(basis.block)],['Дополнительно по заявке',trip.request.extra == null ? '—' : kg(target.extra)],
      ['Требуемый остаток после заправки',kg(target.target)],['Топливо на борту до заправки',trip.request.onBoard == null ? '—' : kg(trip.request.onBoard)],
      ['К заправке по введённым данным',target.uplift == null ? 'Ожидается замер до заправки' : kg(target.uplift)],
      ['Фактически выдано по чеку',trip.request.upliftActual == null ? '—' : kg(trip.request.upliftActual)]], 'Заправка перед вылетом') +
    (canWrite(model) && initialDraftAllowed ? '<form class="ops-form" data-form="fuel-request"><div class="input-grid">' +
      kgInput('onBoard','Фактический остаток до заправки, кг',trip.request.onBoard) +
      kgInput('extra','Дополнительное топливо по заявке, кг',trip.request.extra) +
      kgInput('upliftActual','Получено по чеку, кг',trip.request.upliftActual) + '</div>' +
      textarea('reason','Обоснование и примечание к заправке',trip.request.reason,500) + submit('Сохранить топливную заявку') +
      formMessage + '</form>' : textBlock('Записи вносятся с устройства назначенного участника.'));
}

function journalTable(trip) {
  if (!trip.entries.length) return '<p class="hint">Записей в этом плече пока нет.</p>';
  const entries = [...trip.entries].sort((a,b) => a.at.localeCompare(b.at));
  return '<ol class="timeline">' + entries.map(entry => {
    const planned = entry.point && trip.basis ? navLog(trip.basis.type,trip.basis.index).find(row => row.point === points[entry.point]) : null;
    const comparison = planned && entry.fuel != null ?
      '<p class="hint">План по OFP в этой точке ' + kg(planned.remaining) + ' · факт − план ' +
      (entry.fuel > planned.remaining ? '+' : '') + kg(entry.fuel - planned.remaining) + '</p>' : '';
    return '<li>' +
    '<strong>' + journalKinds[entry.kind] + '</strong> <span class="hint">' +
    shortUTC(entry.at) + ' UTC · ' + escapeText(entry.author) + '</span><p>' +
    (entry.point ? points[entry.point].id + ' · ' + points[entry.point].name + ' · ' : '') +
    (entry.fuel == null ? '' : 'Остаток ' + kg(entry.fuel) + ' · ') + escapeText(entry.note) + '</p>' + comparison + '</li>';
  }).join('') + '</ol>';
}

function airbornePane(model,index) {
  const { trip, pack, basis } = journeyContext(model,index);
  const editable = canWrite(model);
  const planned = navLog(basis.type,index);
  const fixOptions = Object.fromEntries(planned.map(row => {
    const key = routes[index].fixes.find(key => points[key] === row.point);
    return [key,row.point.id + ' ' + row.point.name];
  }));
  const present = actualTimes.some(([key]) => trip.actual[key]) || actualNumbers.some(([key]) => trip.actual[key] != null);
  const manual = editable ? '<form data-form="journal" class="ops-form"><div class="input-grid">' +
    choose('kind','Тип записи',journalKinds,'', view.role === 'radio' ? 'radio' : view.role === 'navigator' ? 'waypoint' : '') + utcInput('at','Дата и время UTC','',true) +
    choose('point','Точка маршрута',fixOptions,'Без привязки к точке') + kgInput('fuel','Измеренный остаток, кг','') +
    '</div>' + textarea('note',view.role === 'radio' ? 'Отправитель или адресат, канал, содержание' : 'Содержание записи', '', 1600) + submit('Добавить запись') + formMessage + '</form>' : '';
  const actual = editable ? '<form data-form="actual" class="ops-form"><div class="input-grid">' +
    actualTimes.map(([key,label]) => utcInput(key,label + ' UTC',trip.actual[key])).join('') +
    actualNumbers.map(([key,label]) => kgInput(key,label,trip.actual[key])).join('') + '</div>' +
    submit('Сохранить фактические данные') + formMessage + '</form>' :
    fields([...actualTimes.map(([key,label]) => [label + ' UTC',shortUTC(trip.actual[key])]),
      ...actualNumbers.map(([key,label]) => [label,trip.actual[key] == null ? '—' : kg(trip.actual[key])])], 'Фактическое выполнение');
  const demonstration = canWrite(model) && !present && !trip.basis && !trip.entries.length && planUsable(model,pack) ?
    '<div class="inline-actions"><button class="action" data-journey-action="sample">Заполнить учебный факт</button></div>' : '';
  const plannerShortcut = '<div class="inline-actions"><button type="button" class="action" data-tab="planner">Сравнить маршруты</button></div>';
  return plannerShortcut + demonstration + '<section class="ops-section"><h3>Запись экипажа</h3>' +
    (editable ? '<p class="hint">Время UTC. Для контроля топлива можно выбрать точку и внести измеренный остаток.</p>' : '') +
    manual + journalTable(trip) + '</section><section class="ops-section"><h3>Фактическое выполнение</h3>' +
    (editable ? '<p class="hint">Сохраняйте по мере поступления данных. При переходе через полночь укажите следующую дату.</p>' : '') +
    actual + '</section>';
}

function archivePane(model,index) {
  const { trip } = journeyContext(model,index);
  const accept = 'accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.heif,.tif,.tiff"';
  const list = trip.attachments.length ? '<ul class="file-list">' + trip.attachments.map(item =>
    '<li><div><strong>' + escapeText(item.name) + '</strong><small>' + archiveKinds[item.category] + ' · ' +
    Math.max(1,Math.round(item.size / 1024)) + ' КБ · ' + escapeText(item.author) + ' · ' + shortUTC(item.created) +
    ' UTC</small>' + (item.note ? '<p>' + escapeText(item.note) + '</p>' : '') + '</div><button class="action" data-file-id="' +
    item.id + '">Открыть</button></li>').join('') + '</ul>' :
    '<p class="hint">В этом плече пока нет приложенных оригиналов. Выпущенный пакет доступен в брифинге.</p>';
  const upload = canWrite(model) ? '<form data-form="attachment" class="ops-form"><div class="input-grid">' +
    choose('category','Раздел архива',archiveKinds) + '<label>Файл из «Файлов» или медиатеки<input type="file" name="files" ' + accept +
    ' multiple></label><label>Сфотографировать документ<input type="file" name="camera" accept="image/*" capture="environment"></label></div>' +
    textarea('note','Примечание к вложению','',500) + '<p class="hint">PDF и фото до 30 МБ на файл. Оригиналы привязаны к выбранному плечу.</p>' +
    submit('Прикрепить к плечу') + formMessage + '</form>' : '';
  return '<div class="inline-actions"><button class="action" data-journey-action="briefing-docs">Открыть выпущенные документы</button></div>' +
    '<section class="ops-section"><h3>Оригиналы и сканы</h3>' + upload + list + '</section>';
}

function showValue(value, unit, missing = '—') {
  if (value == null) return missing;
  if (unit === 'utc') return shortUTC(value);
  return formatNumber.format(value) + ' ' + unit;
}

function metricTable(metrics, title) {
  return table(['Показатель', 'План', 'Факт', 'Факт − план'],metrics.map(row => [
    row.label, showValue(row.planned,row.unit), showValue(row.actual,row.unit,'Ожидается'),
    row.delta == null ? '—' : (row.delta > 0 ? '+' : '') + showValue(row.delta,row.unit === 'utc' ? 'мин' : row.unit),
  ]),title);
}

function reviewPane(model,index) {
  const context = journeyContext(model,index);
  const { trip, active, basis, comparable } = context;
  const all = journeys[view.type];
  const contexts = all.map((_,legIndex) => journeyContext(model,legIndex));
  const remarks = comparable ? reviewAttention(trip,basis,active) : ['Для сравнения по этому плечу ожидается выпущенный OFP.'];
  const review = remarks.length ? '<ul class="review-list">' + remarks.map(item => '<li>' + item + '</li>').join('') + '</ul>' :
    '<p class="hint">По введённым показателям нет выделенных отклонений.</p>';
  return '<div class="inline-actions"><button class="action" data-journey-action="report">Скачать итоговый отчёт</button></div>' +
    metricTable(flightAggregate(all,contexts.map(reportBasis)),'Весь рейс · сумма двух плеч') +
    '<p class="hint">Факт за весь рейс появляется после заполнения обоих плеч.</p>' +
    metricTable(reviewMetrics(trip,reportBasis(context) ?? {}),'Плечо ' + (index + 1) + ' · пакет v' + basis.version + ' · ' + basis.aircraft) +
    '<section class="ops-section"><h3>На что обратить внимание</h3>' + review +
    (canWrite(model) ? '<form class="ops-form" data-form="debrief">' + textarea('debrief','Итоговый комментарий экипажа',trip.debrief) +
      submit('Сохранить комментарий') + formMessage + '</form>' : (trip.debrief ? textBlock(escapeText(trip.debrief)) : '')) + '</section>';
}

const panes = { schedule: dutyPane, preparation:preparationPane, airborne:airbornePane, archive:archivePane, review:reviewPane };

function renderJourney(model) {
  const { trip, pack, basis } = journeyContext(model);
  const changed = trip.basis && (basis.version !== pack.number || basis.aircraft !== pack.aircraft);
  const comparisonNotice = changed ? notice('Факт связан с исходным пакетом',
    'Версия v' + basis.version + ' · ' + basis.aircraft + '. На устройстве пакет v' + pack.number + ' · ' + pack.aircraft + '.','info') : '';
  const context = view.phase === 'schedule' ? flightLabel(view.flightId) + ' · оба плеча' :
    'Плечо ' + (view.leg + 1) + ' · ' + legs[view.leg].origin + ' → ' + legs[view.leg].destination;
  byId('content').innerHTML = '<div class="content-heading"><div><h2>' + phases[view.phase] + '</h2><p class="hint">' +
    context + '</p></div></div>' +
    packageNotice(model) + (view.phase === 'schedule' ? '' : comparisonNotice) + panes[view.phase](model,view.leg);
}

function journeySidebar(model) {
  const { trip, basis } = journeyContext(model);
  return '<section class="side-panel flight-summary"><h2>' + memberLabel(view.type,view.role) + '</h2><p class="hint">' +
    fleet[view.type].type + ' · плечо ' + (view.leg + 1) + '</p><dl class="side-data"><div><dt>План для сравнения</dt><dd>' +
    basis.aircraft + ' · пакет v' + basis.version + '</dd></div><div><dt>Записей экипажа</dt><dd>' + trip.entries.length +
    '</dd></div><div><dt>Вложений</dt><dd>' + trip.attachments.length + '</dd></div></dl><p class="hint">' +
    (model.dispatch ? 'ЦУП просматривает данные демонстрации.' : 'Записи экипажа сохраняются на этом устройстве при доступном хранилище.') +
    '</p></section>';
}

function badgeStatus(form, message) {
  const box = form.querySelector('.form-message');
  if (box) { box.textContent = message; box.hidden = false; }
}

let writing = false;
function stampAuthor() {
  const member = members(view.type).find(entry => entry.id === view.role);
  return member ? assignedMemberLabel(view.type, member) + ' · ' + member.code : 'ЦУП';
}
function localId() {
  return globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + '-' + Math.random().toString(36).slice(2);
}

function writeActual(trip, next, author, at) {
  const previous = trip.actual;
  const changed = [...actualTimes,...actualNumbers].filter(([key]) => (previous[key] ?? null) !== next[key]);
  if (changed.length) {
    (trip.actualChanges ||= []).push({ author, at, fields: changed.map(([key,label]) => ({label, prior:previous[key] ?? null, next:next[key]})) });
  }
  trip.actual = next;
}

document.addEventListener('submit',async event => {
  const form = event.target;
  const kind = form.dataset.form;
  if (!kind) return;
  event.preventDefault();
  const model = details();
  if (writing || !canWrite(model)) return;
  const { trip, pack, basis } = journeyContext(model);
  const index = view.leg;
  const author = stampAuthor();
  const enteredAt = localStamp();
  const values = Object.fromEntries(new FormData(form));
  let files = [];
  let applied = false;
  try {
    if (kind === 'fuel-request') {
      if (!trip.basis && !planUsable(model,pack)) throw new Error('Для заявки нужен выпущенный OFP.');
      const request = {
        onBoard:readKilograms(values.onBoard), extra:readKilograms(values.extra),
        upliftActual:readKilograms(values.upliftActual), reason:cleanNote(values.reason,500),
      };
      if (request.extra && !request.reason) throw new Error('Внесите обоснование дополнительного топлива.');
      trip.request = request;
      trip.basis ||= basis;
      applied = true;
    }
    if (kind === 'journal') {
      const row = readJournal(values,index);
      trip.entries.push({ ...row, author, enteredAt, id:localId() });
      if (planUsable(model,pack)) trip.basis ||= basis;
      applied = true;
    }
    if (kind === 'actual') {
      writeActual(trip,readActual(values),author,enteredAt);
      if (planUsable(model,pack)) trip.basis ||= basis;
      applied = true;
    }
    if (kind === 'debrief') {
      trip.debrief = cleanNote(values.debrief,1600);
      applied = true;
    }
    if (kind === 'attachment') {
      const inputs = [...form.elements.files.files,...form.elements.camera.files];
      if (!inputs.length) throw new Error('Выберите файл или фотографию документа.');
      if (!archiveKinds[values.category]) throw new Error('Выберите раздел архива.');
      writing = true;
      form.querySelector('button[type=submit]').disabled = true;
      badgeStatus(form,'Сохраняем оригиналы на устройстве…');
      const items = await Promise.all(inputs.map(attachmentFile));
      const note = cleanNote(values.note,500);
      files = items.map(({ bytes,...item }) => {
        const id = localId();
        trip.attachments.push({ ...item,id,author,note,category:values.category,created:enteredAt });
        return {id,bytes,mime:item.mime};
      });
      applied = true;
    }
    if (!applied) return;
    writing = true;
    trip.updated = { name:author, at:enteredAt };
    const saved = await persistCrew(files);
    byId('feedback').textContent = saved ? 'Запись сохранена на устройстве.' : 'Запись доступна только в текущем сеансе.';
    render();
  } catch (error) {
    badgeStatus(form,error.message);
  } finally {
    writing = false;
    const control = form.querySelector('button[type=submit]');
    if (control) control.disabled = false;
  }
});

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = Object.assign(document.createElement('a'), { href:url, download:filename });
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function reportHtml(model) {
  const all = journeys[view.type];
  const contexts = all.map((_,i) => journeyContext(model,i));
  const spec = fleet[view.type];
  const reportTitle = 'Итоговый отчёт ' + flightLabel(view.flightId);
  const aggregate = metricTable(flightAggregate(all,contexts.map(ctx => reportBasis(ctx))),'Весь рейс · сумма двух плеч');
  const sections = contexts.map(({trip,basis,active,comparable},i) => {
    const metrics = comparable ? metricTable(reviewMetrics(trip,basis),'План-факт · UTC и кг') : textBlock('Ожидается выпущенный OFP.');
    const remarks = comparable ? reviewAttention(trip,basis,active) : [];
    const originals = trip.attachments.map(item => '<li>' + escapeText(item.name) + ' · ' + archiveKinds[item.category] + '</li>').join('');
    const edits = (trip.actualChanges || []).flatMap(change => change.fields.map(field => [
      shortUTC(change.at) + ' UTC',escapeText(change.author),field.label,
      escapeText(field.prior ?? '—'),escapeText(field.next ?? '—'),
    ]));
    return '<section><h2>Плечо ' + (i + 1) + ' · ' + legs[i].origin + ' → ' + legs[i].destination + '</h2><p>Борт ' + basis.aircraft +
      ' · основа сравнения пакет v' + basis.version + ', OFP ред. ' + basis.ofp + '</p>' + metrics +
      '<h3>На что обратить внимание</h3>' + (remarks.length ? '<ul>' + remarks.map(note => '<li>' + note + '</li>').join('') + '</ul>' : '<p>По выбранной основе сравнения замечания не сформированы.</p>') +
      '<h3>Журнал экипажа</h3>' + journalTable(trip) +
      (edits.length ? table(['Дата и время','Участник','Поле','Предыдущее','Новое'],edits,'Изменения фактических данных') : '') +
      '<h3>Опись приложений</h3>' + (originals ? '<ul>' + originals + '</ul>' : '<p>Вложений пока нет.</p>') +
      (trip.debrief ? '<h3>Комментарий экипажа</h3><p>' + escapeText(trip.debrief) + '</p>' : '') + '</section>';
  }).join('');
  return '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + reportTitle + '</title><style>body{max-width:950px;margin:22px auto;padding:0 12px;color:#172a39;font:15px/1.5 system-ui,sans-serif}' +
    'table{border-collapse:collapse;width:100%;margin:12px 0}th,td{text-align:left;vertical-align:top;border:1px solid #d3ddd9;padding:6px;overflow-wrap:anywhere}' +
    'caption{text-align:left;font-weight:bold}th{background:#e3f0e9}section{margin:26px 0}.hint{color:#4c6270}.timeline li{padding:5px 0}' +
    '@media print{button{display:none}section{break-before:page}tr{break-inside:avoid}}</style><body>' +
    '<button onclick="window.print()">Печать / сохранить в PDF</button><h1>' + reportTitle + '</h1><p>' +
    spec.type + ' · ' + demoDay + ' · учебные данные · все времена UTC</p>' + aggregate + dutyReport(dutySchedule(view.type)) + sections + '</body></html>';
}

let attachmentUrl = null;
const fileDialog = () => document.getElementById('attachment-dialog');
async function openAttachment(id) {
  const trip = journeyContext(details()).trip;
  const item = trip.attachments.find(item => item.id === id);
  if (!item) return;
  byId('attachment-name').textContent = item.name;
  byId('attachment-detail').textContent = 'Читаем оригинал…';
  byId('attachment-download').hidden = true;
  fileDialog().showModal();
  try {
    const blob = await attachmentBlob(id);
    if (!fileDialog().open) return;
    attachmentUrl = URL.createObjectURL(blob);
    const anchor = byId('attachment-download');
    anchor.href = attachmentUrl;
    anchor.download = item.name;
    anchor.hidden = false;
    const detail = byId('attachment-detail');
    detail.textContent = archiveKinds[item.category] + ' · ' + item.author + (item.note ? ' · ' + item.note : '');
    if (['image/png','image/jpeg','image/webp'].includes(item.mime)) {
      const img = Object.assign(document.createElement('img'), { src:attachmentUrl, alt:'Содержание вложения' });
      detail.append(img);
    }
    if (item.mime === 'application/pdf') {
      const preview = Object.assign(document.createElement('a'), {
        href:attachmentUrl, target:'_blank', rel:'noopener', textContent:'Открыть PDF',
      });
      detail.append(document.createElement('br'),preview);
    }
  } catch (error) {
    byId('attachment-detail').textContent = error.message;
  }
}

fileDialog().addEventListener('close',() => {
  const closedUrl = attachmentUrl;
  if (closedUrl) setTimeout(() => URL.revokeObjectURL(closedUrl),60000);
  attachmentUrl = null;
});

document.addEventListener('click',async event => {
  const target = event.target.closest('button');
  if (!target) return;
  const { journeyAction, fileId } = target.dataset;
  if (fileId) { await openAttachment(fileId); return; }
  if (journeyAction === 'briefing-docs') {
    view.phase = 'briefing'; view.tab = 'documents';
    render();
    byId('tabs').querySelector('[data-tab=documents]')?.focus();
  }
  if (journeyAction === 'report') {
    downloadBlob(new Blob([reportHtml(details())],{type:'text/html;charset=utf-8'}),view.flightId + '-итоговый-отчёт.html');
  }
  if (journeyAction === 'sample' && canWrite(details()) && !writing) {
    const model = details();
    const { trip, pack, basis } = journeyContext(model);
    if (trip.basis || trip.entries.length || !planUsable(model,pack)) return;
    const demo = sampleFlight(basis,view.leg);
    const author = stampAuthor();
    const enteredAt = localStamp();
    trip.basis = basis;
    trip.request = demo.request;
    writeActual(trip,readActual(demo.actual),author,enteredAt);
    trip.entries.push({ ...demo.entry, author, enteredAt, id:localId() });
    trip.updated = { name:author, at:enteredAt };
    writing = true;
    await persistCrew();
    writing = false;
    render();
  }
});
