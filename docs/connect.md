# Connecting

**English** · [Español](connect.es.md)

What the server can use, and how. Everything is optional: without any of this it works, with the messages in the terminal and the decisions on the screen.

**What has been proved, and what has not.** Each connection was written from the documentation of its service, on 25 December 2026, and is tested with answers made by hand. None has been used with a real account. The first day with one, try the whole job with your own phone.

## Telegram: the alerts of the owner

When a job needs you, you get a message with its data and its buttons. A touch decides it.

1. In Telegram, write to [@BotFather](https://t.me/BotFather), send `/newbot`, and copy the token that it gives you.
2. Open the conversation with your new bot and write anything to it. A bot cannot begin a conversation.
3. Open `https://api.telegram.org/bot<your token>/getUpdates` and look for the number in `"chat":{"id":…}`.
4. In `.env`: `TELEGRAM_TOKEN` and `TELEGRAM_CHAT`. Restart.

The buttons only work in that conversation. If somebody else finds the bot, their buttons do nothing. The alerts carry the name of the customer and what they wrote, so they go through Telegram.

It asks Telegram for the answers, so your server does not need to be on the internet for this. Used of its [API](https://core.telegram.org/bots/api): `sendMessage`, `getUpdates`, `answerCallbackQuery` and `editMessageText`.

## Twilio: text messages and WhatsApp

1. In the [console](https://console.twilio.com), copy the account (it begins with AC) and its token, and get a number.
2. In `.env`: `TWILIO_ACCOUNT`, `TWILIO_TOKEN` and `TWILIO_FROM` (the number, such as `+15550100`, or a messaging service that begins with MG). Restart.
3. In the settings of the number, in “A message comes in”, write `https://office.example.com/hooks/twilio`, with POST. It has to be the same address as in `PUBLIC_URL`.

What arrives is only read if it has the signature of Twilio. Before trying again a message that was cut in the middle, the server asks Twilio what it sent, so that the customer does not get it twice. If Twilio says later that a message never arrived, the job stops and waits for the owner.

**Before using it, know this:**
- To write to phones of the United States from a normal number, the company has to be [registered](https://www.twilio.com/docs/messaging/compliance/a2p-10dlc). Without that, the messages [are blocked](https://www.twilio.com/docs/api/errors/30034). It takes days, and it is done by the company.
- In WhatsApp, 24 hours after the last message of the customer, only [approved templates](https://www.twilio.com/docs/api/errors/63016) can be sent. The answers of this system arrive. The reminder of the day before and the follow-ups would need those templates, and that part is not written: they would not arrive, and the owner would be told.
- In both, write only to who wrote to you first. A customer who writes “stop” is left in peace by the system, and [Twilio blocks that phone too](https://www.twilio.com/docs/api/errors/21610) until it writes “start”. With a date or an invoice under way, a person follows.

Used of its documentation: [messages](https://www.twilio.com/docs/messaging/api/message-resource), [what arrives](https://www.twilio.com/docs/messaging/guides/webhook-request), [what happened to each one](https://www.twilio.com/docs/messaging/guides/track-outbound-message-status) and [signatures](https://www.twilio.com/docs/usage/webhooks/webhooks-security).

## Any other message service

Two addresses: one of yours that sends, and one of the server that receives. In the middle there can be a flow of n8n or Make, or a small function.

### To send
In `MESSAGES_URL`, your address. It gets this:

```http
POST
content-type: application/json
idempotency-key: 5b0c2f1e
x-signature: sha256=…

{"key":"5b0c2f1e","to":"+15550142","text":"Here is your quote…","lang":"en"}
```

And it answers:

| Answer | What the server understands |
|---|---|
| 200 with `{"ref":"any name"}` | It was sent |
| 200 with `{"ref":"…","repeated":true}`, or 409 | It had been sent before |
| 408, 425, 429 or 5xx, or nothing in 15 seconds | It did not work: it will be tried again |
| Any other | It said no: a person looks at it |

**The rule that matters:** the same `key` can arrive twice, after a power cut. Keep the ones that you already sent, and do not send them again.

If you know later that one never arrived, tell it to `/hooks/undelivered`, signed as the others: `{"ref":"any name","reason":"The phone is off"}`. The job stops and waits for the owner.

### To receive
```http
POST https://office.example.com/hooks/messages
content-type: application/json
x-signature: sha256=…

{"from":"+15550142","text":"Can you paint 2 bedrooms?","id":"the name of this message"}
```

`id` is the name that your service gives to each message. With the same one, it is read once. `lang` (`en` or `es`) can be added if it is known; if not, it is seen in what they write.

### The signature
It is the HMAC with SHA-256 of the exact text of the body, with the `HOOK_SECRET` of `.env`, in hexadecimal and with `sha256=` before.

In n8n: a Webhook node with “Raw Body” on, a Crypto node (action Hmac, SHA256, over the binary field `data`, in hex), and an If that compares `sha256=` and the result with the header `x-signature`.

## Payments

When the money arrives, tell the server:

```http
POST https://office.example.com/hooks/payments
content-type: application/json
x-signature: sha256=…

{"id":"the name of this payment","number":2001,"amount":168000}
```

`number` is the one of the invoice, and `amount` is in cents. If it is the exact amount, the customer gets the thanks and the job closes. If it is another one, nobody decides alone: it waits for the owner.

The owner can also mark an invoice as paid on the screen, for cash or a transfer.

It does not charge cards. To do it, put in the middle the company that you already use, and let its notice of “paid” make this call.

## Another calendar, another accounting program

Each service is a few functions: they are in [`services.ts`](../packages/engine/src/services.ts), with their comments. Write them for the program that you use, and put them in [`open.ts`](../apps/server/src/open.ts) in the place of the ones that are there. The engine does not know the difference.
