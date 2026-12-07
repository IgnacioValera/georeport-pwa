# GeoReport — Geolocalización consciente y reutilizable (Tema 6.3)

PWA en **JavaScript Vanilla** que encapsula la Geolocation API en un módulo reutilizable,
aplica el patrón de **pre-permiso (UX no invasiva)**, diagnostica la precisión con
`coords.accuracy` y ofrece un **Plan B obligatorio** (selector manual de zona).

## Reglas cumplidas

- 100% JavaScript Vanilla. **Cero `async` / `await`**: toda la asincronía usa `new Promise()`, `.then()` y `.catch()`.
- Cero librerías externas, cero CDN, cero `package.json`.
- Rutas relativas (`./geo-helper.js`, `./app.js`, `./sw.js`, `./manifest.json`).
- `./geo-helper.js` incluido en el precaché del Service Worker.
- Orden de carga en `index.html`: `geo-helper.js` primero, `app.js` después.
- Despliegue previsto bajo **HTTPS en GitHub Pages** (la Geolocation API exige contexto seguro; `localhost` también cuenta).

## Estructura

```
PWA-Geolocalizacion/
├── index.html            # Interfaz: tarjeta de pre-permiso, Plan B y resultado
├── geo-helper.js         # Módulo reutilizable: promesas + normalización + errores
├── app.js                # Flujo UX y consumo de promesas
├── sw.js                 # Precaché (incluye ./geo-helper.js) y estrategia cache-first
├── manifest.json         # Instalable (standalone, iconos 192/512/maskable)
├── css/styles.css
└── icons/                # icon-192, icon-512, icon-maskable-512, apple-touch-icon
```

## API pública de `geo-helper.js`

| Función | Devuelve | Propósito |
| --- | --- | --- |
| `obtenerUbicacionActual(opciones)` | `Promise<Object>` | `getCurrentPosition()` promisificado; normaliza lat/lng, `precisionMetros`, `timestamp`, altitud/rumbo/velocidad y etiqueta de precisión. Rechaza con `Error.codigo` (`PERMISO_DENEGADO`, `POSICION_NO_DISPONIBLE`, `TIMEOUT`, `GEO_NO_DISPONIBLE`). |
| `consultarEstadoPermisoGeo()` | `Promise<'granted'|'denied'|'prompt'|'desconocido'>` | Consulta `navigator.permissions.query` protegida; **siempre resuelve**. |
| `calcularEtiquetaPrecision(m)` | `{ texto, clase, altaPrecision }` | `< 30 m` → “Precisión GPS Alta”; `>= 30 m` → “Ubicación Aproximada (Wi-Fi / IP)”. |
| `traducirError(error)` | `string` | Mensaje listo para el usuario. |
| `formatearCoordenadas(lat, lng)` | `string` | 5 decimales. |

Se exponen como `GeoHelper.*` y también como alias globales (`obtenerUbicacionActual()`,
`consultarEstadoPermisoGeo()`) para que cualquier función de la PWA pueda consumirlos
con una sola línea:

```js
obtenerUbicacionActual().then(function (pos) {
  console.log(pos.precisionMetros, pos.etiquetaPrecision);
}).catch(function (error) {
  console.log(error.codigo, error.mensajeUsuario);
});
```

## Flujo de UX implementado

1. **Pre-permiso**: al pulsar *Adjuntar mi ubicación* se consulta el estado del permiso; **no se llama todavía** a `navigator.geolocation`.
2. **Decisión**:
   - `granted` → lectura directa.
   - `prompt` → tarjeta explicativa + botón *Compartir mi ubicación*.
   - `denied` → Plan B inmediato con instrucciones para reactivar el permiso.
3. **Lectura real**: se dispara dentro del `click` del botón de confirmación. En iOS/WebKit esto es crítico: Safari bloquea o ignora solicitudes que no nazcan de un gesto directo del usuario.
4. **Plan B**: permiso denegado, `TIMEOUT` (código 3), sin señal o sin API → selector manual de zona + dirección. La app nunca queda bloqueada.
5. **Diagnóstico**: etiqueta visual según `coords.accuracy` (umbral 30 m), con altitud/rumbo/velocidad en “No disponible” cuando el hardware no los expone (típico en escritorio).

## Detalles por plataforma

- **Android (Chrome)**: GPS + torres + Wi-Fi; 3–15 m exterior, 15–50 m interior; Android 12+ permite precisión aproximada.
- **iOS (Safari/WebKit)**: gesto de usuario obligatorio; “Permitir una vez”; Safari y la PWA instalada tienen permisos separados.
- **Sin GPS (laptop/desktop)**: Wi-Fi/IP con 30–300 m (Wi-Fi) o 1 000–10 000 m (solo IP). `enableHighAccuracy: true` **no crea GPS**: solo escanea Wi-Fi más tiempo y puede acabar en `TIMEOUT`. Por eso hay un interruptor “Alta precisión” que puede desactivarse (pasa `maximumAge: 60000`).

## Prueba local

La geolocalización requiere contexto seguro. En `localhost` funciona sin certificado:

```powershell
python -m http.server 8000
```

Abre `http://localhost:8000`. Prueba:

1. Primera visita → tarjeta de pre-permiso → confirmar → resultado con `accuracy`.
2. Denegar el permiso en el navegador → recargar → Plan B directo.
3. Activar/desactivar “Alta precisión” en una laptop → comparar `accuracy` y posibles `TIMEOUT`.
4. Instalar la PWA y abrirla desde el icono (en iPhone, permisos separados de Safari).
5. Offline: tras la primera carga, recargar sin red → la app debe abrir desde caché.

## Publicar en GitHub Pages

```bash
git init
git add .
git commit -m "feat: PWA geolocalización consciente con geo-helper"
git branch -M main
git remote add origin https://github.com/IgnacioValera/georeport-pwa.git
git push -u origin main
```

En GitHub: **Settings → Pages → Build and deployment → Deploy from a branch → main / root → Save**.
En este caso el enlace público quedó en `https://ignaciovalera.github.io/georeport-pwa/`.

> Después de **cualquier cambio**, sube `VERSION_CACHE` en `sw.js` (`georeport-v1` → `georeport-v2`) y haz *Update on reload* en DevTools → Application → Service Workers.

## Verificación de restricciones

```powershell
# No debe devolver resultados:
Select-String -Path *.js,sw.js -Pattern "async (function|\()|await [a-zA-Z_]"
```

## Respuesta técnica para la defensa oral (60 segundos)

> “`geo-helper.js` encapsula `getCurrentPosition()`, que es callback-based, dentro de una
> `new Promise()` para que `app.js` solo haga `obtenerUbicacionActual().then(...)`. Antes de
> pedir permiso consulto `navigator.permissions.query` y, según `granted`, `prompt` o `denied`,
> decido: leer directamente, mostrar la tarjeta de pre-permiso o activar el Plan B. En iPhone
> la lectura se dispara dentro del `click` de confirmación porque WebKit exige un gesto del
> usuario; además Safari y la PWA instalada tienen permisos separados. Evalúo `coords.accuracy`:
> menos de 30 m es GPS de alta precisión y más es una ubicación aproximada por Wi-Fi o IP.
> Si el permiso se niega o hay `TIMEOUT` —frecuente en laptops con `enableHighAccuracy`— muestro
> un selector manual para que la app nunca se quede colgada. Todo es Vanilla JS, sin
> `async/await`, con rutas relativas, `geo-helper.js` precacheado y publicado en GitHub Pages.”

## Entregable

- Enlace público: **https://ignaciovalera.github.io/georeport-pwa/**
- Repositorio: **https://github.com/IgnacioValera/georeport-pwa**
