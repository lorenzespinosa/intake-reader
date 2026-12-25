// The live service behind the "Write your own" box. It reads one message and forgets it.
import { DurableObject } from 'cloudflare:workers';
import { MAX_LENGTH, SCHEMA, buildMessages, checkRecord, parseReply } from '../src/reader.mjs';

const TIMEOUT_MS = 25_000;

// Counts readings per day so the service stays inside the free allowance.
export class DailyLimit extends DurableObject {
  async take(limit) {
    const today = new Date().toISOString().slice(0, 10);
    const saved = await this.ctx.storage.get('count');
    const used = saved?.day === today ? saved.used : 0;
    if (used >= limit) return false;
    await this.ctx.storage.put('count', { day: today, used: used + 1 });
    return true;
  }
}

const withTimeout = promise => {
  let timer;
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Timed out')), TIMEOUT_MS); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
};

const localDate = timeZone => {
  try { return new Date().toLocaleDateString('en-CA', { timeZone }); }
  catch { return new Date().toISOString().slice(0, 10); }
};

async function readOnce(env, model, message, received) {
  const reply = await withTimeout(env.AI.run(model, {
    messages: buildMessages(message, received),
    response_format: { type: 'json_schema', json_schema: { name: 'intake_record', schema: SCHEMA } },
    chat_template_kwargs: { enable_thinking: false },
    max_completion_tokens: 700,
    temperature: 0,
  }));
  return { ...checkRecord(parseReply(reply), message, received), usage: reply?.usage };
}

// Now and then the AI returns an incomplete record. One more try fixes it.
async function readMessage(...input) {
  try { return await readOnce(...input); }
  catch (error) {
    if (error.message === 'Timed out') throw error;
    console.warn('Trying again:', error.message);
    return readOnce(...input);
  }
}

export default {
  async fetch(request, env) {
    const scoring = env.SCORING === 'yes'; // set only on the author's machine, never deployed
    const allowed = scoring || request.headers.get('origin') === env.SITE;
    const headers = {
      'access-control-allow-origin': env.SITE,
      'access-control-allow-methods': 'POST',
      'access-control-allow-headers': 'content-type',
      'cache-control': 'no-store',
      vary: 'origin',
    };
    const send = (status, body) => Response.json(body, { status, headers });

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return send(405, { error: 'Send a message with POST.' });
    if (!allowed) return send(403, { error: 'This service only answers its own page.' });
    if (Number(request.headers.get('content-length') ?? 0) > 10_000) return send(413, { error: 'That message is too long.' });

    let body;
    try { body = await request.json(); } catch { return send(400, { error: 'The message could not be read.' }); }
    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    if (message.length < 5) return send(400, { error: 'Write a message first.' });
    if (message.length > MAX_LENGTH) return send(400, { error: `Keep it under ${MAX_LENGTH} characters.` });

    try {
      if (!scoring) {
        const { success } = await env.PER_VISITOR.limit({ key: request.headers.get('cf-connecting-ip') ?? 'unknown' });
        if (!success) return send(429, { error: 'That was a few in a row. Try again in a minute.' });
        const open = await env.DAILY_LIMIT.getByName('all').take(Number(env.READINGS_PER_DAY));
        if (!open) return send(429, { error: 'Today’s free readings are used up. The examples still work, and it opens again tomorrow.' });
      }
      const received = scoring && body.received ? body.received : localDate(request.cf?.timezone);
      const { usage, ...record } = await readMessage(env, (scoring && body.model) || env.MODEL, message, received);
      return send(200, scoring ? { ...record, usage } : record);
    } catch (error) {
      console.error('Reading failed:', error.message); // never log the message itself
      return send(502, { error: 'The reader didn’t answer. Try again in a moment.', ...(scoring && { detail: error.message }) });
    }
  },
};
