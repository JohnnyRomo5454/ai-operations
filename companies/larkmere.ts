import type { Company } from '@operations/engine';

/**
 * Larkmere Painting: an invented company. This file is everything that is written once for each client: what they sell and for
 * how much, what they let the assistant answer, when they work, and the limits that the owner starts with.
 */
export const larkmere: Company = {
  name: 'Larkmere Painting',
  owner: 'Nora',
  timeZone: 'America/Vancouver',
  days: [1, 2, 3, 4, 5, 6],
  open: 8,
  close: 17,
  crews: 2,
  quoteDays: 30,

  rules: { waitSeconds: 1, quoteLimit: 100_000, discountLimit: 0, followUps: 2, followUpHours: 24, remindOwnerHours: 2, quietFrom: 20, quietTo: 8 },

  items: [
    { id: 'bedroom', name: { en: ['bedroom', 'bedrooms'], es: ['cuarto', 'cuartos'] }, line: { en: 'Bedroom, walls', es: 'Cuarto, paredes' }, unit: 'each', cents: 42_000, hours: 3, asks: ['ceilings'], takes: ['trim'] },
    { id: 'room', name: { en: ['room', 'rooms'], es: ['habitación', 'habitaciones'] }, line: { en: 'Room, walls', es: 'Habitación, paredes' }, unit: 'each', cents: 42_000, hours: 3, asks: ['ceilings'], takes: ['trim'] },
    { id: 'office', name: { en: ['office', 'offices'], es: ['oficina', 'oficinas'] }, line: { en: 'Office, walls', es: 'Oficina, paredes' }, unit: 'each', cents: 42_000, hours: 3, asks: ['ceilings'], takes: ['trim'] },
    { id: 'living', name: { en: ['living room', 'living rooms'], es: ['sala', 'salas'] }, line: { en: 'Living room, walls', es: 'Sala, paredes' }, unit: 'each', cents: 61_000, hours: 4.5, asks: ['ceilings'], takes: ['trim'] },
    { id: 'dining', name: { en: ['dining room', 'dining rooms'], es: ['comedor', 'comedores'] }, line: { en: 'Dining room, walls', es: 'Comedor, paredes' }, unit: 'each', cents: 46_000, hours: 3, asks: ['ceilings'], takes: ['trim'] },
    { id: 'kitchen', name: { en: ['kitchen', 'kitchens'], es: ['cocina', 'cocinas'] }, line: { en: 'Kitchen, walls', es: 'Cocina, paredes' }, unit: 'each', cents: 48_000, hours: 3, asks: ['ceilings'], takes: ['trim'] },
    { id: 'bathroom', name: { en: ['bathroom', 'bathrooms'], es: ['baño', 'baños'] }, line: { en: 'Bathroom, walls', es: 'Baño, paredes' }, unit: 'each', cents: 29_000, hours: 2, asks: ['ceilings'], takes: ['trim'] },
    { id: 'hallway', name: { en: ['hallway', 'hallways'], es: ['pasillo', 'pasillos'] }, line: { en: 'Hallway, walls', es: 'Pasillo, paredes' }, unit: 'each', cents: 33_000, hours: 2, asks: ['ceilings'], takes: ['trim'] },
    { id: 'ceiling', name: { en: ['ceiling', 'ceilings'], es: ['techo', 'techos'] }, line: { en: 'Ceiling', es: 'Techo' }, unit: 'each', cents: 14_000, hours: 0.5, extra: 'ceilings' },
    { id: 'trim', name: { en: ['trim', 'trim'], es: ['zócalos y molduras', 'zócalos y molduras'] }, line: { en: 'Baseboards and trim', es: 'Zócalos y molduras' }, unit: 'each', cents: 9_500, hours: 0.5, extra: 'trim' },
    { id: 'door', name: { en: ['door', 'doors'], es: ['puerta', 'puertas'] }, line: { en: 'Door, both sides', es: 'Puerta, dos caras' }, unit: 'each', cents: 8_500, hours: 0.4, howMany: { en: 'How many doors are there?', es: '¿Cuántas puertas son?' } },
    { id: 'cabinet', name: { en: ['cabinet door', 'cabinet doors'], es: ['puerta de gabinete', 'puertas de gabinete'] }, line: { en: 'Kitchen cabinet door', es: 'Puerta de gabinete de cocina' }, unit: 'each', cents: 9_500, hours: 0.6, howMany: { en: 'How many cabinet doors are there?', es: '¿Cuántas puertas tienen los gabinetes?' } },
    { id: 'deck', name: { en: ['deck', 'deck'], es: ['terraza de madera', 'terraza de madera'] }, line: { en: 'Deck, stain and seal', es: 'Terraza de madera, tinte y sellado' }, unit: 'sqft', cents: 450, hours: 0.015, howMany: { en: 'How big is the deck, more or less? For example, 12 by 20 feet.', es: '¿De qué tamaño es la terraza, más o menos? Por ejemplo, 12 por 20 pies.' } },
    { id: 'fence', name: { en: ['fence', 'fence'], es: ['cerca', 'cerca'] }, line: { en: 'Fence, both sides', es: 'Cerca, dos caras' }, unit: 'ft', cents: 900, hours: 0.03, howMany: { en: 'How long is the fence, in feet?', es: '¿Cuántos pies de largo tiene la cerca?' } },
  ],

  questions: {
    work: { name: { en: 'what to paint', es: 'qué pintar' }, ask: { en: 'What would you like us to paint?', es: '¿Qué te gustaría pintar?' } },
    rooms: { name: { en: 'which rooms', es: 'qué cuartos' }, ask: { en: 'Which rooms? For example: 3 bedrooms, the living room and 2 bathrooms.', es: '¿Qué espacios son? Por ejemplo: 3 cuartos, la sala y 2 baños.' } },
    ceilings: { name: { en: 'the ceilings', es: 'los techos' }, ask: { en: 'Should we paint the ceilings too?', es: '¿Pintamos también los techos?' }, yes: { en: 'with ceilings', es: 'con techos' } },
    trim: { name: { en: 'the trim', es: 'los zócalos' }, ask: { en: 'Should we paint the baseboards and the trim too?', es: '¿Pintamos también los zócalos y las molduras?' }, yes: { en: 'with trim', es: 'con zócalos' } },
  },

  notOurs: { en: 'We only paint, so I can’t help with that part.', es: 'Solo hacemos pintura, así que con esa parte no puedo ayudarte.' },

  topics: [
    { id: 'process', name: { en: 'How it works', es: 'Cómo funciona' }, answer: { en: 'You tell me what to paint, and I send you a quote here. If you accept it, you choose a day. You pay when the work is done.', es: 'Me dices qué quieres pintar y te mando la cotización por aquí. Si la aceptas, eliges el día. Pagas cuando el trabajo está terminado.' } },
    { id: 'services', name: { en: 'What we paint', es: 'Qué pintamos' }, answer: { en: 'Inside homes and offices, we paint walls, ceilings, trim, doors and kitchen cabinets. Outside, decks and fences. For any other paint work, Nora sets the price.', es: 'Dentro de casas y oficinas pintamos paredes, techos, zócalos, puertas y gabinetes de cocina. Por fuera, terrazas de madera y cercas. Para otros trabajos de pintura, Nora pone el precio.' } },
    { id: 'hours', name: { en: 'Working hours', es: 'Horario' }, answer: { en: 'We work Monday to Saturday, from 8 AM to 5 PM.', es: 'Trabajamos de lunes a sábado, de 8 a. m. a 5 p. m.' } },
    { id: 'area', name: { en: 'Service area', es: 'Zona de trabajo' }, answer: { en: 'We work in Harrow Bay and up to 30 miles around it.', es: 'Trabajamos en Harrow Bay y hasta 30 millas alrededor.' } },
    { id: 'insured', name: { en: 'License and insurance', es: 'Licencia y seguro' }, answer: { en: 'Yes, we are licensed, and insured for up to $2 million.', es: 'Sí, tenemos licencia y un seguro de hasta $2 millones.' } },
    { id: 'warranty', name: { en: 'Warranty', es: 'Garantía' }, answer: { en: 'The work has a 2-year warranty. If the paint peels or blisters, we fix it at no cost.', es: 'El trabajo tiene 2 años de garantía. Si la pintura se levanta o hace burbujas, lo arreglamos sin costo.' } },
    { id: 'paint', name: { en: 'Paint and materials', es: 'Pintura y materiales' }, answer: { en: 'The price includes the paint, two coats and all the materials. You choose the color, and we bring samples.', es: 'El precio incluye la pintura, dos manos y todos los materiales. Tú eliges el color y nosotros llevamos muestras.' } },
    { id: 'duration', name: { en: 'How long it takes', es: 'Cuánto tarda' }, answer: { en: 'A crew paints about three rooms a day. With the quote you also get the number of days.', es: 'Un equipo pinta unos tres espacios al día. Con la cotización te digo también cuántos días son.' } },
    { id: 'payment', name: { en: 'How to pay', es: 'Forma de pago' }, answer: { en: 'You pay when the work is done, by card or bank transfer. There is no deposit.', es: 'Pagas cuando el trabajo está terminado, con tarjeta o transferencia. No pedimos anticipo.' } },
    { id: 'small', name: { en: 'Small jobs', es: 'Trabajos pequeños' }, answer: { en: 'Yes, we take small jobs too: one room, or one door. The price is the one on the list.', es: 'Sí, también hacemos trabajos pequeños: un cuarto o una puerta. El precio es el de la lista.' } },
    { id: 'estimate', name: { en: 'Free quote', es: 'Cotización gratis' }, answer: { en: 'The quote is free, and you don’t need a visit.', es: 'La cotización es gratis y no hace falta una visita.' } },
    { id: 'furniture', name: { en: 'Furniture', es: 'Muebles' }, answer: { en: 'We move and cover the furniture, and put everything back in its place.', es: 'Movemos y cubrimos los muebles, y los dejamos otra vez en su lugar.' } },
    { id: 'pets', name: { en: 'Pets, children and smell', es: 'Mascotas, niños y olor' }, answer: { en: 'We use low-odor paint. It is best to keep children and pets out of the room for about 4 hours, until it dries.', es: 'Usamos pintura de bajo olor. Es mejor que los niños y las mascotas no entren por unas 4 horas, hasta que seque.' } },
    { id: 'home', name: { en: 'Being home', es: 'Estar en casa' }, answer: { en: 'You don’t have to be home. You can leave us a key or a door code.', es: 'No tienes que quedarte en casa. Puedes dejarnos una llave o el código de la puerta.' } },
    { id: 'crew', name: { en: 'Who does the work', es: 'Quién va' }, answer: { en: 'Two painters from our own team come to every job. We don’t subcontract.', es: 'A cada trabajo van dos pintores de nuestro equipo. No subcontratamos.' } },
    { id: 'dates', name: { en: 'When we can start', es: 'Cuándo podemos empezar' }, answer: { en: 'We can usually start within the week. When you accept the quote, I send you the free days.', es: 'Normalmente podemos empezar en la misma semana. Cuando aceptas la cotización te mando los días libres.' } },
    { id: 'cancel', name: { en: 'Changes and cancellations', es: 'Cambios y cancelaciones' }, answer: { en: 'You can change or cancel the date for free until 24 hours before.', es: 'Puedes cambiar o cancelar la fecha sin costo hasta 24 horas antes.' } },
    { id: 'languages', name: { en: 'Languages', es: 'Idiomas' }, answer: { en: 'Yes, we speak English and Spanish.', es: 'Sí, hablamos español e inglés.' } },
    { id: 'why', name: { en: 'Why we ask for a name and address', es: 'Por qué pedimos el nombre y la dirección' }, answer: { en: 'They go on the written quote, and the crew needs the address to find you.', es: 'El nombre y la dirección van en la cotización, y el equipo los necesita para llegar.' } },
    { id: 'advice', name: { en: 'Is it worth painting the ceilings?', es: '¿Vale la pena pintar los techos?' }, answer: { en: 'If a ceiling has stains, or hasn’t been painted in years, it’s worth doing now: next to fresh walls, it shows. Each one adds {ceiling}.', es: 'Si un techo tiene manchas o lleva años sin pintar, vale la pena hacerlo ahora: al lado de paredes nuevas, se nota. Cada uno suma {ceiling}.' } },
    { id: 'prices', name: { en: 'Price list', es: 'Lista de precios' }, answer: { en: 'From our list: a bedroom is {bedroom}, a living room {living}, a kitchen {kitchen} and a bathroom {bathroom}, walls only. A ceiling adds {ceiling}.', es: 'De nuestra lista: un cuarto cuesta {bedroom}, una sala {living}, una cocina {kitchen} y un baño {bathroom}, solo paredes. Cada techo suma {ceiling}.' } },
  ],
};
