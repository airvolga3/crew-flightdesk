const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = ['journey-model.js', 'actual-voice.js'].map(file => fs.readFileSync('src/' + file, 'utf8')).join('\n');
const listeners = {};
const parse = vm.runInNewContext(source + '\nparseActualVoice', {
  document: { addEventListener(type, handler) { listeners[type] = handler; } },
});
const dates = { offblock: '2026-12-08', takeoff: '2026-12-08', landing: '2026-12-09', onblock: '2026-12-09' };
const recognize = phrase => JSON.parse(JSON.stringify(parse(phrase, dates)));

assert.deepEqual(recognize('Взлёт в 23:45 UTC, остаток 49 000 кг. Посадка в 05:16 UTC, топливо 9,8 тонны.'), {
  takeoff: '2026-12-08T23:45', takeoffFuel: 49000, landing: '2026-12-09T05:16', landingFuel: 9800,
});
assert.deepEqual(recognize('От колодок в двадцать три часа пять минут, остаток сорок девять тысяч двести килограммов. На колодках в ноль семь тридцать, остаток девять тысяч восемьсот кг'), {
  offblock: '2026-12-08T23:05', offblockFuel: 49200, onblock: '2026-12-09T07:30', onblockFuel: 9800,
});
assert.deepEqual(recognize('Взлёт 0:15 09.12.2026 UTC. Посадка 2026-12-09 в 6:20. На колодках остаток 9 тысяч 800 кг.'), {
  takeoff: '2026-12-09T00:15', landing: '2026-12-09T06:20', onblockFuel: 9800,
});
assert.deepEqual(recognize('Взлёт в 8:45, остаток топлива 49\u00a0000 кг.'), {
  takeoff: '2026-12-08T08:45', takeoffFuel: 49000,
});
assert.throws(() => recognize('9 800 кг'), /событи/);
assert.throws(() => recognize('Посадка в 26:30'), /время UTC/);
assert.throws(() => recognize('Посадка 06:20 31.12.2026 мск'), /время UTC/);
assert.throws(() => recognize('Посадка 06:20 31.11.2026'), /дату и время UTC/);
assert.throws(() => recognize('Посадка в 05:16 UTC, остаток 9800'), /единицу|кг/);
assert.throws(() => recognize('Посадка в 05:16 UTC, остаток минус 9800 кг'), /кг/);
assert.throws(() => recognize('Посадка в 05:16 UTC, остаток 9,8 кг'), /кг/);
assert.throws(() => recognize('Посадка 05:16, посадка 05:18'), /два значения/);
assert.throws(() => recognize('Посадка 05:16 и 05:18'), /время UTC/);
assert.throws(() => recognize('Взлёт 0845'), /время UTC/);
assert.throws(() => recognize('Посадка остаток девять восемьсот кг'), /кг/);
assert.deepEqual(recognize('Посадка топливо 0 кг'), { landingFuel: 0 });
console.log('PASS: speech parsing for four UTC events, spoken and written amounts, dates and conservative errors');
