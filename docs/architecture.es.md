# Arquitectura

[English](architecture.md) · **Español**

```
 escribe un cliente ─┐                                        ┌─▶ mensaje al cliente
 decide el dueño    ─┼─▶ motor ─▶ eventos ─▶ estado ─▶ sigue  ┼─▶ agenda, factura
 llega un pago      ─┘     ▲     (base de datos)              └─▶ aviso al dueño
                           └──────────── y otra vez, hasta que no quede nada por hacer
```

## Las piezas

| Pieza | Qué hace | Qué no hace nunca |
|---|---|---|
| `packages/engine` | El proceso: qué pasó, qué sigue, quién puede hacerlo y cómo se hace una sola vez | Saber de qué empresa o de qué oficio se trata, usar la red o mirar el reloj por su cuenta |
| `packages/assistant` | Las palabras: lee lo que escriben los clientes con reglas, y escribe cada frase en los dos idiomas | Decidir, o poner un precio |
| `packages/sandbox` | Un mundo de afuera inventado, para la demo y las pruebas: teléfonos, agenda, facturas y avisos, que pueden fallar | Salir a la red |
| `companies` | Un archivo por empresa: precios, respuestas, horarios y límites | Tener código |
| `apps/web` | Las pantallas. Con la demo adentro, o alimentadas por un servidor | Cambiar lo que pasó |
| `apps/server` | La base de datos, las sesiones, las puertas firmadas, Telegram, Twilio y el modelo real | Tener reglas del negocio |

`engine` no depende de nada. Todo lo demás depende de él.

## Un trabajo avanza porque alguien pregunta qué sigue

No hay una lista de tareas pendientes. Una función, [`next(job, state, now)`](../packages/engine/src/next.ts), mira un trabajo y dice qué necesita ahora: un paso que tiene que dar un agente, o alguien a quien esperar. No cambia nada, así que preguntar dos veces da la misma respuesta. Todo el proceso está en esa función y se puede leer de arriba a abajo.

El motor da el paso, escribe lo que pasó y vuelve a preguntar.

Un trabajo que terminó no es una pared. Si su cliente pregunta algo, se abre solo para responderle y termina otra vez como había terminado: nadie insiste a quien ya dijo que no. Un sí, otra fecha o más trabajo lo ponen otra vez en marcha.

```
heard ─▶ read ─▶ responded ─▶ said ─▶ delivered
              ─▶ quoted ─▶ asked_owner … settled ─▶ said ─▶ delivered
                       ─▶ accepted ─▶ times ─▶ chose ─▶ booked
                                 ─▶ work_done ─▶ invoiced ─▶ invoice_ready ─▶ paid ─▶ closed
```

## Solo pasó lo que está escrito

Todo lo que cambia algo es un evento, con su número, su hora y quién lo hizo. El estado es el resultado de aplicarlos todos en orden, con [`apply`](../packages/engine/src/state.ts), y nada más lo cambia. La tabla de eventos no deja modificar ni borrar: un error se corrige con otro evento.

De ahí salen gratis tres cosas: el registro de cada trabajo, el motivo de cada paso, y unas pantallas que no pueden decir algo distinto del servidor, porque aplican los mismos eventos con la misma función.

## Por qué no importa un corte de luz

Dos reglas, en [`engine.ts`](../packages/engine/src/engine.ts):

1. **Lo que se va a hacer se escribe antes de hacerlo**, con un nombre que no cambia.
2. **Un servicio que oye el mismo nombre otra vez no vuelve a hacer la cosa.** Responde lo que respondió la primera vez, y dice que era repetido.

Si se va la luz entre enviar un mensaje y anotar que se envió, al encender de nuevo `next` dice que ese mensaje todavía falta. Se envía con el mismo nombre, el servicio responde «eso ya lo hice», y el registro lo cuenta.

Twilio no conoce nombres. Por eso, antes de volver a intentar, el servidor le pregunta qué le envió a ese teléfono y busca las mismas palabras. Telegram tampoco los conoce, y no tiene una lista que mirar: ahí, y solo ahí, un aviso podría llegar dos veces.

## Lo que está afuera

Cinco servicios, cada uno con una o dos funciones: [`services.ts`](../packages/engine/src/services.ts).

| Servicio | En la demo | En el servidor |
|---|---|---|
| `ai` | Reglas | Reglas, o Claude ([cómo](ai.es.md)) |
| `messages` | El teléfono de al lado | Twilio, cualquier otro por medio de una dirección, o la terminal ([cómo](connect.es.md)) |
| `calendar` | En memoria | En la base de datos, con los equipos de la empresa |
| `payments` | En memoria | Facturas en la base de datos. El pago lo avisa una llamada firmada, o el dueño |
| `alerts` | En memoria | Telegram, o solo las pantallas |

Cuando uno falla, su paso se intenta otra vez a los 2 y a los 8 segundos. Después el servicio se da por perdido: sus trabajos esperan, a los clientes que dependen de él se les dice, el dueño recibe un solo aviso, y solo un paso a la vez lo prueba, a los 30 segundos y a los 1, 2 y 5 minutos. Cuando responde, todo continúa.

Un servicio también puede decir que no: un teléfono que no existe, un cliente que no quiere mensajes. Insistir no cambiaría nada, así que lo mira una persona.

## Quién puede hacer qué

[`rules.ts`](../packages/engine/src/rules.ts) tiene una lista de pasos para cada agente, y el motor la mira antes de cada paso. Cobros no puede escribir una cotización, haya entendido lo que haya entendido la IA y escriba lo que escriba un cliente. Los límites del dueño se aplican en el mismo lugar, con código.

Un agente en pausa no pierde su trabajo. Sus trabajos esperan, y siguen cuando se activa otra vez.

## El servidor

Un programa con un archivo de SQLite, y nada más que instalar.

- **La base de datos** la abre un solo proceso. Un segundo servidor sobre el mismo archivo no arranca: dos harían todo dos veces. Cuando una escritura termina, ya está en el disco.
- **Las pantallas** reciben lo que pasó hasta ahora y después cada evento cuando ocurre, por una línea que queda abierta (server-sent events). Si se corta, sigue desde el último evento que llegó.
- **El cliente** recibe un enlace con un nombre de 24 caracteres que no se puede adivinar. Muestra su cotización, los días libres, su fecha o su factura. Es HTML simple, sin JavaScript.
- **Las puertas de otros sistemas** solo se abren con una firma.
- **Los trabajos que terminaron hace más de 30 días descansan**: se quedan en la base de datos, y no se cargan en memoria ni se mandan a las pantallas. Vuelven completos cuando su cliente escribe otra vez, o cuando el dueño los busca. Por eso cinco años de trabajo abren en 0.6 segundos.
- **Una copia de la base de datos** se hace cada noche, y quedan las últimas catorce.

## Las pantallas

React, sin ninguna otra librería. Le piden el estado a un `Desk` ([`desk.ts`](../apps/web/src/desk.ts)) y le dicen lo que hace el dueño. Hay dos: `Demo`, con un motor dentro de la página, y `Office`, con el del servidor. Las pantallas no saben cuál tienen.

Si un complemento del navegador rompe la página, ella se vuelve a dibujar ([`draw.ts`](../apps/web/src/draw.ts)). No se pierde nada, porque el trabajo vive en el motor y no en la pantalla.

Lo que dicen sale de [`tell.ts`](../apps/web/src/tell.ts) y [`record.ts`](../apps/web/src/record.ts), que convierten cada evento en una frase. En la pantalla no hay nada escrito a mano para un caso.
