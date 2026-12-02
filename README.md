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
- Para corregir rápido, tocar los puntos de B/S/O fija la cuenta y tocar la entrada permite moverse de media entrada.

## Instalar en el celular

Abrí la página publicada (GitHub Pages) y después:

- **iPhone (Safari)**: Compartir → *Agregar a inicio*.
- **Android (Chrome)**: menú ⋮ → *Instalar app*.

## Archivos

| Archivo | Qué es |
|---|---|
| `index.html` | Estructura de la pantalla |
| `styles.css` | Diseño y los dos temas |
| `game.js` | Reglas del juego (sin DOM, se prueba aparte) |
| `app.js` | Pantalla, botones, guardado y reloj |
| `sw.js` | Service worker (offline). **Subir `VERSION` en cada cambio** para que los celulares bajen la versión nueva |
| `manifest.webmanifest`, `icons/` | Datos e íconos de la app instalada |

No necesita build: se sirve tal cual.

## Probar

```sh
npm test                    # reglas del juego (Node 20+)
python3 -m http.server      # y abrir http://localhost:8000
```
