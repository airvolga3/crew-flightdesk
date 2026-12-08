const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const callbacks = {};
const doc = { addEventListener(name, fn) { callbacks[name] = fn; }, dispatchEvent() {}, hidden: false };
let listening;
class Recognition {
  start() { listening = this; }
  stop() { this.onend(); }
  abort() { this.onend(); }
}
const window = { SpeechRecognition: Recognition };
const navigator = { userAgent: 'Desktop' };
const api = vm.runInNewContext(fs.readFileSync('src/dictation.js', 'utf8') +
  '\n({ startCrewDictation, isCrewDictating })', { document: doc, window, navigator, Event });
const status = { textContent: '' };
let focused = 0;
const emitted = [];
const field = { value: 'Существующая запись', maxLength: 48, setSelectionRange() {},
  focus() { focused++; }, dispatchEvent(event) { emitted.push(event.type); } };
const form = { elements: { note: field }, dataset: {}, isConnected: true };
const button = {
  form, dataset: { dictate: 'note', dictateLabel: 'Содержание записи' }, closest: () => ({ querySelector: () => status }),
  textContent: 'Диктовать', setAttribute() {},
};
api.startCrewDictation(button);
assert.equal(api.isCrewDictating(), true);
assert.equal(listening.lang, 'ru-RU');
const recorded = Object.assign([{ transcript: ' замена экипажа ' }], { isFinal: true });
listening.onresult({ results: [recorded], resultIndex: 0 });
assert.equal(field.value, 'Существующая запись замена экипажа');
assert.deepEqual(emitted, ['input']);
assert.ok(Object.hasOwn(form.dataset, 'unsaved'));
assert.match(status.textContent, /Проверьте/);
const tooLong = Object.assign([{ transcript: ' большая фраза, для которой явно недостаточно места ' }], { isFinal: true });
listening.onresult({ results: [tooLong], resultIndex: 0 });
assert.match(status.textContent, /не поместилась/);
assert.equal(field.value, 'Существующая запись замена экипажа');
let blocked = false;
callbacks.submit({ target: form, preventDefault() { blocked = true; }, stopImmediatePropagation() {} });
assert.ok(blocked);
api.startCrewDictation(button);
assert.equal(api.isCrewDictating(), false);

delete window.SpeechRecognition;
api.startCrewDictation(button);
assert.equal(focused, 1);
assert.match(status.textContent, /клавиатур/);
assert.equal(field.value, 'Существующая запись замена экипажа');
window.SpeechRecognition = Recognition;
navigator.platform = 'MacIntel';
navigator.maxTouchPoints = 5;
api.startCrewDictation(button);
assert.equal(focused, 2);
assert.equal(api.isCrewDictating(), false);
assert.match(status.textContent, /клавиатуре iPhone или iPad/);
console.log('PASS: speech inserts editable text, preserves drafts, blocks premature submit, and falls back to keyboard');
