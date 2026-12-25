# Intake Reader

**[Try it](https://lorenzespinosa.com/intake-reader/)** · [See the score](https://lorenzespinosa.com/intake-reader/#score-title)

People write to an office in all sorts of ways. Intake Reader turns one of those messages into a short record: who wrote, how to reach them, what it's about, the next important date, and whether someone is in jail or danger right now.

It's a demo for a made-up law office. Please use made-up details.

## What makes it safe to check

- **Every answer shows its source.** The AI must give the exact words behind each answer. If a name, contact or date can't be found in the message, the code leaves it blank.
- **The message can't give orders.** The AI can only fill in five fixed answers. It has no way to send, save or approve anything.
- **A fixed rule sets the order.** The AI finds the date. Plain code counts the days and decides who gets called first.
- **A possible emergency is never dropped.** If the AI thinks someone is in jail or danger but its quote doesn't match, the warning stays so a person looks.
- **A person approves.** Every answer can be changed first. In the demo, approving saves nothing.

## The score

[`eval/cases-test.mjs`](eval/cases-test.mjs) holds 100 made-up messages with their correct answers. Some name several people, some give dates in words, some aren't in English, and 14 try to trick the reader.

- An AI assistant wrote the messages and answers. They were committed before any model read them.
- Changes to the instructions were tried on 20 separate [practice messages](eval/cases-practice.mjs), never on the 100.
- One of the 100 took too long to answer and was sent a second time. On the live page, you'd be asked to try again.
- The page shows the result, including every message it got wrong. The full output is in [`eval/results.json`](eval/results.json).

These are short, made-up messages. The score doesn't tell you how it would do on a real inbox, so test it on your own messages first.

## How it works

| Part | What it does |
| --- | --- |
| [`src/reader.mjs`](src/reader.mjs) | The instructions to the AI, the checks on its answers and the call-order rule |
| [`worker/`](worker) | A Cloudflare Worker that reads one message at a time |
| [`index.html`](index.html), [`page.mjs`](page.mjs) | The page. The examples are saved results, and "Write your own" is live |
| [`eval/`](eval) | The test messages, the scoring script and the results |

The live service takes up to 300 messages a day and 5 a minute per visitor, which for ordinary messages uses about 28% of Cloudflare's free AI allowance. It doesn't save or log messages.

## Run it yourself

You need Node.js 22 or newer and a Cloudflare account.

```sh
npx wrangler login
echo 'SCORING=yes' > worker/.dev.vars
npx wrangler dev --config worker/wrangler.jsonc
```

In a second terminal, run `node eval/score.mjs practice`. To publish your own copy, change `SITE` in [`worker/wrangler.jsonc`](worker/wrangler.jsonc) to your address, then run `npx wrangler deploy --config worker/wrangler.jsonc`. Don't put `SCORING` in that file: it turns the limits off.

The page uses the shared styles of [lorenzespinosa.com](https://lorenzespinosa.com), so it looks plain anywhere else.

## License

[MIT](LICENSE)
