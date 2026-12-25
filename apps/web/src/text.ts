import { createContext, useContext } from 'react';
import type { Lang } from '@operations/engine';

/** Every fixed text of the screens, in English and in Spanish, side by side so that no one is forgotten. */
const WORDS = {
  product: ['AI operations center', 'Centro de operaciones con IA'],
  by: ['Demo by Johnny Romo', 'Demo de Johnny Romo'],
  invented: ['Invented company, simulated AI', 'Empresa inventada, IA simulada'],
  jobs: ['Jobs', 'Trabajos'],
  needs: ['Needs you', 'Pendientes'],
  agents: ['Agents', 'Agentes'],
  connections: ['Connections', 'Conexiones'],
  log: ['Log', 'Registro'],
  menu: ['Menu', 'Menú'],
  language: ['Language', 'Idioma'],
  skipToContent: ['Skip to the content', 'Ir al contenido'],

  // Jobs
  all: ['All', 'Todos'],
  withYou: ['Needs you', 'Te esperan'],
  withCustomer: ['With the customer', 'Espera al cliente'],
  scheduled: ['On the calendar', 'En la agenda'],
  closed: ['Closed', 'Cerrados'],
  working: ['Moving now', 'En marcha'],
  search: ['Search a name, a phone or a job', 'Busca un nombre, teléfono o trabajo'],
  customer: ['Customer', 'Cliente'],
  job: ['Job', 'Trabajo'],
  stage: ['Stage', 'Etapa'],
  waitingFor: ['Waiting for', 'Espera a'],
  value: ['Value', 'Valor'],
  last: ['Last change', 'Último cambio'],
  noJobs: ['No job here', 'Aquí no hay trabajos'],
  noJobsHint: ['Try another word, or look at all of them.', 'Prueba con otra palabra, o mira todos.'],
  seeAll: ['See all the jobs', 'Ver todos los trabajos'],
  newCustomerName: ['New customer', 'Cliente nuevo'],
  more: ['Show more', 'Mostrar más'],

  // One job
  happened: ['What happened', 'Qué pasó'],
  didAndWhy: ['What the agents did, and why', 'Qué hicieron los agentes, y por qué'],
  beforeTax: ['before tax', 'antes de impuestos'],
  noPrice: ['No quote yet', 'Sin cotización'],
  takeOver: ['Take over', 'Tomar la conversación'],
  giveBack: ['Give it back to the agents', 'Devolver a los agentes'],
  closeJob: ['Close the job', 'Cerrar el trabajo'],
  writeAs: ['Write to the customer', 'Escríbele al cliente'],
  send: ['Send', 'Enviar'],
  youHaveIt: ['You have this conversation. The agents wait until you give it back.', 'Tienes esta conversación. Los agentes esperan hasta que la devuelvas.'],
  notFound: ['This job is not here', 'Este trabajo no está aquí'],
  notFoundHint: ['It may belong to a demo that was started again.', 'Puede ser de una demo que se volvió a empezar.'],
  request: ['Request', 'Pedido'],
  quote: ['Quote', 'Cotización'],
  booking: ['Date', 'Fecha'],
  work: ['Work', 'Obra'],
  payment: ['Payment', 'Pago'],
  you: ['You', 'Tú'],
  nextStep: ['Next', 'Lo que sigue'],
  toLatest: ['See the latest', 'Ver lo último'],

  // Decisions
  approve: ['Approve and send', 'Aprobar y enviar'],
  change: ['Change it', 'Cambiar'],
  dontSend: ['Don’t send it', 'No enviar'],
  sendThis: ['Send this quote', 'Enviar esta cotización'],
  sendPrice: ['Send with this price', 'Enviar con este precio'],
  goBack: ['Go back', 'Volver'],
  unitPrice: ['Price of each one', 'Precio de cada uno'],
  percentOff: ['Percent off', 'Porcentaje de descuento'],
  total: ['Total', 'Total'],
  noPriceYet: ['No price', 'Sin precio'],
  giveDiscount: ['Send with the discount', 'Enviar con el descuento'],
  keepPrice: ['Keep the price', 'Mantener el precio'],
  yourAnswer: ['Your answer', 'Tu respuesta'],
  useAgain: ['Use this answer when somebody asks it again', 'Usar esta respuesta cuando alguien vuelva a preguntarlo'],
  sendAnswer: ['Send the answer', 'Enviar la respuesta'],
  iWrite: ['I’ll write to them', 'Yo le escribo'],
  letAgent: ['Let the agents go on', 'Que sigan los agentes'],
  yesDone: ['Yes, send the invoice', 'Sí, enviar la factura'],
  notYet: ['Not yet', 'Todavía no'],
  amountWrong: ['Write an amount, for example 1,250', 'Escribe un monto, por ejemplo 1,250'],
  percentWrong: ['Between 0 and 50', 'Entre 0 y 50'],
  answerEmpty: ['Write the answer first', 'Primero escribe la respuesta'],
  openJob: ['See the whole job', 'Ver el trabajo completo'],
  nothingNeeds: ['Nothing needs you', 'No hay nada pendiente'],
  nothingNeedsHint: ['When an agent reaches one of your limits, or does not know something, it stops and it appears here.', 'Cuando un agente llega a uno de tus límites, o no sabe algo, se detiene y aparece aquí.'],

  // Agents
  working1: ['Working', 'Trabajando'],
  paused: ['Paused', 'En pausa'],
  pausedHint: ['Its jobs wait. Nothing is lost.', 'Sus trabajos esperan. No se pierde nada.'],
  alone: ['On its own', 'Por su cuenta'],
  asks: ['Asks you first', 'Te pregunta antes'],
  never: ['Never', 'Nunca'],
  today: ['Today', 'Hoy'],
  save: ['Save', 'Guardar'],
  answers: ['What it can answer', 'Lo que puede responder'],
  fromYou: ['Learned from you', 'Lo aprendió de ti'],
  remove: ['Remove', 'Quitar'],

  // Connections
  usedFor: ['What it is for', 'Para qué sirve'],
  state: ['State', 'Estado'],
  callsToday: ['Calls', 'Llamadas'],
  failed: ['Failed', 'Fallaron'],
  repeated: ['Repeats avoided', 'Repetidos evitados'],
  lastAnswer: ['Last answer', 'Última respuesta'],
  working2: ['Working', 'Funciona'],
  notAnswering: ['Not answering', 'No responde'],
  cutOff: ['Cut it off', 'Cortar'],
  bringBack: ['Bring it back', 'Restablecer'],

  // Log
  time: ['Time', 'Hora'],
  who: ['Who', 'Quién'],
  what: ['What', 'Qué'],
  everybody: ['Everybody', 'Todos'],
  download: ['Download as CSV', 'Descargar en CSV'],
  noLog: ['Nothing matches', 'Nada coincide'],
  company: ['The company', 'La empresa'],

  // The outside
  beCustomer: ['Be the customer', 'Sé el cliente'],
  testIt: ['Put it to the test', 'Ponlo a prueba'],
  textMessages: ['Text messages', 'Mensajes de texto'],
  writeMessage: ['Write a message', 'Escribe un mensaje'],
  accept: ['Accept the quote', 'Aceptar la cotización'],
  accepted: ['Accepted', 'Aceptada'],
  oldQuote: ['Replaced by another', 'Reemplazada por otra'],
  pay: ['Pay', 'Pagar'],
  paid: ['Paid', 'Pagada'],
  invoice: ['Invoice', 'Factura'],
  notDelivered: ['Not delivered yet', 'Sin entregar todavía'],
  anotherCustomer: ['Start as another customer', 'Empezar como otro cliente'],
  typing: ['Writing', 'Escribiendo'],
  sayHi: ['You are the customer. Write what you would write to a painter.', 'Eres el cliente. Escribe lo que le escribirías a un pintor.'],
  ownerTurn: ['Now it is the turn of the owner', 'Ahora le toca al dueño'],
  goDecide: ['Go and decide', 'Ir a decidir'],
  yourSide: ['The company', 'La empresa'],
  theirSide: ['The customer', 'El cliente'],

  // Time
  skipAhead: ['Skip ahead', 'Adelantar'],
  demoClock: ['Clock of the demo', 'Reloj de la demo'],
  startAgain: ['Start again', 'Empezar de nuevo'],
  machineOff: ['The system is off', 'El sistema está apagado'],
  machineOffHint: ['A power cut, in the middle of a step.', 'Un corte de luz, a la mitad de un paso.'],
} as const;

export type Word = keyof typeof WORDS;
export const word = (key: Word, lang: Lang): string => WORDS[key][lang === 'en' ? 0 : 1];

export const LangContext = createContext<Lang>('en');
/** The language of the screen, the fixed texts, and a way to choose between two texts. */
export function useText(): { lang: Lang; t: (key: Word) => string; L: (en: string, es: string) => string } {
  const lang = useContext(LangContext);
  return { lang, t: (key) => word(key, lang), L: (en, es) => (lang === 'en' ? en : es) };
}
