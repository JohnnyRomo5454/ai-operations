import { useSyncExternalStore } from 'react';
import type { Lang } from '@operations/engine';

export type Place = { screen: 'jobs' } | { screen: 'job'; id: string } | { screen: 'needs' } | { screen: 'agents' } | { screen: 'connections' } | { screen: 'log' };
export type Screen = Place['screen'];

/** The address says the language and the place: `#es/job/J-1016`. It can be shared, and the button to go back works. */
export function read(hash: string): { lang: Lang; place: Place } {
  const [first = '', ...rest] = hash.replace(/^#\/?/, '').split('/');
  const named = first === 'en' || first === 'es';
  const lang: Lang = named ? first : typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en';
  const [screen, id] = named ? rest : [first, ...rest];
  if (screen === 'job' && id) return { lang, place: { screen, id: decodeURIComponent(id) } };
  return { lang, place: screen === 'needs' || screen === 'agents' || screen === 'connections' || screen === 'log' ? { screen } : { screen: 'jobs' } };
}
/** The language of the address, for what is shown before there is a place. */
export const langHere = (): Lang => read(location.hash).lang;
export const link = (lang: Lang, place: Place): string => `#${lang}${place.screen === 'jobs' ? '' : place.screen === 'job' ? `/job/${encodeURIComponent(place.id)}` : `/${place.screen}`}`;

export function go(lang: Lang, place: Place, replace = false): void {
  const to = link(lang, place);
  if (location.hash === to) return;
  if (replace) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  dispatchEvent(new Event('hashchange'));
}

const listen = (listener: () => void): (() => void) => {
  addEventListener('hashchange', listener);
  addEventListener('popstate', listener);
  return () => {
    removeEventListener('hashchange', listener);
    removeEventListener('popstate', listener);
  };
};
let last = { hash: '', value: read('') };
function snapshot(): { lang: Lang; place: Place } {
  if (location.hash !== last.hash) last = { hash: location.hash, value: read(location.hash) };
  return last.value;
}
last = { hash: ' ', value: read('') };
export const useRoute = (): { lang: Lang; place: Place } => useSyncExternalStore(listen, snapshot);
