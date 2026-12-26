# Otra empresa

[English](new-company.md) · **Español**

Una empresa es un archivo. Hay dos: [Larkmere Painting](../companies/larkmere.ts), la de la demo, y [Fernhollow Window Care](../companies/fernhollow.ts), que limpia ventanas. La segunda está para demostrar que la primera frase es cierta: sus pruebas llevan un trabajo completo del primer mensaje al pago, en los dos idiomas, y buscan cualquier palabra de pintor.

## Pasos
1. Copia `companies/fernhollow.ts` con otro nombre, y cámbialo.
2. En `companies/mine.ts`, apunta a él.
3. `npm run check`. Una prueba busca lo que falta: un extra sin su pregunta, un precio en una respuesta que no está en la lista.
4. `npm run build:office && npm start`.

Con un modelo real, eso es todo. Las reglas con las que entiende la demo son de un pintor: otro oficio sin un modelo necesitaría las suyas, como `larkmere.words.ts`, y ese es un trabajo largo.

## Qué hay en el archivo

| | |
|---|---|
| `items` | Lo que vende: su nombre para uno y para varios, cómo se escribe en la cotización, el precio en centavos, y las horas de un equipo por unidad. Las horas deciden cuántos días lleva un trabajo |
| `asks`, `takes`, `extra` | Lo que cambia un precio. Una ventana *pregunta* si también se limpia por dentro. El *extra* es otra línea, una vez por cada ventana |
| `questions` | Cómo se hace cada pregunta, y cómo se cuenta después: «también por dentro» |
| `topics` | Lo que el asistente puede responder, con las palabras exactas de la empresa. `{window}` se cambia por su precio en la lista |
| `notOurs` | Lo que se dice cuando piden algo de otro oficio |
| `days`, `open`, `close`, `crews` | Cuándo trabajan, y cuántos trabajos a la vez |
| `rules` | Los límites del dueño el primer día. Después se cambian en la pantalla |

## Las preguntas para tu cliente
En este orden, y en una sola conversación:

1. ¿Cuáles son las diez cosas que más te piden, y cuánto cuestan?
2. ¿Qué tienes que preguntar siempre antes de dar un precio?
3. ¿Qué pregunta la gente que no sea un precio? ¿Cómo respondes?
4. ¿A qué trabajos les dices que no?
5. ¿Qué días y horas trabajas, y cuántos equipos tienes?
6. ¿Hasta qué monto dejarías salir una cotización sin verla?
7. ¿Das descuentos? ¿Hasta qué porcentaje sin pensarlo?
8. Cuando alguien no responde, ¿cuántas veces le escribes otra vez?

Pide también diez conversaciones reales, sin los nombres. Son la mejor prueba: escríbeselas al asistente y mira qué entiende.

## Qué necesita código
- Otra forma de cobrar: por hora, con un mínimo, con precios distintos por zona.
- Otro paso: una visita antes de la cotización, un anticipo, una firma.
- Un precio que depende de dos cosas a la vez.

Los pasos están en una función, [`next.ts`](../packages/engine/src/next.ts). Agregar uno es: decir ahí cuándo va, en `rules.ts` quién puede darlo, en `engine.ts` cómo se hace, y sus frases en `voice.ts` y `tell.ts`. Si se olvida uno, no compila, o lo dice la primera prueba.
