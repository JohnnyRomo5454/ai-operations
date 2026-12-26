# Pruebas

[English](tests.md) · **Español**

Qué se promete, cómo se prueba y qué no se ha probado. `npm run check` corre todo menos el navegador, en un minuto. `npm run e2e` corre el navegador, en cuatro.

## Nada se pierde y nada se hace dos veces

| Prueba | Dónde |
|---|---|
| Se hace un trabajo completo cortando la luz después de cada cosa que pasa afuera: primero después de la primera, luego después de la segunda, y así. Los mensajes, la fecha, la factura y los avisos tienen que ser los mismos que sin cortes | [`reliability.test.ts`](../packages/engine/test/reliability.test.ts) |
| El programa real, en su propio proceso, se apaga de golpe (`SIGKILL`) mientras un mensaje va en camino. Al cliente le llega una vez | [`power.test.ts`](../apps/server/test/power.test.ts) |
| Lo mismo, siete veces, mientras escriben doce clientes y el servicio de mensajes repite lo que no sabe si llegó | [`power.test.ts`](../apps/server/test/power.test.ts) |
| El mismo mensaje, diez veces en el mismo momento | [`doors.test.ts`](../apps/server/test/doors.test.ts) |
| Twilio recibió un mensaje y la respuesta no llegó | [`twilio.test.ts`](../apps/server/test/twilio.test.ts) |
| Dos ventanas aprueban la misma cotización a la vez | [`office.spec.ts`](../e2e/office.spec.ts) |

## Ningún agente pasa de los límites del dueño

500 historias al azar, de hasta 40 movimientos cada una, que empiezan en distintos puntos de un trabajo: clientes que escriben cualquier cosa, decisiones, pagos, servicios que se caen, agentes en pausa, reinicios y trabajos que descansan. Después de cada una se leen todos los eventos, uno por uno, buscando:

- una cotización sobre el límite que salió sin el dueño, o una sin precio
- un agente que escribió estando en pausa, o en una conversación que había tomado una persona
- una factura por algo que nadie aceptó o terminó, o con otro monto
- un mensaje a alguien que pidió silencio
- un trabajo que terminó mientras un cliente esperaba la respuesta de una persona
- una cotización que cambió después de aceptada
- un mensaje para insistir, después de que alguien dijo que no
- el mismo número de factura dos veces, un mensaje que llegó dos veces, medio centavo

Cuando todo vuelve a funcionar, nada puede quedar a medias: nadie espera una respuesta, ningún equipo va a un trabajo que terminó, y ninguna fecha está en el pasado. `RUNS=5000 npx vitest run packages/engine` hace diez veces más.

## A quien escribe se le responde

Un trabajo tiene 18 momentos: a medio preguntar, con la cotización en revisión, agendado, pagado, rechazado hace tres semanas… Y hay 33 clases de mensaje. Las 594 combinaciones se viven una por una en [`answers.test.ts`](../packages/engine/test/answers.test.ts): cada una tiene que recibir respuesta, y ninguna puede cambiar una cotización aceptada. Las únicas sin respuesta son las de quien pidió silencio y escribe “ok”.

## Entiende lo que escribe la gente

Las reglas de la demo, con 818 frases en inglés y español y la lectura exacta de cada una, en [`phrases`](../packages/assistant/test/phrases).

Cómo les fue con frases que nunca habían visto, antes de corregir nada:

| | Bien | |
|---|---|---|
| El primer grupo, 153 frases | 113 | 74% |
| El segundo, más difícil, 99 frases | 50 | 51% |
| El tercero, solo respuestas a una cotización o a una fecha, 102 frases | 75 | 74% |
| El cuarto, de quien solo vino a mirar, 122 frases | 93 | 76% |
| El quinto, con varias oraciones en cada mensaje, 71 frases | 47 | 66% |

Ahora todas están bien, porque las reglas se corrigieron con ellas. Eso no dice cómo les iría con las próximas: probablemente, dos de cada tres. Por eso una empresa usaría [un modelo real](ai.es.md), y por eso todo lo que no se entiende va a una persona.

Las frases sirven también para hacer otras, que nadie escribe a mano:

- cada una con un saludo, un “ok”, una carita, un “por favor” y las comillas curvas de un teléfono, que no pueden cambiar lo que dice
- una respuesta y una pregunta en dos mensajes cortos, en cualquier orden: unos 20,000 pares, y las dos cosas se tienen que entender
- 6,000 pedidos con los cuartos en cualquier orden, con números o palabras, comas o renglones, que se tienen que contar bien

Escriban lo que escriban, hay tres cosas que siempre se prueban: que solo un sí acepta, y solo con una cotización delante; que ningún texto lo hace fallar ni tarda; y que las órdenes escritas en un mensaje no hacen nada.

## Las pantallas muestran lo que pasó

- El estado de una pantalla, armado con lo que manda el servidor, se compara con el del servidor: desde el principio, después de un corte, mientras pasan cosas, y cuando alguien vuelve después de dos meses.
- En un navegador real: un trabajo completo con el dueño en una ventana y el cliente en otra, el servidor que se cae y vuelve, y un trabajo de hace años que se busca.
- Los datos de ejemplo se abren en 56 momentos de un año, en 6 zonas horarias, buscando frases sin sentido.

## Nadie más puede entrar

Contraseñas adivinando, una cookie que otra página intenta usar, un formulario enviado desde otro sitio, un mensaje cambiado con una firma buena, un botón tocado en otro Telegram, direcciones que intentan salir de la carpeta, nombres con HTML, acciones que no existen. En [`doors.test.ts`](../apps/server/test/doors.test.ts), [`telegram.test.ts`](../apps/server/test/telegram.test.ts) y [`pieces.test.ts`](../apps/server/test/pieces.test.ts).

## Funciona para todos

Cada pantalla en inglés y español, en 15 tamaños de 320 a 2560 píxeles, buscando lo que se sale de su lugar, no cabe o toca lo que tiene al lado. Otra vez con la letra del navegador un cuarto más grande, como la usa quien ve menos. Con axe, para las reglas de accesibilidad WCAG 2.2 AA. Una decisión tomada solo con el teclado. La demo publicada también se abre en los motores de Safari y Firefox.

Lo que llega de fuera de la página está en [`outside.spec.ts`](../e2e/outside.spec.ts): un traductor que escribe encima, la memoria del navegador cerrada o llena, el código que tarda o nunca llega, y una página que se queda abierta una noche.

## Aguanta el peso

| `node tools/crowd.ts 1000` | 1,000 clientes le escriben al programa real tan rápido como los deja, con su base de datos en el disco |
|---|---|
| Recibió todos los mensajes | en 0.9 s, y la mitad en menos de 37 ms |
| Cada cliente tuvo su cotización | a los 4.9 s |
| Repetidos | 0 |

| `node tools/year.ts .data/years 30000 1825` | Cinco años de una empresa con 16 trabajos nuevos al día, vividos con un reloj rápido |
|---|---|
| Tamaño | 992,000 eventos, 258 MB en el disco |
| El servidor abre | en 0.6 s, con 160 MB de memoria |
| La lista está en la pantalla | 0.4 s después de entrar |
| Un trabajo de hace tres años se encuentra | en 0.1 s |

Con dos núcleos, el 25 de diciembre de 2026. Con reglas en lugar de un modelo real, y un servicio de mensajes que responde al instante: con los reales, son ellos los que más tardan.

## Lo que no se ha probado

- **Un modelo de IA real, Telegram y Twilio.** Están escritos según su documentación y probados con respuestas hechas a mano. Lo que respondan de verdad puede traer sorpresas.
- **Un teléfono real.** Los tamaños y el toque son simulados.
- **Un lector de pantalla.** axe revisa los nombres y el orden, y nadie los ha escuchado.
- **Más de 1,000 clientes a la vez**, o un disco lento.
- **Una empresa trabajando con él.** Todo aquí es inventado.
