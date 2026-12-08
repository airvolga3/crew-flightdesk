function crewAssignmentNotifications(flights, actor) {
  if (!actor || isPlanningRole(actor.role) || isStationRole(actor.role)) return [];
  return flights.filter(flight => flight.status !== 'completed' && canOpenCalendarFlight(flight, actor)).map(flight => ({
    flight: flight.id, title: 'Назначение на рейс',
    detail: flight.date.split('-').reverse().join('.') + ' · ' + flight.legs[0].origin.name +
      ' → ' + flight.legs.at(-1).destination.name + ' · явка ' + calendarUtcTime(flight.report) + ' UTC',
  }));
}

function crewFlightNotifications(flight, { briefing, decisions }) {
  const packages = briefing.versions.flatMap((history, leg) => history.slice(1).map(pack => ({
    id: 'pack:' + leg + ':' + pack.number, flight, leg, title: pack.reason,
    detail: 'Плечо ' + (leg + 1) + ' · ' + pack.at + ' UTC · пакет v' + pack.number + '. ' + pack.detail,
  })));
  const assignments = decisions.flatMap(({ assignment }, leg) => assignment ? [{
    id: 'pfpm:' + leg + ':' + assignment.revision, flight, leg, title: 'Обновлено распределение PF/PM',
    detail: 'Плечо ' + (leg + 1) + ' · редакция ' + assignment.revision + ' · ' + assignment.at.slice(11, 16) + ' UTC',
  }] : []);
  return [...packages, ...assignments];
}

function crewIncomingNotifications(flight, previous, next) {
  if (!previous) return [];
  const known = new Set(crewFlightNotifications(flight, previous).map(item => item.id));
  return crewFlightNotifications(flight, next).filter(item => !known.has(item.id));
}

function renderCrewNotifications() {
  const actor = currentCalendarScreen && calendarActor ? calendarActor : activeCalendarActor();
  const flights = teamSession ? [calendarRoomRecord()] : calendarFlights;
  const changes = calendarRouteDenied || actor.role !== view.role || view.role === 'flightOffice' || isStationRole(view.role) ? [] :
    crewFlightNotifications(view.flightId, { briefing: activeBriefing(), decisions: decisionsFor(view.type) });
  const list = [...changes.reverse(), ...crewAssignmentNotifications(flights, actor)];
  byId('crew-notification-list').innerHTML = list.length ? list.map(item =>
    '<li><div><strong>' + escapeText(item.title) + ' · ' + flightLabel(item.flight) +
    '</strong><p class="hint">' + escapeText(item.detail) + '</p></div>' +
    '<button type="button" class="action" data-notice-flight="' + item.flight + '"' +
    (item.leg === undefined ? '' : ' data-notice-leg="' + item.leg + '"') + '>Открыть рейс</button></li>').join('') :
    '<li class="hint">Для этого рабочего места пока нет учебных сообщений.</li>';
}

const crewNotificationSetting = 'crew-flightdesk-device-notifications';
let unreadCrewUpdates = 0;

function setUnreadCrewUpdates(count) {
  unreadCrewUpdates = count;
  document.querySelectorAll('[data-open-notifications]').forEach(button => {
    button.textContent = 'Уведомления' + (count ? ' · ' + (count > 99 ? '99+' : count) : '');
  });
}

function crewDeviceNotificationsEnabled() {
  try { return localStorage.getItem(crewNotificationSetting) === 'on'; } catch { return false; }
}

async function crewNotificationRegistration() {
  const worker = await navigator.serviceWorker.getRegistration();
  if (!worker?.active) throw new Error('Веб-приложение ещё устанавливается. Откройте его снова и повторите проверку.');
  return worker;
}

async function showCrewDeviceNotification(title, body) {
  const worker = await crewNotificationRegistration();
  await worker.showNotification(title, { body, icon: './icon-192.png', tag: 'crew-flightdesk-update' });
}

function announceCrewNotifications(changes) {
  if (!changes.length) return;
  if (byId('crew-notifications').open) renderCrewNotifications();
  else setUnreadCrewUpdates(unreadCrewUpdates + changes.length);
  byId('feedback').textContent = 'Получено обновление рейса. Откройте «Уведомления».';
  if (crewDeviceNotificationsEnabled() && window.Notification?.permission === 'granted') {
    void showCrewDeviceNotification('Crew Flightdesk', 'Обновились данные рейса. Откройте «Уведомления».').catch(() => {});
  }
}

function openCrewNotifications() {
  const dialog = byId('crew-notifications');
  setUnreadCrewUpdates(0);
  renderCrewNotifications();
  renderCrewNotificationControls();
  if (!dialog.open) dialog.showModal();
}

function renderCrewNotificationControls() {
  const enabled = crewDeviceNotificationsEnabled();
  byId('crew-notification-off').hidden = !enabled;
  byId('crew-notification-watch').hidden = !enabled || window.Notification?.permission !== 'granted';
}

async function testCrewDeviceNotification() {
  const feedback = byId('crew-notification-feedback');
  if (!window.Notification || !navigator.serviceWorker || !window.ServiceWorkerRegistration?.prototype.showNotification) {
    feedback.textContent = 'На iPhone добавьте сайт на экран «Домой» и откройте его с иконки. В этом браузере системные уведомления сейчас недоступны.';
    return;
  }
  const button = byId('crew-notification-test');
  button.disabled = true;
  try {
    const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
    if (permission !== 'granted') {
      feedback.textContent = 'Уведомления пока не разрешены. Проверьте настройки уведомлений для этого приложения.';
      return;
    }
    await showCrewDeviceNotification('Crew Flightdesk · тест', 'Проверка уведомлений. Нажмите, чтобы открыть сообщения.');
    try { localStorage.setItem(crewNotificationSetting, 'on'); } catch { /* The explicit test still works. */ }
    renderCrewNotificationControls();
    feedback.textContent = 'Тестовое уведомление передано системе.';
  } catch (error) {
    feedback.textContent = error.message || 'Не удалось показать системное уведомление.';
  } finally { button.disabled = false; }
}

async function testCrewWatchNotification() {
  const feedback = byId('crew-notification-feedback');
  try {
    if (window.Notification?.permission !== 'granted') throw new Error('Сначала разрешите системные уведомления.');
    const registration = await crewNotificationRegistration();
    registration.active.postMessage({ type: 'crew-test-watch' });
    feedback.textContent = 'Заблокируйте iPhone в течение 10 секунд. Часы должны быть на руке и разблокированы.';
  } catch (error) {
    feedback.textContent = error.message || 'Не удалось запланировать тест для часов.';
  }
}

function startCrewNotifications() {
  document.querySelectorAll('[data-open-notifications]').forEach(button => button.addEventListener('click', openCrewNotifications));
  byId('crew-notification-test').addEventListener('click', testCrewDeviceNotification);
  byId('crew-notification-watch').addEventListener('click', testCrewWatchNotification);
  byId('crew-notification-off').addEventListener('click', () => {
    try { localStorage.removeItem(crewNotificationSetting); }
    catch { byId('crew-notification-feedback').textContent = 'Настройку устройства не удалось сохранить.'; return; }
    renderCrewNotificationControls();
    byId('crew-notification-test').focus();
    byId('crew-notification-feedback').textContent = 'Системные уведомления приложения выключены.';
  });
  byId('crew-notification-list').addEventListener('click', event => {
    const button = event.target.closest('[data-notice-flight]');
    if (!button) return;
    const { noticeFlight, noticeLeg } = button.dataset;
    byId('crew-notifications').close();
    if (noticeFlight === view.flightId && !calendarRouteDenied) {
      if (noticeLeg !== undefined) {
        Object.assign(view, { leg: Number(noticeLeg), phase: 'briefing', tab: 'overview', point: null });
        resetPlannerView();
        render();
      }
      if (currentCalendarScreen) returnToCalendarWorkspace();
    } else {
      if (!currentCalendarScreen) rememberCalendarActor();
      openCalendarFlight(noticeFlight);
    }
  });
  document.addEventListener('team-session-change', () => {
    setUnreadCrewUpdates(0);
    if (byId('crew-notifications').open) renderCrewNotifications();
  });
  navigator.serviceWorker?.addEventListener('message', event => {
    if (event.data?.type === 'crew-open-notifications') openCrewNotifications();
  });
  if (initialCalendarParams.has('notifications')) openCrewNotifications();
}
