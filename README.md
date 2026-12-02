# Baseball Tracker

Marcador de béisbol para seguir partidos desde la tribuna. Es una PWA: se instala en el celular como una app y funciona sin conexión.

## Qué hace

- **Cuenta**: Bola, Strike y Foul. La cuarta bola es base por bolas, con avance forzado de los corredores. El tercer strike es out. El foul con 2 strikes no suma.
- **Bases**: los hits (1B, 2B, 3B, HR) y los errores mueven a los corredores solos. Tocando una base vacía se pone un corredor. Tocando una ocupada se elige Avanza / Anota / Out / Quitar.
- **Tablero**: carreras por entrada más R/H/E. Hay entradas extra y el partido se cierra solo cuando termina: walk-off, o el local que ya gana y no batea la baja.
- **Entradas por partido**: 5, 6, 7 o 9 (menú ☰).
- **Deshacer** sin límite práctico (150 pasos). Se guarda aunque cierres la app, y también recupera un "Nuevo partido" tocado sin querer.
- **Cronómetro** del partido (se toca el reloj de arriba).
- **Modo sol** (☀) para leer a pleno día, y modo noche.
- Para corregir rápido, tocar los puntos de B/S/O fija la cuenta y tocar la entrada permite moverse de media entrada (y ajustar carreras a mano).

## Estadísticas de mi equipo

1. En el menú ☰, en **Mi equipo**, elegí de qué lado está tu equipo (cambia según el partido).
2. Cada vez que batea tu equipo aparece **¿Quién batea?**. Sugiere el siguiente del orden (cuando ya dio la vuelta) y muestra los que ya batearon con su número. También podés agregar un nombre nuevo o seguir sin nombre. La barra **Al bate** muestra quién está y cuántos lanzamientos vio. Tocándola se cambia.
3. Cada turno guarda el resultado (1B, 2B, 3B, HR, BB, golpeado, ponche, out, llegó por error), los lanzamientos y las carreras impulsadas.
4. Tocando una base ocupada: **Roba** (base robada), **Out robando**, **Avanza** sin robo (wild pitch, passed ball), **Anota**, **Out** u **Quitar**. Las carreras anotadas, los robos y los atrapados robando quedan a nombre del corredor. Para mover a un corredor a mano, arrastralo con el dedo a otra base (o a home para que anote), o usá **Llevar a** en la misma hoja. Sirve también para volverlo atrás.
5. El botón 📊 muestra la tabla de **este partido** o de la **temporada**, con **Compartir resumen** para WhatsApp ("Mauro: 2-3, 2B, BB, 2 CA, 1 BR"). Tocando un nombre se corrige.

Del rival no se guarda nada por jugador.

## PDF

- Al terminar el partido aparece **PDF del partido**: tablero por entrada, tabla de bateo y el detalle de cada chico (turno por turno, con lanzamientos y CI, más lo que hizo en las bases).
- En 📊 → *Temporada* está el **PDF de la temporada** (acumulado y lista de partidos), y cada partido de la lista tiene su propio **PDF**.
- En el celular se abre el menú de compartir: WhatsApp, Archivos, Drive, Mail.

## Que no se pierdan los datos

Todo se guarda en el celular. Para no perderlo:

- **Instalá la app en la pantalla de inicio.** En iPhone, Safari borra los datos de las páginas que no se abren en 7 días. Las apps instaladas no tienen ese límite.
- En el menú ☰ → *Tus datos*, **Guardar copia** genera un archivo `.json` con jugadores y temporada. Guardalo en Archivos/iCloud/Drive o mandátelo por WhatsApp. El menú avisa si pasó más de una semana sin copia.
- **Restaurar copia** suma los partidos y jugadores del archivo a los que ya hay, sin borrar nada. Sirve también para pasar todo a otro celular.
- Borrar la app o "Borrar datos de sitios" en Safari borra todo: antes, guardá una copia.

## Instalar en el celular

Abrí la página publicada (GitHub Pages) y después:

- **iPhone (Safari)**: Compartir → *Agregar a inicio*.
- **Android (Chrome)**: menú ⋮ → *Instalar app*.

## Archivos

| Archivo | Qué es |
|---|---|
| `index.html` | Estructura de la pantalla |
| `styles.css` | Diseño y los dos temas |
| `game.js` | Reglas del juego y registro de turnos (sin DOM, se prueba aparte) |
| `stats.js` | Cálculo de estadísticas por jugador |
| `report.js` | PDFs del partido y de la temporada |
| `vendor/` | jsPDF y jsPDF-AutoTable (MIT), copiados para que el PDF funcione sin conexión |
| `app.js` | Pantalla, botones, guardado y reloj |
| `sw.js` | Service worker (offline). **Subir `VERSION` en cada cambio** para que los celulares bajen la versión nueva |
| `manifest.webmanifest`, `icons/` | Datos e íconos de la app instalada |

No necesita build: se sirve tal cual.

## Probar

```sh
npm test                    # reglas del juego (Node 20+)
python3 -m http.server      # y abrir http://localhost:8000
```
