/**
 * sw.js — Service Worker del Tema 6.3
 * 100% JavaScript Vanilla | CERO async/await | Sin Workbox.
 *
 * IMPORTANTE: ./geo-helper.js está en el precache, tal como pide la guía.
 * Si cambias cualquier archivo, sube VERSION_CACHE (v1 -> v2 -> v3...)
 * para que los teléfonos no sigan usando la versión antigua.
 */
'use strict';

var VERSION_CACHE = 'georeport-v2';

var ARCHIVOS_PRECACHE = [
  './',
  './index.html',
  './css/styles.css',
  './geo-helper.js',
  './app.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', function (evento) {
  evento.waitUntil(
    caches.open(VERSION_CACHE).then(function (cache) {
      return cache.addAll(ARCHIVOS_PRECACHE);
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (evento) {
  evento.waitUntil(
    caches.keys().then(function (claves) {
      return Promise.all(claves.map(function (clave) {
        if (clave !== VERSION_CACHE) {
          return caches.delete(clave);
        }
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function (evento) {
  if (evento.request.method !== 'GET') {
    return;
  }

  evento.respondWith(
    caches.match(evento.request).then(function (respuestaCacheada) {
      if (respuestaCacheada) {
        return respuestaCacheada;
      }

      return fetch(evento.request).then(function (respuestaRed) {
        if (respuestaRed && respuestaRed.status === 200 && respuestaRed.type === 'basic') {
          var copia = respuestaRed.clone();
          caches.open(VERSION_CACHE).then(function (cache) {
            cache.put(evento.request, copia);
          });
        }
        return respuestaRed;
      }).catch(function () {
        // Respaldo offline para navegaciones dentro del scope de la PWA.
        return caches.match('./index.html');
      });
    })
  );
});
