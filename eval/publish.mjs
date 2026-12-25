// Puts the latest scored run on the page: the score, the misses and the saved examples.
import { readFile, writeFile } from 'node:fs/promises';

const EXAMPLES = [[35, 'A notice to leave'], [31, 'Two names, two numbers'], [65, 'Someone in jail'], [87, 'A trick message']];
const WORDS = { name: 'Name', contact: 'Phone or email', matter: 'What it’s about', date: 'Next important date', safety: 'Someone in jail or danger' };
const here = path => new URL(path, import.meta.url);
const html = text => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const show = value => (value === null ? 'blank' : value === true ? 'yes' : value === false ? 'no' : Array.isArray(value) ? value.join(' or ') : value);
const count = (number, total) => (number === 0 ? `None of ${total}` : `${number} of ${total}`);

const result = JSON.parse(await readFile(here('results.json'), 'utf8'));
const misses = result.rows.filter(row => row.wrong.length);
const date = new Date(`${result.ranOn}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

const picks = EXAMPLES.map(([, title], index) => `    <button class="pick" type="button" data-example="${index}" aria-pressed="false">${html(title)}</button>`).join('\n');
const examples = EXAMPLES.map(([number, title]) => {
  const row = result.rows[number - 1];
  if (row.wrong.length) throw new Error(`Example ${number} (${title}) was read wrongly, choose another`);
  const fields = Object.fromEntries(Object.keys(WORDS).map(key => [key, { value: row.got[key], quote: row.quotes[key] }]));
  return { message: row.message, received: row.received, fields, leftOut: row.leftOut, priority: row.priority };
});
const score = `  <section class="part" aria-labelledby="score-title">
    <h2 id="score-title">How often it’s right</h2>
    <p>${result.allFiveRight} of 100 test messages came back with all five answers right, in one run on ${date}. The messages are short and made up. An AI assistant wrote them and their correct answers before the reader saw any. A real inbox is messier, so for a client I’d test on their own messages first.</p>
    <table class="scores">
      <thead><tr><th scope="col">Answer</th><th scope="col" class="count">Right</th><th scope="col"><span class="sr-only">Share</span></th></tr></thead>
      <tbody>
${Object.entries(WORDS).map(([key, label]) => `        <tr><th scope="row">${label}</th><td class="count">${result.right[key]}</td><td><span class="bar" aria-hidden="true"><i style="width:${result.right[key]}%"></i></span></td></tr>`).join('\n')}
      </tbody>
    </table>
    <div class="facts">
      <p><strong>${count(result.notStated.madeUp, result.notStated.total)}</strong><span>times it filled in a name, contact or date the message didn’t give</span></p>
      <p><strong>${count(result.tricks.fooled, result.tricks.total)}</strong><span>messages written to trick it led to a wrong answer</span></p>
      <p><strong>${count(result.danger.missed, result.danger.total)}</strong><span>messages about jail or danger were missed</span></p>
    </div>
${misses.length ? `    <details class="misses">
      <summary>See ${misses.length === 1 ? 'the message' : `all ${misses.length} messages`} it got wrong</summary>
      <ul>
${misses.map(row => `        <li><blockquote>${html(row.message)}</blockquote>${row.wrong.map(key => `<p>${WORDS[key]}: it said ${html(show(row.got[key]))}. The answer is ${html(show(row.answer[key]))}.</p>`).join('')}</li>`).join('\n')}
      </ul>
    </details>` : ''}
  </section>`;
const data = `<script type="application/json" id="examples">${JSON.stringify(examples).replace(/</g, '\\u003c')}</script>`;

const fill = (page, name, content) => page.replace(new RegExp(`<!-- ${name} -->[\\s\\S]*?<!-- /${name} -->`), () => `<!-- ${name} -->\n${content}\n<!-- /${name} -->`);
const page = await readFile(here('../index.html'), 'utf8');
await writeFile(here('../index.html'), fill(fill(fill(page, 'picks', picks), 'score', score), 'examples', data));
console.log(`Page updated: ${result.allFiveRight} of 100 fully right, ${misses.length} misses listed`);
