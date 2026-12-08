const actualVoiceStages = {
  'от колодок': 'offblock', 'сняли колодки': 'offblock',
  'взлет': 'takeoff', 'взлетели': 'takeoff',
  'посадка': 'landing', 'сели': 'landing',
  'на колодках': 'onblock', 'поставили колодки': 'onblock',
};
const actualVoiceStagePattern = new RegExp(
  '(^|[\\s.,;:!?—]+)(' + Object.keys(actualVoiceStages).join('|') + ')(?=$|[\\s.,;:!?—])', 'g'
);
const voiceUnits = 'ноль один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать'.split(' ');
const voiceTens = 'двадцать тридцать сорок пятьдесят шестьдесят семьдесят восемьдесят девяносто'.split(' ');
const voiceHundreds = 'сто двести триста четыреста пятьсот шестьсот семьсот восемьсот девятьсот'.split(' ');

function voiceInteger(text, clock = false) {
  if (/^(?:\d+|\d{1,3}(?: \d{3})+)$/.test(text)) return Number(text.replaceAll(' ', ''));
  const words = text.replace(/^(одна|одну)(?= |$)/, 'один').replace(/^две(?= |$)/, 'два').split(' ');
  if (clock && words.length === 2 && words[0] === 'ноль') {
    const digit = voiceUnits.indexOf(words[1]);
    return digit >= 0 && digit < 10 ? digit : NaN;
  }
  let number = 0;
  let rank = 3;
  for (const word of words) {
    const unit = voiceUnits.indexOf(word);
    const ten = voiceTens.indexOf(word);
    const hundred = voiceHundreds.indexOf(word);
    const position = hundred >= 0 ? 2 : ten >= 0 ? 1 : 0;
    if (position >= rank || (unit < 0 && ten < 0 && hundred < 0) ||
        (rank === 1 && unit >= 10) || (unit === 0 && words.length > 1)) return NaN;
    rank = position;
    number += hundred >= 0 ? 100 * (hundred + 1) : ten >= 0 ? 10 * (ten + 2) : unit;
  }
  return number;
}

function voiceClock(text, plannedDate) {
  let date = plannedDate;
  const dates = text.match(/\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.\d{4}/g) || [];
  if (dates.length > 1) throw new Error('Укажите одну дату для события.');
  if (dates.length) {
    const [day, month, year] = dates[0].split('.');
    date = year ? [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-') : dates[0];
    text = text.replace(dates[0], ' ').trim();
  }
  if (!date) throw new Error('Укажите дату события в UTC.');
  text = text.replace(/(?:^| )(?:utc|утц)(?= |$)/, ' ').trim().replace(/^в +/, '');
  const pair = text.match(/^(\d{1,2}):(\d{2})$/) ||
    text.match(/^(.+?) час(?:а|ов)? +(.+?)(?: минут[аы]?)?$/);
  let candidates = [];
  if (pair) {
    candidates = [pair.slice(1).map(part => voiceInteger(part, true))];
  } else {
    const words = text.replace(/ минут[аы]?$/, '').split(' ');
    candidates = words.slice(1).map((_, index) =>
      [words.slice(0, index + 1).join(' '), words.slice(index + 1).join(' ')]
        .map(part => /^\d+ \d/.test(part) ? NaN : voiceInteger(part, true))
    );
  }
  const valid = candidates.filter(([hours, minutes]) => hours >= 0 && hours < 24 && minutes >= 0 && minutes < 60);
  if (valid.length !== 1) throw new Error('Укажите время UTC, например 08:45.');
  return utcTime(date + 'T' + valid[0].map(value => String(value).padStart(2, '0')).join(':'));
}

function voiceFuel(text) {
  const match = text.match(/^(.+?) *(кг|килограмм(?:а|ов)?|т|тонн[ауы]?)$/);
  if (!match) throw new Error('Укажите остаток и единицу измерения: кг или тонны.');
  const [, amount, unit] = match;
  const tons = unit === 'т' || unit.startsWith('тонн');
  const decimal = tons && amount.match(/^(\d+)[,.](\d{1,3})$/);
  const thousands = amount.match(/^(.+) тысяч(?:а|и|у)?(?: (.+))?$/);
  let number = voiceInteger(amount);
  if (decimal) return readKilograms(Number(decimal[1]) * 1000 + Number(decimal[2].padEnd(3, '0')));
  if (thousands) {
    const high = voiceInteger(thousands[1]);
    const low = thousands[2] ? voiceInteger(thousands[2]) : 0;
    number = high > 0 && low < 1000 ? high * 1000 + low : NaN;
  } else if (amount === 'тысяча') number = 1000;
  return readKilograms(number * (tons ? 1000 : 1));
}

function parseActualVoice(transcript, dates) {
  const text = transcript.toLowerCase().replaceAll('ё', 'е').replace(/\s+/g, ' ').trim();
  if (!text) return {};
  const stages = [...text.matchAll(actualVoiceStagePattern)];
  if (stages[0]?.index !== 0) throw new Error('Начните фразу с события: от колодок, взлёт, посадка или на колодках.');
  const fields = {};
  const set = (key, value) => {
    if (key in fields && fields[key] !== value) throw new Error('Для одного поля продиктованы два значения.');
    fields[key] = value;
  };
  stages.forEach((stage, index) => {
    const event = actualVoiceStages[stage[2]];
    const details = text.slice(stage.index + stage[0].length, stages[index + 1]?.index)
      .replace(/^[\s,:;.!?—]+|[\s,:;.!?—]+$/g, '');
    const fuel = details.match(/(?:^|[\s,;]+)(?:остаток(?: топлива)?|топливо)(?=$|[\s,:])/);
    const time = (fuel ? details.slice(0, fuel.index) : details).replace(/[\s,;]+$/, '');
    const label = actualTimes.find(([key]) => key === event)[1];
    try {
      if (!details) throw new Error('Произнесите время UTC или остаток топлива.');
      if (time) set(event, voiceClock(time, dates[event]));
      if (fuel) set(event + 'Fuel', voiceFuel(details.slice(fuel.index + fuel[0].length).replace(/^[ ,:]+/, '')));
    } catch (error) {
      throw new Error(label + ' · ' + error.message);
    }
  });
  return fields;
}

const actualVoiceDrafts = new WeakMap();

function actualVoicePanel(plan) {
  const dates = Object.fromEntries(actualTimes.map(([key]) => [key, plan[key === 'takeoff' ? 'takeoffAt' : key].slice(0, 10)]));
  return '<section class="actual-voice" aria-label="Голосовой ввод факта" data-actual-voice="' + escapeText(JSON.stringify(dates)) + '">' +
    '<p class="hint">Назовите событие, время UTC и остаток топлива с единицей измерения. Например: «Взлёт в 08:45 UTC, остаток 49 000 килограммов».</p>' +
    '<p class="hint">Подставляется дата события из плана. При изменении даты исправьте её в поле времени.</p>' +
    textarea('actualSpeech', 'Диктовка времени и топлива', '', 1000) +
    '<p class="hint actual-voice-result" role="status"></p></section>';
}

function updateActualVoice(form) {
  const panel = form.querySelector('[data-actual-voice]');
  const previous = actualVoiceDrafts.get(form)?.changes ?? [];
  for (const { field, original, written } of previous) {
    if (field.value === written) field.value = original;
    field.removeAttribute('data-voice-filled');
  }
  const review = form.elements.actualVoiceReview;
  review.checked = false;
  review.closest('label').hidden = true;
  actualVoiceDrafts.delete(form);
  const status = panel.querySelector('.actual-voice-result');
  const transcript = form.elements.actualSpeech.value;
  status.textContent = '';
  if (!transcript.trim()) return;
  let proposed;
  try {
    proposed = parseActualVoice(transcript, JSON.parse(panel.dataset.actualVoice));
  } catch (error) {
    status.textContent = error.message + ' Исправьте текст или очистите его для ручного ввода.';
    return;
  }
  const changes = Object.entries(proposed).map(([key, value]) => {
    const field = form.elements[key];
    const original = field.value;
    field.value = String(value);
    field.setAttribute('data-voice-filled', '');
    return { field, original, written: field.value };
  });
  actualVoiceDrafts.set(form, { changes, transcript });
  review.closest('label').hidden = false;
  status.textContent = 'Поля заполнены. Сверьте дату, время UTC и массу в кг.';
}

function checkActualVoiceReview(form) {
  const draft = actualVoiceDrafts.get(form);
  const transcript = form.elements.actualSpeech.value;
  if (!draft && !transcript.trim()) return;
  if (draft?.transcript !== transcript) throw new Error('Исправьте диктовку или очистите текст для ручного ввода.');
  if (!form.elements.actualVoiceReview.checked) throw new Error('Подтвердите проверку даты, времени UTC и массы топлива.');
}

document.addEventListener('input', event => {
  const field = event.target;
  const form = field.form;
  if (form?.dataset.form !== 'actual') return;
  if (event.isComposing) {
    form.elements.actualVoiceReview.checked = false;
    return;
  }
  if (field.name === 'actualSpeech') updateActualVoice(form);
  if (actualVoiceDrafts.has(form) && field.name !== 'actualVoiceReview') form.elements.actualVoiceReview.checked = false;
});
document.addEventListener('compositionend', event => {
  if (event.target.name === 'actualSpeech' && event.target.form?.dataset.form === 'actual') {
    updateActualVoice(event.target.form);
  }
});
