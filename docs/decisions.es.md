# Decisiones

[English](decisions.md) · **Español**

Qué se eligió, por qué y cuánto cuesta.

## La IA solo lee
Un modelo que escribe cotizaciones acierta casi siempre, y con dinero «casi» no alcanza. Por eso llena un formulario con lo que quiso decir el cliente, y ese formulario no tiene dónde poner un precio, un total ni una fecha que no se ofreció. **Lo que cuesta:** cada cosa nueva que pueda pedir un cliente necesita un lugar en el formulario y una regla.

## Los mensajes son frases escritas por una persona
Cada una se puede leer, traducir y corregir antes de que le llegue a alguien. Ninguna promete algo que la empresa no hace. **Lo que cuesta:** el asistente suena correcto y no brillante, y no improvisa.

## Eventos, y no una tabla con el presente
Una tabla que se actualiza olvida cómo llegó ahí. Con eventos, el registro y los motivos no son un extra: son los datos. **Lo que cuesta:** más espacio (unos 9 kB por trabajo) y una idea más que aprender para quien lea el código.

## `next` en lugar de una cola de tareas
Una cola hay que mantenerla de acuerdo con la realidad: tareas que sobran, que faltan, que corren dos veces. Aquí lo que sigue se calcula cada vez, a partir de lo que pasó. **Lo que cuesta:** después de cada paso se vuelve a mirar todo el trabajo. Toma microsegundos.

## Un programa y un archivo
Una empresa pequeña no tiene quién cuide un grupo de servidores. SQLite en un archivo se copia, se mueve y se restaura como cualquier otro, y sostiene treinta mil trabajos sin esfuerzo. **Lo que cuesta:** un servidor a la vez. Si la máquina falla, hay que encenderlo en otra con la última copia. Para tener dos máquinas trabajando a la vez, el almacén y el candado tendrían que ir a una base de datos como Postgres. El motor no cambiaría: solo pide `load` y `append`.

## Sin framework en el servidor
Las puertas son una docena, y cada una son unas líneas. Node ya trae lo que hace falta: HTTP, SQLite, firmas y contraseñas. El servidor no depende del paquete de nadie, así que no hay nada que actualizar con urgencia. **Lo que cuesta:** lo que un framework da gratis, aquí está escrito y probado: límites de tamaño, cabeceras, direcciones que no son direcciones.

## Una decisión tiene dos botones, no un chat
El dueño está pintando una pared cuando le llega el aviso. Lo que hay que decidir viene con sus datos y se resuelve de un toque, o abre la pantalla exacta. **Lo que cuesta:** lo que no cabe en un botón, como poner un precio, necesita la pantalla.

## Los límites del dueño son pocos
Un monto, un porcentaje, cuántas veces insistir y hasta qué hora. Con diez más se cubrirían más casos, y nadie sabría qué pasa. **Lo que cuesta:** habrá empresas que necesiten uno más, y eso es un cambio en el código.

## Los agentes son permisos
«Ventas» y «Cobros» no son cuatro IA que conversan entre ellas. Son cuatro listas de lo que se puede hacer, con un nombre que una persona entiende, y se pueden pausar una por una. **Lo que cuesta:** es menos espectacular que cuatro robots hablando.

## Descansar, y no borrar
Los trabajos que terminaron hace mucho salen de la memoria y de las pantallas, y nunca de la base de datos. El cliente de hace tres años escribe «lo mismo de la vez pasada», y su trabajo está ahí. **Lo que cuesta:** buscar uno viejo es un toque más.

## La demo no tiene servidor
Corre completa dentro de la página, con el mismo motor. No se puede caer, nadie paga por cada visita, y lo que escribe quien la prueba no sale de su navegador. **Lo que cuesta:** la demo no prueba la red. Eso lo hacen las pruebas del servidor.

## Los idiomas, lado a lado
Cada texto tiene su inglés y su español en la misma línea de código. Olvidar uno no compila. **Lo que cuesta:** un tercer idioma significa tocar esas líneas.
