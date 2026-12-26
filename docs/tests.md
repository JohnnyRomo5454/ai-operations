# Tests

**English** · [Español](tests.es.md)

What is promised, how it is tested, and what has not been tested. `npm run check` runs all of it but the browser, in a minute. `npm run e2e` runs the browser, in four.

## Nothing is lost, and nothing is done twice

| Test | Where |
|---|---|
| A whole job is done with the power cut after each thing that happens outside: first after the first one, then after the second, and so on. The messages, the date, the invoice and the alerts have to be the same as without cuts | [`reliability.test.ts`](../packages/engine/test/reliability.test.ts) |
| The real program, in its own process, is killed (`SIGKILL`) while a message is on its way. The customer gets it once | [`power.test.ts`](../apps/server/test/power.test.ts) |
| The same, seven times, while twelve customers write and the message service repeats what it is not sure about | [`power.test.ts`](../apps/server/test/power.test.ts) |
| The same message, ten times at the same moment | [`doors.test.ts`](../apps/server/test/doors.test.ts) |
| Twilio took a message and the answer did not arrive | [`twilio.test.ts`](../apps/server/test/twilio.test.ts) |
| Two windows approve the same quote at once | [`office.spec.ts`](../e2e/office.spec.ts) |

## No agent passes the limits of the owner

500 random stories, of up to 40 moves each, that begin at different points of a job: customers who write anything, decisions, payments, services that fall, agents that are paused, restarts and jobs that rest. After each one, all the events are read one by one looking for:

- a quote above the limit that left without the owner, or one without a price
- an agent that wrote while it was paused, or in a conversation that a person had taken
- an invoice for something that nobody accepted or finished, or with another amount
- a message to somebody who asked for silence
- a job that ended while a customer was waiting for the answer of a person
- a quote that changed after it was accepted
- a message to insist, after somebody said no
- the same invoice number twice, a message that arrived twice, half a cent

When everything works again, nothing can be left half done: nobody waits for an answer, no crew goes to a job that ended, and no date is in the past. `RUNS=5000 npx vitest run packages/engine` does ten times more.

## Whoever writes gets an answer

A job has 18 moments: half asked, with the quote being checked, booked, paid, rejected three weeks ago… And there are 33 kinds of message. The 594 combinations are lived one by one in [`answers.test.ts`](../packages/engine/test/answers.test.ts): each one has to get an answer, and none may change a quote that was accepted. The only ones without an answer are those of somebody who asked for silence and writes “ok”.

## It understands what people write

The rules of the demo, with 818 phrases in English and Spanish and the exact reading of each one, in [`phrases`](../packages/assistant/test/phrases).

How well they did with phrases that they had never seen, before correcting anything:

| | Right | |
|---|---|---|
| The first group, 153 phrases | 113 | 74% |
| The second one, harder, 99 phrases | 50 | 51% |
| The third one, only answers to a quote or to a date, 102 phrases | 75 | 74% |
| The fourth one, of people who only came to look, 122 phrases | 93 | 76% |
| The fifth one, with several sentences in each message, 71 phrases | 47 | 66% |

Now all of them are right, because the rules were corrected with them. That does not say how well they would do with the next ones: probably, two of each three. That is why a company would use [a real model](ai.md), and why everything that is not understood goes to a person.

The phrases are also used to make others, that nobody writes by hand:

- each one with a greeting, an “ok”, a smile, a “please” and the curly quotes of a phone, that may not change what it means
- an answer and a question in two short messages, in any order: some 20,000 pairs, and both things have to be understood
- 6,000 orders with the rooms in any order, with digits or words, commas or lines, that have to be counted right

Whatever they write, there are three things that are always tested: that only a yes accepts, and only with a quote in front; that no text makes it fail or takes long; and that orders written in a message do nothing.

## The screens show what happened

- The state of a screen, built from what the server sends, is compared with the one of the server: from the beginning, after a cut, while things happen, and when somebody comes back after two months.
- In a real browser: a whole job with the owner in one window and the customer in another, the server that falls and comes back, and a job of years ago that is looked for.
- The sample data is opened at 56 moments of a year, in 6 time zones, to look for sentences that do not make sense.

## Nobody else can enter

Passwords by guessing, a cookie that another page tries to use, a form sent from another site, a changed message with a good signature, a button pressed in another Telegram, addresses that try to leave the folder, names with HTML, actions that do not exist. In [`doors.test.ts`](../apps/server/test/doors.test.ts), [`telegram.test.ts`](../apps/server/test/telegram.test.ts) and [`pieces.test.ts`](../apps/server/test/pieces.test.ts).

## It works for everybody

Each screen in English and Spanish, in 15 sizes from 320 to 2560 pixels, looking for what goes out of its place, does not fit or touches what it has beside it. Again with the letters of the browser a quarter bigger, as people who see less use them. With axe, for the accessibility rules WCAG 2.2 AA. A decision taken only with the keyboard. The published demo is also opened in the engines of Safari and Firefox.

What comes from outside the page is in [`outside.spec.ts`](../e2e/outside.spec.ts): a translator that writes over it, the memory of the browser closed or full, code that takes long or never arrives, and a page that is left open for a night.

## It holds the weight

| `node tools/crowd.ts 1000` | 1,000 customers write to the real program as fast as it lets them, with its database on the disk |
|---|---|
| All the messages were taken | in 0.9 s, and half of them in less than 37 ms |
| Each customer had a quote | after 4.9 s |
| Repeated | 0 |

| `node tools/year.ts .data/years 30000 1825` | Five years of a company with 16 new jobs a day, lived with a fast clock |
|---|---|
| Size | 992,000 events, 258 MB on the disk |
| The server opens | in 0.6 s, with 160 MB of memory |
| The list is on the screen | 0.4 s after entering |
| A job of three years ago is found | in 0.1 s |

With two cores, on 25 December 2026. With rules in the place of a real model, and a message service that answers at once: with real ones, they are what takes the longest.

## What has not been tested

- **A real AI model, Telegram and Twilio.** They are written from their documentation and tested with answers made by hand. What they really answer can bring surprises.
- **A real phone.** The sizes and the touch are simulated.
- **A screen reader.** The names and the order are checked by axe, and nobody has listened to them.
- **More than 1,000 customers at once**, or a slow disk.
- **A company working with it.** Everything here is invented.
