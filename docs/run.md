# Putting it to work

**English** · [Español](run.es.md)

From a clean machine to a company that answers its messages.

## 1. Start it on your machine

You need Node 22.18 or later.

```sh
npm ci
cp .env.example .env
```

In `.env`, only two things are needed: a password of 12 characters or more in `OWNER_PASSWORD`, and a secret in `HOOK_SECRET` (`openssl rand -hex 32` makes one). Then:

```sh
npm run build:office
npm start
```

It says where it is open and what it has connected. If something is missing in `.env`, it does not start, and says all of it at once.

Open `http://localhost:8080` and enter with your password.

## 2. Write to it as a customer

Without a message service, what would be sent is shown in the terminal. In another one:

```sh
export HOOK_SECRET=…   # the same as in .env
BODY='{"from":"+15550142","text":"Can you paint 2 bedrooms? No ceilings. Dana Whitfield, 48 Alder Street","id":"try-1"}'
curl http://localhost:8080/hooks/messages -H "content-type: application/json" \
  -H "x-signature: sha256=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$HOOK_SECRET" | sed 's/.* //')" \
  -d "$BODY"
```

The job appears on the screen by itself. In the terminal there is a link: it is the page of the customer, where they accept the quote and choose a day.

Send the same thing again, with the same `id`: nothing happens, because it is the same message.

## 3. Put it on a server

Any machine with Node and a disk that stays. It needs little: 200 MB of memory are enough.

- **An address with https.** Put a proxy in front that has the certificate. With [Caddy](https://caddyserver.com/docs/quick-starts/reverse-proxy), these two lines are all its file:

  ```
  office.example.com
  reverse_proxy localhost:8080
  ```

  In `.env`: `PUBLIC_URL=https://office.example.com` and `BEHIND_PROXY=yes`.
- **Something that starts it again** if the machine restarts: systemd, pm2 or the one of your hosting. Closing it with SIGTERM is enough: it finishes what it is writing and leaves. Turning it off at once does not lose anything either.
- **One copy running, never two.** The second one says that the database is in use and does not start. If your hosting starts the new version before closing the old one, turn that off.

`GET /health` answers 200 when it is working.

## 4. Connect it

[Telegram, Twilio or another message service, and the payments](connect.md). [A real AI model](ai.md).

## The copies, and how to go back to one

Each night, at three in the morning of the company, a whole copy of the database is left in `copies/`, inside the data folder. The last fourteen stay. **They are on the same disk**: take them to another place, with the tool that you already use for your files.

To go back to one:

1. Close the server.
2. In the data folder, delete `operations.db`, `operations.db-wal` and `operations.db-shm`.
3. Copy the file that you want from `copies/` and call it `operations.db`.
4. Start the server.

What happened after that copy is not there. There is a test that does this.

## Updating

```sh
git pull && npm ci && npm run build:office
```

And restart. The windows that are open load the new version by themselves. The database has its version written: a server that is older than its database does not touch it, and says so.

## What it writes in the terminal

One line for each thing that arrives and for each problem, in JSON: hour, code, address and how long it took. It never writes what somebody said, their phone, or the name of the page of a customer.

## Who can enter

One password for the owner. The sessions last thirty days and are closed with “Leave”. After six wrong passwords from one address, it waits fifteen minutes. To close all the sessions, delete the table `sessions` with the server closed.

If the password is lost, write another one in `.env` and restart.
