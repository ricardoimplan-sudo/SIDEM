/**
 * PIMAgs - Portal de Inteligencia Municipal de Aguascalientes
 * Módulo de Movilidad Urbana y Transporte Público
 * Integración de:
 * - 33 Ciclovías Municipales (88.5 km)
 * - 92 Rutas de Autobús Urbano YoVoy (SITMA)
 * - 55 Rutas de Transporte Colectivo (Combis)
 * - 1,704 Paradas de Autobús YoVoy con rutas asociadas
 * - 321 Paradas de Combi con rutas asociadas
 * - Buscador espacial interactivo de cercanía: coloca tu punto en el mapa y
 *   descubre qué parada te queda más cerca y qué rutas pasan por ahí.
 */

window.MovilidadApp = {
  mapa: null,
  capaCiclovias: null,
  capaYoVoy: null,
  capaCombis: null,
  capaParadasCamiones: null,
  capaParadasCombis: null,
  capaCercania: null,
  marcadorUsuario: null,
  lineaResaltada: null,
  filtroActivo: 'todas',
  textoBusqueda: '',
  ubicacionActual: null,
  ultimoResultadoCercania: null,
  modoColocarPunto: false,

  // Inicialización del módulo
  init() {
    this.renderMetricas();
    this.renderDirectorio();
  },

  // Obtiene el destino y recorrido oficial de una combi (de dónde a dónde se dirige)
  obtenerDestinoCombi(r) {
    if (!this._dictCombis && window.MOVILIDAD_COMBIS) {
      this._dictCombis = {};
      window.MOVILIDAD_COMBIS.forEach(c => {
        const cKey = (c.ruta || '').replace(/^Ruta\s+/i, '').trim().toUpperCase();
        const trasladoLimpio = (c.traslado || '')
          .replace(/CA'ADA/g, 'CAÑADA')
          .replace(/PE'UELAS/g, 'PEÑUELAS')
          .replace(/ORDE'A/g, 'ORDEÑA')
          .trim();
        this._dictCombis[cKey] = trasladoLimpio;
      });
    }
    const key = (r || '').replace(/^Ruta\s+/i, '').trim().toUpperCase();
    return (this._dictCombis && this._dictCombis[key]) || 'Ruta colectiva suburbana';
  },

  // Obtiene el destino y recorrido oficial de un autobús YoVoy (de dónde a dónde se dirige)
  obtenerDestinoYoVoy(r) {
    if (!this._dictYoVoy && window.MOVILIDAD_YOVOY) {
      this._dictYoVoy = {};
      window.MOVILIDAD_YOVOY.forEach(y => {
        const m = (y.nombre || '').match(/^(?:SITMA|Ruta)\s+(\d+(?:\s+[A-Z])?)\s+(?:(?:Norte|Sur|[SN])\s+)?(.*)$/i);
        if (m) {
          const cod = 'RUTA ' + m[1].trim().toUpperCase();
          let tray = m[2]
            .replace(/_r$/i, '')
            .replace(/_ida$/i, '')
            .replace(/_reg$/i, '')
            .replace(/Viedos/g, 'Viñedos')
            .replace(/Montaa/g, 'Montaña')
            .replace(/Jesǧs/g, 'Jesús')
            .replace(/Terǭn/g, 'Terán')
            .replace(/Martnez/g, 'Martínez')
            .replace(/Domnguez/g, 'Domínguez')
            .trim();
          if (!this._dictYoVoy[cod]) {
            this._dictYoVoy[cod] = tray;
          } else if (tray && !this._dictYoVoy[cod].includes(tray)) {
            this._dictYoVoy[cod] += ' / ' + tray;
          }
        }
      });
    }
    const key = (r || '').replace(/^(?:SITMA|Ruta)\s+/i, 'RUTA ').trim().toUpperCase();
    return (this._dictYoVoy && this._dictYoVoy[key]) || 'Ruta urbana YoVoy';
  },

  // Formatea el nombre de la parada para resaltar el texto de la ruta en color rojo y negritas llamativas
  formatearNombreParada(nombre) {
    if (!nombre) return '';
    return String(nombre).replace(/\(([^)]*Ruta[^)]*)\)/gi, '(<b class="text-red-600 font-black tracking-wide" style="color: #dc2626 !important; font-weight: 900 !important; font-size: 1.05em;">$1</b>)');
  },

  formatearTextoRutaRoja(texto) {
    if (!texto) return '';
    if (/\(([^)]*Ruta[^)]*)\)/i.test(texto)) {
      return this.formatearNombreParada(texto);
    }
    return String(texto).replace(/\b(Ruta\s+[A-Za-z0-9]+(?:\s+[A-Za-z0-9]+)?)\b/gi, '<b class="text-red-600 font-black" style="color: #dc2626 !important; font-weight: 900 !important;">$1</b>');
  },

  // Ruta de imagen miniatura según modalidad de transporte
  obtenerImagenModalidad(tipo) {
    if (tipo === 'yovoy') return 'assets/img/movilidad/parada_yovoy.jpg?v=20261214_v2';
    if (tipo === 'combi') return 'assets/img/movilidad/ruta_combi.jpg?v=20261214_v2';
    if (tipo === 'ciclovia') return 'assets/img/movilidad/ciclovia.jpg?v=20261214_v3';
    return '';
  },

  // Construye URL de Google Maps para trazar ruta caminando desde origen (si existe) hasta destino
  construirUrlGoogleMaps(destLat, destLng, origenCoords = null) {
    if (destLat == null || destLng == null || isNaN(destLat) || isNaN(destLng)) return '#';
    const dLat = Number(destLat).toFixed(6);
    const dLng = Number(destLng).toFixed(6);
    if (Array.isArray(origenCoords) && origenCoords.length >= 2 && origenCoords[0] != null && origenCoords[1] != null) {
      const oLat = Number(origenCoords[0]).toFixed(6);
      const oLng = Number(origenCoords[1]).toFixed(6);
      return `https://www.google.com/maps/dir/?api=1&origin=${oLat},${oLng}&destination=${dLat},${dLng}&travelmode=walking`;
    }
    return `https://www.google.com/maps/dir/?api=1&destination=${dLat},${dLng}&travelmode=walking`;
  },

  // Banner visual con imagen pequeña para popups de movilidad
  crearBannerImagenPopup(tipo, etiqueta, badgeTexto = '', colorClass = 'bg-sky-600') {
    const src = this.obtenerImagenModalidad(tipo);
    if (!src) return '';
    return `
      <div class="relative w-full h-24 rounded-xl overflow-hidden border border-slate-200 shadow-xs bg-slate-100">
        <img src="${src}" alt="${etiqueta}" class="w-full h-full object-cover" loading="lazy" />
        <div class="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent"></div>
        <div class="absolute bottom-1.5 left-2 right-2 flex items-center justify-between gap-1.5">
          <span class="text-[10px] font-black text-white drop-shadow truncate">${etiqueta}</span>
          ${badgeTexto ? `<span class="px-1.5 py-0.5 rounded-full ${colorClass} text-white text-[9px] font-black shrink-0 shadow">${badgeTexto}</span>` : ''}
        </div>
      </div>
    `;
  },

  // Botón directo a indicaciones en Google Maps para popups
  crearBotonGoogleMapsPopup(destLat, destLng, origenCoords = null, tema = 'sky') {
    const url = this.construirUrlGoogleMaps(destLat, destLng, origenCoords);
    if (url === '#') return '';
    const estilos = {
      sky: 'bg-sky-600 hover:bg-sky-700',
      amber: 'bg-amber-600 hover:bg-amber-700',
      emerald: 'bg-emerald-600 hover:bg-emerald-700',
      lime: 'bg-lime-600 hover:bg-lime-700'
    };
    const cls = estilos[tema] || estilos.sky;
    return `
      <a href="${url}" target="_blank" rel="noopener noreferrer"
         class="w-full py-1.5 px-2.5 rounded-lg ${cls} font-bold text-[11px] flex items-center justify-center gap-1.5 shadow-xs transition"
         style="color:#ffffff !important; text-decoration:none !important;">
        <span>🗺️</span>
        <span>Cómo llegar en Google Maps</span>
      </a>
    `;
  },

  // Genera popup enriquecido para Paradas de Combis con desglose de destinos
  crearPopupHtmlParadaCombi(s, origenCoords = null, distFmt = null) {
    const rutasCards = (s.rutas || []).map(r => {
      const destino = this.obtenerDestinoCombi(r);
      const arrowDest = destino.replace(/\s*-\s*/g, ' <span class="text-amber-500 font-bold">➔</span> ');
      return `
        <div onclick="MovilidadApp.resaltarRutaEnMapa('combi', '${r}')" title="Haz clic para ver trazado de ${r} en el mapa" class="p-2 rounded-xl bg-amber-50/90 hover:bg-amber-100 border border-amber-200/90 transition cursor-pointer flex items-start gap-2 shadow-xs group">
          <span class="px-1.5 py-0.5 rounded bg-amber-500 group-hover:bg-amber-600 text-white font-black text-[10px] shrink-0 mt-0.5 shadow-xs">🚐 ${r}</span>
          <div class="flex-1 min-w-0">
            <div class="text-[11px] font-bold text-slate-900 leading-snug">${arrowDest}</div>
            <span class="text-[9px] text-amber-700 font-semibold group-hover:underline flex items-center gap-0.5 mt-0.5">
              <span>Trazar ruta en mapa</span> ➔
            </span>
          </div>
        </div>
      `;
    }).join('');

    const badgeDist = distFmt && distFmt.distStr ? `${distFmt.distStr} · ~${distFmt.tiempoMin} min` : '';

    return `
      <div class="p-2.5 font-sans min-w-[280px] max-w-[340px] space-y-2">
        ${this.crearBannerImagenPopup('combi', 'Parada / Ruta de Combi', badgeDist, 'bg-amber-500')}
        <div class="flex items-center justify-between gap-2 border-b border-amber-200 pb-1.5">
          <span class="text-xs font-black text-amber-800 uppercase tracking-wider flex items-center gap-1.5">
            <span>🚏 Parada de Combi #${s.id}</span>
          </span>
          <span class="text-[10px] px-2 py-0.5 rounded-full bg-amber-500 text-white font-black shadow-xs">
            ${s.num_rutas} ${s.num_rutas === 1 ? 'ruta' : 'rutas'}
          </span>
        </div>
        <div class="text-[11px] text-slate-700 font-semibold">${this.formatearNombreParada(s.nombre)}</div>
        ${distFmt ? `<div class="text-[11px] text-amber-800 bg-amber-50 px-2 py-1 rounded-lg border border-amber-200/80">🚶 A <b>${distFmt.distStr}</b> (~${distFmt.tiempoMin} min caminando)</div>` : ''}
        <div class="space-y-1.5 pt-1">
          <span class="text-[10px] font-black text-slate-500 uppercase tracking-wider block">¿Para dónde van estas combis? (Destinos):</span>
          <div class="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            ${rutasCards || '<span class="text-xs text-slate-400">Ruta foránea</span>'}
          </div>
        </div>
        <div class="pt-1.5 space-y-1.5 border-t border-slate-100">
          ${this.crearBotonGoogleMapsPopup(s.lat, s.lng, origenCoords, 'amber')}
          <button onclick="MovilidadApp.calcularTransporteMasCercano(${s.lat}, ${s.lng}, 'Parada Combi #${s.id}')" class="w-full py-1 text-center text-[10px] text-amber-700 hover:text-amber-900 font-bold bg-amber-50 hover:bg-amber-100 rounded-lg border border-amber-200 transition cursor-pointer">
            📍 Calcular transporte más cercano desde aquí
          </button>
        </div>
      </div>
    `;
  },

  // Genera popup enriquecido para Paradas de Autobús YoVoy con desglose de destinos
  crearPopupHtmlParadaYoVoy(s, origenCoords = null, distFmt = null) {
    const rutasCards = (s.rutas || []).map(r => {
      const destino = this.obtenerDestinoYoVoy(r);
      const arrowDest = destino.replace(/\s*-\s*/g, ' <span class="text-sky-500 font-bold">➔</span> ');
      return `
        <div onclick="MovilidadApp.resaltarRutaEnMapa('yovoy', '${r}')" title="Haz clic para ver trazado de ${r} en el mapa" class="p-2 rounded-xl bg-sky-50/90 hover:bg-sky-100 border border-sky-200/90 transition cursor-pointer flex items-start gap-2 shadow-xs group">
          <span class="px-1.5 py-0.5 rounded bg-sky-600 group-hover:bg-sky-700 text-white font-black text-[10px] shrink-0 mt-0.5 shadow-xs">🚌 ${r}</span>
          <div class="flex-1 min-w-0">
            <div class="text-[11px] font-bold text-slate-900 leading-snug">${arrowDest}</div>
            <span class="text-[9px] text-sky-700 font-semibold group-hover:underline flex items-center gap-0.5 mt-0.5">
              <span>Trazar ruta en mapa</span> ➔
            </span>
          </div>
        </div>
      `;
    }).join('');

    const badgeDist = distFmt && distFmt.distStr ? `${distFmt.distStr} · ~${distFmt.tiempoMin} min` : '';

    return `
      <div class="p-2.5 font-sans min-w-[280px] max-w-[340px] space-y-2">
        ${this.crearBannerImagenPopup('yovoy', 'Parada Autobús YoVoy', badgeDist, 'bg-sky-600')}
        <div class="flex items-center justify-between gap-2 border-b border-sky-200 pb-1.5">
          <span class="text-xs font-black text-sky-800 uppercase tracking-wider flex items-center gap-1.5">
            <span>🚏 Parada YoVoy #${s.id}</span>
          </span>
          <span class="text-[10px] px-2 py-0.5 rounded-full bg-sky-600 text-white font-black shadow-xs">
            ${s.num_rutas} ${s.num_rutas === 1 ? 'ruta' : 'rutas'}
          </span>
        </div>
        <div class="text-[11px] text-slate-700 font-semibold">${this.formatearNombreParada(s.nombre)}</div>
        ${distFmt ? `<div class="text-[11px] text-sky-800 bg-sky-50 px-2 py-1 rounded-lg border border-sky-200/80">🚶 A <b>${distFmt.distStr}</b> (~${distFmt.tiempoMin} min caminando)</div>` : ''}
        <div class="space-y-1.5 pt-1">
          <span class="text-[10px] font-black text-slate-500 uppercase tracking-wider block">¿Para dónde van estos autobuses? (Destinos):</span>
          <div class="space-y-1.5 max-h-48 overflow-y-auto pr-1">
            ${rutasCards || '<span class="text-xs text-slate-400">Ruta urbana</span>'}
          </div>
        </div>
        <div class="pt-1.5 space-y-1.5 border-t border-slate-100">
          ${this.crearBotonGoogleMapsPopup(s.lat, s.lng, origenCoords, 'sky')}
          <button onclick="MovilidadApp.calcularTransporteMasCercano(${s.lat}, ${s.lng}, 'Parada YoVoy #${s.id}')" class="w-full py-1 text-center text-[10px] text-sky-700 hover:text-sky-900 font-bold bg-sky-50 hover:bg-sky-100 rounded-lg border border-sky-200 transition cursor-pointer">
            📍 Calcular transporte más cercano desde aquí
          </button>
        </div>
      </div>
    `;
  },

  // Inicialización del mapa en la sección Movilidad
  initMapa() {
    if (this.mapa) {
      setTimeout(() => {
        if (this.mapa) this.mapa.invalidateSize();
      }, 200);
      return;
    }

    const mapaEl = document.getElementById('mapaMovilidad');
    if (!mapaEl) return;

    try {
      this.mapa = L.map('mapaMovilidad', {
        center: [21.8853, -102.2916],
        zoom: 13,
        zoomControl: true,
        attributionControl: false
      });

      // Capas Base Oficiales (Google Maps actualizado)
      const gmapsCalles = L.tileLayer('https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        attribution: '&copy; Google Maps'
      }).addTo(this.mapa);

      const gmapsHibrido = L.tileLayer('https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
        maxZoom: 20,
        attribution: '&copy; Google Maps Satélite'
      });

      const cartoLight = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
        maxZoom: 19,
        attribution: '&copy; CartoDB'
      });

      const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap'
      });

      const esriSat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        attribution: '&copy; Esri World Imagery'
      });

      // Control de Capas Base
      L.control.layers({
        "Google Maps (Calles)": gmapsCalles,
        "Google Maps (Satélite)": gmapsHibrido,
        "Mapa Claro (Carto)": cartoLight,
        "Calles OSM": osm,
        "Satélite Esri": esriSat
      }, null, { position: 'topright' }).addTo(this.mapa);

      // Layer groups
      this.capaCiclovias = L.featureGroup().addTo(this.mapa);
      this.capaYoVoy = L.featureGroup().addTo(this.mapa);
      this.capaCombis = L.featureGroup().addTo(this.mapa);

      // Cluster groups o feature groups para paradas
      if (typeof L.markerClusterGroup === 'function') {
        this.capaParadasCamiones = L.markerClusterGroup({
          maxClusterRadius: 45,
          disableClusteringAtZoom: 16,
          spiderfyOnMaxZoom: true,
          showCoverageOnHover: false
        }).addTo(this.mapa);

        this.capaParadasCombis = L.markerClusterGroup({
          maxClusterRadius: 45,
          disableClusteringAtZoom: 16,
          spiderfyOnMaxZoom: true,
          showCoverageOnHover: false
        }).addTo(this.mapa);
      } else {
        this.capaParadasCamiones = L.featureGroup().addTo(this.mapa);
        this.capaParadasCombis = L.featureGroup().addTo(this.mapa);
      }

      this.capaCercania = L.featureGroup().addTo(this.mapa);

      // Cargar geometrías y paradas
      this.cargarCapasEnMapa();

      // Evento de clic en mapa para búsqueda de transporte más cercano
      this.mapa.on('click', (e) => {
        this.calcularTransporteMasCercano(e.latlng.lat, e.latlng.lng, 'Punto seleccionado en el mapa');
      });

      setTimeout(() => {
        if (this.mapa) this.mapa.invalidateSize();
      }, 300);

    } catch (e) {
      console.error("Error al inicializar mapa de Movilidad:", e);
    }
  },

  // Carga de geometrías y paradas en el mapa de Movilidad
  cargarCapasEnMapa() {
    // 1. Ciclovías (Verde Esmeralda)
    if (window.MOVILIDAD_CICLOVIAS && Array.isArray(window.MOVILIDAD_CICLOVIAS)) {
      window.MOVILIDAD_CICLOVIAS.forEach(c => {
        if (!c.coords) return;
        const poly = L.polyline(c.coords, {
          color: '#10b981',
          weight: 4,
          opacity: 0.9,
          dashArray: c.tipo && c.tipo.toLowerCase().includes('compartida') ? '6,6' : null
        });

        poly.bindPopup((layer) => {
          const ctr = layer.getBounds().getCenter();
          return `
            <div class="p-2 space-y-2 font-sans min-w-[240px]">
              ${this.crearBannerImagenPopup('ciclovia', '🚲 Ciclovía Municipal', c.tipo || 'Vía Ciclista', 'bg-emerald-600')}
              <h4 class="font-bold text-slate-800 text-sm leading-snug">${c.nombre}</h4>
              <div class="text-[11px] text-slate-600 space-y-0.5">
                <div><span class="font-semibold text-slate-700">Tipo:</span> ${c.tipo || 'Vía Ciclista'}</div>
                <div><span class="font-semibold text-slate-700">Longitud:</span> ${c.longitud_km ? c.longitud_km.toFixed(2) + ' km' : 'N/D'}</div>
              </div>
              ${this.crearBotonGoogleMapsPopup(ctr.lat, ctr.lng, this.ubicacionActual, 'emerald')}
            </div>
          `;
        });
        poly.addTo(this.capaCiclovias);
      });
    }

    // 2. Rutas de Autobús Urbano YoVoy (Azul Océano)
    if (window.MOVILIDAD_YOVOY && Array.isArray(window.MOVILIDAD_YOVOY)) {
      window.MOVILIDAD_YOVOY.forEach(y => {
        if (!y.coords) return;
        const poly = L.polyline(y.coords, {
          color: '#0284c7',
          weight: 3,
          opacity: 0.75
        });

        poly.bindPopup((layer) => {
          const ctr = layer.getBounds().getCenter();
          return `
            <div class="p-2 space-y-2 font-sans min-w-[240px]">
              ${this.crearBannerImagenPopup('yovoy', '🚌 Autobús Urbano YoVoy', 'Ruta Urbana', 'bg-sky-600')}
              <h4 class="font-bold text-slate-800 text-sm leading-snug">${y.nombre}</h4>
              ${this.crearBotonGoogleMapsPopup(ctr.lat, ctr.lng, this.ubicacionActual, 'sky')}
            </div>
          `;
        });
        poly.addTo(this.capaYoVoy);
      });
    }

    // 3. Rutas Combis (Ámbar / Naranja)
    if (window.MOVILIDAD_COMBIS && Array.isArray(window.MOVILIDAD_COMBIS)) {
      window.MOVILIDAD_COMBIS.forEach(cb => {
        if (!cb.coords) return;
        const poly = L.polyline(cb.coords, {
          color: '#f59e0b',
          weight: 3,
          opacity: 0.8
        });

        poly.bindPopup((layer) => {
          const ctr = layer.getBounds().getCenter();
          return `
            <div class="p-2 space-y-2 font-sans min-w-[240px]">
              ${this.crearBannerImagenPopup('combi', '🚐 Transporte Colectivo', 'Ruta ' + cb.ruta, 'bg-amber-500')}
              <h4 class="font-bold text-slate-800 text-sm leading-snug">Ruta ${cb.ruta}</h4>
              <div class="text-[11px] text-slate-600 space-y-0.5">
                <div><span class="font-semibold text-slate-700">Recorrido:</span> ${cb.traslado}</div>
              </div>
              ${this.crearBotonGoogleMapsPopup(ctr.lat, ctr.lng, this.ubicacionActual, 'amber')}
            </div>
          `;
        });
        poly.addTo(this.capaCombis);
      });
    }

    // 4. Paradas de Camión YoVoy (Puntos azúles con destinos)
    if (window.PARADAS_CAMIONES && Array.isArray(window.PARADAS_CAMIONES)) {
      window.PARADAS_CAMIONES.forEach(s => {
        const marker = L.circleMarker([s.lat, s.lng], {
          radius: 5,
          fillColor: '#0284c7',
          color: '#ffffff',
          weight: 1.5,
          opacity: 1,
          fillOpacity: 0.9
        });

        marker.bindPopup(this.crearPopupHtmlParadaYoVoy(s));
        this.capaParadasCamiones.addLayer(marker);
      });
    }

    // 5. Paradas de Combis (Puntos naranjas con destinos de dónde a dónde se dirigen)
    if (window.PARADAS_COMBIS && Array.isArray(window.PARADAS_COMBIS)) {
      window.PARADAS_COMBIS.forEach(s => {
        const marker = L.circleMarker([s.lat, s.lng], {
          radius: 5,
          fillColor: '#f59e0b',
          color: '#ffffff',
          weight: 1.5,
          opacity: 1,
          fillOpacity: 0.95
        });

        marker.bindPopup(this.crearPopupHtmlParadaCombi(s));
        this.capaParadasCombis.addLayer(marker);
      });
    }
  },

  // Alternar visibilidad de capas en el mapa propio de Movilidad
  toggleCapaPropia(tipo) {
    if (!this.mapa) return;
    const chk = document.getElementById('chkMov_' + tipo);
    const visible = chk ? chk.checked : true;

    if (tipo === 'ciclovias' && this.capaCiclovias) {
      if (visible) this.mapa.addLayer(this.capaCiclovias);
      else this.mapa.removeLayer(this.capaCiclovias);
    } else if (tipo === 'yovoy' && this.capaYoVoy) {
      if (visible) this.mapa.addLayer(this.capaYoVoy);
      else this.mapa.removeLayer(this.capaYoVoy);
    } else if (tipo === 'combis' && this.capaCombis) {
      if (visible) this.mapa.addLayer(this.capaCombis);
      else this.mapa.removeLayer(this.capaCombis);
    } else if (tipo === 'paradas_camiones' && this.capaParadasCamiones) {
      if (visible) this.mapa.addLayer(this.capaParadasCamiones);
      else this.mapa.removeLayer(this.capaParadasCamiones);
    } else if (tipo === 'paradas_combis' && this.capaParadasCombis) {
      if (visible) this.mapa.addLayer(this.capaParadasCombis);
      else this.mapa.removeLayer(this.capaParadasCombis);
    }
  },

  // Limpia el punto del usuario y oculta el panel de resultados en Movilidad
  limpiarMiPuntoMovilidad() {
    if (this.capaCercania) {
      this.capaCercania.clearLayers();
    }
    this.ultimoResultadoCercania = null;
    this.ubicacionActual = null;
    const contenedor = document.getElementById('mov_panel_cercania');
    if (contenedor) contenedor.innerHTML = '';
    const btnBorrar = document.getElementById('btnBorrarPuntoMov');
    if (btnBorrar) btnBorrar.classList.add('hidden');
    this.cancelarColocarPunto();
  },

  cancelarColocarPunto() {
    if (this.mapa) {
      const container = this.mapa.getContainer();
      if (container) container.style.cursor = '';
      if (this._onColocarPuntoClick) {
        this.mapa.off('click', this._onColocarPuntoClick);
        this._onColocarPuntoClick = null;
      }
    }
    const t = document.getElementById('toastColocarPuntoMov');
    if (t) t.remove();
  },

  // Activa el modo para colocar el punto del usuario (limpia el anterior y pide clic en el mapa)
  activarColocarPunto() {
    this.initMapa();
    if (!this.mapa) return;

    // Limpia el punto anterior para que no se quede congelado
    this.limpiarMiPuntoMovilidad();

    const container = this.mapa.getContainer();
    if (container) container.style.cursor = 'crosshair';

    // Notificación flotante de guía
    const toast = document.createElement('div');
    toast.id = 'toastColocarPuntoMov';
    toast.className = 'fixed bottom-8 left-1/2 -translate-x-1/2 z-[9999] px-4 py-2.5 rounded-2xl bg-slate-900/95 text-white text-xs font-bold shadow-2xl border border-cyan-400/50 flex items-center gap-2 animate-bounce';
    toast.innerHTML = `
      <span class="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping"></span>
      <span>📍 <b>MI PUNTO:</b> Haz clic en cualquier lugar del mapa para colocar tu punto.</span>
      <button onclick="MovilidadApp.cancelarColocarPunto()" class="ml-2 text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer">✕ Cancelar</button>
    `;
    const old = document.getElementById('toastColocarPuntoMov');
    if (old) old.remove();
    document.body.appendChild(toast);

    this._onColocarPuntoClick = (e) => {
      this.cancelarColocarPunto();
      this.calcularTransporteMasCercano(e.latlng.lat, e.latlng.lng, 'Punto colocado en el mapa');
    };

    this.mapa.once('click', this._onColocarPuntoClick);
  },

  // =========================================================================
  // MOTOR ESPACIAL: Búsqueda del transporte y parada más cercana
  // =========================================================================

  distanciaHaversine(lat1, lon1, lat2, lon2) {
    const R = 6371000.0;
    const dLat = (lat2 - lat1) * Math.PI / 180.0;
    const dLon = (lon2 - lon1) * Math.PI / 180.0;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(lat1 * Math.PI / 180.0) * Math.cos(lat2 * Math.PI / 180.0) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  },

  // Algoritmo proyectivo para distancia punto-a-segmento
  distanciaPuntoASegmento(plat, plng, alat, alng, blat, blng) {
    const cosLat = Math.cos(plat * Math.PI / 180.0);
    const mPerDegLat = 110574.0;
    const mPerDegLng = 111320.0 * cosLat;

    const ax = (alng - plng) * mPerDegLng;
    const ay = (alat - plat) * mPerDegLat;
    const bx = (blng - plng) * mPerDegLng;
    const by = (blat - plat) * mPerDegLat;

    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;

    let t = 0;
    if (l2 > 0) {
      t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2));
    }

    const cx = ax + t * dx;
    const cy = ay + t * dy;
    const distMetros = Math.sqrt(cx * cx + cy * cy);

    const clat = plat + cy / mPerDegLat;
    const clng = plng + cx / mPerDegLng;

    return {
      distancia: distMetros,
      puntoMasCercano: [clat, clng]
    };
  },

  // Busca la parada más cercana en un array de paradas puntuales
  encontrarParadaMasCercana(plat, plng, paradas) {
    let mejor = null;
    let minDist = Infinity;

    if (!Array.isArray(paradas)) return { parada: null, distanciaMetros: Infinity };

    for (let i = 0; i < paradas.length; i++) {
      const p = paradas[i];
      const d = this.distanciaHaversine(plat, plng, p.lat, p.lng);
      if (d < minDist) {
        minDist = d;
        mejor = p;
      }
    }

    return {
      parada: mejor,
      distanciaMetros: minDist,
      coords: mejor ? [mejor.lat, mejor.lng] : null
    };
  },

  // Busca el parque o jardín más cercano
  encontrarParqueMasCercano(plat, plng) {
    const lista = window.PARQUES_SSP_DATA || window.SERVICIOS_PUBLICOS_PARQUES || [];
    let mejor = null;
    let minDist = Infinity;

    for (let i = 0; i < lista.length; i++) {
      const p = lista[i];
      if (typeof p.lat === 'number' && typeof p.lng === 'number') {
        const d = this.distanciaHaversine(plat, plng, p.lat, p.lng);
        if (d < minDist) {
          minDist = d;
          mejor = p;
        }
      }
    }

    return {
      parque: mejor,
      distanciaMetros: minDist,
      coords: mejor ? [mejor.lat, mejor.lng] : null
    };
  },

  // Busca la ciclovía más cercana (geometría polilínea)
  encontrarCicloviaMasCercana(plat, plng, ciclovias) {
    let mejor = null;
    let minDist = Infinity;
    let mejorPunto = null;

    if (!Array.isArray(ciclovias)) return { ciclovia: null, distanciaMetros: Infinity, puntoMasCercano: null };

    ciclovias.forEach(item => {
      if (!item.coords) return;

      const processLine = (pts) => {
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          if (!a || !b || a.length < 2 || b.length < 2) continue;

          const res = this.distanciaPuntoASegmento(plat, plng, a[0], a[1], b[0], b[1]);
          if (res.distancia < minDist) {
            minDist = res.distancia;
            mejor = item;
            mejorPunto = res.puntoMasCercano;
          }
        }
      };

      if (Array.isArray(item.coords)) {
        if (item.coords.length > 0 && Array.isArray(item.coords[0])) {
          if (Array.isArray(item.coords[0][0])) {
            item.coords.forEach(part => processLine(part));
          } else {
            processLine(item.coords);
          }
        }
      }
    });

    return {
      ciclovia: mejor,
      distanciaMetros: minDist,
      puntoMasCercano: mejorPunto
    };
  },

  // Obtiene todas las rutas (YoVoy y Combis) que pasan a menos de X metros del punto
  encontrarRutasEnRadio(plat, plng, radioMetros = 300) {
    const rutasCercanasYoVoy = new Set();
    const rutasCercanasCombis = new Set();

    const verificarPuntos = (pts, radio) => {
      if (!Array.isArray(pts) || pts.length < 2) return false;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (!a || !b || a.length < 2 || b.length < 2) continue;
        const res = this.distanciaPuntoASegmento(plat, plng, a[0], a[1], b[0], b[1]);
        if (res.distancia <= radio) return true;
      }
      return false;
    };

    const verificarGeometria = (coords, radio) => {
      if (!Array.isArray(coords) || coords.length === 0) return false;
      if (Array.isArray(coords[0]) && Array.isArray(coords[0][0])) {
        // MultiLineString: arreglo de segmentos
        for (let s = 0; s < coords.length; s++) {
          if (verificarPuntos(coords[s], radio)) return true;
        }
        return false;
      } else {
        // LineString: arreglo de [lat, lng]
        return verificarPuntos(coords, radio);
      }
    };

    // YoVoy (Autobuses Urbanos)
    (window.MOVILIDAD_YOVOY || []).forEach(r => {
      if (!r.coords) return;
      if (verificarGeometria(r.coords, radioMetros)) {
        let nombreLimpio = r.nombre || '';
        const match = nombreLimpio.match(/^(?:SITMA|Ruta)\s+(\d+[A-Z]?)/i);
        if (match) {
          nombreLimpio = 'Ruta ' + match[1];
        } else {
          nombreLimpio = nombreLimpio.replace(/^SITMA\s+/i, 'Ruta ');
          if (nombreLimpio.length > 22) nombreLimpio = nombreLimpio.substring(0, 22).trim();
        }
        rutasCercanasYoVoy.add(nombreLimpio);
      }
    });

    // Combis (Transporte Suburbano)
    (window.MOVILIDAD_COMBIS || []).forEach(cb => {
      if (!cb.coords) return;
      if (verificarGeometria(cb.coords, radioMetros)) {
        rutasCercanasCombis.add('Ruta ' + cb.ruta);
      }
    });

    return {
      yovoy: Array.from(rutasCercanasYoVoy),
      combis: Array.from(rutasCercanasCombis)
    };
  },

  // Calcula y visualiza las paradas y rutas más cercanas
  calcularTransporteMasCercano(lat, lng, origenTexto) {
    this.initMapa();
    this.ubicacionActual = [lat, lng];

    // 1. Parada YoVoy más cercana
    const paradaCamionRes = this.encontrarParadaMasCercana(lat, lng, window.PARADAS_CAMIONES || []);

    // 2. Parada Combi más cercana
    const paradaCombiRes = this.encontrarParadaMasCercana(lat, lng, window.PARADAS_COMBIS || []);

    // 3. Ciclovía más cercana
    const cicloviaRes = this.encontrarCicloviaMasCercana(lat, lng, window.MOVILIDAD_CICLOVIAS || []);

    // 4. Parque o Jardín más cercano
    const parqueRes = this.encontrarParqueMasCercano(lat, lng);

    // 5. Rutas en radio de 250m
    const rutasRadio = this.encontrarRutasEnRadio(lat, lng, 250);

    this.ultimoResultadoCercania = {
      origen: [lat, lng],
      origenTexto: origenTexto || 'Punto en el mapa',
      paradaCamion: paradaCamionRes,
      paradaCombi: paradaCombiRes,
      ciclovia: cicloviaRes,
      parque: parqueRes,
      rutasRadio: rutasRadio
    };

    const fmt = (m) => {
      if (m === Infinity || !m) return { distStr: 'N/D', tiempoMin: 0 };
      const tiempoMin = Math.max(1, Math.round(m / 80));
      let distStr = m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`;
      return { distStr, tiempoMin };
    };

    const yFmt = fmt(paradaCamionRes.distanciaMetros);
    const cbFmt = fmt(paradaCombiRes.distanciaMetros);
    const cFmt = fmt(cicloviaRes.distanciaMetros);
    const pFmt = fmt(parqueRes.distanciaMetros);

    // Limpiar capa de cercanía previa
    this.capaCercania.clearLayers();

    // Marcador del Usuario / Punto de consulta (ARRASTRABLE)
    const userIcon = L.divIcon({
      html: `
        <div class="relative flex items-center justify-center cursor-move">
          <div class="absolute w-10 h-10 rounded-full bg-cyan-500/30 animate-ping"></div>
          <div class="w-8 h-8 rounded-full bg-gradient-to-tr from-cyan-600 to-blue-500 border-2 border-white shadow-xl flex items-center justify-center text-white text-xs font-bold">
            📍
          </div>
        </div>
      `,
      className: '',
      iconSize: [32, 32],
      iconAnchor: [16, 16]
    });

    this.marcadorUsuario = L.marker([lat, lng], {
      icon: userIcon,
      draggable: true
    }).addTo(this.capaCercania);

    // Mostrar botón de borrar punto en toolbar
    const btnBorrar = document.getElementById('btnBorrarPuntoMov');
    if (btnBorrar) btnBorrar.classList.remove('hidden');

    const yovoyUrl = paradaCamionRes.coords ? this.construirUrlGoogleMaps(paradaCamionRes.coords[0], paradaCamionRes.coords[1], [lat, lng]) : '#';
    const combiUrl = paradaCombiRes.coords ? this.construirUrlGoogleMaps(paradaCombiRes.coords[0], paradaCombiRes.coords[1], [lat, lng]) : '#';
    const cicloUrl = cicloviaRes.puntoMasCercano ? this.construirUrlGoogleMaps(cicloviaRes.puntoMasCercano[0], cicloviaRes.puntoMasCercano[1], [lat, lng]) : '#';
    const parqueUrl = parqueRes.coords ? this.construirUrlGoogleMaps(parqueRes.coords[0], parqueRes.coords[1], [lat, lng]) : '#';

    this.marcadorUsuario.bindPopup(`
      <div class="p-2.5 font-sans min-w-[300px] max-w-[340px] space-y-2">
        <div class="flex items-center justify-between border-b border-cyan-200 pb-1">
          <span class="font-black text-cyan-800 text-xs flex items-center gap-1">📍 MI PUNTO</span>
          <span class="text-[9px] px-1.5 py-0.2 rounded bg-cyan-600 text-white font-bold">Arrastrable</span>
        </div>
        <div class="space-y-1.5 text-xs">
          <div class="p-1.5 rounded-lg bg-sky-50/90 border border-sky-200/80 flex items-center gap-2">
            <img src="assets/img/movilidad/parada_yovoy.jpg?v=20261214_v2" alt="Parada YoVoy" class="w-12 h-9 rounded-md object-cover shrink-0 border border-sky-200" />
            <div class="flex-1 min-w-0">
              <div class="flex items-center justify-between gap-1">
                <span class="font-bold text-sky-800 text-[11px] truncate">🚌 Parada YoVoy</span>
                <span class="font-bold text-sky-700 text-[10px] shrink-0">${yFmt.distStr} (~${yFmt.tiempoMin} min)</span>
              </div>
              <div class="text-[10px] text-slate-600 truncate">${paradaCamionRes.parada ? this.formatearNombreParada(paradaCamionRes.parada.nombre) : 'N/D'}</div>
              ${paradaCamionRes.coords ? `<a href="${yovoyUrl}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-[10px] font-bold text-sky-700 hover:underline mt-0.5">🗺️ Ruta Google Maps &raquo;</a>` : ''}
            </div>
          </div>
          <div class="p-1.5 rounded-lg bg-amber-50/90 border border-amber-200/80 flex items-center gap-2">
            <img src="assets/img/movilidad/ruta_combi.jpg?v=20261214_v2" alt="Parada Combi" class="w-12 h-9 rounded-md object-cover shrink-0 border border-amber-200" />
            <div class="flex-1 min-w-0">
              <div class="flex items-center justify-between gap-1">
                <span class="font-bold text-amber-800 text-[11px] truncate">🚐 Parada Combi</span>
                <span class="font-bold text-amber-700 text-[10px] shrink-0">${cbFmt.distStr} (~${cbFmt.tiempoMin} min)</span>
              </div>
              <div class="text-[10px] text-slate-600 truncate">${paradaCombiRes.parada ? this.formatearNombreParada(paradaCombiRes.parada.nombre) : 'N/D'}</div>
              ${paradaCombiRes.coords ? `<a href="${combiUrl}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 hover:underline mt-0.5">🗺️ Ruta Google Maps &raquo;</a>` : ''}
            </div>
          </div>
          <div class="p-1.5 rounded-lg bg-emerald-50/90 border border-emerald-200/80 flex items-center gap-2">
            <img src="assets/img/movilidad/ciclovia.jpg?v=20261214_v3" alt="Ciclovía" class="w-12 h-9 rounded-md object-cover shrink-0 border border-emerald-200" />
            <div class="flex-1 min-w-0">
              <div class="flex items-center justify-between gap-1">
                <span class="font-bold text-emerald-800 text-[11px] truncate">🚲 Ciclovía</span>
                <span class="font-bold text-emerald-700 text-[10px] shrink-0">${cFmt.distStr} (~${cFmt.tiempoMin} min)</span>
              </div>
              <div class="text-[10px] text-slate-600 truncate">${cicloviaRes.ciclovia ? cicloviaRes.ciclovia.nombre : 'N/D'}</div>
              ${cicloviaRes.puntoMasCercano ? `<a href="${cicloUrl}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 hover:underline mt-0.5">🗺️ Ruta Google Maps &raquo;</a>` : ''}
            </div>
          </div>
          <div class="p-1.5 rounded-lg bg-lime-50/90 border border-lime-200/80 text-slate-700">
            <div class="flex items-center justify-between gap-1">
              <span class="flex items-center gap-1 font-bold text-lime-800 text-[11px]">🌳 Parque/Jardín:</span>
              <span class="font-bold text-lime-700 text-[10px]">${pFmt.distStr} (~${pFmt.tiempoMin} min)</span>
            </div>
            <div class="flex items-center justify-between gap-2 pl-4">
              <span class="text-[10px] text-slate-600 truncate">${parqueRes.parque ? parqueRes.parque.nombre : 'Área Verde'}</span>
              ${parqueRes.coords ? `<a href="${parqueUrl}" target="_blank" rel="noopener noreferrer" class="text-[10px] font-bold text-lime-700 hover:underline shrink-0">🗺️ Maps</a>` : ''}
            </div>
          </div>
        </div>
        <div class="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
          <button onclick="MovilidadApp.limpiarMiPuntoMovilidad()" class="text-[11px] px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold border border-rose-200 transition cursor-pointer flex items-center gap-1">
            <span>🗑️ Borrar punto</span>
          </button>
          <button onclick="MovilidadApp.activarColocarPunto()" class="text-[11px] px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white font-bold transition cursor-pointer flex items-center gap-1 shadow-sm">
            <span>📍 Colocar otro punto</span>
          </button>
        </div>
      </div>
    `).openPopup();

    // Evento de arrastre del marcador
    this.marcadorUsuario.on('dragend', (e) => {
      const pos = e.target.getLatLng();
      this.calcularTransporteMasCercano(pos.lat, pos.lng, 'Punto arrastrado');
    });

    const boundsPoints = [[lat, lng]];

    // 1. Línea y marcador a Parada YoVoy (Azul)
    if (paradaCamionRes.parada && paradaCamionRes.coords) {
      boundsPoints.push(paradaCamionRes.coords);

      L.polyline([[lat, lng], paradaCamionRes.coords], {
        color: '#0284c7',
        weight: 3.5,
        dashArray: '6,6',
        opacity: 0.95
      }).addTo(this.capaCercania);

      const busIcon = L.divIcon({
        html: `<div class="w-8 h-8 rounded-full bg-sky-600 border-2 border-white shadow-lg flex items-center justify-center text-xs text-white font-bold">🚏</div>`,
        className: '',
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      });

      L.marker(paradaCamionRes.coords, { icon: busIcon }).addTo(this.capaCercania)
        .bindPopup(this.crearPopupHtmlParadaYoVoy(paradaCamionRes.parada, [lat, lng], yFmt));
    }

    // 2. Línea y marcador a Parada Combi (Ámbar)
    if (paradaCombiRes.parada && paradaCombiRes.coords) {
      boundsPoints.push(paradaCombiRes.coords);

      L.polyline([[lat, lng], paradaCombiRes.coords], {
        color: '#f59e0b',
        weight: 3.5,
        dashArray: '6,6',
        opacity: 0.95
      }).addTo(this.capaCercania);

      const combiIcon = L.divIcon({
        html: `<div class="w-8 h-8 rounded-full bg-amber-500 border-2 border-white shadow-lg flex items-center justify-center text-xs text-white font-bold">🚏</div>`,
        className: '',
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      });

      L.marker(paradaCombiRes.coords, { icon: combiIcon }).addTo(this.capaCercania)
        .bindPopup(this.crearPopupHtmlParadaCombi(paradaCombiRes.parada, [lat, lng], cbFmt));
    }

    // 3. Línea y marcador a Ciclovía (Verde)
    if (cicloviaRes.ciclovia && cicloviaRes.puntoMasCercano) {
      const f = cFmt;
      boundsPoints.push(cicloviaRes.puntoMasCercano);

      L.polyline([[lat, lng], cicloviaRes.puntoMasCercano], {
        color: '#10b981',
        weight: 3.5,
        dashArray: '6,6',
        opacity: 0.95
      }).addTo(this.capaCercania);

      const cicloIcon = L.divIcon({
        html: `<div class="w-8 h-8 rounded-full bg-emerald-600 border-2 border-white shadow-lg flex items-center justify-center text-xs text-white font-bold">🚲</div>`,
        className: '',
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      });

      L.marker(cicloviaRes.puntoMasCercano, { icon: cicloIcon }).addTo(this.capaCercania)
        .bindPopup(`
          <div class="p-2.5 text-xs font-sans min-w-[240px] max-w-[300px] space-y-2">
            ${this.crearBannerImagenPopup('ciclovia', '🚲 Ciclovía más cercana', `${f.distStr} · ~${f.tiempoMin} min`, 'bg-emerald-600')}
            <div class="font-bold text-slate-800 text-sm leading-snug">${cicloviaRes.ciclovia.nombre}</div>
            <div class="text-emerald-800 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200/80">🚶 A <b>${f.distStr}</b> (~${f.tiempoMin} min caminando)</div>
            <div class="text-[10px] font-semibold uppercase tracking-wider text-slate-500">${cicloviaRes.ciclovia.tipo || 'Vía Ciclista'}</div>
            ${this.crearBotonGoogleMapsPopup(cicloviaRes.puntoMasCercano[0], cicloviaRes.puntoMasCercano[1], [lat, lng], 'emerald')}
          </div>
        `);
    }

    // 4. Línea y marcador a Parque o Jardín (Verde Lima)
    if (parqueRes.parque && parqueRes.coords) {
      boundsPoints.push(parqueRes.coords);

      L.polyline([[lat, lng], parqueRes.coords], {
        color: '#65a30d',
        weight: 3.5,
        dashArray: '6,6',
        opacity: 0.95
      }).addTo(this.capaCercania);

      const parkIcon = L.divIcon({
        html: `<div class="w-8 h-8 rounded-full bg-lime-600 border-2 border-white shadow-lg flex items-center justify-center text-xs text-white font-bold">🌳</div>`,
        className: '',
        iconSize: [32, 32],
        iconAnchor: [16, 16]
      });

      L.marker(parqueRes.coords, { icon: parkIcon }).addTo(this.capaCercania)
        .bindPopup(`
          <div class="p-2 text-xs font-sans min-w-[220px] space-y-1.5">
            <span class="font-bold text-lime-700 block">🌳 Parque o Jardín más cercano</span>
            <div class="font-semibold text-slate-800">${parqueRes.parque.nombre}</div>
            <div class="text-slate-600">A <b>${pFmt.distStr}</b> (~${pFmt.tiempoMin} min caminando)</div>
            <div class="text-[10px] text-slate-500">${parqueRes.parque.colonia || parqueRes.parque.tipo || 'Espacio Público'}</div>
            ${this.crearBotonGoogleMapsPopup(parqueRes.coords[0], parqueRes.coords[1], [lat, lng], 'lime')}
          </div>
        `);
    }

    // Ajustar zoom para mostrar el punto y sus destinos más cercanos
    if (boundsPoints.length > 1) {
      this.mapa.fitBounds(L.latLngBounds(boundsPoints), { padding: [70, 70], maxZoom: 16 });
    }

    // Actualizar el panel interactivo de resultados
    this.renderPanelResultadosCercania(lat, lng, origenTexto, paradaCamionRes, paradaCombiRes, cicloviaRes, parqueRes, rutasRadio);
  },

  // Muestra los resultados en el widget del DOM
  renderPanelResultadosCercania(lat, lng, origenTexto, paradaCamionRes, paradaCombiRes, cicloviaRes, parqueRes, rutasRadio) {
    const contenedor = document.getElementById('mov_panel_cercania');
    if (!contenedor) return;

    const fmt = (m) => {
      if (m === Infinity || !m) return { distStr: 'N/D', tiempoMin: 0 };
      const tiempoMin = Math.max(1, Math.round(m / 80));
      let distStr = m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`;
      return { distStr, tiempoMin };
    };

    const yFmt = fmt(paradaCamionRes.distanciaMetros);
    const cbFmt = fmt(paradaCombiRes.distanciaMetros);
    const cFmt = fmt(cicloviaRes.distanciaMetros);
    const pFmt = fmt(parqueRes ? parqueRes.distanciaMetros : Infinity);

    const urlYovoyMaps = paradaCamionRes.coords ? this.construirUrlGoogleMaps(paradaCamionRes.coords[0], paradaCamionRes.coords[1], [lat, lng]) : '#';
    const urlCombiMaps = paradaCombiRes.coords ? this.construirUrlGoogleMaps(paradaCombiRes.coords[0], paradaCombiRes.coords[1], [lat, lng]) : '#';
    const urlCicloMaps = cicloviaRes.puntoMasCercano ? this.construirUrlGoogleMaps(cicloviaRes.puntoMasCercano[0], cicloviaRes.puntoMasCercano[1], [lat, lng]) : '#';
    const urlParqueMaps = (parqueRes && parqueRes.coords) ? this.construirUrlGoogleMaps(parqueRes.coords[0], parqueRes.coords[1], [lat, lng]) : '#';

    // Cards con destinos de rutas YoVoy en la parada más cercana
    const rutasYoVoy = (paradaCamionRes.parada && paradaCamionRes.parada.rutas) ? paradaCamionRes.parada.rutas : [];
    const yovoyBadgesHtml = rutasYoVoy.length > 0
      ? rutasYoVoy.map(r => {
          const destino = this.obtenerDestinoYoVoy(r);
          const arrowDest = destino.replace(/\s*-\s*/g, ' <span class="text-sky-400 font-bold">➔</span> ');
          return `
            <div onclick="MovilidadApp.resaltarRutaEnMapa('yovoy', '${r}')" title="Haz clic para ver trazado de ${r} en el mapa" class="p-2 rounded-xl bg-sky-900/40 hover:bg-sky-900/70 border border-sky-500/30 text-sky-200 transition cursor-pointer flex items-start gap-2 group">
              <span class="px-1.5 py-0.5 rounded bg-sky-600 group-hover:bg-sky-500 text-white text-[10px] font-black shrink-0 mt-0.5 shadow-xs">🚌 ${r}</span>
              <div class="flex-1 min-w-0">
                <span class="text-xs font-semibold text-white block leading-snug">${arrowDest}</span>
                <span class="text-[9px] text-sky-400 font-bold group-hover:underline block mt-0.5">Ver ruta en el mapa &raquo;</span>
              </div>
            </div>
          `;
        }).join('')
      : '<span class="text-xs text-slate-400">Sin rutas registradas</span>';

    // Cards con destinos de rutas Combis en la parada más cercana
    const rutasCombis = (paradaCombiRes.parada && paradaCombiRes.parada.rutas) ? paradaCombiRes.parada.rutas : [];
    const combisBadgesHtml = rutasCombis.length > 0
      ? rutasCombis.map(r => {
          const destino = this.obtenerDestinoCombi(r);
          const arrowDest = destino.replace(/\s*-\s*/g, ' <span class="text-amber-400 font-bold">➔</span> ');
          return `
            <div onclick="MovilidadApp.resaltarRutaEnMapa('combi', '${r}')" title="Haz clic para ver trazado de ${r} en el mapa" class="p-2 rounded-xl bg-amber-900/40 hover:bg-amber-900/70 border border-amber-500/30 text-amber-200 transition cursor-pointer flex items-start gap-2 group">
              <span class="px-1.5 py-0.5 rounded bg-amber-500 group-hover:bg-amber-400 text-slate-950 text-[10px] font-black shrink-0 mt-0.5 shadow-xs">🚐 ${r}</span>
              <div class="flex-1 min-w-0">
                <span class="text-xs font-semibold text-white block leading-snug">${arrowDest}</span>
                <span class="text-[9px] text-amber-400 font-bold group-hover:underline block mt-0.5">Ver ruta en el mapa &raquo;</span>
              </div>
            </div>
          `;
        }).join('')
      : '<span class="text-xs text-slate-400">Sin rutas registradas</span>';

    contenedor.innerHTML = `
      <div class="p-5 rounded-2xl bg-gradient-to-br from-slate-900/95 via-slate-900/90 to-slate-950/95 border border-cyan-500/40 shadow-2xl space-y-4 animate-fadeIn">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-white/10 gap-2">
          <div class="flex items-center gap-2">
            <span class="w-3 h-3 rounded-full bg-cyan-400 animate-ping"></span>
            <div>
              <span class="text-xs font-black text-white uppercase tracking-wider block">Transporte Más Cercano a tu Ubicación</span>
              <span class="text-[11px] text-slate-400">${origenTexto}</span>
            </div>
          </div>
          <div class="flex items-center gap-2 text-xs">
            <button onclick="MovilidadApp.activarColocarPunto()" class="px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white font-bold text-xs transition flex items-center gap-1 cursor-pointer shadow-sm">
              <span>📍 Colocar otro punto</span>
            </button>
            <button onclick="MovilidadApp.limpiarMiPuntoMovilidad()" class="px-2.5 py-1 rounded-lg bg-rose-900/60 hover:bg-rose-700 text-rose-200 border border-rose-500/40 font-bold text-xs transition flex items-center gap-1 cursor-pointer">
              <span>🗑️ Borrar Punto</span>
            </button>
            <span class="px-2.5 py-1 rounded-lg bg-slate-800 text-cyan-300 font-mono text-[11px] border border-white/10 hidden sm:inline-block">
              📍 ${lat.toFixed(4)}, ${lng.toFixed(4)}
            </span>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          <!-- Tarjeta 1: Parada YoVoy más cercana -->
          <div class="p-4 rounded-xl bg-sky-950/40 border border-sky-500/30 flex flex-col justify-between space-y-3">
            <div class="space-y-2.5">
              <div class="relative w-full h-24 rounded-lg overflow-hidden border border-sky-500/30 bg-slate-900">
                <img src="assets/img/movilidad/parada_yovoy.jpg?v=20261214_v2" alt="Parada YoVoy" class="w-full h-full object-cover" loading="lazy" />
                <div class="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent"></div>
                <span class="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-sky-600/90 text-white font-bold text-[11px] font-mono shadow">
                  ${yFmt.distStr}
                </span>
                <span class="absolute bottom-2 left-2.5 text-[11px] font-bold text-sky-300 flex items-center gap-1.5 uppercase tracking-wider">
                  <i data-lucide="bus" class="w-3.5 h-3.5"></i>
                  <span>Parada YoVoy</span>
                </span>
              </div>
              <h5 class="font-bold text-white text-sm leading-snug">
                ${paradaCamionRes.parada ? this.formatearNombreParada(paradaCamionRes.parada.nombre) : 'No disponible'}
              </h5>
              <div class="flex items-center gap-2 text-[11px] text-sky-300">
                <i data-lucide="footprints" class="w-3.5 h-3.5"></i>
                <span class="font-semibold">~${yFmt.tiempoMin} min caminando</span>
                <span class="text-slate-400">(${paradaCamionRes.parada ? paradaCamionRes.parada.num_rutas : 0} rutas)</span>
              </div>
              <div class="space-y-1.5 pt-1">
                <span class="text-[10px] font-bold text-sky-300 uppercase tracking-wider block">¿Para dónde van estos autobuses? (Destinos):</span>
                <div class="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  ${yovoyBadgesHtml}
                </div>
              </div>
            </div>
            <div class="pt-2.5 border-t border-sky-500/20 space-y-2">
              ${paradaCamionRes.coords ? `
                <a href="${urlYovoyMaps}" target="_blank" rel="noopener noreferrer"
                   class="w-full py-1.5 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow transition">
                  <span>🗺️</span>
                  <span>Ruta en Google Maps</span>
                </a>
              ` : ''}
              <div class="flex items-center justify-between text-xs">
                <span class="text-[11px] text-slate-400">Clic en ruta = trazo</span>
                <button onclick="MovilidadApp.centrarPuntoCercano('paradaCamion')" class="text-sky-300 hover:text-white font-bold transition flex items-center gap-1 cursor-pointer">
                  <span>Centrar</span>
                  <i data-lucide="crosshair" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>
          </div>

          <!-- Tarjeta 2: Parada Combi más cercana -->
          <div class="p-4 rounded-xl bg-amber-950/40 border border-amber-500/30 flex flex-col justify-between space-y-3">
            <div class="space-y-2.5">
              <div class="relative w-full h-24 rounded-lg overflow-hidden border border-amber-500/30 bg-slate-900">
                <img src="assets/img/movilidad/ruta_combi.jpg?v=20261214_v2" alt="Parada y Ruta de Combi" class="w-full h-full object-cover" loading="lazy" />
                <div class="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent"></div>
                <span class="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-amber-500/90 text-slate-950 font-bold text-[11px] font-mono shadow">
                  ${cbFmt.distStr}
                </span>
                <span class="absolute bottom-2 left-2.5 text-[11px] font-bold text-amber-300 flex items-center gap-1.5 uppercase tracking-wider">
                  <i data-lucide="van" class="w-3.5 h-3.5"></i>
                  <span>Parada de Combi</span>
                </span>
              </div>
              <h5 class="font-bold text-white text-sm leading-snug">
                ${paradaCombiRes.parada ? this.formatearNombreParada(paradaCombiRes.parada.nombre) : 'No disponible'}
              </h5>
              <div class="flex items-center gap-2 text-[11px] text-amber-300">
                <i data-lucide="footprints" class="w-3.5 h-3.5"></i>
                <span class="font-semibold">~${cbFmt.tiempoMin} min caminando</span>
                <span class="text-slate-400">(${paradaCombiRes.parada ? paradaCombiRes.parada.num_rutas : 0} rutas)</span>
              </div>
              <div class="space-y-1.5 pt-1">
                <span class="text-[10px] font-bold text-amber-300 uppercase tracking-wider block">¿Para dónde van estas combis? (Destinos):</span>
                <div class="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                  ${combisBadgesHtml}
                </div>
              </div>
            </div>
            <div class="pt-2.5 border-t border-amber-500/20 space-y-2">
              ${paradaCombiRes.coords ? `
                <a href="${urlCombiMaps}" target="_blank" rel="noopener noreferrer"
                   class="w-full py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow transition">
                  <span>🗺️</span>
                  <span>Ruta en Google Maps</span>
                </a>
              ` : ''}
              <div class="flex items-center justify-between text-xs">
                <span class="text-[11px] text-slate-400">Clic en ruta = trazo</span>
                <button onclick="MovilidadApp.centrarPuntoCercano('paradaCombi')" class="text-amber-300 hover:text-white font-bold transition flex items-center gap-1 cursor-pointer">
                  <span>Centrar</span>
                  <i data-lucide="crosshair" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>
          </div>

          <!-- Tarjeta 3: Ciclovía más cercana -->
          <div class="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/30 flex flex-col justify-between space-y-3">
            <div class="space-y-2.5">
              <div class="relative w-full h-24 rounded-lg overflow-hidden border border-emerald-500/30 bg-slate-900">
                <img src="assets/img/movilidad/ciclovia.jpg?v=20261214_v3" alt="Ciclovía más cercana" class="w-full h-full object-cover" loading="lazy" />
                <div class="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent"></div>
                <span class="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-emerald-600/90 text-white font-bold text-[11px] font-mono shadow">
                  ${cFmt.distStr}
                </span>
                <span class="absolute bottom-2 left-2.5 text-[11px] font-bold text-emerald-300 flex items-center gap-1.5 uppercase tracking-wider">
                  <i data-lucide="bike" class="w-3.5 h-3.5"></i>
                  <span>Ciclovía más cercana</span>
                </span>
              </div>
              <h5 class="font-bold text-white text-sm leading-snug">
                ${cicloviaRes.ciclovia ? cicloviaRes.ciclovia.nombre : 'No disponible'}
              </h5>
              <div class="flex items-center gap-2 text-[11px] text-emerald-300">
                <i data-lucide="footprints" class="w-3.5 h-3.5"></i>
                <span class="font-semibold">~${cFmt.tiempoMin} min caminando</span>
              </div>
              <p class="text-[11px] text-slate-300">
                ${cicloviaRes.ciclovia ? (cicloviaRes.ciclovia.tipo || 'Vía Ciclista Municipal') : ''}
              </p>
            </div>
            <div class="pt-2.5 border-t border-emerald-500/20 space-y-2">
              ${cicloviaRes.puntoMasCercano ? `
                <a href="${urlCicloMaps}" target="_blank" rel="noopener noreferrer"
                   class="w-full py-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow transition">
                  <span>🗺️</span>
                  <span>Ruta en Google Maps</span>
                </a>
              ` : ''}
              <div class="flex items-center justify-between text-xs">
                <span class="text-[11px] text-slate-400">Prioridad ciclista</span>
                <button onclick="MovilidadApp.centrarPuntoCercano('ciclovia')" class="text-emerald-300 hover:text-white font-bold transition flex items-center gap-1 cursor-pointer">
                  <span>Centrar</span>
                  <i data-lucide="crosshair" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>
          </div>

          <!-- Tarjeta 4: Parque o Jardín más cercano -->
          <div class="p-4 rounded-xl bg-lime-950/40 border border-lime-500/30 flex flex-col justify-between space-y-3">
            <div class="space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold text-lime-400 flex items-center gap-1.5 uppercase tracking-wider">
                  <i data-lucide="trees" class="w-4 h-4"></i>
                  <span>Parque / Jardín más cercano</span>
                </span>
                <span class="px-2.5 py-0.5 rounded-full bg-lime-500/20 text-lime-300 font-bold text-xs font-mono">
                  ${pFmt.distStr}
                </span>
              </div>
              <h5 class="font-bold text-white text-sm leading-snug">
                ${parqueRes && parqueRes.parque ? parqueRes.parque.nombre : 'No disponible'}
              </h5>
              <div class="flex items-center gap-2 text-[11px] text-lime-300">
                <i data-lucide="footprints" class="w-3.5 h-3.5"></i>
                <span class="font-semibold">~${pFmt.tiempoMin} min caminando</span>
              </div>
              <p class="text-[11px] text-slate-300">
                ${parqueRes && parqueRes.parque ? (parqueRes.parque.colonia ? `${parqueRes.parque.colonia} • ` : '') + (parqueRes.parque.tipo || 'Área Verde Municipal') : ''}
              </p>
            </div>
            <div class="pt-2.5 border-t border-lime-500/20 space-y-2">
              ${(parqueRes && parqueRes.coords) ? `
                <a href="${urlParqueMaps}" target="_blank" rel="noopener noreferrer"
                   class="w-full py-1.5 px-3 rounded-lg bg-lime-600 hover:bg-lime-500 text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow transition">
                  <span>🗺️</span>
                  <span>Ruta en Google Maps</span>
                </a>
              ` : ''}
              <div class="flex items-center justify-between text-xs">
                <span class="text-[11px] text-slate-400">Espacio público</span>
                <button onclick="MovilidadApp.centrarPuntoCercano('parque')" class="text-lime-300 hover:text-white font-bold transition flex items-center gap-1 cursor-pointer">
                  <span>Centrar</span>
                  <i data-lucide="crosshair" class="w-3.5 h-3.5"></i>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div class="text-center pt-1 border-t border-white/5 flex flex-wrap items-center justify-between text-[11px] text-slate-400 gap-2">
          <span>💡 <em>Arrastra el marcador azul o haz clic en cualquier lugar del mapa para recalcular.</em></span>
          <button onclick="MovilidadApp.usarMiUbicacionActual()" class="text-cyan-400 hover:text-cyan-200 font-bold flex items-center gap-1 cursor-pointer">
            <i data-lucide="crosshair" class="w-3.5 h-3.5"></i>
            <span>Usar mi GPS</span>
          </button>
        </div>
      </div>
    `;

    if (window.lucide) window.lucide.createIcons();
  },

  // Resalta una ruta específica en el mapa al hacer clic en su badge
  resaltarRutaEnMapa(tipo, nombreRuta) {
    this.initMapa();
    let dataset = [];
    if (tipo === 'yovoy') dataset = window.MOVILIDAD_YOVOY || [];
    else if (tipo === 'combi') dataset = window.MOVILIDAD_COMBIS || [];

    const item = dataset.find(x => {
      if (tipo === 'yovoy') {
        const numMatch = nombreRuta.match(/(?:\d+[A-Z]?)/i);
        const xMatch = (x.nombre || '').match(/(?:\d+[A-Z]?)/i);
        if (numMatch && xMatch && numMatch[0].toUpperCase() === xMatch[0].toUpperCase()) return true;
        return x.nombre.toLowerCase().includes(nombreRuta.toLowerCase());
      } else {
        const cleanRuta = nombreRuta.replace(/^Ruta\s+/i, '').trim().toLowerCase();
        return x.ruta.toLowerCase() === cleanRuta || ('Ruta ' + x.ruta).toLowerCase() === nombreRuta.toLowerCase();
      }
    });

    if (!item || !item.coords) {
      console.warn("No se encontró trazo para:", nombreRuta);
      return;
    }

    if (this.lineaResaltada && this.mapa.hasLayer(this.lineaResaltada)) {
      this.mapa.removeLayer(this.lineaResaltada);
    }

    const color = tipo === 'yovoy' ? '#38bdf8' : '#fbbf24';
    this.lineaResaltada = L.polyline(item.coords, {
      color: '#ffffff',
      weight: 7,
      opacity: 0.95
    }).addTo(this.mapa);

    const innerPoly = L.polyline(item.coords, {
      color: color,
      weight: 5,
      opacity: 1
    }).addTo(this.mapa);

    try {
      this.mapa.fitBounds(this.lineaResaltada.getBounds(), { padding: [50, 50], maxZoom: 15 });
    } catch (e) {}

    setTimeout(() => {
      if (this.mapa.hasLayer(this.lineaResaltada)) this.mapa.removeLayer(this.lineaResaltada);
      if (this.mapa.hasLayer(innerPoly)) this.mapa.removeLayer(innerPoly);
    }, 6000);
  },

  centrarPuntoCercano(tipo) {
    if (!this.mapa || !this.ultimoResultadoCercania) return;
    const res = this.ultimoResultadoCercania[tipo];
    let pt = null;
    if (tipo === 'paradaCamion' && res && res.coords) pt = res.coords;
    else if (tipo === 'paradaCombi' && res && res.coords) pt = res.coords;
    else if (tipo === 'ciclovia' && res && res.puntoMasCercano) pt = res.puntoMasCercano;
    else if (tipo === 'parque' && res && res.coords) pt = res.coords;

    if (pt) {
      this.mapa.setView(pt, 16, { animate: true });
    }
  },

  // Usa la geolocalización del navegador
  usarMiUbicacionActual() {
    const btn = document.getElementById('btnMiUbicacionMov');
    if (!navigator.geolocation) {
      alert("Tu navegador no soporta geolocalización.");
      return;
    }

    if (btn) {
      btn.disabled = true;
      btn.innerHTML = `<i data-lucide="loader" class="w-4 h-4 animate-spin inline mr-1.5"></i>GPS...`;
      if (window.lucide) window.lucide.createIcons();
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = `<i data-lucide="crosshair" class="w-3.5 h-3.5 inline mr-1"></i>Mi Ubicación GPS`;
          if (window.lucide) window.lucide.createIcons();
        }
        this.calcularTransporteMasCercano(pos.coords.latitude, pos.coords.longitude, 'Tu ubicación GPS actual');
      },
      (err) => {
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = `<i data-lucide="crosshair" class="w-3.5 h-3.5 inline mr-1"></i>Mi Ubicación GPS`;
          if (window.lucide) window.lucide.createIcons();
        }
        alert("No fue posible obtener tu ubicación GPS (" + err.message + "). Haz clic directamente en el mapa para colocar tu punto.");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  },

  // Renderizado de métricas en tarjetas superiores
  renderMetricas() {
    const ciclovias = window.MOVILIDAD_CICLOVIAS || [];
    const yovoy = window.MOVILIDAD_YOVOY || [];
    const combis = window.MOVILIDAD_COMBIS || [];
    const paradasCamiones = window.PARADAS_CAMIONES || [];
    const paradasCombis = window.PARADAS_COMBIS || [];

    const totalCiclovias = ciclovias.length;
    let kmCiclovias = 0;
    ciclovias.forEach(c => { kmCiclovias += (c.longitud_km || 0); });

    const totalYoVoy = yovoy.length;
    const totalCombis = combis.length;

    const elTotalCiclo = document.getElementById('mov_met_ciclovias');
    const elKmCiclo = document.getElementById('mov_met_km_ciclovias');
    const elTotalYoVoy = document.getElementById('mov_met_yovoy');
    const elTotalCombis = document.getElementById('mov_met_combis');

    if (elTotalCiclo) elTotalCiclo.textContent = totalCiclovias.toLocaleString('es-MX');
    if (elKmCiclo) elKmCiclo.textContent = kmCiclovias.toFixed(1) + ' km';
    if (elTotalYoVoy) elTotalYoVoy.textContent = `${totalYoVoy} (${paradasCamiones.length.toLocaleString('es-MX')} paradas)`;
    if (elTotalCombis) elTotalCombis.textContent = `${totalCombis} (${paradasCombis.length.toLocaleString('es-MX')} paradas)`;
  },

  // Renderizado del directorio interactivo de rutas
  renderDirectorio() {
    const contenedor = document.getElementById('mov_lista_rutas');
    if (!contenedor) return;

    const texto = (this.textoBusqueda || '').toLowerCase().trim();
    const filtro = this.filtroActivo;

    let items = [];

    if (filtro === 'todas' || filtro === 'ciclovias') {
      (window.MOVILIDAD_CICLOVIAS || []).forEach(c => {
        if (!texto || c.nombre.toLowerCase().includes(texto) || (c.tipo && c.tipo.toLowerCase().includes(texto))) {
          items.push({
            tipo: 'ciclovia',
            badge: 'Ciclovía',
            badgeColor: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
            titulo: c.nombre,
            subtitulo: c.tipo || 'Vía ciclista',
            extra: (c.longitud_km ? c.longitud_km.toFixed(2) + ' km' : ''),
            raw: c
          });
        }
      });
    }

    if (filtro === 'todas' || filtro === 'yovoy') {
      (window.MOVILIDAD_YOVOY || []).forEach(y => {
        if (!texto || y.nombre.toLowerCase().includes(texto)) {
          items.push({
            tipo: 'yovoy',
            badge: 'Ruta YoVoy',
            badgeColor: 'bg-sky-500/10 text-sky-400 border-sky-500/20',
            titulo: y.nombre,
            subtitulo: 'Transporte Urbano Colectivo',
            extra: 'Ruta Oficial',
            raw: y
          });
        }
      });
    }

    if (filtro === 'todas' || filtro === 'combis') {
      (window.MOVILIDAD_COMBIS || []).forEach(cb => {
        if (!texto || cb.ruta.toLowerCase().includes(texto) || cb.traslado.toLowerCase().includes(texto)) {
          items.push({
            tipo: 'combi',
            badge: 'Combi',
            badgeColor: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
            titulo: 'Ruta ' + cb.ruta,
            subtitulo: cb.traslado,
            extra: 'Foráneo/Urbano',
            raw: cb
          });
        }
      });
    }

    const badgeCount = document.getElementById('mov_conteo_filtrado');
    if (badgeCount) badgeCount.textContent = `${items.length} encontradas`;

    if (items.length === 0) {
      contenedor.innerHTML = `
        <div class="col-span-full py-12 text-center text-slate-400">
          <i data-lucide="compass" class="w-8 h-8 mx-auto mb-2 opacity-50"></i>
          <p class="font-medium">No se encontraron rutas con el criterio especificado.</p>
        </div>
      `;
      if (window.lucide) window.lucide.createIcons();
      return;
    }

    const sliceItems = items.slice(0, 60);

    let html = '';
    sliceItems.forEach((it) => {
      let clickAction = `window.MovilidadApp.enfocarRuta('${it.tipo}', ${it.raw.id})`;

      html += `
        <div onclick="${clickAction}" class="group p-3.5 rounded-xl bg-slate-900/60 hover:bg-slate-800/80 border border-white/5 hover:border-cyan-500/30 transition-all cursor-pointer shadow-sm hover:shadow-md flex flex-col justify-between">
          <div class="space-y-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[10px] font-bold px-2 py-0.5 rounded-full border ${it.badgeColor}">${it.badge}</span>
              ${it.extra ? `<span class="text-[11px] font-semibold text-slate-400">${it.extra}</span>` : ''}
            </div>
            <h4 class="font-bold text-white text-xs leading-snug group-hover:text-cyan-300 transition line-clamp-2">${it.titulo}</h4>
            <p class="text-[11px] text-slate-400 line-clamp-2">${it.subtitulo}</p>
          </div>
          <div class="pt-2.5 mt-2 border-t border-white/5 flex items-center justify-between text-[11px] text-cyan-400 group-hover:text-cyan-300">
            <span class="flex items-center gap-1 font-medium">Ver trazado</span>
            <i data-lucide="chevron-right" class="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform"></i>
          </div>
        </div>
      `;
    });

    if (items.length > 60) {
      html += `
        <div class="col-span-full py-2 text-center text-xs text-slate-400">
          Mostrando 60 de ${items.length} rutas. Utiliza el buscador para afinar resultados.
        </div>
      `;
    }

    contenedor.innerHTML = html;
    if (window.lucide) window.lucide.createIcons();
  },

  setFiltro(nuevoFiltro) {
    this.filtroActivo = nuevoFiltro;
    const btns = document.querySelectorAll('.btn-filtro-mov');
    btns.forEach(b => {
      if (b.dataset.filtro === nuevoFiltro) {
        b.className = 'btn-filtro-mov px-3 py-1.5 rounded-xl text-xs font-bold bg-cyan-600 text-white shadow-sm transition cursor-pointer';
      } else {
        b.className = 'btn-filtro-mov px-3 py-1.5 rounded-xl text-xs font-medium text-slate-300 bg-slate-800/80 hover:bg-slate-700/80 hover:text-white transition cursor-pointer';
      }
    });
    this.renderDirectorio();
  },

  filtrarTexto(val) {
    this.textoBusqueda = val;
    this.renderDirectorio();
  },

  enfocarRuta(tipo, id) {
    this.initMapa();
    let dataset = [];
    if (tipo === 'ciclovia') dataset = window.MOVILIDAD_CICLOVIAS || [];
    else if (tipo === 'yovoy') dataset = window.MOVILIDAD_YOVOY || [];
    else if (tipo === 'combis') dataset = window.MOVILIDAD_COMBIS || [];

    const item = dataset.find(x => x.id === id);
    if (!item || !item.coords) return;

    try {
      const tempPoly = L.polyline(item.coords);
      const bounds = tempPoly.getBounds();
      this.mapa.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 });

      const highlight = L.polyline(item.coords, {
        color: '#ffffff',
        weight: 6,
        opacity: 0.9,
        dashArray: '8,8'
      }).addTo(this.mapa);

      setTimeout(() => {
        if (this.mapa.hasLayer(highlight)) this.mapa.removeLayer(highlight);
      }, 4000);

      const mapEl = document.getElementById('mapaMovilidad');
      if (mapEl) mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });

    } catch (e) {
      console.warn("No se pudo enfocar ruta:", e);
    }
  },

  // =========================================================================
  // INTEGRACIÓN CON EL GEOVISOR PRINCIPAL (sec-visor / mapPimags)
  // =========================================================================

  crearCapaCiclovias() {
    const fg = L.featureGroup();
    if (!window.MOVILIDAD_CICLOVIAS || !Array.isArray(window.MOVILIDAD_CICLOVIAS)) return fg;
    try {
      window.MOVILIDAD_CICLOVIAS.forEach(c => {
        if (!c.coords) return;
        const poly = L.polyline(c.coords, {
          color: '#10b981',
          weight: 4,
          opacity: 0.95,
          dashArray: c.tipo && c.tipo.toLowerCase().includes('compartida') ? '5,5' : null
        });

        poly.bindPopup((layer) => {
          const ctr = layer.getBounds().getCenter();
          return `
            <div class="p-2 space-y-2 font-sans text-xs min-w-[230px]">
              ${this.crearBannerImagenPopup('ciclovia', '🚲 Ciclovía Municipal', c.tipo || 'Vía Ciclista', 'bg-emerald-600')}
              <div class="font-bold text-slate-800">${c.nombre}</div>
              <div class="text-slate-600"><b>Longitud:</b> ${c.longitud_km ? c.longitud_km.toFixed(2) + ' km' : 'N/D'}</div>
              ${this.crearBotonGoogleMapsPopup(ctr.lat, ctr.lng, this.ubicacionActual, 'emerald')}
            </div>
          `;
        });
        fg.addLayer(poly);
      });
    } catch (e) {
      console.error("Error al crear capa Ciclovías:", e);
    }
    return fg;
  },

  inicializarCapaCicloviasVisor() {
    const fg = this.crearCapaCiclovias();
    if (window.visorCapas) window.visorCapas.ciclovias = fg;
    return fg;
  },

  crearCapaYoVoy() {
    const fg = L.featureGroup();
    if (!window.MOVILIDAD_YOVOY || !Array.isArray(window.MOVILIDAD_YOVOY)) return fg;
    try {
      window.MOVILIDAD_YOVOY.forEach(y => {
        if (!y.coords) return;
        const poly = L.polyline(y.coords, {
          color: '#0284c7',
          weight: 3.5,
          opacity: 0.9
        });

        poly.bindPopup((layer) => {
          const ctr = layer.getBounds().getCenter();
          return `
            <div class="p-2 space-y-2 font-sans text-xs min-w-[230px]">
              ${this.crearBannerImagenPopup('yovoy', '🚌 Autobús YoVoy', 'Ruta Urbana', 'bg-sky-600')}
              <div class="text-slate-800 font-semibold">${y.nombre}</div>
              ${this.crearBotonGoogleMapsPopup(ctr.lat, ctr.lng, this.ubicacionActual, 'sky')}
            </div>
          `;
        });
        fg.addLayer(poly);
      });
    } catch (e) {
      console.error("Error al crear capa YoVoy:", e);
    }
    return fg;
  },

  inicializarCapaYoVoyVisor() {
    const fg = this.crearCapaYoVoy();
    if (window.visorCapas) window.visorCapas.yovoy = fg;
    return fg;
  },

  crearCapaCombis() {
    const fg = L.featureGroup();
    if (!window.MOVILIDAD_COMBIS || !Array.isArray(window.MOVILIDAD_COMBIS)) return fg;
    try {
      window.MOVILIDAD_COMBIS.forEach(cb => {
        if (!cb.coords) return;
        const poly = L.polyline(cb.coords, {
          color: '#f59e0b',
          weight: 3.5,
          opacity: 0.9
        });

        poly.bindPopup((layer) => {
          const ctr = layer.getBounds().getCenter();
          return `
            <div class="p-2 space-y-2 font-sans text-xs min-w-[230px]">
              ${this.crearBannerImagenPopup('combi', '🚐 Transporte Colectivo', 'Ruta ' + cb.ruta, 'bg-amber-500')}
              <div class="text-slate-800 font-semibold">${cb.traslado}</div>
              ${this.crearBotonGoogleMapsPopup(ctr.lat, ctr.lng, this.ubicacionActual, 'amber')}
            </div>
          `;
        });
        fg.addLayer(poly);
      });
    } catch (e) {
      console.error("Error al crear capa Combis:", e);
    }
    return fg;
  },

  inicializarCapaCombisVisor() {
    const fg = this.crearCapaCombis();
    if (window.visorCapas) window.visorCapas.combis = fg;
    return fg;
  },

  // Capa Paradas de Camiones (YoVoy) para el Geovisor
  crearCapaParadasCamiones() {
    let group = null;
    if (typeof L.markerClusterGroup === 'function') {
      group = L.markerClusterGroup({
        maxClusterRadius: 40,
        disableClusteringAtZoom: 16,
        spiderfyOnMaxZoom: true,
        showCoverageOnHover: false
      });
    } else {
      group = L.featureGroup();
    }

    if (!window.PARADAS_CAMIONES || !Array.isArray(window.PARADAS_CAMIONES)) return group;

    try {
      const iconParadaYoVoy = (window.crearIconoVisor) ? window.crearIconoVisor('parada_bus', '#0284c7', 17) : null;
      window.PARADAS_CAMIONES.forEach(s => {
        const marker = iconParadaYoVoy
          ? L.marker([s.lat, s.lng], { icon: iconParadaYoVoy })
          : L.circleMarker([s.lat, s.lng], {
              radius: 5,
              fillColor: '#0284c7',
              color: '#ffffff',
              weight: 1.5,
              opacity: 1,
              fillOpacity: 0.9
            });

        marker.bindPopup(this.crearPopupHtmlParadaYoVoy(s));
        group.addLayer(marker);
      });
    } catch (e) {
      console.error("Error al crear capa Paradas YoVoy:", e);
    }

    return group;
  },

  inicializarCapaParadasCamionesVisor() {
    const fg = this.crearCapaParadasCamiones();
    if (window.visorCapas) window.visorCapas.paradas_camiones = fg;
    return fg;
  },

  // Capa Paradas de Combis para el Geovisor
  crearCapaParadasCombis() {
    let group = null;
    if (typeof L.markerClusterGroup === 'function') {
      group = L.markerClusterGroup({
        maxClusterRadius: 40,
        disableClusteringAtZoom: 16,
        spiderfyOnMaxZoom: true,
        showCoverageOnHover: false
      });
    } else {
      group = L.featureGroup();
    }

    if (!window.PARADAS_COMBIS || !Array.isArray(window.PARADAS_COMBIS)) return group;

    try {
      const iconParadaCombi = (window.crearIconoVisor) ? window.crearIconoVisor('parada_combi', '#f59e0b', 17) : null;
      window.PARADAS_COMBIS.forEach(s => {
        const marker = iconParadaCombi
          ? L.marker([s.lat, s.lng], { icon: iconParadaCombi })
          : L.circleMarker([s.lat, s.lng], {
              radius: 5,
              fillColor: '#f59e0b',
              color: '#ffffff',
              weight: 1.5,
              opacity: 1,
              fillOpacity: 0.95
            });

        marker.bindPopup(this.crearPopupHtmlParadaCombi(s));
        group.addLayer(marker);
      });
    } catch (e) {
      console.error("Error al crear capa Paradas Combis:", e);
    }

    return group;
  },

  inicializarCapaParadasCombisVisor() {
    const fg = this.crearCapaParadasCombis();
    if (window.visorCapas) window.visorCapas.paradas_combis = fg;
    return fg;
  },

  // Limpia el punto del usuario y líneas del Visor Principal (#sec-visor)
  limpiarMiPuntoVisor() {
    if (this.capaVisorMiPunto) {
      this.capaVisorMiPunto.clearLayers();
    }
    const btnBorrar = document.getElementById('btnBorrarMiPuntoVisor');
    if (btnBorrar) btnBorrar.classList.add('hidden');
    this.cancelarMiPuntoVisor();
  },

  cancelarMiPuntoVisor() {
    if (window.mapPimags) {
      const container = window.mapPimags.getContainer();
      if (container) container.style.cursor = '';
      if (this._onMiPuntoVisorClick) {
        window.mapPimags.off('click', this._onMiPuntoVisorClick);
        this._onMiPuntoVisorClick = null;
      }
    }
    const t = document.getElementById('toastMiPuntoVisor');
    if (t) t.remove();
  },

  // MI PUNTO interactivo para el Visor IDEAgs (#sec-visor)
  activarMiPuntoEnVisor() {
    if (!window.mapPimags) {
      if (typeof initMapa === 'function') {
        try { initMapa(); } catch (e) {}
      }
    }
    if (!window.mapPimags) {
      alert("Cargando el visor... Por favor intenta en un momento.");
      return;
    }

    // 1. Limpia cualquier punto previo para que no se quede pegado
    this.limpiarMiPuntoVisor();

    const map = window.mapPimags;
    const container = map.getContainer();
    if (container) container.style.cursor = 'crosshair';

    // 2. Notificación flotante de ayuda con botón cancelar
    const toast = document.createElement('div');
    toast.id = 'toastMiPuntoVisor';
    toast.className = 'fixed bottom-8 left-1/2 -translate-x-1/2 z-[9999] px-4 py-2.5 rounded-2xl bg-slate-900/95 text-white text-xs font-bold shadow-2xl border border-cyan-400/50 flex items-center gap-2 animate-bounce';
    toast.innerHTML = `
      <span class="w-2.5 h-2.5 rounded-full bg-cyan-400 animate-ping"></span>
      <span>📍 <b>MODO MI PUNTO ACTIVADO:</b> Haz clic en el mapa para ver qué queda más cerca (contenedores, parques, obras, equipamiento, transporte y agua).</span>
      <button onclick="MovilidadApp.cancelarMiPuntoVisor()" class="ml-2 text-[10px] px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer">✕ Cancelar</button>
    `;
    const oldToast = document.getElementById('toastMiPuntoVisor');
    if (oldToast) oldToast.remove();
    document.body.appendChild(toast);

    this._onMiPuntoVisorClick = (e) => {
      this.cancelarMiPuntoVisor();
      this.ejecutarConsultaMiPuntoVisor(e.latlng.lat, e.latlng.lng);
    };

    map.once('click', this._onMiPuntoVisorClick);
  },

  puntoEnAnilloVisor(lat, lng, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1];
      const xj = ring[j][0], yj = ring[j][1];
      const intersect = ((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / ((yj - yi) || 1e-12) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  },

  detectarTerritorioVisor(lat, lng) {
    let delegacion = null;
    let seccion = null;
    if (window.DELEGACIONES_GEOJSON && Array.isArray(window.DELEGACIONES_GEOJSON.features)) {
      for (const ft of window.DELEGACIONES_GEOJSON.features) {
        const g = ft.geometry;
        if (!g) continue;
        const polys = g.type === 'Polygon' ? [g.coordinates] : (g.type === 'MultiPolygon' ? g.coordinates : []);
        for (const poly of polys) {
          if (poly[0] && this.puntoEnAnilloVisor(lat, lng, poly[0])) {
            delegacion = (ft.properties && (ft.properties.nombre || ft.properties.id)) || null;
            break;
          }
        }
        if (delegacion) break;
      }
    }
    const esPubVis = (typeof window.esAccesoPublico === 'function') && window.esAccesoPublico();
    if (!esPubVis && window.SECCIONES_GEOJSON && Array.isArray(window.SECCIONES_GEOJSON.features)) {
      for (const ft of window.SECCIONES_GEOJSON.features) {
        const g = ft.geometry;
        if (!g) continue;
        const polys = g.type === 'Polygon' ? [g.coordinates] : (g.type === 'MultiPolygon' ? g.coordinates : []);
        for (const poly of polys) {
          if (poly[0] && this.puntoEnAnilloVisor(lat, lng, poly[0])) {
            seccion = ft.properties ? ft.properties.seccion : null;
            break;
          }
        }
        if (seccion) break;
      }
    }
    return { delegacion, seccion };
  },

  encontrarEntornoCompletoVisor(lat, lng) {
    // 1. Contenedor Amarillo y Contenedor Verde más cercanos
    let contAmarillo = null, minAmSq = Infinity;
    let contVerde = null, minVeSq = Infinity;
    const conts = window.CONTENEDORES_DATA || [];
    for (let i = 0; i < conts.length; i++) {
      const c = conts[i];
      if (!c.lat || !c.lng) continue;
      const dSq = (c.lat - lat) * (c.lat - lat) + (c.lng - lng) * (c.lng - lng);
      if (c.tipo === 'verde') {
        if (dSq < minVeSq) { minVeSq = dSq; contVerde = c; }
      } else {
        if (dSq < minAmSq) { minAmSq = dSq; contAmarillo = c; }
      }
    }

    // 2. Obra Pública más cercana (solo Presidencia Municipal)
    const esPubMiPunto = (typeof window.esAccesoPublico === 'function') && window.esAccesoPublico();
    let obra = null, obraCoords = null, minObSq = Infinity;
    const obras = (!esPubMiPunto && window.OBRAS_DATA) ? window.OBRAS_DATA : [];
    for (let i = 0; i < obras.length; i++) {
      const o = obras[i];
      let olat = o.lat, olng = o.lng;
      if ((!olat || !olng) && Array.isArray(o.linea) && o.linea.length > 0) {
        const mid = o.linea[Math.floor(o.linea.length / 2)];
        if (mid && mid.length >= 2) { olat = mid[0]; olng = mid[1]; }
      }
      if (!olat || !olng) continue;
      const dSq = (olat - lat) * (olat - lat) + (olng - lng) * (olng - lng);
      if (dSq < minObSq) { minObSq = dSq; obra = o; obraCoords = [olat, olng]; }
    }

    // 3. Equipamiento: Salud y Educación más cercanos
    let salud = null, minSalSq = Infinity;
    let educacion = null, minEduSq = Infinity;
    const equips = window.EQUIPAMIENTO_ITEMS || [];
    for (let i = 0; i < equips.length; i++) {
      const it = equips[i];
      if (!it.lat || !it.lng) continue;
      const macro = it.macroCategoria || it.m || '';
      const esSalud = macro === 'Salud y Asistencia Social';
      const esEdu = macro === 'Educación' || macro === 'Cultura y Recreación';
      if (!esSalud && !esEdu) continue;
      const dSq = (it.lat - lat) * (it.lat - lat) + (it.lng - lng) * (it.lng - lng);
      if (esSalud && dSq < minSalSq) { minSalSq = dSq; salud = it; }
      if (esEdu && dSq < minEduSq) { minEduSq = dSq; educacion = it; }
    }

    // 4. Vialidad más cercana
    let vialidad = null, minViSq = Infinity;
    const vials = window.VIALIDADES_INE_DATA || [];
    for (let i = 0; i < vials.length; i++) {
      const v = vials[i];
      if (!v.lat || !v.lng) continue;
      const dSq = (v.lat - lat) * (v.lat - lat) + (v.lng - lng) * (v.lng - lng);
      if (dSq < minViSq) { minViSq = dSq; vialidad = v; }
    }

    // 5. Tramo de Red de Agua Potable más cercano (solo Presidencia Municipal)
    let tuberia = null, tuberiaPt = null, minTubDist = Infinity;
    const tubos = (!esPubMiPunto && window.AGUA_POTABLE_TUBERIAS) ? window.AGUA_POTABLE_TUBERIAS : [];
    if (tubos.length > 0) {
      const cands = [];
      for (let i = 0; i < tubos.length; i++) {
        const t = tubos[i];
        const coords = t.coords || t.coordenadas;
        if (!coords || coords.length === 0) continue;
        const p0 = coords[0];
        const pMid = coords[Math.floor(coords.length / 2)];
        const d0 = (p0[0] - lat) * (p0[0] - lat) + (p0[1] - lng) * (p0[1] - lng);
        const dm = (pMid[0] - lat) * (pMid[0] - lat) + (pMid[1] - lng) * (pMid[1] - lng);
        const dMin = Math.min(d0, dm);
        if (dMin < 0.0004) cands.push({ t, dMin }); // ~2 km rápido
      }
      cands.sort((a, b) => a.dMin - b.dMin);
      const limit = Math.min(cands.length, 40);
      for (let k = 0; k < limit; k++) {
        const t = cands[k].t;
        const coords = t.coords || t.coordenadas;
        for (let j = 0; j < coords.length - 1; j++) {
          const res = this.distanciaPuntoASegmento(lat, lng, coords[j][0], coords[j][1], coords[j + 1][0], coords[j + 1][1]);
          if (res.distancia < minTubDist) {
            minTubDist = res.distancia;
            tuberia = t;
            tuberiaPt = res.puntoMasCercano;
          }
        }
      }
    }

    const wrapPt = (item, coordsOv) => {
      if (!item) return { item: null, distanciaMetros: Infinity, coords: null };
      const coords = coordsOv || [item.lat, item.lng];
      return {
        item,
        distanciaMetros: this.distanciaHaversine(lat, lng, coords[0], coords[1]),
        coords
      };
    };

    return {
      territorio: this.detectarTerritorioVisor(lat, lng),
      contAmarillo: wrapPt(contAmarillo),
      contVerde: wrapPt(contVerde),
      obra: wrapPt(obra, obraCoords),
      salud: wrapPt(salud),
      educacion: wrapPt(educacion),
      vialidad: wrapPt(vialidad),
      tuberia: { item: tuberia, distanciaMetros: minTubDist, coords: tuberiaPt }
    };
  },

  ejecutarConsultaMiPuntoVisor(lat, lng) {
    const map = window.mapPimags;
    if (!map) return;

    if (!this.capaVisorMiPunto) {
      this.capaVisorMiPunto = L.featureGroup().addTo(map);
    } else {
      this.capaVisorMiPunto.clearLayers();
    }

    // Mostrar botón de borrar punto en toolbar del Geovisor
    const btnBorrar = document.getElementById('btnBorrarMiPuntoVisor');
    if (btnBorrar) btnBorrar.classList.remove('hidden');

    const paradaCamionRes = this.encontrarParadaMasCercana(lat, lng, window.PARADAS_CAMIONES || []);
    const paradaCombiRes = this.encontrarParadaMasCercana(lat, lng, window.PARADAS_COMBIS || []);
    const cicloviaRes = this.encontrarCicloviaMasCercana(lat, lng, window.MOVILIDAD_CICLOVIAS || []);
    const parqueRes = this.encontrarParqueMasCercano(lat, lng);
    const entorno = this.encontrarEntornoCompletoVisor(lat, lng);

    const fmt = (m) => {
      if (m === Infinity || m === undefined || m === null || isNaN(m)) return { distStr: 'N/D', tiempoMin: 0 };
      const tiempoMin = Math.max(1, Math.round(m / 80));
      const distStr = m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`;
      return { distStr, tiempoMin };
    };

    const yFmt = fmt(paradaCamionRes.distanciaMetros);
    const cbFmt = fmt(paradaCombiRes.distanciaMetros);
    const cFmt = fmt(cicloviaRes.distanciaMetros);
    const pFmt = fmt(parqueRes.distanciaMetros);
    const caFmt = fmt(entorno.contAmarillo.distanciaMetros);
    const cvFmt = fmt(entorno.contVerde.distanciaMetros);
    const obFmt = fmt(entorno.obra.distanciaMetros);
    const saFmt = fmt(entorno.salud.distanciaMetros);
    const edFmt = fmt(entorno.educacion.distanciaMetros);
    const viFmt = fmt(entorno.vialidad.distanciaMetros);
    const agFmt = fmt(entorno.tuberia.distanciaMetros);

    const makeIcon = (tipo, color, size, fallbackEmoji, fallbackTw) => {
      if (typeof window.crearIconoVisor === 'function') {
        return window.crearIconoVisor(tipo, color, size || 24);
      }
      return L.divIcon({
        html: `<div class="w-7 h-7 rounded-lg ${fallbackTw} border-2 border-white shadow-md flex items-center justify-center text-xs text-white font-bold">${fallbackEmoji}</div>`,
        className: '',
        iconSize: [28, 28],
        iconAnchor: [14, 14]
      });
    };

    const agregarConectorYMarcador = (coords, colorHex, iconObj, popupHtml) => {
      if (!coords) return;
      L.polyline([[lat, lng], coords], {
        color: colorHex,
        weight: 3,
        dashArray: '6,6',
        opacity: 0.9
      }).addTo(this.capaVisorMiPunto);
      L.marker(coords, { icon: iconObj, zIndexOffset: 500 }).addTo(this.capaVisorMiPunto).bindPopup(popupHtml);
    };

    // Conectores y marcadores de Servicios Públicos (Contenedores y Parques)
    if (entorno.contAmarillo.coords) {
      const ca = entorno.contAmarillo.item;
      agregarConectorYMarcador(
        entorno.contAmarillo.coords,
        '#eab308',
        makeIcon('cont_amarillo', '#eab308', 24, '🗑️', 'bg-yellow-500'),
        `<div class="p-2 font-sans text-xs min-w-[220px] space-y-1.5">
          <span class="font-bold text-amber-800 block">🗑️ Contenedor Amarillo (RSU) más cercano</span>
          <div class="font-semibold text-slate-900">${ca.calle1 || 'Ubicación'}${ca.calle2 ? ' y ' + ca.calle2 : ''}</div>
          <div class="text-[11px] text-slate-500">${ca.colonia || 'Aguascalientes'} &bull; Ruta #${ca.ruta || 'N/A'} (${ca.turno || 'N/D'})</div>
          <div class="text-slate-600">A <b>${caFmt.distStr}</b> (~${caFmt.tiempoMin} min caminando)</div>
          ${this.crearBotonGoogleMapsPopup(entorno.contAmarillo.coords[0], entorno.contAmarillo.coords[1], [lat, lng], 'amber')}
        </div>`
      );
    }

    if (entorno.contVerde.coords) {
      const cv = entorno.contVerde.item;
      agregarConectorYMarcador(
        entorno.contVerde.coords,
        '#16a34a',
        makeIcon('cont_verde', '#16a34a', 24, '♻️', 'bg-emerald-600'),
        `<div class="p-2 font-sans text-xs min-w-[220px] space-y-1.5">
          <span class="font-bold text-emerald-700 block">♻️ Contenedor Verde más cercano</span>
          <div class="font-semibold text-slate-900">${cv.calle1 || 'Ubicación'}</div>
          <div class="text-[11px] text-slate-500">${cv.colonia || 'Aguascalientes'}</div>
          <div class="text-slate-600">A <b>${cvFmt.distStr}</b> (~${cvFmt.tiempoMin} min caminando)</div>
          ${this.crearBotonGoogleMapsPopup(entorno.contVerde.coords[0], entorno.contVerde.coords[1], [lat, lng], 'emerald')}
        </div>`
      );
    }

    if (parqueRes.coords) {
      agregarConectorYMarcador(
        parqueRes.coords,
        '#65a30d',
        makeIcon('verde', '#72B626', 26, '🌳', 'bg-lime-600'),
        `<div class="p-2 font-sans text-xs min-w-[220px] space-y-1.5">
          <span class="font-bold text-lime-700 block">🌳 Parque o Jardín más cercano</span>
          <div class="font-semibold text-slate-800">${parqueRes.parque ? parqueRes.parque.nombre : 'Área Verde'}</div>
          <div class="text-[11px] text-slate-500">${parqueRes.parque ? (parqueRes.parque.colonia || parqueRes.parque.tipo || '') : ''}</div>
          <div class="text-slate-600">A <b>${pFmt.distStr}</b> (~${pFmt.tiempoMin} min caminando)</div>
          ${this.crearBotonGoogleMapsPopup(parqueRes.coords[0], parqueRes.coords[1], [lat, lng], 'lime')}
        </div>`
      );
    }

    // Conectores de Obra Pública, Salud, Educación y Agua Potable
    if (entorno.obra.coords) {
      const ob = entorno.obra.item;
      agregarConectorYMarcador(
        entorno.obra.coords,
        '#009FB9',
        makeIcon('obra', '#009FB9', 24, '🏗️', 'bg-cyan-600'),
        `<div class="p-2 font-sans text-xs min-w-[220px] space-y-1.5">
          <span class="font-bold text-cyan-800 block">🏗️ Obra Pública más cercana</span>
          <div class="font-semibold text-slate-900">${ob.nombre || ob.clave || 'Proyecto Municipal'}</div>
          <div class="text-[11px] text-slate-500">${ob.rubro || 'Obra'} (${ob.anio || ''})</div>
          <div class="text-slate-600">A <b>${obFmt.distStr}</b> (~${obFmt.tiempoMin} min caminando)</div>
          ${this.crearBotonGoogleMapsPopup(entorno.obra.coords[0], entorno.obra.coords[1], [lat, lng], 'sky')}
        </div>`
      );
    }

    if (entorno.salud.coords) {
      const sa = entorno.salud.item;
      agregarConectorYMarcador(
        entorno.salud.coords,
        '#E11482',
        makeIcon('salud', '#E11482', 24, '🏥', 'bg-pink-600'),
        `<div class="p-2 font-sans text-xs min-w-[220px] space-y-1.5">
          <span class="font-bold text-pink-700 block">🏥 Equipamiento de Salud más cercano</span>
          <div class="font-semibold text-slate-900">${sa.nombre || sa.n || 'Unidad de Salud'}</div>
          <div class="text-[11px] text-slate-500">${sa.categoria || sa.c || ''} &bull; ${sa.regimen || ''}</div>
          <div class="text-slate-600">A <b>${saFmt.distStr}</b> (~${saFmt.tiempoMin} min caminando)</div>
          ${this.crearBotonGoogleMapsPopup(entorno.salud.coords[0], entorno.salud.coords[1], [lat, lng], 'sky')}
        </div>`
      );
    }

    if (entorno.educacion.coords) {
      const ed = entorno.educacion.item;
      agregarConectorYMarcador(
        entorno.educacion.coords,
        '#0A3B66',
        makeIcon('educacion', '#0A3B66', 24, '🎓', 'bg-blue-900'),
        `<div class="p-2 font-sans text-xs min-w-[220px] space-y-1.5">
          <span class="font-bold text-blue-900 block">🎓 Educación / Cultura más cercano</span>
          <div class="font-semibold text-slate-900">${ed.nombre || ed.n || 'Plantel'}</div>
          <div class="text-[11px] text-slate-500">${ed.categoria || ed.c || ''} &bull; ${ed.regimen || ''}</div>
          <div class="text-slate-600">A <b>${edFmt.distStr}</b> (~${edFmt.tiempoMin} min caminando)</div>
          ${this.crearBotonGoogleMapsPopup(entorno.educacion.coords[0], entorno.educacion.coords[1], [lat, lng], 'sky')}
        </div>`
      );
    }

    if (entorno.tuberia.coords) {
      const tb = entorno.tuberia.item;
      agregarConectorYMarcador(
        entorno.tuberia.coords,
        '#06b6d4',
        makeIcon('agua', '#06b6d4', 22, '💧', 'bg-cyan-500'),
        `<div class="p-2 font-sans text-xs min-w-[220px] space-y-1.5">
          <span class="font-bold text-cyan-700 block">💧 Red Agua Potable más cercana</span>
          <div class="font-semibold text-slate-900">${tb.calle || 'Tramo'} (${tb.colonia || ''})</div>
          <div class="text-[11px] text-slate-500">${tb.material || ''} ${tb.diametro ? tb.diametro + '"' : ''} &bull; Año ${tb.anio || 'N/D'} (${tb.prioridad || ''})</div>
          <div class="text-slate-600">A <b>${agFmt.distStr}</b></div>
        </div>`
      );
    }

    // Conectores de Movilidad (YoVoy, Combi, Ciclovía)
    if (paradaCamionRes.coords) {
      agregarConectorYMarcador(
        paradaCamionRes.coords,
        '#0284c7',
        makeIcon('parada_bus', '#0284c7', 24, '🚏', 'bg-sky-600'),
        this.crearPopupHtmlParadaYoVoy(paradaCamionRes.parada, [lat, lng], yFmt)
      );
    }

    if (paradaCombiRes.coords) {
      agregarConectorYMarcador(
        paradaCombiRes.coords,
        '#f59e0b',
        makeIcon('parada_combi', '#f59e0b', 24, '🚏', 'bg-amber-500'),
        this.crearPopupHtmlParadaCombi(paradaCombiRes.parada, [lat, lng], cbFmt)
      );
    }

    if (cicloviaRes.puntoMasCercano) {
      agregarConectorYMarcador(
        cicloviaRes.puntoMasCercano,
        '#10b981',
        makeIcon('ciclovia', '#10b981', 24, '🚲', 'bg-emerald-600'),
        `<div class="p-2.5 font-sans text-xs min-w-[240px] max-w-[300px] space-y-2">
          ${this.crearBannerImagenPopup('ciclovia', '🚲 Ciclovía más cercana', `${cFmt.distStr} · ~${cFmt.tiempoMin} min`, 'bg-emerald-600')}
          <div class="font-bold text-slate-800 text-sm leading-snug">${cicloviaRes.ciclovia ? cicloviaRes.ciclovia.nombre : 'Vía Ciclista'}</div>
          <div class="text-emerald-800 bg-emerald-50 px-2 py-1 rounded-lg border border-emerald-200/80">🚶 A <b>${cFmt.distStr}</b> (~${cFmt.tiempoMin} min caminando)</div>
          <div class="text-[10px] font-semibold uppercase tracking-wider text-slate-500">${cicloviaRes.ciclovia ? (cicloviaRes.ciclovia.tipo || 'Vía Ciclista') : 'Vía Ciclista'}</div>
          ${this.crearBotonGoogleMapsPopup(cicloviaRes.puntoMasCercano[0], cicloviaRes.puntoMasCercano[1], [lat, lng], 'emerald')}
        </div>`
      );
    }

    // Marcador de Mi Punto arrastrable
    const userIcon = L.divIcon({
      html: `
        <div class="relative flex items-center justify-center">
          <div class="w-10 h-10 rounded-full bg-cyan-500/30 animate-ping absolute"></div>
          <div class="w-8 h-8 rounded-full bg-gradient-to-tr from-cyan-600 to-blue-600 border-2 border-white shadow-xl flex items-center justify-center text-white text-base">
            📍
          </div>
        </div>
      `,
      className: '',
      iconSize: [36, 36],
      iconAnchor: [18, 18]
    });

    const marker = L.marker([lat, lng], { icon: userIcon, draggable: true, zIndexOffset: 900 }).addTo(this.capaVisorMiPunto);

    const urlMap = (c) => c ? this.construirUrlGoogleMaps(c[0], c[1], [lat, lng]) : '#';
    const visorUrlYovoy = urlMap(paradaCamionRes.coords);
    const visorUrlCombi = urlMap(paradaCombiRes.coords);
    const visorUrlCiclo = urlMap(cicloviaRes.puntoMasCercano);
    const visorUrlParque = urlMap(parqueRes.coords);
    const visorUrlContAm = urlMap(entorno.contAmarillo.coords);
    const visorUrlContVe = urlMap(entorno.contVerde.coords);
    const visorUrlObra = urlMap(entorno.obra.coords);
    const visorUrlSalud = urlMap(entorno.salud.coords);
    const visorUrlEdu = urlMap(entorno.educacion.coords);
    const visorUrlAgua = urlMap(entorno.tuberia.coords);

    const filaSimple = (bgCls, borderCls, tituloCls, titulo, nombreTxt, detalleTxt, fmtObj, url, linkCls) => `
      <div class="p-2 rounded-xl ${bgCls} border ${borderCls} flex items-start justify-between gap-2">
        <div class="min-w-0 flex-1">
          <span class="font-bold ${tituloCls} text-[11px] block">${titulo}</span>
          <span class="text-[11px] text-slate-800 font-semibold block truncate">${nombreTxt}</span>
          ${detalleTxt ? `<span class="text-[10px] text-slate-500 block truncate">${detalleTxt}</span>` : ''}
          ${url !== '#' ? `<a href="${url}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-[10px] font-bold ${linkCls} hover:underline mt-0.5">🗺️ Ruta Google Maps &raquo;</a>` : ''}
        </div>
        <div class="text-right shrink-0">
          <span class="font-black ${tituloCls} text-xs">${fmtObj.distStr}</span>
          ${fmtObj.tiempoMin > 0 ? `<span class="text-[10px] text-slate-500 block">~${fmtObj.tiempoMin} min</span>` : ''}
        </div>
      </div>
    `;

    const delLabel = entorno.territorio.delegacion || 'Municipio de Aguascalientes';
    const secLabel = entorno.territorio.seccion ? `Sec. ${entorno.territorio.seccion}` : '';
    const vialLabel = entorno.vialidad.item ? `${entorno.vialidad.item.n} (${viFmt.distStr})` : '';

    marker.bindPopup(`
      <div class="p-2.5 font-sans text-xs min-w-[310px] max-w-[365px] space-y-2">
        <div class="border-b border-cyan-200 pb-1.5 space-y-1">
          <div class="flex items-center justify-between gap-2">
            <span class="font-black text-cyan-800 text-sm flex items-center gap-1">📍 MI PUNTO EN VISOR</span>
            <span class="text-[10px] px-2 py-0.5 rounded-full bg-cyan-600 text-white font-bold">Arrastrable</span>
          </div>
          <div class="flex flex-wrap items-center gap-1 text-[10px]">
            <span class="px-1.5 py-0.5 rounded bg-pink-50 text-pink-800 border border-pink-200 font-bold">🏛️ ${delLabel}</span>
            ${secLabel ? `<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-bold">${secLabel}</span>` : ''}
            ${vialLabel ? `<span class="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold truncate max-w-[200px]">🛣️ ${vialLabel}</span>` : ''}
          </div>
        </div>

        <div class="space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
          <!-- Servicios Públicos: Contenedores y Parques -->
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 pt-0.5">Servicios Públicos</div>
          ${entorno.contAmarillo.item ? filaSimple('bg-yellow-50/90', 'border-yellow-300', 'text-amber-800', '🗑️ Contenedor Amarillo (RSU)', `${entorno.contAmarillo.item.calle1 || 'Ubicación'}${entorno.contAmarillo.item.calle2 ? ' y ' + entorno.contAmarillo.item.calle2 : ''}`, `${entorno.contAmarillo.item.colonia || ''} · Ruta #${entorno.contAmarillo.item.ruta || 'N/A'}`, caFmt, visorUrlContAm, 'text-amber-700') : ''}
          ${entorno.contVerde.item ? filaSimple('bg-emerald-50/90', 'border-emerald-300', 'text-emerald-800', '♻️ Contenedor Verde', entorno.contVerde.item.calle1 || 'Ubicación', entorno.contVerde.item.colonia || 'Reciclaje / Parques', cvFmt, visorUrlContVe, 'text-emerald-700') : ''}
          ${filaSimple('bg-lime-50', 'border-lime-200', 'text-lime-800', '🌳 Parque o Jardín (SSP)', parqueRes.parque ? parqueRes.parque.nombre : 'N/D', parqueRes.parque ? `${parqueRes.parque.colonia || ''}${parqueRes.parque.superficie_m2 ? ' · ' + Number(parqueRes.parque.superficie_m2).toLocaleString('es-MX') + ' m²' : ''}` : '', pFmt, visorUrlParque, 'text-lime-700')}

          <!-- Infraestructura, Obra y Equipamiento -->
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 pt-1">${(typeof window.esAccesoPublico === 'function' && window.esAccesoPublico()) ? 'Equipamiento Cercano' : 'Obra, Equipamiento y Agua'}</div>
          ${entorno.obra.item ? filaSimple('bg-cyan-50/80', 'border-cyan-200', 'text-cyan-900', '🏗️ Obra Pública cercana', entorno.obra.item.nombre || entorno.obra.item.clave || 'Obra Municipal', `${entorno.obra.item.rubro || 'Obra'} (${entorno.obra.item.anio || ''})`, obFmt, visorUrlObra, 'text-cyan-700') : ''}
          ${entorno.salud.item ? filaSimple('bg-pink-50/80', 'border-pink-200', 'text-pink-800', '🏥 Salud más cercano', entorno.salud.item.nombre || entorno.salud.item.n || 'Unidad Médica', entorno.salud.item.categoria || entorno.salud.item.c || '', saFmt, visorUrlSalud, 'text-pink-700') : ''}
          ${entorno.educacion.item ? filaSimple('bg-blue-50/80', 'border-blue-200', 'text-blue-900', '🎓 Educación / Cultura', entorno.educacion.item.nombre || entorno.educacion.item.n || 'Plantel', entorno.educacion.item.categoria || entorno.educacion.item.c || '', edFmt, visorUrlEdu, 'text-blue-800') : ''}
          ${entorno.tuberia.item ? filaSimple('bg-sky-50/80', 'border-cyan-300', 'text-cyan-800', '💧 Red de Agua Potable', `${entorno.tuberia.item.calle || 'Tramo'} (${entorno.tuberia.item.colonia || ''})`, `${entorno.tuberia.item.material || ''} ${entorno.tuberia.item.diametro ? entorno.tuberia.item.diametro + '"' : ''} · Año ${entorno.tuberia.item.anio || 'N/D'}`, agFmt, visorUrlAgua, 'text-cyan-700') : ''}

          <!-- Movilidad -->
          <div class="text-[10px] font-extrabold uppercase tracking-wider text-slate-400 pt-1">Transporte y Movilidad</div>
          <div class="p-2 rounded-xl bg-sky-50 border border-sky-200 flex items-center gap-2">
            <img src="assets/img/movilidad/parada_yovoy.jpg?v=20261214_v2" alt="Parada YoVoy" class="w-11 h-8 rounded-md object-cover shrink-0 border border-sky-200" />
            <div class="flex-1 min-w-0">
              <div class="flex items-center justify-between gap-1">
                <span class="font-bold text-sky-800 text-[11px] truncate">🚌 Parada YoVoy</span>
                <span class="font-black text-sky-700 text-[11px] shrink-0">${yFmt.distStr} · ~${yFmt.tiempoMin} min</span>
              </div>
              <span class="text-[10px] text-slate-700 font-medium block truncate">${paradaCamionRes.parada ? this.formatearNombreParada(paradaCamionRes.parada.nombre) : 'N/D'}</span>
              ${paradaCamionRes.coords ? `<a href="${visorUrlYovoy}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-[10px] font-bold text-sky-700 hover:underline mt-0.5">🗺️ Ruta Google Maps &raquo;</a>` : ''}
            </div>
          </div>
          <div class="p-2 rounded-xl bg-amber-50 border border-amber-200 flex items-center gap-2">
            <img src="assets/img/movilidad/ruta_combi.jpg?v=20261214_v2" alt="Parada Combi" class="w-11 h-8 rounded-md object-cover shrink-0 border border-amber-200" />
            <div class="flex-1 min-w-0">
              <div class="flex items-center justify-between gap-1">
                <span class="font-bold text-amber-800 text-[11px] truncate">🚐 Parada Combi</span>
                <span class="font-black text-amber-700 text-[11px] shrink-0">${cbFmt.distStr} · ~${cbFmt.tiempoMin} min</span>
              </div>
              <span class="text-[10px] text-slate-700 font-medium block truncate">${paradaCombiRes.parada ? this.formatearNombreParada(paradaCombiRes.parada.nombre) : 'N/D'}</span>
              ${paradaCombiRes.coords ? `<a href="${visorUrlCombi}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 hover:underline mt-0.5">🗺️ Ruta Google Maps &raquo;</a>` : ''}
            </div>
          </div>
          <div class="p-2 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2">
            <img src="assets/img/movilidad/ciclovia.jpg?v=20261214_v3" alt="Ciclovía" class="w-11 h-8 rounded-md object-cover shrink-0 border border-emerald-200" />
            <div class="flex-1 min-w-0">
              <div class="flex items-center justify-between gap-1">
                <span class="font-bold text-emerald-800 text-[11px] truncate">🚲 Ciclovía más cercana</span>
                <span class="font-black text-emerald-700 text-[11px] shrink-0">${cFmt.distStr} · ~${cFmt.tiempoMin} min</span>
              </div>
              <span class="text-[10px] text-slate-700 font-medium block truncate">${cicloviaRes.ciclovia ? cicloviaRes.ciclovia.nombre : 'N/D'}</span>
              ${cicloviaRes.puntoMasCercano ? `<a href="${visorUrlCiclo}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 hover:underline mt-0.5">🗺️ Ruta Google Maps &raquo;</a>` : ''}
            </div>
          </div>
        </div>

        <div class="pt-2 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <button onclick="MovilidadApp.limpiarMiPuntoVisor()" class="text-xs px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold border border-rose-200 transition cursor-pointer flex items-center gap-1">
            <span>🗑️ Borrar punto</span>
          </button>
          <div class="flex items-center gap-1.5">
            <button onclick="MovilidadApp.activarMiPuntoEnVisor()" class="text-xs px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white font-bold transition cursor-pointer flex items-center gap-1 shadow-sm">
              <span>📍 Colocar otro punto</span>
            </button>
          </div>
        </div>
      </div>
    `, { maxWidth: 390 }).openPopup();

    marker.on('dragend', (e) => {
      const p = e.target.getLatLng();
      this.ejecutarConsultaMiPuntoVisor(p.lat, p.lng);
    });

    const pts = [[lat, lng]];
    [
      paradaCamionRes.coords && { c: paradaCamionRes.coords, d: paradaCamionRes.distanciaMetros },
      paradaCombiRes.coords && { c: paradaCombiRes.coords, d: paradaCombiRes.distanciaMetros },
      cicloviaRes.puntoMasCercano && { c: cicloviaRes.puntoMasCercano, d: cicloviaRes.distanciaMetros },
      parqueRes.coords && { c: parqueRes.coords, d: parqueRes.distanciaMetros },
      entorno.contAmarillo.coords && { c: entorno.contAmarillo.coords, d: entorno.contAmarillo.distanciaMetros },
      entorno.contVerde.coords && { c: entorno.contVerde.coords, d: entorno.contVerde.distanciaMetros },
      entorno.obra.coords && { c: entorno.obra.coords, d: entorno.obra.distanciaMetros },
      entorno.salud.coords && { c: entorno.salud.coords, d: entorno.salud.distanciaMetros },
      entorno.educacion.coords && { c: entorno.educacion.coords, d: entorno.educacion.distanciaMetros }
    ].forEach(x => {
      if (x && x.d <= 3500) pts.push(x.c);
    });
    if (pts.length === 1 && parqueRes.coords) pts.push(parqueRes.coords);
    try {
      map.fitBounds(L.latLngBounds(pts), { padding: [60, 60], maxZoom: 16 });
    } catch (e) {}
  },

  // Lugares Emblemáticos preconfigurados para búsqueda directa
  lugaresEmblematicos: [
    {
      nombre: "Parque Rodolfo Landeros Gallegos (Av. José María Chávez)",
      desc: "Entrada Principal, Paradas YoVoy y Combis sobre Av. José María Chávez",
      lat: 21.8495,
      lng: -102.2985,
      tags: ["parque rodolfo landeros", "rodolfo landeros", "landeros", "heroes mexicanos", "jose maria chavez", "parque"]
    },
    {
      nombre: "Teatro Aguascalientes / INEGI",
      desc: "Av. José María Chávez esq. Julio Díaz Torre",
      lat: 21.8522,
      lng: -102.2988,
      tags: ["teatro aguascalientes", "teatro", "inegi", "jose maria chavez"]
    },
    {
      nombre: "Complejo Tres Centurias / FFCC",
      desc: "Av. Manuel Gómez Morín, Antiguos Talleres del Ferrocarril",
      lat: 21.8926,
      lng: -102.2825,
      tags: ["tres centurias", "complejo", "ferrocarril", "gomez morin"]
    },
    {
      nombre: "Plaza de la Patria / Centro Histórico",
      desc: "Exedra, Catedral y Palacio Municipal",
      lat: 21.8808,
      lng: -102.2962,
      tags: ["plaza de la patria", "centro", "catedral", "exedra", "palacio municipal"]
    },
    {
      nombre: "Isla San Marcos / Expo Plaza",
      desc: "Av. San Marcos, Foro del Lago y Recinto Ferial",
      lat: 21.8488,
      lng: -102.3160,
      tags: ["isla san marcos", "san marcos", "expo plaza", "feria"]
    },
    {
      nombre: "UAA Campus Central",
      desc: "Av. Universidad 940",
      lat: 21.9125,
      lng: -102.3155,
      tags: ["uaa", "universidad", "autonoma"]
    },
    {
      nombre: "UAA Campus Sur",
      desc: "Av. Mahatma Gandhi y Tercer Anillo Sur",
      lat: 21.8150,
      lng: -102.2850,
      tags: ["uaa sur", "campus sur", "universidad sur"]
    },
    {
      nombre: "Estadio Victoria / Necaxa",
      desc: "Av. Convención 1914 Ote.",
      lat: 21.8812,
      lng: -102.2708,
      tags: ["estadio victoria", "necaxa", "alberto romo chavez"]
    },
    {
      nombre: "Terminal de Combis Pabellón de Arteaga",
      desc: "Av. 20 de Noviembre y Revolución, Pabellón de Arteaga Centro",
      lat: 22.1485,
      lng: -102.2770,
      tags: ["pabellon", "pabellon de arteaga", "terminal pabellon"]
    },
    {
      nombre: "Terminal de Combis Rincón de Romos",
      desc: "Av. Morelos e Hidalgo, Rincón de Romos Centro",
      lat: 22.2315,
      lng: -102.3215,
      tags: ["rincon", "rincon de romos", "terminal rincon"]
    }
  ],

  buscarLugar(query) {
    const contenedor = document.getElementById('resBuscarLugarMov');
    if (!contenedor) return;
    const q = (query || '').toLowerCase().trim();
    if (q.length < 2) {
      contenedor.classList.add('hidden');
      contenedor.innerHTML = '';
      return;
    }

    const matches = this.lugaresEmblematicos.filter(l => {
      if (l.nombre.toLowerCase().includes(q)) return true;
      if (l.desc.toLowerCase().includes(q)) return true;
      return l.tags.some(t => t.includes(q));
    });

    if (matches.length === 0) {
      contenedor.innerHTML = `<div class="p-2.5 text-slate-400 text-xs text-center">No se encontraron lugares sugeridos para "${query}"</div>`;
      contenedor.classList.remove('hidden');
      return;
    }

    contenedor.innerHTML = matches.map(m => `
      <div onclick="MovilidadApp.seleccionarLugar(${m.lat}, ${m.lng}, '${m.nombre.replace(/'/g, "\\'")}')" class="p-2 hover:bg-slate-800 cursor-pointer border-b border-slate-800/80 transition flex items-center justify-between gap-2">
        <div>
          <strong class="text-xs text-cyan-300 block">${m.nombre}</strong>
          <span class="text-[10px] text-slate-400 block">${m.desc}</span>
        </div>
        <span class="text-[9px] px-2 py-0.5 rounded bg-cyan-900/60 text-cyan-300 font-bold shrink-0">📍 Ir a Mi Punto</span>
      </div>
    `).join('');
    contenedor.classList.remove('hidden');
  },

  seleccionarLugar(lat, lng, nombre) {
    const contenedor = document.getElementById('resBuscarLugarMov');
    const input = document.getElementById('inputBuscarLugarMov');
    if (contenedor) contenedor.classList.add('hidden');
    if (input) input.value = nombre;
    this.initMapa();
    this.mapa.setView([lat, lng], 16, { animate: true });
    this.calcularTransporteMasCercano(lat, lng, nombre);
  }
};

// Auto-inicialización al cargar
document.addEventListener('DOMContentLoaded', () => {
  if (window.MovilidadApp) {
    window.MovilidadApp.init();
  }
});
