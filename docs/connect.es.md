# Conectar

[English](connect.md) · **Español**

Qué puede usar el servidor, y cómo. Todo es opcional: sin nada de esto funciona, con los mensajes en la terminal y las decisiones en la pantalla.

**Qué está comprobado y qué no.** Cada conexión se escribió con la documentación de su servicio, el 25 de diciembre de 2026, y se prueba con respuestas hechas a mano. Ninguna se ha usado con una cuenta real. El primer día con una, haz el recorrido completo con tu propio teléfono.

## Telegram: los avisos del dueño

Cuando un trabajo te necesita, te llega un mensaje con sus datos y sus botones. Con un toque queda decidido.

1. En Telegram, escríbele a [@BotFather](https://t.me/BotFather), manda `/newbot` y copia el token que te da.
2. Abre la conversación con tu bot nuevo y escríbele cualquier cosa. Un bot no puede empezar una conversación.
3. Abre `https://api.telegram.org/bot<tu token>/getUpdates` y busca el número en `"chat":{"id":…}`.
4. En `.env`: `TELEGRAM_TOKEN` y `TELEGRAM_CHAT`. Reinicia.

Los botones solo funcionan en esa conversación. Si alguien más encuentra el bot, sus botones no hacen nada. Los avisos llevan el nombre del cliente y lo que escribió, así que pasan por Telegram.

El servidor le pregunta a Telegram por las respuestas, así que para esto no necesita estar en internet. Se usa de su [API](https://core.telegram.org/bots/api): `sendMessage`, `getUpdates`, `answerCallbackQuery` y `editMessageText`.

## Twilio: mensajes de texto y WhatsApp

1. En la [consola](https://console.twilio.com), copia la cuenta (empieza con AC) y su token, y consigue un número.
2. En `.env`: `TWILIO_ACCOUNT`, `TWILIO_TOKEN` y `TWILIO_FROM` (el número, como `+15550100`, o un servicio de mensajes que empieza con MG). Reinicia.
3. En los ajustes del número, en «A message comes in», escribe `https://office.example.com/hooks/twilio`, con POST. Tiene que ser la misma dirección de `PUBLIC_URL`.

Lo que llega solo se lee si trae la firma de Twilio. Antes de volver a intentar un mensaje que se cortó a la mitad, el servidor le pregunta a Twilio qué envió, para que al cliente no le llegue dos veces. Si Twilio dice después que un mensaje nunca llegó, el trabajo se detiene y espera al dueño.

**Antes de usarlo, ten en cuenta:**
- Para escribir a teléfonos de Estados Unidos desde un número normal, la empresa tiene que estar [registrada](https://www.twilio.com/docs/messaging/compliance/a2p-10dlc). Sin eso, los mensajes [se bloquean](https://www.twilio.com/docs/api/errors/30034). Toma días, y lo hace la empresa.
- En WhatsApp, pasadas 24 horas del último mensaje del cliente, solo se pueden enviar [plantillas aprobadas](https://www.twilio.com/docs/api/errors/63016). Las respuestas de este sistema llegan. El recordatorio del día antes y los seguimientos necesitarían esas plantillas, y esa parte no está escrita: no llegarían, y al dueño se le avisa.
- En los dos, escríbele solo a quien te escribió primero. A un cliente que escribe «stop», el sistema lo deja en paz, y [Twilio también bloquea ese teléfono](https://www.twilio.com/docs/api/errors/21610) hasta que escriba «start». Con una fecha o una factura en marcha, lo sigue una persona.

Se usa de su documentación: [mensajes](https://www.twilio.com/docs/messaging/api/message-resource), [lo que llega](https://www.twilio.com/docs/messaging/guides/webhook-request), [qué pasó con cada uno](https://www.twilio.com/docs/messaging/guides/track-outbound-message-status) y [firmas](https://www.twilio.com/docs/usage/webhooks/webhooks-security).

## Cualquier otro servicio de mensajes

Dos direcciones: una tuya que envía, y una del servidor que recibe. En el medio puede haber un flujo de n8n o Make, o una función pequeña.

### Para enviar
En `MESSAGES_URL`, tu dirección. Le llega esto:

```http
POST
content-type: application/json
idempotency-key: 5b0c2f1e
x-signature: sha256=…

{"key":"5b0c2f1e","to":"+15550142","text":"Here is your quote…","lang":"en"}
```

Y responde:

| Respuesta | Qué entiende el servidor |
|---|---|
| 200 con `{"ref":"cualquier nombre"}` | Se envió |
| 200 con `{"ref":"…","repeated":true}`, o 409 | Ya se había enviado |
| 408, 425, 429 o 5xx, o nada en 15 segundos | No funcionó: se vuelve a intentar |
| Cualquier otra | Dijo que no: lo mira una persona |

**La regla que importa:** la misma `key` puede llegar dos veces, después de un corte de luz. Guarda las que ya enviaste, y no las envíes otra vez.

Si después sabes que uno nunca llegó, avísalo en `/hooks/undelivered`, firmado como los demás: `{"ref":"cualquier nombre","reason":"El teléfono está apagado"}`. El trabajo se detiene y espera al dueño.

### Para recibir
```http
POST https://office.example.com/hooks/messages
content-type: application/json
x-signature: sha256=…

{"from":"+15550142","text":"Can you paint 2 bedrooms?","id":"the name of this message"}
```

`id` es el nombre que tu servicio le da a cada mensaje. Con el mismo, se lee una sola vez. Se puede agregar `lang` (`en` o `es`) si se conoce; si no, se nota en lo que escriben.

### La firma
Es el HMAC con SHA-256 del texto exacto del cuerpo, con el `HOOK_SECRET` de `.env`, en hexadecimal y con `sha256=` delante.

En n8n: un nodo Webhook con «Raw Body» activado, un nodo Crypto (acción Hmac, SHA256, sobre el campo binario `data`, en hex), y un If que compara `sha256=` y el resultado con la cabecera `x-signature`.

## Los pagos

Cuando llega el dinero, avísale al servidor:

```http
POST https://office.example.com/hooks/payments
content-type: application/json
x-signature: sha256=…

{"id":"the name of this payment","number":2001,"amount":168000}
```

`number` es el de la factura, y `amount` va en centavos. Si es el monto exacto, el cliente recibe el agradecimiento y el trabajo se cierra. Si es otro, nadie decide solo: espera al dueño.

El dueño también puede marcar una factura como pagada en la pantalla, para efectivo o una transferencia.

No cobra tarjetas. Para eso, pon en el medio la empresa que ya usas, y que su aviso de «pagado» haga esta llamada.

## Otra agenda, otro programa de contabilidad

Cada servicio son unas funciones: están en [`services.ts`](../packages/engine/src/services.ts), con sus comentarios. Escríbelas para el programa que usas, y ponlas en [`open.ts`](../apps/server/src/open.ts) en lugar de las que hay. El motor no nota la diferencia.
