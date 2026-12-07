/**
 * ============================================================================
 * geo-helper.js — Módulo reutilizable de geolocalización (Tema 6.3)
 * ============================================================================
 * 100% JavaScript Vanilla | CERO async/await | CERO librerías externas.
 *
 * Expone promesas "limpias" para que cualquier función de la PWA pueda pedir
 * coordenadas con una sola línea, sin repetir callbacks anidados:
 *
 *   obtenerUbicacionActual().then(function (posicion) { ... }).catch(...);
 *   consultarEstadoPermisoGeo().then(function (estado) { ... });
 *
 * NOTA iOS / WebKit: el executor de new Promise() se ejecuta de forma
 * SINCRÓNICA. Por eso getCurrentPosition() se llama dentro del executor:
 * si el consumidor invoca obtenerUbicacionActual() directamente desde el
 * click de un botón, el gesto del usuario se preserva y Safari no bloquea
 * el diálogo nativo. Nunca llames a esta función dentro de un .then()
 * cuando el permiso todavía sea 'prompt'.
 */
(function (global) {
  'use strict';

  var OPCIONES_DEFAULT = {
    enableHighAccuracy: true,
    timeout: 10000,
    maximumAge: 0
  };

  var UMBRAL_GPS_ALTA_PRECISION = 30; // metros

  var MENSAJES_ERROR = {
    PERMISO_DENEGADO: 'Permiso de ubicación denegado. JavaScript no puede volver a abrir el diálogo: reactívalo en los ajustes del navegador o usa el selector manual.',
    POSICION_NO_DISPONIBLE: 'Posición no disponible (sin señal GPS/Wi-Fi). Usa el selector manual de zona.',
    TIMEOUT: 'Tiempo de espera agotado (código 3). En equipos sin GPS prueba a desactivar «Alta precisión» o usa el selector manual.',
    GEO_NO_DISPONIBLE: 'Este navegador o dispositivo no ofrece la API de geolocalización.',
    ERROR_DESCONOCIDO: 'No se pudo obtener la ubicación. Usa el selector manual de zona.'
  };

  /** Mezcla las opciones recibidas con los valores por defecto. */
  function mezclarOpciones(opciones) {
    var resultado = {};
    var clave;
    for (clave in OPCIONES_DEFAULT) {
      if (Object.prototype.hasOwnProperty.call(OPCIONES_DEFAULT, clave)) {
        resultado[clave] = OPCIONES_DEFAULT[clave];
      }
    }
    if (opciones && typeof opciones === 'object') {
      for (clave in opciones) {
        if (Object.prototype.hasOwnProperty.call(opciones, clave)) {
          resultado[clave] = opciones[clave];
        }
      }
    }
    return resultado;
  }

  /**
   * Diagnóstico de precisión a partir de coords.accuracy (radio del 95%).
   * < 30 m  -> GPS de alta precisión.
   * >= 30 m -> ubicación aproximada por Wi-Fi / dirección IP.
   */
  function calcularEtiquetaPrecision(precisionMetros) {
    if (typeof precisionMetros !== 'number' || isNaN(precisionMetros)) {
      return {
        texto: 'Precisión desconocida',
        clase: 'precision-desconocida',
        altaPrecision: false
      };
    }
    var redondeada = Math.round(precisionMetros);
    if (precisionMetros < UMBRAL_GPS_ALTA_PRECISION) {
      return {
        texto: 'Precisión GPS Alta (' + redondeada + ' m)',
        clase: 'precision-alta',
        altaPrecision: true
      };
    }
    return {
      texto: 'Ubicación Aproximada (Wi-Fi / IP) (' + redondeada + ' m)',
      clase: 'precision-aproximada',
      altaPrecision: false
    };
  }

  /** Traduce los códigos nativos 1, 2, 3 a un error con código legible. */
  function crearErrorGeo(error) {
    var codigoOriginal = error && typeof error.code === 'number' ? error.code : 0;
    var codigo;

    if (codigoOriginal === 1) {
      codigo = 'PERMISO_DENEGADO';
    } else if (codigoOriginal === 2) {
      codigo = 'POSICION_NO_DISPONIBLE';
    } else if (codigoOriginal === 3) {
      codigo = 'TIMEOUT';
    } else if (codigoOriginal === 0) {
      codigo = 'GEO_NO_DISPONIBLE';
    } else {
      codigo = 'ERROR_DESCONOCIDO';
    }

    var err = new Error(MENSAJES_ERROR[codigo]);
    err.codigo = codigo;
    err.codigoOriginal = codigoOriginal;
    err.mensajeUsuario = err.message;
    return err;
  }

  /** Devuelve el mensaje listo para mostrar al usuario. */
  function traducirError(error) {
    if (error && MENSAJES_ERROR[error.codigo]) {
      return MENSAJES_ERROR[error.codigo];
    }
    return MENSAJES_ERROR.ERROR_DESCONOCIDO;
  }

  /** Normaliza GeolocationPosition a una estructura única para toda la PWA. */
  function normalizarPosicion(posicion) {
    var coords = (posicion && posicion.coords) || {};
    var precision = typeof coords.accuracy === 'number' ? coords.accuracy : null;
    var etiqueta = calcularEtiquetaPrecision(precision);

    return {
      latitud: coords.latitude,
      longitud: coords.longitude,
      precisionMetros: precision === null ? null : Math.round(precision),
      precisionMetrosExacta: precision,
      timestamp: posicion ? posicion.timestamp : null,
      fechaHoraISO: posicion && posicion.timestamp ? new Date(posicion.timestamp).toISOString() : null,
      altitud: coords.altitude === undefined ? null : coords.altitude,
      rumbo: coords.heading === undefined ? null : coords.heading,
      velocidad: coords.speed === undefined ? null : coords.speed,
      etiquetaPrecision: etiqueta.texto,
      clasePrecision: etiqueta.clase,
      altaPrecision: etiqueta.altaPrecision,
      origen: 'geolocalizacion'
    };
  }

  /**
   * Inspección previa del estado del permiso (Permissions API).
   * SIEMPRE resuelve: 'granted' | 'denied' | 'prompt' | 'desconocido'.
   * Protegemos la llamada porque Safari y navegadores antiguos pueden no
   * soportar 'geolocation' en permissions.query().
   */
  function consultarEstadoPermisoGeo() {
    return new Promise(function (resolve) {
      if (!global.navigator || !global.navigator.permissions ||
          typeof global.navigator.permissions.query !== 'function') {
        resolve('desconocido');
        return;
      }

      var consulta;
      try {
        consulta = global.navigator.permissions.query({ name: 'geolocation' });
      } catch (error) {
        resolve('desconocido');
        return;
      }

      consulta.then(function (estado) {
        resolve(estado && estado.state ? estado.state : 'desconocido');
      }).catch(function () {
        resolve('desconocido');
      });
    });
  }

  /**
   * Lectura única promisificada de getCurrentPosition().
   * @param {Object} [opciones] PositionOptions parciales (enableHighAccuracy,
   *                            timeout, maximumAge).
   * @returns {Promise<Object>} objeto normalizado. Rechaza con Error{ codigo }.
   */
  function obtenerUbicacionActual(opciones) {
    return new Promise(function (resolve, reject) {
      if (!global.navigator || !global.navigator.geolocation ||
          typeof global.navigator.geolocation.getCurrentPosition !== 'function') {
        reject(crearErrorGeo({ code: 0 }));
        return;
      }

      global.navigator.geolocation.getCurrentPosition(
        function (posicion) {
          resolve(normalizarPosicion(posicion));
        },
        function (error) {
          reject(crearErrorGeo(error));
        },
        mezclarOpciones(opciones)
      );
    });
  }

  /** Utilidad pura para presentar coordenadas con 5 decimales. */
  function formatearCoordenadas(latitud, longitud) {
    if (typeof latitud !== 'number' || typeof longitud !== 'number') {
      return 'No disponible';
    }
    return latitud.toFixed(5) + ', ' + longitud.toFixed(5);
  }

  var api = {
    OPCIONES_DEFAULT: OPCIONES_DEFAULT,
    UMBRAL_GPS_ALTA_PRECISION: UMBRAL_GPS_ALTA_PRECISION,
    consultarEstadoPermisoGeo: consultarEstadoPermisoGeo,
    obtenerUbicacionActual: obtenerUbicacionActual,
    calcularEtiquetaPrecision: calcularEtiquetaPrecision,
    traducirError: traducirError,
    formatearCoordenadas: formatearCoordenadas,
    normalizarPosicion: normalizarPosicion
  };

  global.GeoHelper = api;

  // Alias globales para que cualquier módulo pueda consumir:
  //   obtenerUbicacionActual().then(...)  y  consultarEstadoPermisoGeo().then(...)
  global.obtenerUbicacionActual = obtenerUbicacionActual;
  global.consultarEstadoPermisoGeo = consultarEstadoPermisoGeo;
})(window);
