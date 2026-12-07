const archiveObjectKey = (room, leg, id, hash) => 'archive/' + room + '/' + leg + '/' + id + '/' + hash;

function hasArchiveSignature(bytes, mime) {
  const starts = signature => signature.every((byte, index) => bytes[index] === byte);
  const ascii = (start, end) => String.fromCharCode(...bytes.slice(start, end));
  if (mime === 'application/pdf') return ascii(0, 5) === '%PDF-';
  if (mime === 'image/jpeg') return starts([255, 216, 255]);
  if (mime === 'image/png') return starts([137, 80, 78, 71, 13, 10, 26, 10]);
  if (mime === 'image/webp') return ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP';
  if (mime === 'image/tiff') return [42, 43].some(version => starts([73, 73, version, 0]) || starts([77, 77, 0, version]));
  return ascii(4, 8) === 'ftyp' && /^(heic|heix|hevc|hevx|heim|heis|hevm|hevs|mif1|msf1)$/.test(ascii(8, 12));
}

class ArchiveUploadError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

async function archiveUpload(request) {
  const metadata = request.headers.get('x-flightdesk-attachment');
  if (!metadata || metadata.length > 7500) throw new ArchiveUploadError('Неверные данные оригинала.');
  const raw = JSON.parse(decodeURIComponent(metadata));
  const name = typeof raw?.name === 'string' ? raw.name.replace(/[\x00-\x1f\x7f/\\]/g, '_').trim() : '';
  const note = typeof raw?.note === 'string' ? raw.note.trim() : '';
  const replaces = raw?.replaces || null;
  const mime = request.headers.get('content-type');
  if (!name || name.length > 180 || note.length > 500 || !Number.isSafeInteger(raw.package) || raw.package < 1 ||
      typeof raw.category !== 'string' || !Object.hasOwn(archiveKinds, raw.category) || !mime || archiveMime(name) !== mime ||
      (replaces !== null && (typeof replaces !== 'string' || !journalIdPattern.test(replaces)))) {
    throw new ArchiveUploadError('Проверьте название, раздел архива, пакет и формат документа.');
  }
  const tooLarge = () => new ArchiveUploadError('Размер оригинала превышает 10 МБ.', 413);
  if (Number(request.headers.get('content-length')) > archiveFileLimit) throw tooLarge();
  const reader = request.body?.getReader();
  if (!reader) throw new ArchiveUploadError('Приложите оригинал документа.');
  const chunks = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > archiveFileLimit) {
      await reader.cancel();
      throw tooLarge();
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  if (!hasArchiveSignature(bytes, mime)) throw new ArchiveUploadError('Содержимое файла не соответствует выбранному формату.');
  return { bytes, meta: { name, note, category: raw.category, requestPackage: raw.package, replaces, size, mime, hash: await bytesDigest(bytes) } };
}

async function handleArchiveRequest(request, initial, leg, entryId, role, digest, store, objects, headers, json) {
  let row = initial;
  const initialRoom = readRoomState(row);
  if (!canUseFlightArchive(initialRoom.type, role) || !journalIdPattern.test(entryId)) {
    return json({ error: 'Оригинал не найден.' }, 404);
  }
  if (request.method === 'GET') {
    const record = initialRoom.archives[leg].find(item => item.id === entryId);
    if (!record) return json({ error: 'Оригинал не найден.' }, 404);
    const original = await objects.get(archiveObjectKey(row.id, leg, entryId, record.hash));
    return original ? new Response(original, { headers: { ...headers, 'Content-Type': record.mime,
      'Content-Disposition': 'attachment', 'Content-Security-Policy': 'sandbox' } }) : json({ error: 'Оригинал недоступен.' }, 404);
  }
  if (request.method !== 'POST') return json({ error: 'Метод не поддерживается.' }, 405);

  let upload;
  try { upload = await archiveUpload(request); }
  catch (error) {
    return error instanceof ArchiveUploadError ? json({ error: error.message }, error.status) :
      json({ error: 'Файл не получен или данные оригинала повреждены.' }, 400);
  }
  let written = false;
  const { bytes, meta } = upload;
  for (let attempt = 0; attempt < 4; attempt++) {
    if (!row || row.expires <= Date.now() || JSON.parse(row.auth)[digest] !== role) return json({ error: 'Комната закрылась.' }, 403);
    const room = readRoomState(row);
    const records = room.archives[leg];
    const reject = error => json({ error, ...publicState(row, role) }, 409);
    const existing = records.find(item => item.id === entryId);
    if (existing) {
      return existing.actor === role && Object.keys(meta).every(key => existing[key] === meta[key]) ?
        json(publicState(row, role)) : reject('Файл с этим идентификатором уже добавлен. Выберите его заново.');
    }
    const closed = Boolean(room.journeys[leg].closed);
    if (closed && (role !== 'ground' || !meta.replaces)) return reject('Плечо передано в ЦУП. Допускается только уточнение существующего оригинала от ЦУП.');
    const pack = current(room.briefing, leg);
    if (pack.number !== meta.requestPackage || (role !== 'ground' && cached(room.briefing, { role, leg }).number !== pack.number)) {
      return reject('Пакет изменился. Откройте актуальный пакет перед загрузкой оригинала.');
    }
    const prior = records.find(item => item.id === meta.replaces);
    if (meta.replaces && (!prior || meta.category !== prior.category || !meta.note || records.some(item => item.replaces === prior.id))) {
      return reject('Выберите последнюю копию в том же разделе архива и укажите причину уточнения.');
    }
    const used = room.archives.flat().reduce((sum, item) => sum + item.size, 0);
    if (records.length >= archiveLegLimit || used + meta.size > archiveRoomLimit) return reject('Исчерпан лимит общего учебного архива.');
    records.push({ ...meta, id: entryId, actor: role, author: memberLabel(room.type, role), created: new Date().toISOString(),
      aircraft: prior?.aircraft ?? pack.aircraft, package: prior?.package ?? pack.number, afterClosure: closed });
    if (!written) {
      await objects.put(archiveObjectKey(row.id, leg, entryId, meta.hash), bytes);
      written = true;
    }
    const updated = { ...row, state: JSON.stringify(room), seq: row.seq + 1 };
    if (await store.replace(updated, row.seq)) return json(publicState(updated, role));
    row = await store.get(row.id);
  }
  return json({ error: 'Данные обновились одновременно. Повторите загрузку.', retryable: true }, 409);
}
