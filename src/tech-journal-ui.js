const technicalPhotoDrafts = new WeakMap();
const sharedPhotoCache = new WeakMap();
let photoObserver;
let technicalDictation;

function technicalJournalFields() {
  return '<div class="technical-input" data-technical-fields hidden>' +
    choose('category', 'Типовое замечание', technicalCategories, 'Выберите из списка') +
    '<div class="input-grid"><label>Выбрать фото<input type="file" accept="image/*" data-technical-picker></label>' +
    '<label>Снять фото<input type="file" accept="image/*" capture="environment" data-technical-picker></label></div>' +
    '<div class="technical-preview" data-technical-preview hidden><img alt="Предпросмотр фото к записи">' +
    '<button type="button" class="action" data-technical-remove>Убрать фото</button></div>' +
    '<p class="hint" role="status" data-technical-photo-status hidden></p></div>';
}

function technicalDictationControls() {
  return '<div data-technical-fields hidden><button type="button" class="action" data-technical-dictate>Диктовать</button>' +
    '<p class="hint" role="status" data-technical-dictation-status hidden></p></div>';
}

function journalEntryLabel(entry) {
  return escapeText(Object.hasOwn(technicalCategories, entry.category) ? technicalCategories[entry.category] : journalKinds[entry.kind]);
}

function technicalDraftPhoto(form, values) {
  if (!Object.hasOwn(technicalCategories, values.category)) throw new Error('Выберите типовое замечание.');
  if (technicalDictation?.form === form) throw new Error('Завершите диктовку и проверьте описание.');
  const draft = technicalPhotoDrafts.get(form);
  if (draft?.processing) throw new Error('Подождите подготовки фото.');
  if (draft?.error) throw new Error('Выберите другое фото или уберите вложение.');
  return draft?.data ?? '';
}

function readPhotoData(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Фото не удалось прочитать.'));
    reader.readAsDataURL(blob);
  });
}

async function prepareTechnicalPhoto(file) {
  if (file.size > 30 * 1024 * 1024) throw new Error('Выберите исходное фото до 30 МБ.');
  const source = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = source;
    await img.decode();
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { alpha: false });
    for (const [dimension, quality] of [[1440, .8], [1120, .75], [800, .65]]) {
      const ratio = Math.min(1, dimension / Math.max(img.naturalWidth, img.naturalHeight));
      canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(img, 0, 0, canvas.width, canvas.height);
      const jpeg = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (jpeg?.type === 'image/jpeg' && jpeg.size <= technicalPhotoLimit) return (await readPhotoData(jpeg)).split(',')[1];
    }
    throw new Error('Фото не удалось уменьшить. Выберите другой кадр.');
  } finally { URL.revokeObjectURL(source); }
}

function renderTechnicalDraftPhoto(form) {
  const draft = technicalPhotoDrafts.get(form);
  const preview = form.querySelector('[data-technical-preview]');
  preview.hidden = !draft || draft.processing;
  const image = preview.querySelector('img');
  image.hidden = !draft?.data;
  if (draft?.data) image.src = 'data:image/jpeg;base64,' + draft.data;
  else image.removeAttribute('src');
  const status = form.querySelector('[data-technical-photo-status]');
  status.textContent = draft?.processing ? 'Подготавливаем фото…' : draft?.error || '';
  status.hidden = !status.textContent;
}

function technicalEntryPhoto(entry, leg, report = false) {
  const image = '<img alt="Фото к техническому замечанию" ';
  if (entry.photoData) return '<figure class="technical-photo">' + image + 'src="data:image/jpeg;base64,' + escapeText(entry.photoData) + '"></figure>';
  if (!entry.photo) return '';
  if (report || !teamSession) return '<p>Фото приложено в общем бортжурнале.</p>';
  const path = '/v1/rooms/' + teamSession.id + '/photos/' + leg + '/' + encodeURIComponent(entry.id);
  return '<figure class="technical-photo" data-technical-image="' + path + '">' + image + 'hidden>' +
    '<p class="hint" data-photo-message>Фото приложено</p><button type="button" class="action" data-retry-technical-photo hidden>Загрузить фото</button></figure>';
}

async function fetchTechnicalPhoto(session, path) {
  const response = await fetch(teamApi + path, { headers: { Authorization: 'Bearer ' + session.token },
    credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(8000) });
  if (!response.ok || response.headers.get('Content-Type') !== 'image/jpeg') throw new Error('Фото недоступно.');
  return readPhotoData(await response.blob());
}

async function loadTechnicalPhoto(figure) {
  const session = teamSession;
  const path = figure.dataset.technicalImage;
  if (!session || !figure.isConnected || figure.dataset.loading || !path.startsWith('/v1/rooms/' + session.id + '/')) return;
  figure.dataset.loading = 'true';
  const message = figure.querySelector('[data-photo-message]');
  const retry = figure.querySelector('[data-retry-technical-photo]');
  retry.hidden = true;
  let cache = sharedPhotoCache.get(session);
  if (!cache) { cache = new Map(); sharedPhotoCache.set(session, cache); }
  if (!cache.has(path)) {
    if (cache.size >= 24) cache.delete(cache.keys().next().value);
    cache.set(path, fetchTechnicalPhoto(session, path));
  }
  const pending = cache.get(path);
  try {
    const data = await pending;
    if (teamSession !== session || !figure.isConnected) return;
    const image = figure.querySelector('img');
    image.src = data;
    image.hidden = false;
    message.hidden = true;
  } catch {
    if (cache.get(path) === pending) cache.delete(path);
    message.textContent = 'Фото пока недоступно.';
    retry.hidden = false;
  } finally { delete figure.dataset.loading; }
}

function watchTechnicalPhotos() {
  queueMicrotask(() => {
    if (technicalDictation && !technicalDictation.form.isConnected) technicalDictation.recognition.abort();
  });
  photoObserver?.disconnect();
  const figures = document.querySelectorAll('[data-technical-image]');
  if (!figures.length) return;
  if (!window.IntersectionObserver) {
    figures.forEach(loadTechnicalPhoto);
    return;
  }
  photoObserver ??= new IntersectionObserver(entries => entries.forEach(({ target, isIntersecting }) => {
    if (!isIntersecting) return;
    photoObserver.unobserve(target);
    void loadTechnicalPhoto(target);
  }), { rootMargin: '250px' });
  figures.forEach(figure => photoObserver.observe(figure));
}

function dictationMessage(form, message) {
  const status = form.querySelector('[data-technical-dictation-status]');
  status.textContent = message;
  status.hidden = !message;
}

function startTechnicalDictation(button) {
  const form = button.form;
  if (technicalDictation?.form === form) { technicalDictation.recognition.stop(); return; }
  const field = form.elements.note;
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const fallback = () => {
    field.focus();
    dictationMessage(form, 'Для диктовки используйте микрофон экранной клавиатуры или введите текст.');
  };
  if (!SpeechRecognition) { fallback(); return; }
  technicalDictation?.recognition.abort();
  const recognition = new SpeechRecognition();
  const session = { form, recognition };
  form.dataset.unsaved = '';
  technicalDictation = session;
  recognition.lang = 'ru-RU';
  recognition.interimResults = false;
  recognition.onresult = event => {
    if (technicalDictation !== session || !form.isConnected || form.elements.kind.value !== 'tech') return;
    const text = Array.from(event.results).slice(event.resultIndex).filter(result => result.isFinal)
      .map(result => result[0].transcript.trim()).filter(Boolean).join(' ');
    if (!text) return;
    const room = field.maxLength - field.value.length;
    const addition = (field.value && !/\s$/.test(field.value) ? ' ' : '') + text;
    if (room > 0) {
      field.value += addition.slice(0, room);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }
    dictationMessage(form, addition.length > room ? 'Достигнут предел описания. Проверьте текст.' : 'Проверьте и при необходимости исправьте текст.');
  };
  recognition.onerror = event => {
    if (event.error !== 'aborted' && technicalDictation === session && form.isConnected) fallback();
  };
  recognition.onend = () => {
    if (technicalDictation === session) technicalDictation = null;
    button.textContent = 'Диктовать';
    if (form.querySelector('[data-technical-dictation-status]').textContent === 'Слушаем…') {
      dictationMessage(form, 'Текст не распознан. Повторите или используйте микрофон клавиатуры.');
    }
  };
  try {
    recognition.start();
    button.textContent = 'Остановить диктовку';
    dictationMessage(form, 'Слушаем…');
  } catch {
    technicalDictation = null;
    fallback();
  }
}

document.addEventListener('change', async event => {
  const field = event.target;
  const form = field.form;
  if (form?.dataset.form !== 'journal') return;
  if (field.name === 'kind') {
    form.dataset.unsaved = '';
    const isTechnical = field.value === 'tech';
    form.querySelectorAll('[data-technical-fields]').forEach(panel => { panel.hidden = !isTechnical; });
    if (!isTechnical && technicalDictation?.form === form) technicalDictation.recognition.abort();
  }
  if (!field.hasAttribute('data-technical-picker') || !field.files.length) return;
  const [file] = field.files;
  field.value = '';
  const draft = { processing: true };
  form.dataset.unsaved = '';
  technicalPhotoDrafts.set(form, draft);
  renderTechnicalDraftPhoto(form);
  try { draft.data = await prepareTechnicalPhoto(file); }
  catch { draft.error = 'Фото не удалось подготовить. Выберите другой снимок или уберите вложение.'; }
  finally {
    draft.processing = false;
    if (technicalPhotoDrafts.get(form) === draft) renderTechnicalDraftPhoto(form);
  }
});

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.hasAttribute('data-technical-dictate')) startTechnicalDictation(button);
  if (button.hasAttribute('data-technical-remove')) {
    technicalPhotoDrafts.delete(button.form);
    renderTechnicalDraftPhoto(button.form);
  }
  if (button.hasAttribute('data-retry-technical-photo')) void loadTechnicalPhoto(button.closest('[data-technical-image]'));
});
