const roomLifetime = 7 * 86400 * 1000;
const roomPattern = /^[a-f0-9]{24}$/;
const invitePattern = /^[a-f0-9]{48}$/;
const sharedActions = new Set(['sync', 'review', 'replace-aircraft', 'release-replacement-docs', 'load-revision', 'release-ofp', 'confirm-load', 'station-change', 'release-station-docs', 'accept-station-load']);
const publicAppOrigin = 'https://airvolga3.github.io';
const operationLimit = Math.ceil(technicalPhotoLimit / 3) * 4 + 12 * 1024;

const tokenBytes = count => Array.from(crypto.getRandomValues(new Uint8Array(count)), byte =>
  byte.toString(16).padStart(2, '0')).join('');

async function tokenDigest(value) {
  return bytesDigest(new TextEncoder().encode(value));
}

async function bytesDigest(bytes) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function createSharedFlight(type) {
  return { type, briefing: createState(type), decisions: legs.map(newBriefingDecision), checks: legs.map(() => ({})),
    duty: {}, journeys: legs.map(newSharedJourney) };
}

function applySharedOperation(room, role, op, at) {
  const { type, briefing, decisions, checks } = room;
  if (op.kind === 'duty-checkin') {
    if (typeof op.id !== 'string' || (room.duty[op.id]?.[role] ?? null) !== op.previous) return false;
    return applyDutyCheckin(type, role, op.id, op.action, at, room.duty);
  }
  const { leg } = op;
  if (!Number.isInteger(leg) || !legs[leg] || (role !== 'ground' && !isStationRole(role) && !briefing.devices[role])) return false;
  if (isStationRole(role) && !(role === 'maintenance' ? ['technical-receive', 'technical-respond'].includes(op.kind) : op.kind === 'fuel-deliver')) return false;
  if (technicalOperations.has(op.kind)) return applyTechnicalOperation(briefing, room.journeys[leg], role, op, at, room.stationServices);
  if (fuelOperations.has(op.kind)) {
    try { return applyFuelOperation(room, role, op, at); }
    catch (error) { return { error: error.message }; }
  }
  if (routeProposalOperations.has(op.kind)) {
    try { return applyRouteProposal(room, role, op, at); }
    catch (error) { return { error: error.message }; }
  }
  if (journeyOperations.has(op.kind)) {
    try { return applyJourneyOperation(room, role, op, at); }
    catch (error) { return { error: error.message }; }
  }
  const model = briefingModel(briefing, role, leg);
  if (op.kind === 'assignment') {
    return op.previous === (decisions[leg].assignment?.revision ?? 0) &&
      assignPilotDuties(type, leg, role, op.pf, at, decisions);
  }
  if (op.kind === 'ofp') return !room.journeys[leg].closed && confirmBriefingOfp(model, leg, role, op.key, at, decisions);
  if (op.kind === 'check') {
    if (model.dispatch || model.old || model.loadUpdate || !preparationItems(type, role, leg, decisions).includes(op.id)) return false;
    const item = preparationItem(model.pack, leg, role, op.id, checks, decisions);
    if (item.revision !== op.source || item.marked !== op.previous) return false;
    return applyPreparationCheck(model.pack, leg, role, op.id, op.action, at, checks, decisions);
  }
  if (op.kind === 'briefing' && sharedActions.has(op.action) &&
      (op.action !== 'station-change' || !room.journeys[leg].closed) &&
      ((role !== 'ground' && op.action !== 'accept-station-load') || op.package === model.latest.number)) {
    return apply(briefing, op.action, { leg, role });
  }
  return false;
}

function readRoomState(row) {
  const flight = JSON.parse(row.state);
  flight.journeys ??= legs.map(newSharedJourney);
  flight.archives ??= legs.map(() => []);
  flight.duty ??= {};
  flight.stationServices = activeStationServices(JSON.parse(row.auth));
  // Recover the published historical package even in rooms closed before leg-scoped replacement existed.
  const { briefing } = flight;
  flight.journeys.forEach((trip, leg) => {
    trip.fuelOrders ??= [];
    trip.routeProposals ??= [];
    const { closed, basis } = trip;
    if (!closed || !basis) return;
    const pack = briefing.versions[leg].find(item => item.number === basis.version && item.aircraft === basis.aircraft);
    if (!pack) return;
    (briefing.finalizedPackages ??= {})[leg] = pack.number;
    for (const device of Object.values(briefing.devices)) {
      const receipt = device.legs[leg];
      if (receipt.snapshot.number > pack.number) receipt.snapshot = structuredClone(pack);
      if (receipt.reviewed > pack.number) { receipt.reviewed = 0; receipt.reviewedAt = null; }
    }
  });
  return flight;
}

function publicState(row, role) {
  const flight = readRoomState(row);
  if (!canUseFlightArchive(flight.type, role)) delete flight.archives;
  return { role, seq: row.seq, expires: row.expires, flight: isStationRole(role) ? stationFlight(flight, role) : flight };
}

async function parseBody(request, limit = 8192) {
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Empty request');
  const decoder = new TextDecoder();
  let length = 0;
  let input = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      throw new Error('Request too large');
    }
    input += decoder.decode(value, { stream: true });
  }
  const value = JSON.parse(input + decoder.decode());
  if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('Invalid payload');
  return value;
}

function readTechnicalPhoto(data) {
  if (typeof data !== 'string' || data.length > Math.ceil(technicalPhotoLimit / 3) * 4 || data.length % 4 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) throw new Error('Приложите фото JPEG до 320 КБ.');
  const bytes = Uint8Array.from(atob(data), character => character.charCodeAt(0));
  if (bytes.length < 16 || bytes.length > technicalPhotoLimit || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255 ||
      bytes.at(-2) !== 255 || bytes.at(-1) !== 217) throw new Error('Файл не является фотографией JPEG.');
  return bytes;
}

const technicalPhotoKey = (room, leg, entry, digest) => 'technical/' + room + '/' + leg + '/' + entry + '/' + digest + '.jpg';

function createSyncService(store, objects) {
  return async request => {
    const url = new URL(request.url);
    const origin = request.headers.get('origin');
    const allowed = !origin || origin === publicAppOrigin || origin === url.origin;
    const headers = {
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer', Vary: 'Origin',
    };
    if (origin && allowed) headers['Access-Control-Allow-Origin'] = origin;
    const json = (value, status = 200) => Response.json(value, { status, headers });

    if (!allowed) return json({ error: 'Доступ к API с этого сайта закрыт.' }, 403);
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: {
        ...headers, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Flightdesk-Attachment', 'Access-Control-Max-Age': '600',
      } });
    }
    if (url.pathname === '/health' && request.method === 'GET') return json({ ready: true });
    if (url.pathname === '/v1/weather/sample' && request.method === 'GET') return json(await weatherSampleFeed());
    if (url.pathname === '/' && request.method === 'GET') {
      return new Response('Crew Flightdesk · сервер учебных комнат', {
        headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' },
      });
    }
    if (url.pathname === '/v1/rooms' && request.method === 'POST') {
      let body;
      try { body = await parseBody(request); } catch { return json({ error: 'Неверные данные комнаты.' }, 400); }
      if (!Object.hasOwn(fleet, body.type)) return json({ error: 'Выберите учебный рейс.' }, 400);
      const now = Date.now();
      const id = tokenBytes(12);
      const roles = ['ground', ...members(body.type).map(member => member.id)];
      const invites = Object.fromEntries(roles.map(role => [role, tokenBytes(24)]));
      const auth = Object.fromEntries(await Promise.all(roles.map(async role => [await tokenDigest(invites[role]), role])));
      const row = { id, expires: now + roomLifetime, seq: 1, auth: JSON.stringify(auth),
        state: JSON.stringify(createSharedFlight(body.type)) };
      await store.removeExpired(now);
      await store.create(row);
      return json({ id, invites, ...publicState(row, 'ground') }, 201);
    }

    const match = url.pathname.match(/^\/v1\/rooms\/([^/]+)(?:\/(photos|attachments)\/([01])\/([^/]+))?$/);
    if (!match || !roomPattern.test(match[1])) return json({ error: 'Комната не найдена.' }, 404);
    const id = match[1];
    const token = request.headers.get('authorization')?.replace(/^Bearer /, '');
    if (!token || !invitePattern.test(token)) return json({ error: 'Нужна персональная ссылка участника.' }, 401);
    const digest = await tokenDigest(token);
    const first = await store.get(id);
    const role = first && JSON.parse(first.auth)[digest];
    if (!role || first.expires <= Date.now()) return json({ error: 'Приглашение недействительно или комната закрылась.' }, 403);
    if (match[2] === 'attachments') return handleArchiveRequest(request, first, Number(match[3]), match[4], role, digest, store, objects, headers, json);
    if (match[2] === 'photos') {
      if (request.method !== 'GET') return json({ error: 'Метод не поддерживается.' }, 405);
      const [, , , leg, entryId] = match;
      const state = readRoomState(first);
      const visible = !isStationRole(role) || (role === 'maintenance' && state.briefing.technical?.[leg]?.[entryId]?.sent);
      const entry = visible && journalIdPattern.test(entryId) && state.journeys[leg].entries.find(item => item.id === entryId);
      if (!entry?.photo) return json({ error: 'Фото не найдено.' }, 404);
      const image = await objects.get(technicalPhotoKey(id, leg, entryId, entry.photo));
      return image ? new Response(image, { headers: { ...headers, 'Content-Type': 'image/jpeg' } }) : json({ error: 'Фото не найдено.' }, 404);
    }
    if (request.method === 'GET') {
      return url.searchParams.get('since') === String(first.seq) ? new Response(null, { status: 204, headers }) :
        json(publicState(first, role));
    }
    if (request.method !== 'POST') return json({ error: 'Метод не поддерживается.' }, 405);
    let operation;
    try { operation = await parseBody(request, operationLimit); } catch { return json({ error: 'Неверные данные действия.' }, 400); }
    delete operation.photo;
    let stationInvite, stationDigest;
    if (operation.kind === 'station-invite') {
      if (role !== 'ground' || typeof operation.service !== 'string' || !isStationRole(operation.service) || typeof operation.replace !== 'boolean') {
        return json({ error: 'Учебные ссылки служб выпускает ЦУП.', ...publicState(first, role) }, 409);
      }
      stationInvite = { role: operation.service, token: tokenBytes(24) };
      stationDigest = await tokenDigest(stationInvite.token);
    }
    let photoBytes;
    if (operation.photoData !== undefined) {
      if (role === 'ground' || operation.kind !== 'journal' || operation.values?.kind !== 'tech' ||
          !operation.values.category || typeof operation.package !== 'number') {
        return json({ error: 'Фото можно приложить к технической записи экипажа с указанным бортом и категорией.' }, 409);
      }
      try { photoBytes = readTechnicalPhoto(operation.photoData); }
      catch (error) { return json({ error: error.message }, 409); }
      operation.photo = await bytesDigest(photoBytes);
    }

    let row = first;
    for (let attempt = 0; attempt < 4; attempt++) {
      const auth = JSON.parse(row.auth);
      if (auth[digest] !== role) return json({ error: 'Приглашение больше недействительно.' }, 403);
      if (stationInvite) {
        const previous = Object.keys(auth).find(key => auth[key] === stationInvite.role);
        if (Boolean(previous) !== operation.replace) {
          return json({ error: 'Статус ссылки изменился. Проверьте раздел приглашений.', ...publicState(row, role) }, 409);
        }
        if (previous) delete auth[previous];
        auth[stationDigest] = stationInvite.role;
        const updated = { ...row, seq: row.seq + 1, auth: JSON.stringify(auth) };
        if (await store.replace(updated, row.seq)) return json({ ...publicState(updated, role), stationInvite });
        row = await store.get(id);
        if (!row || row.expires <= Date.now()) return json({ error: 'Комната закрылась.' }, 403);
        continue;
      }
      const room = readRoomState(row);
      const applied = applySharedOperation(room, role, operation, new Date().toISOString());
      if (applied === 'unchanged') return json(publicState(row, role));
      if (applied !== true) {
        return json({ error: applied?.error || 'Отметка не внесена. Проверьте права роли и актуальную версию данных.',
          ...publicState(row, role) }, 409);
      }
      if (photoBytes) {
        await objects.put(technicalPhotoKey(id, operation.leg, operation.id, operation.photo), photoBytes);
        photoBytes = undefined;
      }
      const updated = { ...row, state: JSON.stringify(room), seq: row.seq + 1 };
      if (await store.replace(updated, row.seq)) return json(publicState(updated, role));
      row = await store.get(id);
      if (!row || row.expires <= Date.now()) return json({ error: 'Комната закрылась.' }, 403);
    }
    return json({ error: 'Данные обновились одновременно. Повторите действие.', retryable: true, ...publicState(row, role) }, 409);
  };
}
