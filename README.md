# Cabras

Juego de subastas para móvil. Cada jugador tiene 20 cabras y puja por los nombres que saca una ruleta hasta completar su trío. Se juega con un solo móvil o cada uno con el suyo. El peor trío, elegido por votación, se hace un hidalgo.

## Probar en tu ordenador

Necesitas Node 20 o superior. No hay nada que instalar.

    npm start        # abre http://localhost:3000
    npm test

## Ponerlo en internet (gratis, con Render)

1. Sube el contenido de esta carpeta a un repositorio de GitHub.
2. En https://render.com entra con GitHub y elige New > Blueprint.
3. Selecciona el repositorio y confirma. `render.yaml` ya trae la configuración.
4. Comparte la dirección que te dé Render.

En el plan gratis el servidor se duerme si nadie juega un rato: la primera visita puede tardar cerca de un minuto.
Las salas viven en memoria: si el servidor se reinicia, las partidas en curso se pierden.

## Instalarla en el móvil

- Android (Chrome): botón «Instalar en el móvil».
- iPhone (Safari): Compartir > Añadir a pantalla de inicio. Después, entra en la sala con el código.

## Qué tocar

- `public/game.js`: reglas. Arriba están las cabras, el tamaño del trío y los tiempos.
- `public/`: lo que se ve en el móvil.

## Cada uno con su móvil

`node server.js` sirve la app y las salas (código de 4 letras, enlace y QR). Se puja por turnos, como en el póker: el dueño del objeto abre, los demás suben o pasan por orden y el dueño puede igualar cuando le vuelve el turno. Al final cada uno vota en secreto. Votación en línea: gana el más votado; en empate beben todos los empatados. `dist/online/` es una prueba con tres móviles en una página, sin servidor.

La clave de firma del APK (`android/clave.jks`) no está en el repositorio: guárdala aparte. Sin ella no se puede actualizar la app ya instalada.
