# Architecture

**English** · [Español](architecture.es.md)

```
 a customer writes ─┐                                    ┌─▶ message to the customer
 the owner decides ─┼─▶ engine ─▶ events ─▶ state ─▶ next ┼─▶ calendar, invoice
 a payment arrives ─┘      ▲        (database)            └─▶ alert to the owner
                           └──────────── and again, until there is nothing to do
```

## The pieces

| Piece | What it does | What it never does |
|---|---|---|
| `packages/engine` | The process: what happened, what is next, who may do it, and how it is done once | Know which company or which trade it is, use the network or look at the clock by itself |
| `packages/assistant` | Words: reads what customers write with rules, and writes every sentence in both languages | Decide, or put a price |
| `packages/sandbox` | An invented outside world for the demo and the tests: phones, calendar, invoices and alerts, that can fail | Go out to the network |
| `companies` | One file for each company: prices, answers, hours and limits | Have code |
| `apps/web` | The screens. With the demo inside, or fed by a server | Change what happened |
| `apps/server` | The database, the sessions, the signed doors, Telegram, Twilio and the real model | Have rules of the business |

`engine` depends on nothing. Everything else depends on it.

## A job moves because somebody asks what is next

There is no list of pending tasks. One function, [`next(job, state, now)`](../packages/engine/src/next.ts), looks at a job and says what it needs now: a step that an agent has to take, or somebody to wait for. It changes nothing, so asking twice gives the same answer. The whole process is in that function, and can be read from top to bottom.

The engine takes the step, writes what happened, and asks again.

A job that ended is not a wall. If its customer asks something, it is opened only to answer, and ends again as it had ended: nobody insists to who already said no. A yes, another date or more work put it back in motion.

```
heard ─▶ read ─▶ responded ─▶ said ─▶ delivered
              ─▶ quoted ─▶ asked_owner … settled ─▶ said ─▶ delivered
                       ─▶ accepted ─▶ times ─▶ chose ─▶ booked
                                 ─▶ work_done ─▶ invoiced ─▶ invoice_ready ─▶ paid ─▶ closed
```

## Only what is written happened

Everything that changes something is an event, with its number, its hour and who did it. The state is the result of applying all of them in order, with [`apply`](../packages/engine/src/state.ts), and nothing else changes it. The table of events does not allow changing or deleting: an error is corrected with another event.

Three things come from here for free: the record of each job, the reason of each step, and screens that cannot say something different from the server, because they apply the same events with the same function.

## Why a power cut does not matter

Two rules, in [`engine.ts`](../packages/engine/src/engine.ts):

1. **What is going to be done is written before doing it**, with a name that does not change.
2. **A service that hears the same name again does not do the thing again.** It answers what it answered the first time, and says that it was repeated.

If the power goes out between sending a message and writing that it was sent, at the next start `next` says that the message is still to be sent. It is sent with the same name, the service answers “I already did that”, and the record says it.

Twilio does not know names. So before trying again, the server asks it what it sent to that phone, and looks for the same words. Telegram does not know them either and has no list to look at: there, and only there, an alert could arrive twice.

## What is outside

Five services, each one with one or two functions: [`services.ts`](../packages/engine/src/services.ts).

| Service | In the demo | On the server |
|---|---|---|
| `ai` | Rules | Rules, or Claude ([how](ai.md)) |
| `messages` | The phone at the side | Twilio, any other one through an address, or the terminal ([how](connect.md)) |
| `calendar` | In memory | In the database, with the crews of the company |
| `payments` | In memory | Invoices in the database. The payment is told by a signed call, or by the owner |
| `alerts` | In memory | Telegram, or only the screens |

When one of them fails, its step is tried again after 2 and 8 seconds. Then the service is given for lost: its jobs wait, the customers who are waiting for it are told, the owner gets one alert, and only one step at a time tries it, after 30 seconds, 1, 2 and 5 minutes. When it answers, everything continues.

A service can also say no: a phone that does not exist, a customer who does not want messages. Trying again would change nothing, so a person looks at it.

## Who may do what

[`rules.ts`](../packages/engine/src/rules.ts) has one list of steps for each agent, and the loop looks at it before each step. Billing cannot write a quote, whatever the AI understood and whatever a customer wrote. The limits of the owner are applied in the same place, by the code.

An agent that is paused does not lose its work. Its jobs wait, and continue when it is turned on.

## The server

One program with one file of SQLite, and nothing else to install.

- **The database** is opened for one process alone. A second server on the same file does not start: two of them would do everything twice. When a write returns, it is on the disk.
- **The screens** get what happened until now and then each event when it happens, by one line that stays open (server-sent events). If it is cut, it goes on from the last event that arrived.
- **The customer** gets a link with a name of 24 characters that cannot be guessed. It shows their quote, the free days, their date or their invoice. It is plain HTML, without JavaScript.
- **The doors of other systems** only open with a signature.
- **Jobs that ended more than 30 days ago rest**: they stay in the database, and are not loaded in memory or sent to the screens. They come back whole when their customer writes again, or when the owner looks for them. That is why five years of work open in 0.6 seconds.
- **A copy of the database** is made each night, and the last fourteen stay.

## The screens

React, without any other library. They ask a `Desk` ([`desk.ts`](../apps/web/src/desk.ts)) for the state and tell it what the owner does. There are two: `Demo`, with an engine inside the page, and `Office`, with the one of the server. The screens do not know which one they have.

If an add-on of the browser breaks the page, it draws itself again ([`draw.ts`](../apps/web/src/draw.ts)). Nothing is lost, because the work lives in the engine and not in the screen.

What they say comes from [`tell.ts`](../apps/web/src/tell.ts) and [`record.ts`](../apps/web/src/record.ts), that turn each event into a sentence. Nothing on the screen is written by hand for a case.
