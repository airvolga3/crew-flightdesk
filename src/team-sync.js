const configuredSyncApi = '__FLIGHTDESK_SYNC_API__';
const teamPortal = '__FLIGHTDESK_TEAM_PORTAL__';
const teamApi = configuredSyncApi || (['localhost', '127.0.0.1'].includes(location.hostname) ? location.origin : '');
const teamStorageKey = 'crew-flightdesk-team-v1';
const invitationPattern = /^([a-f0-9]{24})\.([a-f0-9]{48})$/;
let teamSession = null;
let teamTimer = null;
let soloView = null;
let teamConnecting = false;
let teamViewDeferredForDictation = false;

function teamCanWrite() { return !workspaceReadOnly && view.role !== 'flightOffice' && (!teamSession || (teamSession.connected && !teamSession.sending)); }

function renderTeamStatus() {
  const panel = byId('station-connection') ?? byId('team-status');
  if (!panel) return;
  panel.textContent = !teamSession ? '' :
    teamSession.sending ? 'Отправляем изменение…' : teamSession.connected ?
      'Подключено · ' + memberLabel(sharedFlight.type, teamSession.role) :
      'Нет связи · показан последний снимок';
  panel.classList.toggle('team-disconnected', Boolean(teamSession && !teamSession.connected));
}

function rememberTeam() {
  try {
    if (!teamSession) sessionStorage.removeItem(teamStorageKey);
    else sessionStorage.setItem(teamStorageKey, JSON.stringify({
      id: teamSession.id, token: teamSession.token, invites: teamSession.invites, role: teamSession.role,
    }));
  } catch { /* The invitation still works for the life of this tab. */ }
}

function teamAddress(id, token) {
  const url = new URL(location.pathname, location.origin);
  url.hash = 'team=' + id + '.' + token;
  return url.href;
}

function readTeamInvite(value) {
  const trimmed = value.trim();
  const match = (trimmed.startsWith('http') ? new URL(trimmed).hash.replace(/^#team=/, '') : trimmed).match(invitationPattern);
  if (!match) throw new Error('Вставьте персональную ссылку-приглашение.');
  return { id: match[1], token: match[2] };
}

function teamDialogBody() {
  const dialog = byId('team-dialog');
  if (!teamSession) {
    dialog.querySelector('.team-body').innerHTML = !teamApi ?
      (teamPortal ? '<p class="hint">Общие учебные рейсы открываются на закрытой странице Sites.</p>' +
        '<a class="action download" href="' + teamPortal + '">Открыть командную версию</a>' :
        '<p class="hint">Откройте веб-версию с подключённым сервером синхронизации.</p>') :
      '<p class="hint">Общие данные учебного рейса · график, брифинг, заправка, бортжурнал и передача итогов в ЦУП. ' +
      'Локальные записи не переносятся в новую комнату.</p>' +
      '<button class="action primary" type="button" data-team-create>Создать комнату · ' + flightLabel(view.flightId) + '</button>' +
      '<form class="ops-form" id="team-join"><label>Персональная ссылка<input name="invite" type="text" required autocapitalize="off" autocomplete="off"></label>' +
      '<button type="submit" class="action">Присоединиться</button></form>';
    return;
  }
  const { type } = sharedFlight;
  const roles = ['ground', ...members(type).map(member => member.id), ...Object.keys(stationRoles)].filter(role => teamSession.invites?.[role]);
  const inviteList = roles.length ? '<p class="hint">Передайте каждому участнику его ссылку. Она открывает доступ от имени указанной роли.</p>' +
    '<ul class="team-invites">' + roles.map(role => '<li><label>' + memberLabel(type, role) +
      '<input type="url" readonly value="' + teamAddress(teamSession.id, teamSession.invites[role]) + '"></label>' +
      '<button type="button" class="action" data-team-copy="' + role + '">Копировать</button></li>').join('') + '</ul>' : '';
  const until = new Date(teamSession.expires).toISOString();
  const serviceInvites = teamSession.role === 'ground' ? '<section><h3>Рабочие места наземных служб</h3>' +
    '<p class="hint">После выпуска служба вносит свои отметки по собственной ссылке. При перевыпуске прежняя ссылка закрывается.</p>' +
    '<div class="inline-actions">' + Object.entries(stationRoles).map(([role, label]) =>
      '<button type="button" class="action" data-station-invite="' + role + '">' +
      (sharedFlight.stationServices?.[role] ? 'Перевыпустить ссылку · ' : 'Выпустить ссылку · ') + label + '</button>').join('') + '</div></section>' : '';
  dialog.querySelector('.team-body').innerHTML = '<p><strong>' + flightLabel(flightForType(type).id) + '</strong> · ' +
    memberLabel(type, teamSession.role) + '</p><p class="hint">Комната открыта до ' + shortUTC(until) + ' UTC.</p>' +
    serviceInvites + inviteList + '<button type="button" class="action" data-team-leave>Выйти из комнаты</button>';
}

function teamMessage(message) {
  byId('team-feedback').textContent = message;
  byId('feedback').textContent = message;
  const station = byId('station-feedback');
  if (station) station.textContent = message;
  const inline = byId('team-message');
  inline.textContent = message;
  setTimeout(() => { if (inline.textContent === message && !teamConnecting) inline.textContent = ''; }, 6500);
}

async function teamRequest(path, { token, data } = {}) {
  const headers = token ? { Authorization: 'Bearer ' + token } : {};
  if (data) headers['Content-Type'] = 'application/json';
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 8000);
  try {
    const response = await fetch(teamApi + path, { method: data ? 'POST' : 'GET', headers, cache: 'no-store',
      credentials: 'same-origin', signal: abort.signal, body: data ? JSON.stringify(data) : undefined });
    return { status: response.status, body: response.status === 204 ? null : await response.json() };
  } finally { clearTimeout(timer); }
}

function teamFormDrafts() {
  return [...document.querySelectorAll('form[data-team-draft][data-unsaved]')].map(form => {
    const focus = form.contains(document.activeElement) ? document.activeElement : null;
    return { kind: form.dataset.form, key: form.dataset.draftKey, revision: form.dataset.revision, package: form.dataset.package, inputs: new FormData(form),
      liveForm: ['journal', 'actual', 'attachment', 'shared-attachment'].includes(form.dataset.form) ? form : null,
      dictationStatus: form.querySelector('.dictation-status')?.textContent,
      expanded: form.closest('details[data-operational-draft]')?.open,
      focus: focus?.name, selection: [focus?.selectionStart, focus?.selectionEnd] };
  });
}

function restoreTeamFormDrafts(drafts) {
  for (const draft of drafts) {
    let form = [...document.querySelectorAll('form[data-team-draft]')].find(item =>
      item.dataset.form === draft.kind && item.dataset.draftKey === draft.key);
    if (!form) continue;
    const changed = (draft.revision !== undefined && form.dataset.revision !== draft.revision) ||
      (draft.package !== undefined && form.dataset.package !== draft.package);
    if (draft.liveForm) {
      const disabled = form.querySelector('button[type=submit]').disabled;
      form.replaceWith(draft.liveForm);
      form = draft.liveForm;
      form.querySelector('button[type=submit]').disabled = disabled || form.dataset.uploading === 'true';
    }
    form.dataset.unsaved = '';
    const parent = form.closest('details[data-operational-draft]');
    if (parent && draft.expanded) parent.open = true;
    if (changed) {
      if (draft.revision !== undefined) form.dataset.revision = draft.revision;
      if (draft.package !== undefined) form.dataset.package = draft.package;
      const refresh = form.querySelector('[data-journey-action="refresh-data"]');
      if (refresh) refresh.hidden = false;
      badgeStatus(form, 'Изменились общие данные или пакет. Скопируйте нужные правки и откройте общую версию.');
    }
    if (!draft.liveForm) for (const [name, value] of draft.inputs) if (form.elements[name]) form.elements[name].value = value;
    const dictationStatus = form.querySelector('.dictation-status');
    if (dictationStatus && draft.dictationStatus) dictationStatus.textContent = draft.dictationStatus;
    if (draft.focus) {
      const field = form.elements[draft.focus];
      field?.focus({ preventScroll: true });
      if (field && draft.selection[0] != null) field.setSelectionRange?.(...draft.selection);
    }
  }
}

function updateTeamView() {
  if (isCrewDictating()) {
    teamViewDeferredForDictation = true;
    renderTeamStatus();
    return;
  }
  teamViewDeferredForDictation = false;
  const drafts = teamFormDrafts();
  if (isStationRole(teamSession?.role)) {
    render();
    restoreTeamFormDrafts(drafts);
    return;
  }
  const openDuty = [...document.querySelectorAll('.duty-crew[open]')].map(item => item.closest('[data-duty-step]').dataset.dutyStep);
  const assignment = byId('assign-pilot-duties')?.elements.pilot;
  const tentative = assignment && assignment.value !== [...assignment.options].find(option => option.defaultSelected)?.value ?
    assignment.value : null;
  if (['schedule', 'briefing', 'preparation', 'airborne', 'archive', 'review'].includes(view.phase)) {
    render();
    restoreTeamFormDrafts(drafts);
    for (const key of openDuty) {
      const details = document.querySelector('[data-duty-step="' + key + '"] .duty-crew');
      if (details) details.open = true;
    }
    const form = byId('assign-pilot-duties');
    if (tentative !== null && form) {
      form.elements.pilot.value = tentative;
      updatePilotMonitoring(form);
    }
  } else renderTeamStatus();
  const dialog = byId('document-dialog');
  if (dialog.open && dialog.dataset.ofpKey) {
    const same = dialog.dataset.ofpKey === ofpKey(details().pack, view.leg);
    byId('confirm-current-ofp').hidden = !same || !teamCanWrite() || !mayConfirmOfp(details(), view.role) ||
      Boolean(currentOfpConfirmation(details().pack, view.leg));
    if (same) {
      const currentStatus = byId('document-detail').querySelector('.ofp-decision');
      if (currentStatus) currentStatus.outerHTML = ofpConfirmationSection(details(), view.leg, true);
    }
  }
}

function applyTeamSnapshot(session, snapshot, force = false, connected = true) {
  if (teamSession !== session || snapshot.seq < session.seq) return;
  const changed = snapshot.seq !== session.seq || session.connected !== connected;
  const previous = !force && !isStationRole(session.role) ? sharedFlight : null;
  session.seq = snapshot.seq;
  session.connected = connected;
  sharedFlight = snapshot.flight;
  if (connected && changed && crewDatabase && !isStationRole(session.role)) {
    const { role, seq, expires, flight } = snapshot;
    void writeTeamRecord(teamRecordScope(session) + 'snapshot', { role, seq, expires, flight }).catch(() => {});
  }
  if (changed || force) updateTeamView();
  else renderTeamStatus();
  if (changed && connected) announceCrewNotifications(crewIncomingNotifications(view.flightId, previous, sharedFlight));
}

function enterTeam(connection, snapshot, connected = true) {
  const { type, ...oldView } = view;
  soloView = oldView;
  teamSession = { ...connection, role: snapshot.role, seq: 0, expires: snapshot.expires, connected, journalQueue: [] };
  const flight = flightForType(snapshot.flight.type);
  Object.assign(view, { flightId: flight.id, role: snapshot.role, leg: 0, phase: 'briefing', tab: 'overview',
    point: null, mapScope: 'leg' });
  rememberTeam();
  applyTeamSnapshot(teamSession, snapshot, true, connected);
  document.dispatchEvent(new Event('team-session-change'));
  teamDialogBody();
  if (!isStationRole(teamSession.role)) void loadTeamJournal(teamSession);
  scheduleTeamPoll();
}

function disconnectTeam(session) {
  const wasConnected = session.connected;
  session.connected = false;
  if (wasConnected) updateTeamView();
  else renderTeamStatus();
}

function leaveTeam(message = 'Вы вышли из учебной комнаты.') {
  clearTimeout(teamTimer);
  if (byId('attachment-dialog').open) byId('attachment-dialog').close();
  teamSession = null;
  teamViewDeferredForDictation = false;
  sharedFlight = null;
  if (soloView) Object.assign(view, soloView);
  soloView = null;
  rememberTeam();
  render();
  document.dispatchEvent(new Event('team-session-change'));
  teamDialogBody();
  teamMessage(message);
}

function scheduleTeamPoll() {
  clearTimeout(teamTimer);
  if (teamSession) teamTimer = setTimeout(pollTeam, document.hidden ? 10000 : 2000);
}

async function pollTeam() {
  const session = teamSession;
  if (!session) return;
  if (session.loading || session.sending) return scheduleTeamPoll();
  session.loading = true;
  try {
    const response = await teamRequest('/v1/rooms/' + session.id + '?since=' + session.seq, { token: session.token });
    if (teamSession !== session) return;
    if (response.status === 401 || response.status === 403 || response.status === 404) {
      leaveTeam(response.body.error);
    } else if (response.status === 204) {
      const reconnected = !session.connected;
      session.connected = true;
      if (reconnected) updateTeamView();
      else renderTeamStatus();
    } else if (response.status === 200) {
      applyTeamSnapshot(session, response.body);
    } else throw new Error('Сервер временно недоступен.');
  } catch {
    if (teamSession === session) disconnectTeam(session);
  } finally {
    session.loading = false;
    if (teamSession === session) {
      scheduleTeamPoll();
      void flushTeamJournal(session);
    }
  }
}

async function sendTeamOperation(operation, { quiet = false, onSuccess } = {}) {
  const session = teamSession;
  if (!session || !teamCanWrite()) {
    if (!quiet) teamMessage('Подождите восстановления связи или окончания отправки.');
    return null;
  }
  session.sending = true;
  renderTeamStatus();
  try {
    const response = await teamRequest('/v1/rooms/' + session.id, { token: session.token, data: operation });
    if (teamSession !== session) return;
    session.sending = false;
    if (response.status === 401 || response.status === 403 || response.status === 404) return leaveTeam(response.body.error);
    if (response.status === 200 || response.status === 409) {
      if (response.status === 200) onSuccess?.(response.body);
      applyTeamSnapshot(session, response.body, true);
      if (response.status === 200 && operation.kind === 'ofp' && byId('document-dialog').open) renderDocument('ofp');
      if (!quiet) teamMessage(response.body.error || 'Изменение опубликовано для участников комнаты.');
      return response;
    }
    throw new Error(response.body?.error || 'Сервер временно недоступен.');
  } catch {
    if (teamSession !== session) return;
    disconnectTeam(session);
    if (!quiet) teamMessage('Сервер не подтвердил запись. Статус обновится после восстановления связи.');
    return null;
  } finally {
    session.sending = false;
    if (teamSession === session) {
      renderTeamStatus();
      scheduleTeamPoll();
    }
  }
}

async function connectTeam(invitation, restore = false) {
  if (!teamApi || teamConnecting || teamSession) return;
  teamConnecting = true;
  teamMessage(invitation ? 'Проверяем приглашение…' : 'Создаём комнату…');
  try {
    const response = invitation ? await teamRequest('/v1/rooms/' + invitation.id, { token: invitation.token }) :
      await teamRequest('/v1/rooms', { data: { type: view.type } });
    if (response.status !== (invitation ? 200 : 201)) throw new Error(response.body?.error || 'Подключение не удалось.');
    const { id, invites } = response.body;
    enterTeam(invitation ?? { id, token: invites.ground, invites }, response.body);
    teamMessage('Подключено к учебному рейсу.');
  } catch (error) {
    if (restore && invitation.role && !isStationRole(invitation.role) && crewDatabase && (error instanceof TypeError || error.name === 'AbortError')) {
      try {
        const cached = await crewRead('state', teamRecordScope(invitation) + 'snapshot');
        if (cached?.expires > Date.now()) {
          enterTeam(invitation, cached, false);
          teamMessage('Открыта сохранённая копия общего рейса.');
          return;
        }
      } catch { /* The local cache is optional. */ }
    }
    teamMessage(error instanceof TypeError ? 'Сервер недоступен.' : error.message);
  } finally { teamConnecting = false; }
}

function restoreTeamSession() {
  if (!teamApi || workspaceAssignment) return;
  const fragment = location.hash.match(/^#team=(.+)$/);
  if (fragment) {
    history.replaceState(null, '', location.pathname + location.search);
    try { void connectTeam(readTeamInvite(fragment[1])); }
    catch (error) { teamDialogBody(); byId('team-dialog').showModal(); teamMessage(error.message); }
    return;
  }
  if (view.role === 'flightOffice') return;
  try {
    const previous = JSON.parse(sessionStorage.getItem(teamStorageKey));
    if (previous?.id && previous?.token) void connectTeam(previous, true);
  } catch { /* A fresh invitation can always be used. */ }
}

window.addEventListener('hashchange', () => {
  if (location.hash.startsWith('#team=')) location.reload();
});

document.addEventListener('crew-dictation-end', () => {
  if (teamSession && teamViewDeferredForDictation) updateTeamView();
});

document.addEventListener('input', event => {
  const form = event.target.form;
  if (form?.hasAttribute('data-team-draft')) form.dataset.unsaved = '';
});

document.addEventListener('submit', event => {
  if (event.target.id !== 'team-join') return;
  event.preventDefault();
  try { void connectTeam(readTeamInvite(event.target.elements.invite.value)); }
  catch (error) { teamMessage(error.message); }
});

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.id === 'open-team') {
    teamDialogBody();
    byId('team-dialog').showModal();
  }
  if (button.hasAttribute('data-team-create')) void connectTeam(null);
  if (button.hasAttribute('data-team-leave')) leaveTeam();
  if (button.dataset.stationInvite && teamSession?.role === 'ground') void issueStationInvite(button);
  if (button.dataset.teamCopy && teamSession?.invites) {
    const input = button.closest('li').querySelector('input');
    const copy = navigator.clipboard?.writeText(input.value);
    const select = () => { input.focus(); input.select(); teamMessage('Ссылка выделена для копирования.'); };
    if (copy) copy.then(() => teamMessage('Персональная ссылка скопирована.')).catch(select);
    else select();
  }
});

async function issueStationInvite(button) {
  if (!teamCanWrite()) return;
  const session = teamSession;
  const service = button.dataset.stationInvite;
  const replace = Boolean(sharedFlight.stationServices?.[service]);
  button.disabled = true;
  await sendTeamOperation({ kind: 'station-invite', service, replace }, {
    onSuccess({ stationInvite }) {
      (session.invites ??= {})[stationInvite.role] = stationInvite.token;
      rememberTeam();
    },
  });
  if (teamSession === session) teamDialogBody();
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && teamSession) {
    clearTimeout(teamTimer);
    void pollTeam();
  }
});
window.addEventListener('online', () => { if (teamSession) void pollTeam(); });

window.addEventListener('offline', () => { if (teamSession) disconnectTeam(teamSession); });
