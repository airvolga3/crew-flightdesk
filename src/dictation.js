let crewDictation = null;

const isAppleTouchDevice = () => /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isCrewDictating = () => Boolean(crewDictation?.form.isConnected);

function crewDictationControls(name, label) {
  return '<button type="button" class="action dictation-button" data-dictate="' + name + '" data-dictate-label="' +
    escapeText(label) + '" aria-label="Диктовать · ' + escapeText(label) + '" aria-pressed="false">Диктовать</button>' +
    '<p class="hint dictation-status" role="status"></p>';
}

function finishCrewDictation(session) {
  if (crewDictation !== session) return;
  crewDictation = null;
  const { button, status } = session;
  button.textContent = 'Диктовать';
  button.setAttribute('aria-label', 'Диктовать · ' + button.dataset.dictateLabel);
  button.setAttribute('aria-pressed', 'false');
  if (status.textContent === 'Слушаем…') status.textContent = 'Текст не распознан. Повторите или используйте микрофон клавиатуры.';
  document.dispatchEvent(new Event('crew-dictation-end'));
}

function cancelDetachedCrewDictation() {
  if (crewDictation && !crewDictation.form.isConnected) {
    const active = crewDictation;
    try { active.recognition.abort(); } catch { /* The browser may have stopped already. */ }
    finishCrewDictation(active);
  }
}

function startCrewDictation(button) {
  const status = button.closest('.dictation-field').querySelector('.dictation-status');
  if (crewDictation) {
    if (crewDictation.button === button) {
      try { crewDictation.recognition.stop(); } catch { finishCrewDictation(crewDictation); }
    } else status.textContent = 'Сначала остановите диктовку в другом поле.';
    return;
  }
  const { form } = button;
  const field = form?.elements[button.dataset.dictate];
  if (!field || field.disabled || field.readOnly) return;
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const appleTouch = isAppleTouchDevice();
  const useKeyboard = () => {
    form.dataset.unsaved = '';
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
    status.textContent = appleTouch ? 'Нажмите микрофон на клавиатуре iPhone или iPad и продиктуйте текст.' :
      'Используйте микрофон экранной клавиатуры или системную диктовку в открытом поле.';
  };
  if (appleTouch || !Recognition) { useKeyboard(); return; }
  let session;
  try {
    const recognition = new Recognition();
    session = { form, button, status, recognition };
    crewDictation = session;
    form.dataset.unsaved = '';
    recognition.lang = 'ru-RU';
    recognition.interimResults = false;
    recognition.onresult = ({ results, resultIndex }) => {
      if (crewDictation !== session || !form.isConnected) return;
      const transcript = Array.from(results).slice(resultIndex).filter(result => result.isFinal)
        .map(result => result[0].transcript.trim()).filter(Boolean).join(' ');
      if (!transcript) return;
      const room = field.maxLength - field.value.length;
      const addition = (field.value && !/\s$/.test(field.value) ? ' ' : '') + transcript;
      if (room >= 0 && addition.length > room) {
        status.textContent = 'Фраза не поместилась. Сократите текст или продиктуйте её частями.';
        return;
      }
      field.value += addition;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      status.textContent = 'Проверьте распознанный текст перед сохранением.';
    };
    recognition.onerror = event => {
      if (crewDictation !== session) return;
      if (event.error !== 'aborted' && form.isConnected) useKeyboard();
      finishCrewDictation(session);
    };
    recognition.onend = () => finishCrewDictation(session);
    recognition.start();
    button.textContent = 'Остановить диктовку';
    button.setAttribute('aria-label', 'Остановить диктовку · ' + button.dataset.dictateLabel);
    button.setAttribute('aria-pressed', 'true');
    status.textContent = 'Слушаем…';
  } catch {
    useKeyboard();
    if (session) finishCrewDictation(session);
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('button[data-dictate]');
  if (button) startCrewDictation(button);
});

document.addEventListener('submit', event => {
  if (crewDictation?.form !== event.target) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  crewDictation.status.textContent = 'Остановите диктовку и проверьте текст перед сохранением.';
}, { capture: true });

document.addEventListener('visibilitychange', () => {
  if (!document.hidden || !crewDictation) return;
  const active = crewDictation;
  try { active.recognition.stop(); } catch { finishCrewDictation(active); }
});
