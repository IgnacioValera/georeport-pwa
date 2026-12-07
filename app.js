/**
 * ============================================================================
 * app.js — Flujo de UX con consentimiento previo y Plan B obligatorio
 * ============================================================================
 * 100% JavaScript Vanilla | CERO async/await | CERO librerías externas.
 * Consume SIEMPRE las promesas de ./geo-helper.js con .then()/.catch().
 */
(function (global) {
  'use strict';

  var GeoHelper = global.GeoHelper;
  var obtenerUbicacionActual = global.obtenerUbicacionActual;
  var consultarEstadoPermisoGeo = global.consultarEstadoPermisoGeo;

  var ZONAS = [
    { id: 'suc-central', nombre: 'Sucursal Centro — Ciudad de México', lat: 19.4326, lng: -99.1332 },
    { id: 'suc-norte', nombre: 'Sucursal Norte — Guadalajara', lat: 20.6597, lng: -103.3496 },
    { id: 'suc-sur', nombre: 'Sucursal Sur — Monterrey', lat: 25.6866, lng: -100.3161 },
    { id: 'otra', nombre: 'Otra zona (capturar dirección)', lat: null, lng: null }
  ];

  var el = {};
  var estadoPermisoCache = 'desconocido';

  function porId(id) {
    return document.getElementById(id);
  }

  function mostrar(nodo) {
    if (nodo) {
      nodo.hidden = false;
    }
  }

  function ocultar(nodo) {
    if (nodo) {
      nodo.hidden = true;
    }
  }

  function escribir(nodo, valor) {
    if (nodo) {
      nodo.textContent = valor;
    }
  }

  function establecerEstado(mensaje, tipo) {
    escribir(el.estado, mensaje);
    if (el.estado) {
      el.estado.className = 'estado ' + (tipo || 'estado-info');
    }
  }

  /** Limpia las tarjetas antes de iniciar un nuevo intento. */
  function limpiaVistas() {
    ocultar(el.tarjetaPrepermiso);
    ocultar(el.panelManual);
    ocultar(el.resultado);
  }

  /**
   * PASO 1 del Patrón Pre-Permiso: el usuario pulsa "Adjuntar mi ubicación".
   * No tocamos navigator.geolocation todavía: primero consultamos el estado.
   */
  function alPulsarAdjuntar() {
    limpiaVistas();

    // En iOS/WebKit, getCurrentPosition() debe nacer del clic del usuario.
    // Si ya sabemos que el permiso está concedido, no hay diálogo nativo y
    // podemos leer de forma síncrona dentro de este gesto.
    if (estadoPermisoCache === 'granted') {
      leerUbicacion();
      return;
    }

    establecerEstado('Consultando el estado del permiso de ubicación…');
    consultarEstadoPermisoGeo().then(function (estado) {
      estadoPermisoCache = estado;
      decidirSegunPermiso(estado);
    }).catch(function () {
      decidirSegunPermiso('desconocido');
    });
  }

  /**
   * PASO 2: decidimos la UX según el estado devuelto por Permissions API.
   *  - granted -> lectura directa.
   *  - prompt  -> tarjeta explicativa + botón de confirmación.
   *  - denied  -> Plan B inmediato (selector manual).
   */
  function decidirSegunPermiso(estado) {
    if (estado === 'granted') {
      establecerEstado('Permiso ya concedido. Leyendo coordenadas…');
      leerUbicacion();
      return;
    }

    if (estado === 'denied') {
      mostrarPlanB('Permiso bloqueado. Una vez denegado, JavaScript no puede volver a abrir el diálogo del sistema: usa el selector manual o reactiva el permiso en el navegador.');
      return;
    }

    escribir(el.detallePermiso, estado === 'prompt'
      ? 'Estado actual: «preguntar» (prompt). El navegador mostrará su diálogo nativo cuando confirmes.'
      : 'El navegador no permite consultar el estado del permiso; te pediremos confirmación antes de leer la ubicación.');
    establecerEstado('Necesitamos tu confirmación antes de solicitar la ubicación.');
    mostrar(el.tarjetaPrepermiso);
  }

  /**
   * PASO 3: el botón de la tarjeta dispara la lectura REAL.
   * Esta llamada es directa dentro del handler -> gesto de usuario válido en iOS.
   */
  function alConfirmarUbicacion() {
    ocultar(el.tarjetaPrepermiso);
    leerUbicacion();
  }

  function alCancelarPrepermiso() {
    ocultar(el.tarjetaPrepermiso);
    limpiaVistas();
    establecerEstado('No se solicitará tu ubicación. Puedes usar el selector manual cuando quieras.');
    mostrar(el.panelManual);
  }

  /** Envuelve obtain con opciones according to el interruptor de precisión. */
  function leerUbicacion() {
    var opciones;

    if (el.chkAltaPrecision && el.chkAltaPrecision.checked) {
      opciones = { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 };
    } else {
      // En laptops sin GPS, enableHighAccuracy:true solo escanea Wi-Fi más
      // tiempo y suele terminar en TIMEOUT (código 3). Modo degradado:
      opciones = { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 };
    }

    establecerEstado('Leyendo la ubicación del dispositivo…');
    if (el.btnAdjuntar) {
      el.btnAdjuntar.disabled = true;
    }

    obtenerUbicacionActual(opciones).then(function (posicion) {
      if (el.btnAdjuntar) {
        el.btnAdjuntar.disabled = false;
      }
      mostrarResultado(posicion);
    }).catch(function (error) {
      if (el.btnAdjuntar) {
        el.btnAdjuntar.disabled = false;
      }
      manejarErrorUbicacion(error);
    });
  }

  /** Degradación elegante: NUNCA dejamos la aplicación bloqueada. */
  function manejarErrorUbicacion(error) {
    var mensaje = GeoHelper.traducirError(error);

    if (error && error.codigo === 'PERMISO_DENEGADO') {
      estadoPermisoCache = 'denied';
    }

    escribir(el.motivoFallo, mensaje);
    mostrarPlanB(mensaje);
  }

  function mostrarPlanB(mensaje) {
    limpiaVistas();
    escribir(el.motivoFallo, mensaje || 'No se pudo obtener la ubicación.');
    establecerEstado('Plan B activado: selecciona una zona manualmente.', 'estado-error');
    mostrar(el.panelManual);
  }

  /** Pinta el resultado, tanto para GPS real como para captura manual. */
  function mostrarResultado(posicion) {
    limpiaVistas();

    escribir(el.latitud, GeoHelper.formatearCoordenadas(posicion.latitud, posicion.longitud));
    escribir(el.precision, posicion.precisionMetros === null
      ? 'No disponible'
      : posicion.precisionMetros + ' m');
    escribir(el.etiquetaPrecision, posicion.etiquetaPrecision);
    escribir(el.altitud, posicion.altitud === null
      ? (posicion.origen === 'manual' ? 'No disponible (captura manual)' : 'No disponible (típico en escritorio)')
      : posicion.altitud + ' m');
    escribir(el.rumbo, posicion.rumbo === null ? 'No disponible' : posicion.rumbo + '°');
    escribir(el.velocidad, posicion.velocidad === null ? 'No disponible' : posicion.velocidad + ' m/s');
    escribir(el.fechaHora, posicion.fechaHoraISO || 'No disponible');
    escribir(el.origenDatos, posicion.origen === 'manual'
      ? 'Plan B · captura manual'
      : 'Dispositivo · señal de ubicación');

    if (el.badgePrecision) {
      el.badgePrecision.className = 'chip ' + (posicion.clasePrecision || 'precision-desconocida');
      el.badgePrecision.textContent = posicion.etiquetaPrecision;
    }

    if (el.enlaceMapa) {
      if (typeof posicion.latitud === 'number' && typeof posicion.longitud === 'number') {
        el.enlaceMapa.href = 'https://www.openstreetmap.org/?mlat=' + posicion.latitud +
          '&mlon=' + posicion.longitud + '#map=16/' + posicion.latitud + '/' + posicion.longitud;
        el.enlaceMapa.hidden = false;
      } else {
        el.enlaceMapa.hidden = true;
      }
    }

    establecerEstado('Ubicación adjuntada al reporte.', 'estado-ok');
    mostrar(el.resultado);
  }

  /** Selector manual de zona / captura de dirección (Plan B). */
  function alUsarZonaManual() {
    var idZona = el.selZona ? el.selZona.value : '';
    var zona = null;
    var i;

    for (i = 0; i < ZONAS.length; i += 1) {
      if (ZONAS[i].id === idZona) {
        zona = ZONAS[i];
        break;
      }
    }

    if (!zona) {
      escribir(el.validacionManual, 'Selecciona una zona para continuar.');
      return;
    }

    var direccion = el.inpDireccion ? el.inpDireccion.value.trim() : '';

    if (zona.id === 'otra' && direccion === '') {
      escribir(el.validacionManual, 'Escribe una dirección o punto de referencia para la zona "Otra".');
      return;
    }

    escribir(el.validacionManual, '');
    var ahora = new Date();

    mostrarResultado({
      latitud: zona.lat,
      longitud: zona.lng,
      precisionMetros: null,
      precisionMetrosExacta: null,
      fechaHoraISO: ahora.toISOString(),
      altitud: null,
      rumbo: null,
      velocidad: null,
      etiquetaPrecision: zona.id === 'otra'
        ? 'Dirección capturada manualmente (' + direccion + ')'
        : 'Zona seleccionada manualmente (' + zona.nombre + ')',
      clasePrecision: 'precision-manual',
      origen: 'manual',
      nombreZona: zona.nombre,
      direccion: direccion,
      esManual: true
    });
  }

  /** Pista contextual por plataforma (iOS, Android, equipo sin GPS). */
  function detectarPlataforma() {
    var nav = global.navigator || {};
    var ua = nav.userAgent || '';
    var esIOS = /iPad|iPhone|iPod/.test(ua) ||
      (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
    var esMovil = /Android|iPhone|iPad|iPod/i.test(ua);
    var mensaje;

    if (esIOS) {
      mensaje = 'iPhone/iPad (WebKit): la lectura nace de tu toque en «Confirmar». Safari y la PWA instalada en inicio guardan permisos por separado.';
    } else if (!esMovil) {
      mensaje = 'Equipo sin GPS: la ubicación viene de Wi-Fi/IP (30–10 000 m de error). Si aparece TIMEOUT, desactiva «Alta precisión» o usa el selector manual.';
    } else {
      mensaje = 'Android: GPS + torres celulares + Wi-Fi suelen dar entre 3 m y 50 m de error. Android 12+ permite elegir ubicación precisa o aproximada.';
    }

    escribir(el.notaPlataforma, mensaje);
  }

  function registrarServiceWorker() {
    if (!('serviceWorker' in global.navigator)) {
      escribir(el.infoSW, 'Service Worker no soportado en este navegador.');
      return;
    }

    global.navigator.serviceWorker.register('./sw.js', { scope: './' }).then(function (registro) {
      escribir(el.infoSW, 'Service Worker registrado en ' + (registro.scope || './'));
    }).catch(function (error) {
      escribir(el.infoSW, 'No se pudo registrar el Service Worker: ' + error.message);
    });
  }

  /** Install prompt estándar (Chrome/Edge). En iOS se usa la guía manual. */
  function configurarInstalacion() {
    var eventoInstalacion = null;

    global.addEventListener('beforeinstallprompt', function (evento) {
      evento.preventDefault();
      eventoInstalacion = evento;
      mostrar(el.btnInstalar);
    });

    if (el.btnInstalar) {
      el.btnInstalar.addEventListener('click', function () {
        if (!eventoInstalacion) {
          return;
        }
        eventoInstalacion.prompt();
        eventoInstalacion.userChoice.then(function () {
          eventoInstalacion = null;
          ocultar(el.btnInstalar);
        });
      });
    }
  }

  function init() {
    el.estado = porId('estado');
    el.btnAdjuntar = porId('btn-adjuntar');
    el.chkAltaPrecision = porId('chk-alta-precision');
    el.notaPlataforma = porId('nota-plataforma');
    el.tarjetaPrepermiso = porId('tarjeta-prepermiso');
    el.detallePermiso = porId('detalle-permiso');
    el.btnConfirmar = porId('btn-confirmar-ubicacion');
    el.btnCancelarPrepermiso = porId('btn-cancelar-prepermiso');
    el.panelManual = porId('panel-manual');
    el.motivoFallo = porId('motivo-fallo');
    el.selZona = porId('sel-zona');
    el.inpDireccion = porId('inp-direccion');
    el.btnUsarZona = porId('btn-usar-zona-manual');
    el.validacionManual = porId('validacion-manual');
    el.resultado = porId('resultado');
    el.badgePrecision = porId('badge-precision');
    el.latitud = porId('latitud');
    el.precision = porId('precision');
    el.etiquetaPrecision = porId('etiqueta-precision');
    el.altitud = porId('altitud');
    el.rumbo = porId('rumbo');
    el.velocidad = porId('velocidad');
    el.fechaHora = porId('fecha-hora');
    el.origenDatos = porId('origen-datos');
    el.enlaceMapa = porId('enlace-mapa');
    el.infoSW = porId('info-sw');
    el.btnInstalar = porId('btn-instalar');

    el.btnAdjuntar.addEventListener('click', alPulsarAdjuntar);
    el.btnConfirmar.addEventListener('click', alConfirmarUbicacion);
    el.btnCancelarPrepermiso.addEventListener('click', alCancelarPrepermiso);
    el.btnUsarZona.addEventListener('click', alUsarZonaManual);

    detectarPlataforma();

    // Consultar el permiso al cargar NO muestra ningún diálogo nativo;
    // solo nos permite elegir el camino correcto en el primer clic.
    consultarEstadoPermisoGeo().then(function (estado) {
      estadoPermisoCache = estado;
    }).catch(function () {
      estadoPermisoCache = 'desconocido';
    });

    registrarServiceWorker();
    configurarInstalacion();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})(window);
