import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { company, words } from '../../../companies/mine.ts';
import { openOffice } from './open.ts';
import { readSettings } from './settings.ts';

const settings = readSettings(process.env);
if ('missing' in settings) {
  console.error(`The server needs this in its environment (.env.example explains each one):\n- ${settings.missing.join('\n- ')}`);
  process.exit(1);
}
if (!existsSync(join(settings.screens, 'office.html'))) {
  console.error('The screens are not built yet: npm run build:office');
  process.exit(1);
}

const office = await openOffice(settings, { company, words, fetch, now: Date.now, print: (line) => console.log(line) }).catch((problem: unknown) => {
  const text = problem instanceof Error ? problem.message : String(problem);
  console.error(/locked/i.test(text) ? 'The database is in use: another copy of this server is already working with it.' : text);
  process.exit(1);
});
office.server.on('error', (problem: Error) => {
  console.error(problem.message);
  process.exit(1);
});
office.server.listen(settings.port, () => {
  console.log(`${company.name} is open at ${settings.url}`);
  console.log(`  Understands with: ${settings.ai ? `${settings.ai.model}, up to $${settings.ai.dollarsPerDay} a day` : 'rules (there is no ANTHROPIC_API_KEY)'}`);
  console.log(`  Messages: ${settings.twilio ? `Twilio, from ${settings.twilio.from}` : (settings.messages ?? 'shown here (there is no MESSAGES_URL or TWILIO_ACCOUNT)')}`);
  console.log(`  Alerts: ${settings.telegram ? 'Telegram' : 'only in the screens (there is no TELEGRAM_TOKEN)'}`);
});

let leaving = false;
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    if (leaving) process.exit(1);
    leaving = true;
    void office.close().then(() => process.exit(0));
  });
}
