import type { Company } from '@operations/engine';

/**
 * Fernhollow Window Care: another invented company, of another trade. It is here to prove that a company is only this file:
 * its tests run whole jobs with it, on the same engine, the same screens and the same server.
 */
export const fernhollow: Company = {
  name: 'Fernhollow Window Care',
  owner: 'Ivan',
  timeZone: 'America/Toronto',
  days: [1, 2, 3, 4, 5],
  open: 9,
  close: 16,
  crews: 3,
  quoteDays: 14,

  rules: { waitSeconds: 2, quoteLimit: 40_000, discountLimit: 5, followUps: 1, followUpHours: 48, remindOwnerHours: 4, quietFrom: 19, quietTo: 9 },

  items: [
    { id: 'window', name: { en: ['window', 'windows'], es: ['ventana', 'ventanas'] }, line: { en: 'Window, outside', es: 'Ventana, por fuera' }, unit: 'each', cents: 900, hours: 0.12, asks: ['inside'], takes: ['screens'] },
    { id: 'inside', name: { en: ['inside', 'insides'], es: ['interior', 'interiores'] }, line: { en: 'Window, inside', es: 'Ventana, por dentro' }, unit: 'each', cents: 600, hours: 0.1, extra: 'inside' },
    { id: 'screen', name: { en: ['screen', 'screens'], es: ['mosquitero', 'mosquiteros'] }, line: { en: 'Screen, washed', es: 'Mosquitero, lavado' }, unit: 'each', cents: 350, hours: 0.05, extra: 'screens' },
    { id: 'skylight', name: { en: ['skylight', 'skylights'], es: ['tragaluz', 'tragaluces'] }, line: { en: 'Skylight', es: 'Tragaluz' }, unit: 'each', cents: 2_200, hours: 0.3 },
    { id: 'gutter', name: { en: ['gutter', 'gutters'], es: ['canaleta', 'canaletas'] }, line: { en: 'Gutters, cleaned', es: 'Canaletas, limpieza' }, unit: 'ft', cents: 175, hours: 0.012, howMany: { en: 'How long are the gutters, in feet, more or less?', es: '¿Cuántos pies de largo tienen las canaletas, más o menos?' } },
  ],

  questions: {
    work: { name: { en: 'what to clean', es: 'qué limpiar' }, ask: { en: 'What would you like us to clean?', es: '¿Qué te gustaría que limpiemos?' } },
    rooms: { name: { en: 'how many windows', es: 'cuántas ventanas' }, ask: { en: 'How many windows does it have, more or less?', es: '¿Cuántas ventanas tiene, más o menos?' } },
    inside: { name: { en: 'the inside', es: 'por dentro' }, ask: { en: 'Should we clean them on the inside too?', es: '¿Las limpiamos también por dentro?' }, yes: { en: 'inside too', es: 'también por dentro' } },
    screens: { name: { en: 'the screens', es: 'los mosquiteros' }, ask: { en: 'Should we wash the screens too?', es: '¿Lavamos también los mosquiteros?' }, yes: { en: 'with the screens', es: 'con los mosquiteros' } },
  },

  notOurs: { en: 'We only clean windows and gutters, so I can’t help with that part.', es: 'Solo limpiamos ventanas y canaletas, así que con esa parte no puedo ayudarte.' },

  topics: [
    { id: 'hours', name: { en: 'Working hours', es: 'Horario' }, answer: { en: 'We work Monday to Friday, from 9 AM to 4 PM.', es: 'Trabajamos de lunes a viernes, de 9 a. m. a 4 p. m.' } },
    { id: 'rain', name: { en: 'What if it rains', es: 'Si llueve' }, answer: { en: 'Light rain doesn’t matter. With strong wind or a storm, we move the visit at no cost.', es: 'Una lluvia ligera no importa. Con viento fuerte o tormenta, cambiamos la visita sin costo.' } },
    { id: 'payment', name: { en: 'How to pay', es: 'Forma de pago' }, answer: { en: 'You pay when the work is done, by card or bank transfer.', es: 'Pagas cuando el trabajo está terminado, con tarjeta o transferencia.' } },
    { id: 'prices', name: { en: 'Price list', es: 'Lista de precios' }, answer: { en: 'A window is {window} outside and {inside} more inside. A skylight is {skylight}.', es: 'Una ventana cuesta {window} por fuera y {inside} más por dentro. Un tragaluz, {skylight}.' } },
  ],
};
