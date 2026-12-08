const liveWeatherRefreshMs = 5 * 60000;
const liveWeatherStorageKey = 'flightdesk-awc-weather-sample-v1';
let savedLiveWeather = {};
try { savedLiveWeather = JSON.parse(localStorage.getItem(liveWeatherStorageKey)) ?? {}; } catch { /* Optional cache. */ }
let liveWeatherUnavailable = new Set(liveWeatherSample.products);
let liveWeatherLastRequest = 0;
let liveWeatherLoading = false;

const weatherUtcFormat = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
  hourCycle: 'h23', timeZone: 'UTC',
});

function liveWeatherUtc(value) {
  const date = new Date(value ?? NaN);
  return Number.isFinite(date.getTime()) ? weatherUtcFormat.format(date) + ' UTC' : 'время не указано';
}

function liveWeatherProductStatus(kind) {
  const snapshot = savedLiveWeather[kind];
  if (!snapshot) return liveWeatherLoading ? 'Запрашиваем данные' : 'Данные не получены';
  const age = Date.now() - Date.parse(snapshot.checkedAt);
  const saved = liveWeatherUnavailable.has(kind) || age >= liveWeatherRefreshMs * 2;
  return (saved ? 'Сохранённая копия от ' : 'Источник опрошен в ') + liveWeatherUtc(snapshot.checkedAt);
}

function liveWeatherStationReport(station, kind) {
  const name = kind.toUpperCase();
  const report = savedLiveWeather[kind]?.items?.find(item => item.station === station);
  if (!report) return '<div class="wx-code"><strong>' + name + '</strong><p class="hint">' +
    (savedLiveWeather[kind] ? 'Для этого ICAO сводка не получена' : 'Данные недоступны') + '</p></div>';
  const forecastStatus = kind !== 'taf' ? '' : Date.parse(report.to) <= Date.now() ? ' · срок действия истёк' :
    Date.parse(report.from) > Date.now() ? ' · срок действия ещё не начался' : '';
  const older = kind === 'metar' && Date.now() - Date.parse(report.issued) > 2 * 3600000;
  return '<div class="wx-code"><strong>' + name + '</strong><p class="hint">Выпуск ' + liveWeatherUtc(report.issued) +
    (kind === 'taf' ? '<br>Действует ' + liveWeatherUtc(report.from) + ' — ' + liveWeatherUtc(report.to) : '') +
    forecastStatus + (older ? ' · наблюдение старше двух часов' : '') +
    '</p><code>' + escapeText(report.raw) + '</code></div>';
}

function liveWeatherResults() {
  const status = liveWeatherSample.products.map(kind => '<div><dt>' + kind.toUpperCase() + '</dt><dd>' +
    liveWeatherProductStatus(kind) + '</dd></div>').join('');
  const anySnapshot = liveWeatherSample.products.some(kind => savedLiveWeather[kind]);
  const problem = [...liveWeatherUnavailable].map(kind => kind.toUpperCase()).join(', ');
  const feedback = liveWeatherLoading ? 'Проверяем источник…' : problem && liveWeatherLastRequest ?
    'Обновление не удалось для ' + problem + '. ' + (anySnapshot ? 'Последние полученные данные показаны с датой.' : 'Повторите запрос при восстановлении связи.') : '';
  if (!anySnapshot) return feedback ? '<p class="hint" role="status">' + feedback + '</p>' : '';
  const stations = liveWeatherSample.stations.map(station => '<section class="weather-station"><h4>' + station.id + ' · ' +
    station.name + '</h4><p class="hint">' + station.role + '</p>' +
    liveWeatherStationReport(station.id, 'metar') + liveWeatherStationReport(station.id, 'taf') + '</section>').join('');
  const sigmets = savedLiveWeather.sigmet?.items;
  const warnings = sigmets?.length ? sigmets.map(item => '<div class="wx-code"><strong>' + escapeText(item.fir) +
    '</strong><p class="hint">' + liveWeatherUtc(item.from) + ' — ' + liveWeatherUtc(item.to) +
    (Date.parse(item.to) <= Date.now() ? ' · срок действия истёк' : '') +
    '</p><code>' + escapeText(item.raw) + '</code></div>').join('') :
    '<p class="hint">' + (sigmets ? 'Для выбранных FIR/UIR в полученном ответе сообщений не было.' : 'Ответ по SIGMET не получен.') + '</p>';
  return '<p class="hint" role="status">' + feedback + '</p><dl class="live-weather-status">' + status + '</dl>' +
    '<div class="weather-list">' + stations + '</div><div class="weather-station"><h4>SIGMET по выбранным FIR/UIR</h4>' +
    '<p class="hint">' + liveWeatherSample.firs.join(', ') + ' · выборка по районам</p>' + warnings + '</div>';
}

function liveWeatherPanel() {
  return '<section class="live-weather-panel" data-live-weather aria-label="Онлайн-погода · отдельный пример">' +
    '<div class="inline-actions"><h3>Онлайн-погода · отдельный пример</h3>' +
    (teamApi ? '<button type="button" class="action" data-refresh-weather' + (liveWeatherLoading ? ' disabled' : '') + '>Обновить погоду</button>' :
      teamPortal ? '<a class="action download" href="' + teamPortal + '/?live-weather=1">Открыть в командной версии</a>' : '') + '</div>' +
    '<p class="hint">Амстердам → Франкфурт, запасной в примере — Брюссель. Учебная погода выбранного DEMO-рейса приведена ниже.</p>' +
    '<p><a href="' + liveWeatherSample.source + '" target="_blank" rel="noopener noreferrer">Источник · NOAA Aviation Weather Center</a></p>' +
    (teamApi ? '<div data-live-weather-results>' + liveWeatherResults() + '</div>' :
      '<p class="hint">Онлайн-запрос выполняет сервер командной версии.</p>') + '</section>';
}

function liveNotamPanel() {
  return '<section class="live-weather-panel" aria-label="Маршрутный NOTAM"><h3>Маршрутный бюллетень NOTAM (PIB)</h3>' +
    '<p class="hint">Подключение источника оператора требуется для автоматической загрузки по аэродромам, районам полётной информации и времени полёта.</p>' +
    '<div class="inline-actions"><a class="action download" href="https://www.eurocontrol.int/service/european-ais-database" target="_blank" rel="noopener noreferrer">EUROCONTROL EAD</a>' +
    '<a class="action download" href="https://aip.caica.ru/notam/?lang=ru" target="_blank" rel="noopener noreferrer">ЦАИ · НОТАМ</a></div></section>';
}

function repaintLiveWeather() {
  document.querySelectorAll('[data-live-weather-results]').forEach(node => { node.innerHTML = liveWeatherResults(); });
  document.querySelectorAll('[data-refresh-weather]').forEach(button => { button.disabled = liveWeatherLoading; });
}

async function requestLiveWeather() {
  if (!teamApi || liveWeatherLoading) return;
  liveWeatherLastRequest = Date.now();
  liveWeatherLoading = true;
  repaintLiveWeather();
  try {
    const response = await fetch(teamApi + '/v1/weather/sample', { cache: 'no-store', signal: AbortSignal.timeout(14000) });
    if (!response.ok) throw new Error('Погода недоступна');
    const result = await response.json();
    for (const kind of liveWeatherSample.products) {
      const report = result[kind];
      if (report?.ok && Number.isFinite(Date.parse(report.checkedAt)) && Array.isArray(report.items)) {
        savedLiveWeather[kind] = report;
        liveWeatherUnavailable.delete(kind);
      } else liveWeatherUnavailable.add(kind);
    }
    try { localStorage.setItem(liveWeatherStorageKey, JSON.stringify(savedLiveWeather)); } catch { /* Optional cache. */ }
  } catch {
    liveWeatherUnavailable = new Set(liveWeatherSample.products);
  } finally {
    liveWeatherLoading = false;
    repaintLiveWeather();
  }
}

function refreshVisibleWeather() {
  if (!teamApi || document.hidden || Date.now() - liveWeatherLastRequest < liveWeatherRefreshMs) return;
  const visible = Array.from(document.querySelectorAll('[data-live-weather]')).some(panel => panel.getClientRects().length);
  if (visible) void requestLiveWeather();
}

document.addEventListener('visibilitychange', refreshVisibleWeather);
document.addEventListener('click', event => {
  if (event.target.closest('[data-refresh-weather]')) void requestLiveWeather();
});
if (teamApi) setInterval(refreshVisibleWeather, 30000);
