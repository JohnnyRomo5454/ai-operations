# Ponerlo a trabajar

[English](run.md) · **Español**

De una máquina limpia a una empresa que responde sus mensajes.

## 1. Encenderlo en tu máquina

Necesitas Node 22.18 o más nuevo.

```sh
npm ci
cp .env.example .env
```

En `.env` solo hacen falta dos cosas: una contraseña de 12 caracteres o más en `OWNER_PASSWORD`, y un secreto en `HOOK_SECRET` (`openssl rand -hex 32` hace uno). Después:

```sh
npm run build:office
npm start
```

Dice dónde está abierto y qué tiene conectado. Si falta algo en `.env` no arranca, y lo dice todo de una vez.

Abre `http://localhost:8080` y entra con tu contraseña.

## 2. Escribirle como cliente

Sin un servicio de mensajes, lo que se enviaría se ve en la terminal. En otra:

```sh
export HOOK_SECRET=…   # el mismo de .env
BODY='{"from":"+15550142","text":"Can you paint 2 bedrooms? No ceilings. Dana Whitfield, 48 Alder Street","id":"try-1"}'
curl http://localhost:8080/hooks/messages -H "content-type: application/json" \
  -H "x-signature: sha256=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$HOOK_SECRET" | sed 's/.* //')" \
  -d "$BODY"
```

El trabajo aparece solo en la pantalla. En la terminal hay un enlace: es la página del cliente, donde acepta la cotización y elige el día.

Manda lo mismo otra vez, con el mismo `id`: no pasa nada, porque es el mismo mensaje.

## 3. Ponerlo en un servidor

Cualquier máquina con Node y un disco que permanezca. Necesita poco: con 200 MB de memoria alcanza.

- **Una dirección con https.** Pon delante un proxy que tenga el certificado. Con [Caddy](https://caddyserver.com/docs/quick-starts/reverse-proxy), estas dos líneas son todo su archivo:

  ```
  office.example.com
  reverse_proxy localhost:8080
  ```

  En `.env`: `PUBLIC_URL=https://office.example.com` y `BEHIND_PROXY=yes`.
- **Algo que lo encienda otra vez** si la máquina se reinicia: systemd, pm2 o el de tu hosting. Para cerrarlo basta un SIGTERM: termina lo que está escribiendo y sale. Apagarlo de golpe tampoco pierde nada.
- **Una sola copia encendida, nunca dos.** La segunda dice que la base de datos está en uso y no arranca. Si tu hosting enciende la versión nueva antes de cerrar la anterior, desactiva eso.

`GET /health` responde 200 cuando está trabajando.

## 4. Conectarlo

[Telegram, Twilio u otro servicio de mensajes, y los pagos](connect.es.md). [Un modelo de IA real](ai.es.md).

## Las copias, y cómo volver a una

Cada noche, a las tres de la mañana de la empresa, queda una copia completa de la base de datos en `copies/`, dentro de la carpeta de datos. Se guardan las últimas catorce. **Están en el mismo disco**: llévalas a otro lugar, con la herramienta que ya usas para tus archivos.

Para volver a una:

1. Cierra el servidor.
2. En la carpeta de datos, borra `operations.db`, `operations.db-wal` y `operations.db-shm`.
3. Copia el archivo que quieras de `copies/` y ponle de nombre `operations.db`.
4. Enciende el servidor.

Lo que pasó después de esa copia no está. Hay una prueba que hace esto.

## Actualizarlo

```sh
git pull && npm ci && npm run build:office
```

Y reiniciar. Las ventanas abiertas cargan solas la versión nueva. La base de datos tiene escrita su versión: un servidor más viejo que su base de datos no la toca, y lo dice.

## Qué escribe en la terminal

Una línea por cada cosa que llega y por cada problema, en JSON: hora, código, dirección y cuánto tardó. Nunca escribe lo que dijo alguien, su teléfono, ni el nombre de la página de un cliente.

## Quién puede entrar

Una contraseña para el dueño. Las sesiones duran treinta días y se cierran con «Salir». Después de seis contraseñas equivocadas desde una dirección, espera quince minutos. Para cerrar todas las sesiones, borra la tabla `sessions` con el servidor cerrado.

Si se pierde la contraseña, escribe otra en `.env` y reinicia.
