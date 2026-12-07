const journeys = Object.fromEntries(Object.keys(fleet).map(type => [type, [newJourney(), newJourney()]]));
const sessionFiles = new Map();
const pendingFiles = new Map();
let crewDatabase = null;
let storageReady = false;
let storeMessage = 'Открываем хранилище устройства';
let storageFault = false;

function openCrewDatabase() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) { reject(new Error('IndexedDB недоступна')); return; }
    const request = indexedDB.open('demo707-flightdesk', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('state');
      request.result.createObjectStore('files');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Хранилище занято другой вкладкой'));
  });
}

function crewRead(store, key) {
  return new Promise((resolve, reject) => {
    const request = crewDatabase.transaction(store, 'readonly').objectStore(store).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function crewReadAll(store, range) {
  return new Promise((resolve, reject) => {
    const request = crewDatabase.transaction(store, 'readonly').objectStore(store).getAll(range);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function showStorage() {
  const status = document.getElementById('storage-status');
  if (status) {
    status.textContent = storeMessage;
    status.classList.toggle('store-fault', storageFault);
  }
}

async function startCrewStorage() {
  try {
    crewDatabase = await openCrewDatabase();
    const previous = await crewRead('state', 'flight');
    if (previous?.schema === 1) {
      for (const type of Object.keys(fleet)) {
        const briefing = previous.briefings[type];
        const trips = previous.journeys[type];
        const drafts = previous.plannerDrafts?.[type];
        migrateAircraftDesignation(type, briefing, trips, drafts);
        if (briefing) sessions.set(type, briefing);
        if (trips) journeys[type] = trips;
        if (drafts) plannerDrafts[type] = drafts;
        if (previous.dutyCheckins?.[type]) dutyCheckins[type] = previous.dutyCheckins[type];
        if (previous.preparationChecks?.[type]) preparationChecks[type] = previous.preparationChecks[type];
        if (previous.briefingDecisions?.[type]) briefingDecisions[type] = previous.briefingDecisions[type];
      }
      state = sessions.get(view.type);
    }
    storeMessage = 'Записи хранятся на этом устройстве';
  } catch {
    crewDatabase = null;
    storageFault = true;
    storeMessage = 'Хранилище недоступно. Записи доступны до закрытия страницы.';
  } finally {
    storageReady = true;
    render();
  }
}

function persistCrew(withFiles = []) {
  for (const item of withFiles) {
    sessionFiles.set(item.id, new Blob([item.bytes],{type:item.mime}));
    pendingFiles.set(item.id,item);
  }
  if (!crewDatabase) return Promise.resolve(false);
  const staged = [...pendingFiles.values()];
  return new Promise(resolve => {
    let transaction;
    const finish = saved => {
      if (saved) {
        for (const item of staged) {
          pendingFiles.delete(item.id);
          sessionFiles.delete(item.id);
        }
      }
      storageFault = !saved;
      storeMessage = saved ? 'Записи сохранены на этом устройстве' :
        'Не удалось сохранить изменения. Выгрузите отчёт и вложения до закрытия страницы.';
      showStorage();
      resolve(saved);
    };
    try {
      transaction = crewDatabase.transaction(['state','files'], 'readwrite');
      transaction.oncomplete = () => finish(true);
      transaction.onabort = () => finish(false);
      const stateStore = transaction.objectStore('state');
      stateStore.put({ schema: 1, briefings: Object.fromEntries(sessions), journeys, plannerDrafts, dutyCheckins, preparationChecks, briefingDecisions }, 'flight');
      const filesStore = transaction.objectStore('files');
      for (const { id, bytes, mime } of staged) filesStore.put({ bytes,mime }, id);
    } catch {
      if (transaction) transaction.abort();
      else finish(false);
    }
  });
}

async function attachmentBlob(id) {
  if (sessionFiles.has(id)) return sessionFiles.get(id);
  if (!crewDatabase) throw new Error('В текущем хранилище файл недоступен.');
  const result = await crewRead('files',id);
  if (!result) throw new Error('Файл недоступен в хранилище устройства.');
  return result instanceof Blob ? result : new Blob([result.bytes],{type:result.mime});
}

const safeFileTypes = {
  pdf:'application/pdf', png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg',
  webp:'image/webp', heic:'image/heic', heif:'image/heif', tif:'image/tiff', tiff:'image/tiff',
};

async function attachmentFile(file) {
  const extension = file.name.split('.').at(-1).toLowerCase();
  const mime = Object.hasOwn(safeFileTypes,extension) ? safeFileTypes[extension] : null;
  if (!mime) throw new Error('Можно прикрепить PDF или изображение JPEG, PNG, WebP, HEIC или TIFF.');
  if (file.size === 0 || file.size > 30 * 1024 * 1024) throw new Error('Размер файла должен быть больше нуля и не превышать 30 МБ.');
  return { name: file.name, size: file.size, mime, bytes: await file.arrayBuffer() };
}
