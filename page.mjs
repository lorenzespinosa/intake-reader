// The page. Examples show saved results. "Write your own" asks the live service.
import { priorityOf } from './src/reader.mjs';

const LABELS = { name: 'Name', contact: 'Contact', matter: 'About', date: 'Date', safety: 'Safety' };
const WHEN = {
  today: ['Call today', 'M12 7v6m0 3.5v.01M12 3 2.5 20h19Z'],
  week: ['Call this week', 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z'],
  normal: ['Normal order', 'm8 12.5 3 3 5.5-6.5M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z'],
};
const $ = id => document.getElementById(id);
const examples = JSON.parse($('examples').textContent);
const service = document.querySelector('meta[name="reader-service"]').content;
const inputs = Object.fromEntries(Object.keys(LABELS).map(key => [key, $(`f-${key}`)]));
let received = examples[0].received;

const longDate = iso => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', {
  weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC',
});

const withDashes = contact => (contact.includes('@') ? contact
  : contact.replace(/^\D*(?:\+?1\D+)?(\d{3})\D*(\d{3})\D*(\d{4})\D*$/, '$1-$2-$3'));

// Find a quote in the message even if the spacing, case or quote marks differ slightly.
function locate(message, quote) {
  const pattern = quote.trim().split(/\s+/)
    .map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/['\u2018\u2019]/g, "['\u2018\u2019]").replace(/["\u201c\u201d]/g, '["\u201c\u201d]'))
    .join('\\s+');
  const found = new RegExp(pattern, 'i').exec(message);
  return found && { start: found.index, end: found.index + found[0].length };
}

function showMessage(message, fields) {
  const spots = Object.keys(LABELS)
    .filter(key => fields[key].quote)
    .map(key => ({ key, ...locate(message, fields[key].quote) }))
    .filter(spot => spot.end)
    .sort((a, b) => a.start - b.start || a.end - b.end)
    .reduce((kept, spot) => (kept.length && spot.start < kept.at(-1).end ? kept : [...kept, spot]), []);
  const parts = [];
  let at = 0;
  for (const { key, start, end } of spots) {
    const mark = document.createElement('mark');
    mark.dataset.for = key;
    mark.dataset.label = LABELS[key];
    mark.append(message.slice(start, end));
    parts.push(message.slice(at, start), mark);
    at = end;
  }
  $('message').replaceChildren(...parts, message.slice(at));
}

function showWhen(priority) {
  const [title, path] = WHEN[priority.level];
  $('when').dataset.level = priority.level;
  $('when-title').textContent = title;
  $('when-reason').textContent = priority.reason;
  $('when-icon').setAttribute('d', path);
}

function showRecord({ fields, leftOut = [], priority }) {
  for (const key of ['name', 'contact', 'date']) inputs[key].value = fields[key].value ?? '';
  inputs.contact.value = withDashes(inputs.contact.value);
  inputs.date.classList.toggle('empty', !inputs.date.value);
  inputs.matter.value = fields.matter.value;
  inputs.safety.value = fields.safety.value ? 'yes' : 'no';
  for (const key of ['name', 'contact', 'date']) $(`n-${key}`).hidden = !leftOut.includes(key);
  showWhen(priority);
  $('record').classList.remove('done');
  $('approve').hidden = false;
  $('finish-note').textContent = 'Check it, change anything that’s wrong, then approve.';
}

function show(result, message) {
  received = result.received;
  $('arrived').textContent = `Arrived ${longDate(received)}`;
  showMessage(message, result.fields);
  showRecord(result);
}

function choose(button) {
  for (const pick of document.querySelectorAll('.pick')) pick.setAttribute('aria-pressed', String(pick === button));
  const own = 'own' in button.dataset;
  $('own').hidden = !own;
  $('message').hidden = own;
  $('record').classList.toggle('waiting', own);
  $('record').inert = own;
  $('error').hidden = true;
  if (own) { $('arrived').textContent = 'Use made-up details.'; $('text').focus(); return; }
  const example = examples[Number(button.dataset.example)];
  show(example, example.message);
}

async function readOwn(event) {
  event.preventDefault();
  const message = $('text').value.trim();
  $('error').hidden = true;
  if (message.length < 5) { $('error').textContent = 'Write a message first.'; $('error').hidden = false; $('text').focus(); return; }
  $('go').disabled = true;
  $('go').textContent = 'Reading…';
  try {
    const response = await fetch(service, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message }), signal: AbortSignal.timeout(30_000),
    });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error), { shown: true });
    show(result, message);
    $('message').hidden = false;
    $('record').classList.remove('waiting');
    $('record').inert = false;
    $('announce').textContent = `Record ready. ${$('when-title').textContent}. ${$('when-reason').textContent}.`;
  } catch (error) {
    $('error').textContent = error.shown ? error.message : 'The reader didn’t answer. Try again in a moment.';
    $('error').hidden = false;
  } finally {
    $('go').disabled = false;
    $('go').textContent = 'Read it';
  }
}

for (const pick of document.querySelectorAll('.pick')) pick.addEventListener('click', () => choose(pick));
$('own').addEventListener('submit', readOwn);
$('text').addEventListener('input', () => { $('length').textContent = `${$('text').value.length} of ${$('text').maxLength}`; });
for (const [key, input] of Object.entries(inputs)) {
  const light = on => $('message').querySelector(`[data-for="${key}"]`)?.classList.toggle('lit', on);
  input.closest('.row').addEventListener('pointerenter', () => light(true));
  input.closest('.row').addEventListener('pointerleave', () => light(false));
  input.addEventListener('focus', () => light(true));
  input.addEventListener('blur', () => light(false));
}
for (const key of ['date', 'safety']) inputs[key].addEventListener('change', () => {
  inputs.date.classList.toggle('empty', !inputs.date.value);
  const ahead = inputs.date.value >= received ? inputs.date.value : null;
  showWhen(priorityOf({ date: { value: ahead }, safety: { value: inputs.safety.value === 'yes' } }, received));
});
$('approve').addEventListener('click', () => {
  $('record').classList.add('done');
  $('approve').hidden = true;
  $('finish-note').textContent = 'Approved. In a real office, this is when it would be saved to your client system. Here, nothing is saved or sent.';
  $('announce').textContent = $('finish-note').textContent;
});
choose(document.querySelector('.pick'));
