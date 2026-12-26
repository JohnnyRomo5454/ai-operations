import { resolve } from 'node:path';
import type { Lang } from '@operations/engine';
import { PRICES, type Model } from './claude.ts';
import type { TwilioAccount } from './twilio.ts';

export type Settings = {
  port: number;
  /** Where the database and its copies are. */
  folder: string;
  /** Where the screens are, already built. */
  screens: string;
  /** The address where people open it, without a slash at the end. */
  url: string;
  lang: Lang;
  password: string;
  /** Signs what other systems send here, and what is sent to them. */
  secret: string;
  /** There is a proxy in front, that says who is behind each visit. */
  proxy: boolean;
  /** An address that sends the messages, or Twilio. */
  messages?: string;
  twilio?: TwilioAccount;
  telegram?: { token: string; chat: string };
  ai?: { key: string; model: Model; dollarsPerDay: number };
};

/** A folder without a beginning is counted from here, wherever the program was started. */
const ROOT = resolve(import.meta.dirname, '../../..');

/** Reads everything from the environment, and says at once all that is missing, in plain words. */
export function readSettings(env: Readonly<Record<string, string | undefined>>): Settings | { missing: string[] } {
  const missing: string[] = [];
  const get = (name: string): string => env[name]?.trim() ?? '';
  const need = (ok: boolean, words: string): void => { if (!ok) missing.push(words); };
  const address = (text: string): boolean => /^https:\/\/[^\s]+[^/\s]$/.test(text) || /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/[^\s]*[^/\s])?$/.test(text);

  const port = Number(get('PORT') || '8080');
  need(Number.isInteger(port) && port > 0 && port < 65_536, 'PORT: a number between 1 and 65535.');
  const url = get('PUBLIC_URL') || `http://localhost:${port}`;
  need(address(url), 'PUBLIC_URL: the address where people open it, such as https://office.example.com, without a slash at the end. Only localhost can go without https.');
  const password = get('OWNER_PASSWORD');
  need(password.length >= 12, 'OWNER_PASSWORD: the password of the owner, with 12 characters or more.');
  const secret = get('HOOK_SECRET');
  need(secret.length >= 32, 'HOOK_SECRET: 32 characters or more, to sign the messages. `openssl rand -hex 32` makes one.');
  const lang = get('OWNER_LANGUAGE') || 'en';
  need(lang === 'en' || lang === 'es', 'OWNER_LANGUAGE: en or es.');

  const messages = get('MESSAGES_URL');
  need(!messages || address(messages), 'MESSAGES_URL: the address that sends the messages, with https.');
  const twilio = { account: get('TWILIO_ACCOUNT'), token: get('TWILIO_TOKEN'), from: get('TWILIO_FROM') };
  const some = Object.values(twilio).filter(Boolean).length;
  need(some === 0 || some === 3, 'TWILIO_ACCOUNT, TWILIO_TOKEN and TWILIO_FROM go together: the account, its token, and the number that sends.');
  need(!twilio.account || /^AC[0-9a-f]{32}$/i.test(twilio.account), 'TWILIO_ACCOUNT: it begins with AC and has 34 characters.');
  need(!twilio.from || /^(?:\+\d{5,15}|MG[0-9a-f]{32})$/i.test(twilio.from), 'TWILIO_FROM: a number such as +15550100, or a messaging service that begins with MG.');
  need(!(messages && some), 'MESSAGES_URL and TWILIO_ACCOUNT: only one of them can send the messages.');
  const [token, chat] = [get('TELEGRAM_TOKEN'), get('TELEGRAM_CHAT')];
  need(Boolean(token) === Boolean(chat), 'TELEGRAM_TOKEN and TELEGRAM_CHAT go together: the bot, and the conversation of the owner with it.');
  need(!token || /^\d+:[\w-]{20,}$/.test(token), 'TELEGRAM_TOKEN: it looks like 123456:ABC, as BotFather gives it.');
  need(!chat || /^-?\d+$/.test(chat), 'TELEGRAM_CHAT: a number.');
  const key = get('ANTHROPIC_API_KEY');
  const model = get('AI_MODEL') || 'claude-haiku-5-5';
  need(Object.hasOwn(PRICES, model), `AI_MODEL: one of ${Object.keys(PRICES).join(', ')}. Its price is needed to respect the budget.`);
  const dollarsPerDay = Number(get('AI_DOLLARS_PER_DAY') || '1');
  need(dollarsPerDay > 0 && dollarsPerDay <= 100, 'AI_DOLLARS_PER_DAY: a number up to 100.');

  if (missing.length > 0) return { missing };
  return {
    port, url, password, secret, lang: lang as Lang, folder: resolve(ROOT, get('DATA_FOLDER') || '.data'), screens: resolve(ROOT, get('SCREENS_FOLDER') || 'apps/web/dist-office'), proxy: get('BEHIND_PROXY') === 'yes',
    ...(messages ? { messages } : {}), ...(some === 3 ? { twilio } : {}), ...(token ? { telegram: { token, chat } } : {}), ...(key ? { ai: { key, model: model as Model, dollarsPerDay } } : {}),
  };
}
