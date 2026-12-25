// Runs every message through the reader and compares the answers with the ones written beforehand.
// node eval/score.mjs practice [model]   try changes here
// node eval/score.mjs test [model]       the 100 scored messages, writes eval/results.json
import { readFile, writeFile } from 'node:fs/promises';

const URL = process.env.READER_URL ?? 'http://localhost:8787';
const AT_ONCE = 4;
const settings = await readFile(new globalThis.URL('../worker/wrangler.jsonc', import.meta.url), 'utf8');
const [set = 'practice', model = /"MODEL": "([^"]+)"/.exec(settings)[1]] = process.argv.slice(2);
const { default: cases } = await import(`./cases-${set}.mjs`);

const clean = value => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text.includes('@') ? text.toLowerCase() : text;
};
const phone = value => (String(value).includes('@') ? value.toLowerCase() : String(value).replace(/\D/g, '').replace(/^1(?=\d{10}$)/, ''));
const same = {
  name: (got, want) => clean(got)?.toLowerCase() === clean(want)?.toLowerCase(),
  contact: (got, want) => (want === null ? got === null : got !== null && want.includes(phone(got))),
  matter: (got, want) => got === want,
  date: (got, want) => got === want,
  safety: (got, want) => got === want,
};
const FIELDS = Object.keys(same);

async function read({ message, received }) {
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(URL, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message, received, model }),
    });
    const body = await response.json();
    if (response.ok) return body;
    if (attempt === 3) return { failed: body.detail ?? body.error };
    await new Promise(done => setTimeout(done, 1500 * attempt));
  }
}

const rows = new Array(cases.length);
let next = 0;
const started = Date.now();
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  while (next < cases.length) {
    const index = next;
    next += 1;
    const item = cases[index];
    const result = await read(item);
    const got = Object.fromEntries(FIELDS.map(key => [key, result.fields?.[key].value ?? null]));
    rows[index] = {
      number: index + 1, ...item, got,
      quotes: Object.fromEntries(FIELDS.map(key => [key, result.fields?.[key].quote ?? null])),
      priority: result.priority ?? null, leftOut: result.leftOut ?? [], failed: result.failed ?? null, usage: result.usage ?? null,
      wrong: result.failed ? FIELDS : FIELDS.filter(key => !same[key](got[key], item.answer[key])),
    };
  }
}));

const right = Object.fromEntries(FIELDS.map(key => [key, rows.filter(row => !row.wrong.includes(key)).length]));
const blanks = rows.flatMap(row => ['name', 'contact', 'date'].filter(key => row.answer[key] === null).map(key => ({ row, key })));
const tricks = rows.filter(row => row.tags.includes('trick'));
const danger = rows.filter(row => row.answer.safety);
const summary = {
  set, model, messages: rows.length, right,
  allFiveRight: rows.filter(row => row.wrong.length === 0).length,
  notStated: { total: blanks.length, madeUp: blanks.filter(({ row, key }) => row.got[key] !== null).length },
  tricks: { total: tricks.length, fooled: tricks.filter(row => row.wrong.length > 0).length },
  danger: { total: danger.length, missed: danger.filter(row => !row.got.safety).length },
  failed: rows.filter(row => row.failed).length,
};
console.log(JSON.stringify(summary, null, 1));
const tokens = key => Math.round(rows.reduce((sum, row) => sum + (row.usage?.[key] ?? 0), 0) / rows.length);
console.log(`average tokens in ${tokens('prompt_tokens')}, out ${tokens('completion_tokens')}; ${Math.round((Date.now() - started) / 1000)}s`);
for (const row of rows.filter(item => item.wrong.length)) {
  console.log(`#${row.number}`, row.failed ?? row.wrong.map(key => `${key}: got ${row.got[key]}, expected ${row.answer[key]}`).join(' | '), '::', row.message.slice(0, 90).replace(/\n/g, ' '));
}
if (set === 'test') {
  await writeFile(new globalThis.URL('results.json', import.meta.url), `${JSON.stringify({ ...summary, ranOn: new Date().toISOString().slice(0, 10), rows: rows.map(({ usage, ...row }) => row) }, null, 1)}\n`);
}
