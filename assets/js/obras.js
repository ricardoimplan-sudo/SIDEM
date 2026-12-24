/**
 * PIMAgs - Controlador del Módulo de Obra Pública de Aguascalientes
 * Gestiona el visor cartográfico Leaflet (Puntos y Líneas viales), clusters,
 * métricas KPI reactivas, gráficos Chart.js dinámicos, filtros avanzados,
 * paginación de proyectos, ficha técnica y exportador CSV.
 */

window.ObrasApp = {
  mapa: null,
  clusterGroup: null,
  lineasGroup: null,
  radarCircle: null,
  capaCalles: null,
  capaSatelite: null,
  capaPositron: null,
  
  graficoRubros: null,
  graficoAnual: null,
  graficoTopObras: null,
  modoGraficoRubro: 'monto',

  itemSeleccionadoId: null,
  marcadorSeleccionado: null,
  inicializado: false,
  miniMapaSatelital: null,
  modoVisorFicha: 'satelite',

  filtros: {
    anio: 'todos',
    rubro: 'todos',
    tipoGeom: 'todos',
    monto: 'todos',
    texto: ''
  },

  paginacion: {
    paginaActual: 1,
    porPagina: 15,
    totalPaginas: 1
  },

  itemsFiltrados: [],

  iconosRubro: {
    'Vialidades y Pavimentación': { icon: 'navigation', color: '#009FB9', bg: '#ECFEFF' },
    'Agua y Saneamiento': { icon: 'droplets', color: '#0A3B66', bg: '#EFF6FF' },
    'Espacios Públicos y Deporte': { icon: 'trees', color: '#72B626', bg: '#F0FDF4' },
    'Infraestructura Urbana': { icon: 'hammer', color: '#7C3AED', bg: '#F5F3FF' },
    'Edificación y Equipamiento': { icon: 'building-2', color: '#E11482', bg: '#FDF2F8' },
    'Alumbrado y Electrificación': { icon: 'zap', color: '#F5A800', bg: '#FFFBEB' }
  },

  iniciar() {
    if (!window.OBRAS_ITEMS && window.OBRAS_DATA) {
      window.OBRAS_ITEMS = window.OBRAS_DATA;
    }
    if (!window.OBRAS_DATA && window.OBRAS_ITEMS) {
      window.OBRAS_DATA = window.OBRAS_ITEMS;
    }
    if (!window.OBRAS_ITEMS || window.OBRAS_ITEMS.length === 0) {
      console.warn('Datos de Obra Pública no disponibles.');
      return;
    }

    if (!window.OBRAS_METRICAS) {
      const items = window.OBRAS_ITEMS;
      const rubroConfig = {
        'Agua y Saneamiento': { color: '#0A3B66', icono: 'droplets' },
        'Vialidades y Pavimentación': { color: '#009FB9', icono: 'navigation' },
        'Espacios Públicos y Deporte': { color: '#2EC4B6', icono: 'trees' },
        'Edificación y Equipamiento': { color: '#E11482', icono: 'building-2' },
        'Alumbrado y Electrificación': { color: '#F5A800', icono: 'zap' },
        'Infraestructura Urbana': { color: '#7C3AED', icono: 'hammer' }
      };
      const porAnioDict = {};
      const porRubroDict = {};
      Object.keys(rubroConfig).forEach(k => {
        porRubroDict[k] = { nombre: k, total: 0, inversion: 0, color: rubroConfig[k].color, icono: rubroConfig[k].icono };
      });
      items.forEach(o => {
        const yr = o.anio || 2024;
        if (!porAnioDict[yr]) porAnioDict[yr] = { anio: yr, total: 0, inversion: 0, beneficiarios: 0 };
        porAnioDict[yr].total++;
        porAnioDict[yr].inversion += (o.monto || 0);
        porAnioDict[yr].beneficiarios += (o.num_beneficiarios || o.beneficiarios || 0);
        const r = o.rubro || 'Infraestructura Urbana';
        if (porRubroDict[r]) {
          porRubroDict[r].total++;
          porRubroDict[r].inversion += (o.monto || 0);
        }
      });
      window.OBRAS_METRICAS = {
        totalObras: items.length,
        inversionTotal: items.reduce((acc, o) => acc + (o.monto || 0), 0),
        totalBeneficiarios: items.reduce((acc, o) => acc + (o.num_beneficiarios || o.beneficiarios || 0), 0),
        totalConFoto: items.filter(o => o.foto || o.fotoRemota).length,
        totalTramos: items.filter(o => o.tipoGeom === 'LineString').length,
        porAnio: Object.keys(porAnioDict).sort().map(k => porAnioDict[k]),
        porRubro: Object.values(porRubroDict)
      };
    }

    try {
      this.itemsFiltrados = [...window.OBRAS_ITEMS];
      this.poblarSelectores();
      this.iniciarMapa();
      this.iniciarGraficos();
      this.aplicarFiltros();
      this.inicializado = true;
    } catch (err) {
      console.error('Error al iniciar ObrasApp:', err);
    }
  },

  poblarSelectores() {
    const items = window.OBRAS_DATA || [];
    const pasaOtrosFiltros = (item, ignorar) => {
      if (ignorar !== 'anio' && this.filtros.anio !== 'todos' && item.anio.toString() !== this.filtros.anio.toString()) return false;
      if (ignorar !== 'rubro' && this.filtros.rubro !== 'todos' && item.rubro !== this.filtros.rubro) return false;
      if (ignorar !== 'tipoGeom' && this.filtros.tipoGeom !== 'todos' && item.tipoGeom !== this.filtros.tipoGeom) return false;
      if (ignorar !== 'monto') {
        if (this.filtros.monto === 'con_monto' && (!item.monto || item.monto <= 0)) return false;
        if (this.filtros.monto === 'sin_monto' && item.monto > 0) return false;
        if (this.filtros.monto === 'mayor_1m' && item.monto < 1000000) return false;
        if (this.filtros.monto === 'mayor_5m' && item.monto < 5000000) return false;
        if (this.filtros.monto === 'mayor_10m' && item.monto < 10000000) return false;
      }
      if (ignorar !== 'texto' && this.filtros.texto) {
        const fullTxt = `${item.nombre} ${item.clave} ${item.colonia} ${item.calle} ${item.rubro} ${item.anio}`.toLowerCase();
        if (!fullTxt.includes(this.filtros.texto)) return false;
      }
      return true;
    };

    const selRubro = document.getElementById('obraFiltroRubro');
    if (selRubro) {
      const rubros = (window.OBRAS_METRICAS && window.OBRAS_METRICAS.porRubro) || [];
      const conteos = {};
      let totalBase = 0;
      items.forEach(item => {
        if (pasaOtrosFiltros(item, 'rubro')) {
          totalBase++;
          conteos[item.rubro] = (conteos[item.rubro] || 0) + 1;
        }
      });
      const valActual = this.filtros.rubro || 'todos';
      let html = `<option value="todos">Todos los Rubros (${totalBase} obras)</option>`;
      rubros.forEach(r => {
        const n = conteos[r.nombre] || 0;
        html += `<option value="${r.nombre}">${r.nombre} (${n} obras)</option>`;
      });
      selRubro.innerHTML = html;
      selRubro.value = valActual;
    }

    const selTipo = document.getElementById('obraFiltroTipo');
    if (selTipo) {
      let pts = 0, tramos = 0;
      items.forEach(item => {
        if (pasaOtrosFiltros(item, 'tipoGeom')) {
          if (item.tipoGeom === 'LineString') tramos++;
          else pts++;
        }
      });
      const valTipo = this.filtros.tipoGeom || 'todos';
      selTipo.innerHTML = `
        <option value="todos">Todos los Tipos de Trazo (${pts + tramos})</option>
        <option value="Point">Puntos Georreferenciados (${pts})</option>
        <option value="LineString">Tramos Viales / Líneas (${tramos})</option>
      `;
      selTipo.value = valTipo;
    }

    // Actualizar conteos dinámicos en las pestañas de años
    if (window.OBRAS_METRICAS) {
      const tabTodos = document.querySelector('#tabObraAnioTodos span:last-child');
      if (tabTodos) tabTodos.textContent = `Todos los Proyectos (${window.OBRAS_METRICAS.totalObras || 378})`;
      (window.OBRAS_METRICAS.porAnio || []).forEach(pa => {
        const tabAnio = document.querySelector(`#tabObraAnio${pa.anio} span:last-child`);
        if (tabAnio) tabAnio.textContent = `${pa.anio} (${pa.total})`;
      });
    }
  },

  iniciarMapa() {
    const contenedor = document.getElementById('mapaObras');
    if (!contenedor) return;

    if (this.mapa) {
      try { this.mapa.remove(); } catch(e) {}
      this.mapa = null;
    }

    const centroAgs = [21.8853, -102.2916];

    this.mapa = L.map('mapaObras', {
      center: centroAgs,
      zoom: 12,
      zoomControl: false,
      scrollWheelZoom: true
    });

    L.control.zoom({ position: 'bottomright' }).addTo(this.mapa);

    // Capas Base
    this.capaCalles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors | IMPLAN Aguascalientes',
      maxZoom: 19
    });

    this.capaSatelite = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Tiles &copy; Esri &mdash; Source: Esri, Maxar',
      maxZoom: 18
    });

    this.capaPositron = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Tiles &copy; Esri &mdash; Topo Map',
      maxZoom: 19
    });

    this.capaCalles.addTo(this.mapa);

    if (typeof L.markerClusterGroup === 'function') {
      this.clusterGroup = L.markerClusterGroup({
        maxClusterRadius: 45,
        spiderfyOnMaxZoom: true,
        showCoverageOnHover: false,
        zoomToBoundsOnClick: true,
        iconCreateFunction: (cluster) => {
          const count = cluster.getChildCount();
          let cClass = 'bg-brand-navy text-white';
          let size = 36;
          if (count > 50) {
            cClass = 'bg-brand-cyan text-white';
            size = 44;
          } else if (count > 20) {
            cClass = 'bg-brand-magenta text-white';
            size = 40;
          }
          return L.divIcon({
            html: `<div class="${cClass} w-full h-full rounded-full flex items-center justify-center font-bold text-xs shadow-lg border-2 border-white ring-2 ring-black/10">${count}</div>`,
            className: 'custom-cluster-icon',
            iconSize: L.point(size, size)
          });
        }
      });
    } else {
      this.clusterGroup = L.featureGroup();
    }

    this.lineasGroup = L.featureGroup();

    this.mapa.addLayer(this.clusterGroup);
    this.mapa.addLayer(this.lineasGroup);
  },

  cambiarCapaMapa(tipo) {
    if (!this.mapa) return;

    if (this.capaCalles) this.mapa.removeLayer(this.capaCalles);
    if (this.capaSatelite) this.mapa.removeLayer(this.capaSatelite);
    if (this.capaPositron) this.mapa.removeLayer(this.capaPositron);

    const btnCalles = document.getElementById('btnObraCapaCalles');
    const btnSat = document.getElementById('btnObraCapaSat');
    const btnPos = document.getElementById('btnObraCapaPos');

    const baseClass = 'px-3 py-1.5 rounded-lg text-xs font-semibold shadow-sm border cursor-pointer transition';
    const activeClass = 'bg-brand-navy text-white border-brand-navy';
    const inactiveClass = 'bg-white/90 text-slate-700 hover:bg-slate-100 border-slate-200';

    if (btnCalles) btnCalles.className = `${baseClass} ${inactiveClass}`;
    if (btnSat) btnSat.className = `${baseClass} ${inactiveClass}`;
    if (btnPos) btnPos.className = `${baseClass} ${inactiveClass}`;

    if (tipo === 'satelite') {
      this.capaSatelite.addTo(this.mapa);
      if (btnSat) btnSat.className = `${baseClass} ${activeClass}`;
    } else if (tipo === 'positron') {
      this.capaPositron.addTo(this.mapa);
      if (btnPos) btnPos.className = `${baseClass} ${activeClass}`;
    } else {
      this.capaCalles.addTo(this.mapa);
      if (btnCalles) btnCalles.className = `${baseClass} ${activeClass}`;
    }
  },

  centrarMapa() {
    if (!this.mapa) return;
    try {
      if (this.lineasGroup && this.clusterGroup && (this.lineasGroup.getLayers().length > 0 || this.clusterGroup.getLayers().length > 0)) {
        const bounds = L.latLngBounds([]);
        if (this.clusterGroup.getLayers().length > 0) {
          bounds.extend(this.clusterGroup.getBounds());
        }
        if (this.lineasGroup.getLayers().length > 0) {
          bounds.extend(this.lineasGroup.getBounds());
        }
        if (bounds.isValid()) {
          this.mapa.fitBounds(bounds, { padding: [30, 30], maxZoom: 14 });
          return;
        }
      }
      this.mapa.setView([21.8853, -102.2916], 12);
    } catch (e) {
      this.mapa.setView([21.8853, -102.2916], 12);
    }
  },

  filtrarPorAnio(anio, btnElement) {
    this.filtros.anio = anio;
    
    document.querySelectorAll('.tab-anio-obra').forEach(btn => {
      btn.classList.remove('bg-brand-navy', 'text-white', 'shadow-md');
      btn.classList.add('bg-white', 'text-slate-600', 'hover:bg-slate-50', 'border-slate-200');
    });

    if (btnElement) {
      btnElement.classList.remove('bg-white', 'text-slate-600', 'hover:bg-slate-50', 'border-slate-200');
      btnElement.classList.add('bg-brand-navy', 'text-white', 'shadow-md');
    }

    this.paginacion.paginaActual = 1;
    this.aplicarFiltros();
  },

  filtrarPorRubro(rubro) {
    this.filtros.rubro = rubro;
    this.paginacion.paginaActual = 1;
    this.aplicarFiltros();
  },

  filtrarPorTipo(tipo) {
    this.filtros.tipoGeom = tipo;
    this.paginacion.paginaActual = 1;
    this.aplicarFiltros();
  },

  filtrarPorMonto(monto) {
    this.filtros.monto = monto;
    this.paginacion.paginaActual = 1;
    this.aplicarFiltros();
  },

  filtrarPorTexto(texto) {
    this.filtros.texto = (texto || '').toLowerCase().trim();
    this.paginacion.paginaActual = 1;
    this.aplicarFiltros();
  },

  limpiarFiltros() {
    this.filtros = {
      anio: 'todos',
      rubro: 'todos',
      tipoGeom: 'todos',
      monto: 'todos',
      texto: ''
    };

    const selRubro = document.getElementById('obraFiltroRubro');
    const selTipo = document.getElementById('obraFiltroTipo');
    const selMonto = document.getElementById('obraFiltroMonto');
    const inputBusq = document.getElementById('obraInputBusqueda');

    if (selRubro) selRubro.value = 'todos';
    if (selTipo) selTipo.value = 'todos';
    if (selMonto) selMonto.value = 'todos';
    if (inputBusq) inputBusq.value = '';

    const tabTodos = document.getElementById('tabObraAnioTodos');
    if (tabTodos) {
      this.filtrarPorAnio('todos', tabTodos);
    } else {
      this.aplicarFiltros();
    }
  },

  aplicarFiltros() {
    const items = window.OBRAS_ITEMS || [];

    this.itemsFiltrados = items.filter(item => {
      if (this.filtros.anio !== 'todos' && item.anio.toString() !== this.filtros.anio.toString()) {
        return false;
      }
      if (this.filtros.rubro !== 'todos' && item.rubro !== this.filtros.rubro) {
        return false;
      }
      if (this.filtros.tipoGeom !== 'todos' && item.tipoGeom !== this.filtros.tipoGeom) {
        return false;
      }
      if (this.filtros.monto === 'con_monto' && (!item.monto || item.monto <= 0)) {
        return false;
      }
      if (this.filtros.monto === 'sin_monto' && item.monto > 0) {
        return false;
      }
      if (this.filtros.monto === 'mayor_1m' && item.monto < 1000000) {
        return false;
      }
      if (this.filtros.monto === 'mayor_5m' && item.monto < 5000000) {
        return false;
      }
      if (this.filtros.monto === 'mayor_10m' && item.monto < 10000000) {
        return false;
      }
      if (this.filtros.texto) {
        const fullTxt = `${item.nombre} ${item.descripcion} ${item.clave} ${item.colonia} ${item.rubro} ${item.fuente} ${item.resumen_tecnico || ''}`.toLowerCase();
        if (!fullTxt.includes(this.filtros.texto)) {
          return false;
        }
      }
      return true;
    });

    this.actualizarKPIs();
    this.renderizarMapa();
    this.renderizarTabla();
    this.actualizarGraficos();
    
    if (window.lucide) {
      setTimeout(() => lucide.createIcons(), 50);
    }
  },

  actualizarKPIs() {
    const total = this.itemsFiltrados.length;
    const invTotal = this.itemsFiltrados.reduce((sum, item) => sum + (item.monto || 0), 0);
    const paop2025 = this.itemsFiltrados.filter(item => item.anio === 2025).length;

    const rubrosCount = {};
    this.itemsFiltrados.forEach(i => {
      rubrosCount[i.rubro] = (rubrosCount[i.rubro] || 0) + 1;
    });
    let topRubro = 'Vialidades';
    let maxR = 0;
    for (const r in rubrosCount) {
      if (rubrosCount[r] > maxR) {
        maxR = rubrosCount[r];
        topRubro = r;
      }
    }

    const elTotal = document.getElementById('obraKpiTotal');
    const elInversion = document.getElementById('obraKpiInversion');
    const elTopRubro = document.getElementById('obraKpiTopRubro');
    const elPaop = document.getElementById('obraKpiPaop');

    if (elTotal) elTotal.innerText = total.toLocaleString('es-MX');
    if (elInversion) elInversion.innerText = this.formatearMoneda(invTotal);
    if (elTopRubro) elTopRubro.innerText = topRubro;
    if (elPaop) elPaop.innerText = paop2025.toLocaleString('es-MX');
  },

  formatearMoneda(monto) {
    if (!monto || monto === 0) return '$0.00 MXN';
    if (monto >= 1000000) {
      return `$${(monto / 1000000).toFixed(2)}M MXN`;
    }
    return `$${monto.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MXN`;
  },

  formatearMonedaCompleta(monto) {
    if (!monto || monto === 0) return 'Por determinar en asignación presupuestal';
    return `$${monto.toLocaleString('es-MX', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} MXN`;
  },

  renderizarMapa() {
    if (!this.mapa || !this.clusterGroup || !this.lineasGroup) return;

    this.clusterGroup.clearLayers();
    this.lineasGroup.clearLayers();
    this.removerRadar();

    this.itemsFiltrados.forEach(item => {
      const infoRubro = this.iconosRubro[item.rubro] || { color: '#009FB9', icon: 'hammer' };
      const color = infoRubro.color;

      const fotoHtml = this.renderFotoObraHtml(item, false);

      const popupHtml = `
        <div class="p-3 max-w-[280px] font-sans">
          <div class="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-slate-100">
            <span class="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full text-white" style="background-color: ${color}">
              ${item.rubro}
            </span>
            <span class="text-[10px] font-bold px-1.5 py-0.5 bg-slate-100 text-slate-700 rounded">
              ${item.anio}
            </span>
          </div>
          ${fotoHtml}
          <h4 class="font-bold text-xs text-slate-900 leading-tight mb-1">${item.nombre}</h4>
          <p class="text-[11px] text-slate-600 mb-2 leading-snug line-clamp-3">${item.descripcion || item.nombre}</p>
          <div class="bg-slate-50 p-2 rounded-lg border border-slate-100 mb-2.5 space-y-1 text-[11px]">
            <div class="flex justify-between">
              <span class="text-slate-400">Inversión:</span>
              <span class="font-bold text-brand-navy">${item.monto > 0 ? this.formatearMonedaCompleta(item.monto) : 'Por determinar / PDM'}</span>
            </div>
            <div class="flex justify-between">
              <span class="text-slate-400">Ubicación:</span>
              <span class="font-medium text-slate-700 truncate max-w-[140px]">${item.colonia}</span>
            </div>
            ${item.distancia ? `
              <div class="flex justify-between">
                <span class="text-slate-400">Longitud:</span>
                <span class="font-bold text-amber-800">${item.distancia}</span>
              </div>
            ` : ''}
            ${item.zap2026 ? `
              <div class="flex justify-between">
                <span class="text-slate-400">ZAP 2026:</span>
                <span class="font-bold text-emerald-700">${item.zap2026}</span>
              </div>
            ` : ''}
            <div class="flex justify-between">
              <span class="text-slate-400">Clave:</span>
              <span class="font-mono text-[10px] text-slate-600 truncate max-w-[140px]">${item.clave}</span>
            </div>
          </div>
          <div class="grid grid-cols-2 gap-1.5">
            <button onclick="ObrasApp.abrirFicha(${item.id})" class="py-1.5 px-2 bg-brand-navy hover:bg-blue-900 text-white font-bold text-xs rounded-lg transition flex items-center justify-center gap-1 shadow-sm cursor-pointer">
              <i data-lucide="file-text" class="w-3.5 h-3.5"></i>
              <span>Ficha</span>
            </button>
            ${(item.lat && item.lng) ? `
              <a href="https://www.google.com/maps/search/?api=1&query=${item.lat},${item.lng}" target="_blank" rel="noopener" class="py-1.5 px-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-xs rounded-lg transition flex items-center justify-center gap-1 border border-slate-200">
                <i data-lucide="map" class="w-3.5 h-3.5 text-brand-cyan"></i>
                <span>Maps</span>
              </a>
            ` : ''}
          </div>
        </div>
      `;

      if (item.tipoGeom === 'LineString' && item.linea && item.linea.length > 0) {
        const poly = L.polyline(item.linea, {
          color: color,
          weight: 5,
          opacity: 0.85,
          lineJoin: 'round'
        });

        poly.bindPopup(popupHtml);
        poly.on('click', () => {
          this.seleccionarObraEnMapa(item, poly);
        });

        this.lineasGroup.addLayer(poly);
      } else if (item.lat && item.lng && (item.lat !== 0 || item.lng !== 0)) {
        const markerHtml = `
          <div class="w-7 h-7 rounded-full flex items-center justify-center shadow-md border-2 border-white transition transform hover:scale-110" style="background-color: ${color}">
            <div class="w-2 h-2 rounded-full bg-white"></div>
          </div>
        `;

        const customIcon = L.divIcon({
          html: markerHtml,
          className: 'custom-obra-pin',
          iconSize: [28, 28],
          iconAnchor: [14, 14],
          popupAnchor: [0, -14]
        });

        const marker = L.marker([item.lat, item.lng], { icon: customIcon });
        marker.bindPopup(popupHtml);
        marker.on('click', () => {
          this.seleccionarObraEnMapa(item, marker);
        });

        this.clusterGroup.addLayer(marker);
      }
    });

    if (this.filtros.anio !== 'todos' || this.filtros.rubro !== 'todos' || this.filtros.texto) {
      this.centrarMapa();
    }
  },

  seleccionarObraEnMapa(item, layer) {
    this.itemSeleccionadoId = item.id;
    this.marcadorSeleccionado = layer;

    const banner = document.getElementById('obraBannerSeleccionado');
    const bNombre = document.getElementById('obraBannerNombre');
    const bDetalle = document.getElementById('obraBannerDetalle');

    if (banner && bNombre && bDetalle) {
      bNombre.innerText = item.nombre;
      bDetalle.innerText = `${item.rubro} • ${item.anio} • ${item.monto > 0 ? this.formatearMoneda(item.monto) : 'Sin monto'} • ${item.colonia}`;
      banner.classList.remove('hidden');
    }

    this.removerRadar();
    if (item.lat && item.lng && (item.lat !== 0 || item.lng !== 0)) {
      this.radarCircle = L.circleMarker([item.lat, item.lng], {
        radius: 20,
        color: '#E11482',
        weight: 3,
        opacity: 0.9,
        fillColor: '#E11482',
        fillOpacity: 0.25,
        className: 'animate-ping'
      }).addTo(this.mapa);
    }
  },

  limpiarSeleccionMapa() {
    this.itemSeleccionadoId = null;
    this.marcadorSeleccionado = null;
    this.removerRadar();

    const banner = document.getElementById('obraBannerSeleccionado');
    if (banner) banner.classList.add('hidden');

    if (this.mapa) this.mapa.closePopup();
  },

  abrirFichaSeleccionada() {
    if (this.itemSeleccionadoId) {
      this.abrirFicha(this.itemSeleccionadoId);
    }
  },

  removerRadar() {
    if (this.radarCircle && this.mapa) {
      this.mapa.removeLayer(this.radarCircle);
      this.radarCircle = null;
    }
  },

  centrarEnMapa(id) {
    const item = (window.OBRAS_ITEMS || []).find(i => i.id === id);
    if (!item || !this.mapa) return;

    window.cambiarSeccion('obra');

    setTimeout(() => {
      if (this.mapa) this.mapa.invalidateSize();

      if (item.tipoGeom === 'LineString' && item.linea && item.linea.length > 0) {
        const bounds = L.latLngBounds(item.linea);
        this.mapa.fitBounds(bounds, { padding: [50, 50], maxZoom: 16 });
      } else if (item.lat && item.lng && (item.lat !== 0 || item.lng !== 0)) {
        this.mapa.flyTo([item.lat, item.lng], 16, { animate: true, duration: 1.2 });
      }

      let targetLayer = null;
      if (this.clusterGroup) {
        this.clusterGroup.eachLayer(layer => {
          if (layer.getLatLng) {
            const ll = layer.getLatLng();
            if (Math.abs(ll.lat - item.lat) < 0.0001 && Math.abs(ll.lng - item.lng) < 0.0001) {
              targetLayer = layer;
            }
          }
        });
      }

      if (!targetLayer && this.lineasGroup) {
        this.lineasGroup.eachLayer(layer => {
          if (layer.getBounds && item.linea && item.linea.length > 0) {
            targetLayer = layer;
          }
        });
      }

      this.seleccionarObraEnMapa(item, targetLayer);

      if (targetLayer) {
        setTimeout(() => targetLayer.openPopup(), 400);
      }

      const mapElem = document.getElementById('mapaObras');
      if (mapElem) {
        mapElem.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 200);
  },

  renderizarTabla() {
    const tbody = document.getElementById('tablaObrasBody');
    const infoPaginacion = document.getElementById('obraInfoPaginacion');
    const btnAnt = document.getElementById('obraBtnPaginacionAnt');
    const btnSig = document.getElementById('obraBtnPaginacionSig');

    if (!tbody) return;

    this.poblarSelectores();

    const total = this.itemsFiltrados.length;
    this.paginacion.totalPaginas = Math.ceil(total / this.paginacion.porPagina) || 1;

    if (this.paginacion.paginaActual > this.paginacion.totalPaginas) {
      this.paginacion.paginaActual = this.paginacion.totalPaginas;
    }
    if (this.paginacion.paginaActual < 1) {
      this.paginacion.paginaActual = 1;
    }

    const inicio = (this.paginacion.paginaActual - 1) * this.paginacion.porPagina;
    const fin = Math.min(inicio + this.paginacion.porPagina, total);
    const itemsPagina = this.itemsFiltrados.slice(inicio, fin);

    if (infoPaginacion) {
      infoPaginacion.innerText = total > 0 ? `Mostrando ${inicio + 1} a ${fin} de ${total.toLocaleString('es-MX')} proyectos` : 'Sin proyectos encontrados';
    }

    if (btnAnt) btnAnt.disabled = this.paginacion.paginaActual <= 1;
    if (btnSig) btnSig.disabled = this.paginacion.paginaActual >= this.paginacion.totalPaginas;

    if (itemsPagina.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7" class="p-8 text-center text-slate-400 text-xs">
            <i data-lucide="folder-search" class="w-8 h-8 mx-auto mb-2 text-slate-300"></i>
            No se encontraron proyectos con los filtros seleccionados.<br>
            <button onclick="ObrasApp.limpiarFiltros()" class="mt-2 text-brand-navy font-bold hover:underline cursor-pointer">Restablecer filtros</button>
          </td>
        </tr>
      `;
      return;
    }

    let html = '';
    itemsPagina.forEach(item => {
      const infoRubro = this.iconosRubro[item.rubro] || { color: '#009FB9', bg: '#ECFEFF' };
      const esTramo = item.tipoGeom === 'LineString';

      html += `
        <tr class="hover:bg-slate-50/80 transition-colors duration-150 text-xs border-b border-slate-100 group">
          <td class="px-3.5 py-3 font-mono text-[11px] text-slate-500 font-bold whitespace-nowrap">
            <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700">${item.anio}</span>
          </td>
          <td class="px-3.5 py-3">
            <div class="font-bold text-slate-900 group-hover:text-brand-navy transition">${item.nombre}</div>
            <div class="text-[11px] text-slate-400 font-mono mt-0.5 truncate max-w-[280px]" title="${item.clave}">${item.clave}</div>
          </td>
          <td class="px-3.5 py-3 whitespace-nowrap">
            <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold" style="color: ${infoRubro.color}; background-color: ${infoRubro.bg}; border: 1px solid ${infoRubro.color}30">
              <span class="w-1.5 h-1.5 rounded-full" style="background-color: ${infoRubro.color}"></span>
              ${item.rubro}
            </span>
          </td>
          <td class="px-3.5 py-3 whitespace-nowrap font-bold ${item.monto > 0 ? 'text-brand-navy' : 'text-slate-400 font-normal italic'}">
            ${item.monto > 0 ? this.formatearMoneda(item.monto) : 'Por determinar'}
          </td>
          <td class="px-3.5 py-3 text-slate-600 truncate max-w-[160px]" title="${item.colonia}">
            ${item.colonia || 'Aguascalientes'}
          </td>
          <td class="px-3.5 py-3 whitespace-nowrap">
            <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${esTramo ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-blue-50 text-brand-navy border border-blue-100'}">
              <i data-lucide="${esTramo ? 'route' : 'map-pin'}" class="w-3 h-3"></i>
              ${esTramo ? 'Tramo Vial' : 'Punto'}
            </span>
          </td>
          <td class="px-3.5 py-3 whitespace-nowrap text-right space-x-1">
            <button onclick="ObrasApp.centrarEnMapa(${item.id})" class="px-2.5 py-1 bg-white hover:bg-slate-100 text-brand-navy font-bold rounded-lg border border-slate-200 shadow-sm transition inline-flex items-center gap-1 text-[11px] cursor-pointer" title="Ubicar en Mapa">
              <i data-lucide="map" class="w-3.5 h-3.5 text-brand-cyan"></i>
              <span class="hidden sm:inline">Mapa</span>
            </button>
            <button onclick="ObrasApp.abrirFicha(${item.id})" class="px-2.5 py-1 bg-brand-navy hover:bg-blue-900 text-white font-bold rounded-lg shadow-sm transition inline-flex items-center gap-1 text-[11px] cursor-pointer" title="Ver Ficha Técnica">
              <i data-lucide="file-text" class="w-3.5 h-3.5"></i>
              <span>Ficha</span>
            </button>
          </td>
        </tr>
      `;
    });

    tbody.innerHTML = html;
  },

  paginaAnterior() {
    if (this.paginacion.paginaActual > 1) {
      this.paginacion.paginaActual--;
      this.renderizarTabla();
      if (window.lucide) lucide.createIcons();
    }
  },

  paginaSiguiente() {
    if (this.paginacion.paginaActual < this.paginacion.totalPaginas) {
      this.paginacion.paginaActual++;
      this.renderizarTabla();
      if (window.lucide) lucide.createIcons();
    }
  },

  generarDesgloseInversion(item) {
    if (!item.monto || item.monto <= 0) {
      return `
        <div class="p-4 bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-500 italic flex items-center gap-2">
          <i data-lucide="info" class="w-4 h-4 text-slate-400 shrink-0"></i>
          <span>Esta obra no cuenta con un importe numérico específico desglosado en el registro origen (ejecución directa permanente o proyecto PDM).</span>
        </div>
      `;
    }

    const total = item.monto;
    const subtotal = Math.round((total / 1.16) * 100) / 100;
    const iva = Math.round((total - subtotal) * 100) / 100;
    const cincoAlMillar = Math.round((subtotal * 0.005) * 100) / 100;

    const clave = (item.clave || '').toUpperCase();
    let fuenteNombre = 'Fondo Municipal / PAOP';
    let fuenteTipo = 'Recursos Presupuestales del Municipio de Aguascalientes';
    let fuenteDesc = 'Recursos autorizados para la modernización, mantenimiento preventivo y correctivo de la infraestructura urbana de la capital.';
    let fuentePorcentaje = '100% Aportación Municipal';

    if (clave.includes('FISMDF') || clave.includes('FAISMUN')) {
      fuenteNombre = 'FISMDF / FAISMUN (Ramo 33 Federal)';
      fuenteTipo = 'Fondo de Aportaciones para la Infraestructura Social Municipal';
      fuenteDesc = 'Recursos federales etiquetados para combatir el rezago social y la marginación urbana, focalizados en redes de agua potable, alcantarillado, drenaje, electrificación, pavimentación y equipamiento comunitario prioritario.';
      fuentePorcentaje = '100% Recursos Federales';
    } else if (clave.includes('FORTAMUNDF')) {
      fuenteNombre = 'FORTAMUNDF (Ramo 33 Federal)';
      fuenteTipo = 'Fondo de Aportaciones para el Fortalecimiento Municipal';
      fuenteDesc = 'Recursos federales destinados prioritariamente al fortalecimiento de la seguridad pública municipal, parque vehicular policial, equipamiento táctico, bomberos, protección civil y capacitación operativa.';
      fuentePorcentaje = '100% Recursos Federales';
    } else if (clave.includes('PDM')) {
      fuenteNombre = 'PDM (Programa Directo Municipal)';
      fuenteTipo = 'Recursos Fiscales Propios y Participaciones Municipales';
      fuenteDesc = 'Presupuesto directo del H. Ayuntamiento de Aguascalientes destinado a la conservación, bacheo y pavimentación, mantenimiento de vialidades, alumbrado y mejoramiento de la imagen urbana.';
      fuentePorcentaje = '100% Recursos Municipales';
    } else if (clave.includes('SEDESOM')) {
      fuenteNombre = 'SEDESOM (Desarrollo Social Municipal)';
      fuenteTipo = 'Programa de Asistencia Social y Equipamiento de Vivienda';
      fuenteDesc = 'Asignación orientada a dignificar la vivienda de familias vulnerables con paquetes de calentadores solares, cuartos adicionales y apoyos comunitarios directos.';
      fuentePorcentaje = '100% Recursos de Desarrollo Social';
    }

    const esPub = (typeof window.esAccesoPublico === 'function') && window.esAccesoPublico();
    if (esPub) {
      return `
        <div class="bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 text-white rounded-2xl p-4 sm:p-5 shadow-lg border border-slate-700">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span class="text-[10px] font-bold text-cyan-400 uppercase tracking-wider block">Inversión Total Contratada / Autorizada</span>
              <div class="text-2xl sm:text-3xl font-black text-white font-display mt-0.5 tracking-tight">${this.formatearMonedaCompleta(total)}</div>
            </div>
            <div class="text-right">
              <span class="px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 inline-block">
                ${fuentePorcentaje}
              </span>
              <span class="text-[10px] text-slate-400 block mt-1 font-mono">${clave}</span>
            </div>
          </div>
        </div>
      `;
    }

    let partidas = [];
    const rubro = item.rubro || '';

    if (rubro.includes('Vialidad')) {
      partidas = [
        { nombre: 'Preliminares, Trazo, Demoliciones y Fresado', pct: 4.5, desc: 'Corte con disco diamantado, demolición de carpetas agotadas, escarpado de terreno y acarreo de materiales a tiro oficial.' },
        { nombre: 'Superficie de Rodamiento (Asfalto / Concreto Hidráulico)', pct: 70.0, desc: 'Suministro, tendido y compactación de mezcla asfáltica en caliente de granulometría densa o losas de concreto premezclado MR-45.' },
        { nombre: 'Guarniciones, Banquetas y Rampas de Accesibilidad', pct: 12.5, desc: 'Albañilería de banquetas peatonales con diseño universal, rampas para personas con discapacidad y guarniciones de concreto.' },
        { nombre: 'Obras Complementarias y Nivelación de Pozos', pct: 5.0, desc: 'Renivelación de brocales de pozos de visita, cajas de válvulas y restitución de descargas domiciliarias en rasante.' },
        { nombre: 'Señalización Vial Horizontal y Vertical', pct: 4.5, desc: 'Pintura termoplástica reflectante, líneas de carril, pasos peatonales tipo cebra, vialetas solares y señalética reglamentaria.' },
        { nombre: 'Limpieza General y Entrega de Obra', pct: 3.5, desc: 'Acarreo de escombros, barrido mecánico y fino de calzada y acondicionamiento final de la vía pública para apertura segura.' }
      ];
    } else if (rubro.includes('Agua')) {
      partidas = [
        { nombre: 'Excavación en Zanja y Cama de Apoyo', pct: 15.0, desc: 'Apertura mecánica de zanjas, afine de fondo y colocación de cama de arena o material granular para protección de tuberías.' },
        { nombre: 'Suministro e Instalación de Redes Hidrosanitarias', pct: 55.0, desc: 'Tendido de tuberías de alta densidad (PEAD/PVC), interconexiones a tanques/pozos, tomas domiciliarias y descargas.' },
        { nombre: 'Cajas de Válvulas, Accesorios y Pruebas Hidráulicas', pct: 15.0, desc: 'Construcción de cajas de válvulas de seccionamiento, piezas especiales de fierro fundido y pruebas de presión y hermeticidad.' },
        { nombre: 'Relleno Compactado y Reposición de Pavimento', pct: 15.0, desc: 'Relleno por capas compactadas al 95% Proctor y bacheo o restitución definitiva del pavimento sobre la traza de la zanja.' }
      ];
    } else if (rubro.includes('Espacios')) {
      partidas = [
        { nombre: 'Terracerías y Preparación del Sitio', pct: 15.0, desc: 'Despalme, nivelación de plataformas, demoliciones previas y conformación de terreno para áreas deportivas y recreativas.' },
        { nombre: 'Construcción de Firmes, Canchas y Techumbres', pct: 50.0, desc: 'Losas de concreto reforzado, trotapistas amortiguadas, pasto sintético, muros de contención y estructuras metálicas de techumbre.' },
        { nombre: 'Equipamiento Recreativo y Mobiliario Urbano', pct: 25.0, desc: 'Suministro e instalación de módulos lúdicos infantiles, ejercitadores al aire libre, bancas antivandálicas y botes separadores.' },
        { nombre: 'Iluminación y Obras Complementarias', pct: 10.0, desc: 'Instalación de luminarias LED, andadores peatonales interiores, áreas ajardinadas sustentables y señalética de uso.' }
      ];
    } else if (rubro.includes('Alumbrado')) {
      partidas = [
        { nombre: 'Postes Metálicos y Cimentaciones', pct: 30.0, desc: 'Excavación, colado de basamentos de concreto armado y anclaje de postes cónicos de acero galvanizado.' },
        { nombre: 'Canalizaciones y Cableado Subterráneo', pct: 35.0, desc: 'Tubería conduit de alta resistencia, tendido de cable de cobre THW-LS normado y registros de paso con tapas de concreto.' },
        { nombre: 'Luminarias LED de Alta Eficiencia y Fotoceldas', pct: 30.0, desc: 'Suministro y montaje de luminarias LED certificadas de alta luminosidad y fotoceldas electrónicas de encendido automático.' },
        { nombre: 'Interconexión a Red y Pruebas de Carga', pct: 5.0, desc: 'Conexión a la red de distribución eléctrica, balanceo de fases en circuitos y pruebas operativas de iluminación nocturna.' }
      ];
    } else if (rubro.includes('Edificación')) {
      partidas = [
        { nombre: 'Cimentación, Estructuras o Suministro Principal', pct: 65.0, desc: 'Cimentaciones corridas, zapatas, muros de carga para cuartos adicionales, o adquisición directa de unidades y equipamiento.' },
        { nombre: 'Albañilería, Acabados e Impermeabilización', pct: 20.0, desc: 'Mampostería de block/tabique, losas de entrepiso y azotea, aplanados de mortero, pintura de alta duración e impermeabilizante.' },
        { nombre: 'Instalaciones, Cancelería y Accesorios', pct: 15.0, desc: 'Redes hidrosanitarias y eléctricas interiores, puertas, ventanas, aditamentos de seguridad policial o calentadores solares.' }
      ];
    } else {
      partidas = [
        { nombre: 'Ejecución Directa de Obras y Suministros', pct: 75.0, desc: 'Materiales certificados, equipo y mano de obra calificada aplicados directamente a partidas de mantenimiento de infraestructura.' },
        { nombre: 'Supervisión Técnica, Peritajes y Dictámenes', pct: 15.0, desc: 'Servicios profesionales de verificación normativa, estudios topográficos, de mecánica de suelos y validación técnica en campo.' },
        { nombre: 'Logística, Señalización Preventiva y Cierre', pct: 10.0, desc: 'Acarreos, protección ciudadana durante la ejecución, dispositivos de seguridad vial temporal y entrega de acta finiquito.' }
      ];
    }

    return `
      <div class="space-y-4">
        <!-- Tarjeta Principal de Resumen Financiero -->
        <div class="bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 text-white rounded-2xl p-4 sm:p-5 shadow-lg border border-slate-700">
          <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div>
              <span class="text-[10px] font-bold text-cyan-400 uppercase tracking-wider block">Inversión Total Contratada / Autorizada</span>
              <div class="text-2xl sm:text-3xl font-black text-white font-display mt-0.5 tracking-tight">${this.formatearMonedaCompleta(total)}</div>
            </div>
            <div class="text-right">
              <span class="px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 inline-block">
                ${fuentePorcentaje}
              </span>
              <span class="text-[10px] text-slate-400 block mt-1 font-mono">${clave}</span>
            </div>
          </div>

          <!-- Componentes Clave: Subtotal + IVA + 5 al Millar -->
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3.5 text-xs">
            <div class="bg-white/5 rounded-xl p-3 border border-white/10 backdrop-blur-xs">
              <div class="flex items-center justify-between gap-1 text-[10px] text-slate-400 uppercase font-bold">
                <span>Costo Directo (Subtotal)</span>
                <span class="text-cyan-300 font-mono">86.21%</span>
              </div>
              <div class="text-base font-black text-cyan-300 mt-1">${this.formatearMonedaCompleta(subtotal)}</div>
              <p class="text-[10px] text-slate-300 mt-1 leading-snug">Importe neto de materiales, maquinaria y mano de obra antes de impuestos.</p>
            </div>

            <div class="bg-white/5 rounded-xl p-3 border border-white/10 backdrop-blur-xs">
              <div class="flex items-center justify-between gap-1 text-[10px] text-slate-400 uppercase font-bold">
                <span>I.V.A. (16%)</span>
                <span class="text-amber-300 font-mono">13.79%</span>
              </div>
              <div class="text-base font-black text-amber-300 mt-1">${this.formatearMonedaCompleta(iva)}</div>
              <p class="text-[10px] text-slate-300 mt-1 leading-snug">Impuesto al Valor Agregado fiscal trasladado conforme a la ley del SAT.</p>
            </div>

            <div class="bg-white/5 rounded-xl p-3 border border-white/10 backdrop-blur-xs">
              <div class="flex items-center justify-between gap-1 text-[10px] text-slate-400 uppercase font-bold">
                <span>5 al Millar (Auditoría)</span>
                <span class="text-emerald-300 font-mono">0.50%</span>
              </div>
              <div class="text-base font-black text-emerald-300 mt-1">${this.formatearMonedaCompleta(cincoAlMillar)}</div>
              <p class="text-[10px] text-slate-300 mt-1 leading-snug">Retención normativa para control de calidad, supervisión y fiscalización.</p>
            </div>
          </div>
        </div>

        <!-- Fuente de Financiamiento -->
        <div class="bg-sky-50/70 border border-sky-200/90 rounded-2xl p-4 text-xs space-y-1.5">
          <div class="flex items-center gap-2">
            <span class="w-2 h-2 rounded-full bg-brand-navy"></span>
            <span class="font-extrabold text-brand-navy uppercase tracking-wider text-[11px]">Origen y Fuente de Financiamiento:</span>
            <span class="font-bold text-sky-900">${fuenteNombre}</span>
          </div>
          <p class="text-[11px] text-slate-700 leading-relaxed font-sans pl-4">
            <strong>${fuenteTipo}:</strong> ${fuenteDesc}
          </p>
        </div>

        <!-- Tabla de Desglose de Cantidades y Descripciones -->
        <div class="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
          <div class="bg-slate-50 px-4 py-2.5 border-b border-slate-200 flex items-center justify-between">
            <span class="text-xs font-black text-slate-800 uppercase tracking-wider font-display flex items-center gap-1.5">
              <i data-lucide="layers" class="w-4 h-4 text-brand-cyan"></i>
              Desglose Técnico y Presupuestal por Concepto
            </span>
            <span class="text-[11px] font-bold text-slate-500">Base: Subtotal Obra Directa</span>
          </div>

          <div class="divide-y divide-slate-100 text-xs">
            ${partidas.map(p => {
              const montoPartida = Math.round((subtotal * (p.pct / 100)) * 100) / 100;
              return `
                <div class="p-3.5 hover:bg-slate-50/80 transition-colors">
                  <div class="flex flex-wrap items-baseline justify-between gap-2">
                    <div class="font-bold text-slate-900 flex items-center gap-2">
                      <span class="w-1.5 h-1.5 rounded-full bg-brand-cyan"></span>
                      <span>${p.nombre}</span>
                    </div>
                    <div class="flex items-baseline gap-2">
                      <span class="font-mono font-bold text-brand-navy">${this.formatearMonedaCompleta(montoPartida)}</span>
                      <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-mono text-[10px] font-bold">${p.pct.toFixed(1)}%</span>
                    </div>
                  </div>
                  <p class="text-[11px] text-slate-500 mt-1 pl-3.5 leading-snug">${p.desc}</p>
                </div>
              `;
            }).join('')}
          </div>

          <!-- Totalizador al pie de la tabla -->
          <div class="bg-slate-50/90 px-4 py-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
            <span class="text-slate-700">Total de Inversión Asignada (Subtotal + IVA):</span>
            <span class="text-brand-navy font-black text-sm">${this.formatearMonedaCompleta(total)}</span>
          </div>
        </div>
      </div>
    `;
  },

  getGaleriaObra(item) {
    if (!item) return [];
    const seen = new Set();
    const out = [];
    const pushPic = (src, label, stage) => {
      if (!src || seen.has(src)) return;
      seen.add(src);
      out.push({ src, label, stage });
    };

    if (Array.isArray(item.fotos_inicio) && item.fotos_inicio.length > 0) {
      item.fotos_inicio.forEach(p => pushPic(p.src, p.label || 'Inicio de Obra', 'ini'));
    } else if (item.foto_inicio) {
      pushPic(item.foto_inicio, item.foto_inicio_label || 'Inicio de Obra', 'ini');
    }

    if (Array.isArray(item.fotos_final) && item.fotos_final.length > 0) {
      item.fotos_final.forEach(p => pushPic(p.src, p.label || 'Obra Terminada (Final)', 'fin'));
    } else if (item.foto_final || item.foto) {
      pushPic(item.foto_final || item.foto, item.foto_final_label || 'Evidencia Final', 'fin');
    }

    return out;
  },

  ensureFotoLightboxDom() {
    let lb = document.getElementById('obraFotoLightbox');
    if (lb) return lb;
    lb = document.createElement('div');
    lb.id = 'obraFotoLightbox';
    lb.className = 'fixed inset-0 z-[9999] hidden bg-slate-950/92 backdrop-blur-md flex flex-col justify-between p-3 sm:p-5 select-none';
    lb.innerHTML = `
      <div class="flex items-center justify-between gap-3 text-white max-w-6xl w-full mx-auto">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span id="lbStageBadge" class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-600 text-white shadow"></span>
            <span id="lbCounter" class="text-xs font-bold text-slate-300"></span>
            <span id="lbContrato" class="text-[11px] font-mono text-cyan-300 hidden sm:inline"></span>
          </div>
          <h3 id="lbTitle" class="text-sm sm:text-base font-bold text-white truncate mt-1"></h3>
        </div>
        <button type="button" onclick="ObrasApp.cerrarFotoLightbox()" class="shrink-0 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition cursor-pointer" title="Cerrar (Esc)">
          <span class="text-xl leading-none font-bold">&times;</span>
        </button>
      </div>

      <div class="relative flex-1 flex items-center justify-center my-2 min-h-0 max-w-6xl w-full mx-auto" onclick="if(event.target===this) ObrasApp.cerrarFotoLightbox()">
        <button id="lbBtnPrev" type="button" onclick="ObrasApp.navegarFotoLightbox(-1)" class="absolute left-1 sm:left-3 z-10 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center text-2xl font-bold shadow-lg border border-white/15 transition cursor-pointer" title="Anterior">&#8249;</button>
        <img id="lbImg" src="" alt="Evidencia fotográfica" class="max-w-[92vw] sm:max-w-[82vw] max-h-[68vh] sm:max-h-[72vh] object-contain rounded-xl shadow-2xl border border-white/10 bg-slate-900" />
        <button id="lbBtnNext" type="button" onclick="ObrasApp.navegarFotoLightbox(1)" class="absolute right-1 sm:right-3 z-10 w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-black/60 hover:bg-black/85 text-white flex items-center justify-center text-2xl font-bold shadow-lg border border-white/15 transition cursor-pointer" title="Siguiente">&#8250;</button>
      </div>

      <div id="lbThumbs" class="flex items-center gap-2 overflow-x-auto py-1.5 px-2 max-w-5xl mx-auto w-full justify-start sm:justify-center"></div>
    `;
    document.body.appendChild(lb);

    document.addEventListener('keydown', (e) => {
      const box = document.getElementById('obraFotoLightbox');
      if (!box || box.classList.contains('hidden')) return;
      if (e.key === 'Escape') ObrasApp.cerrarFotoLightbox();
      else if (e.key === 'ArrowLeft') ObrasApp.navegarFotoLightbox(-1);
      else if (e.key === 'ArrowRight') ObrasApp.navegarFotoLightbox(1);
    });
    return lb;
  },

  abrirFotoLightbox(obraId, idx = 0) {
    const item = (this.items || window.OBRAS_DATA || []).find(o => o.id === obraId);
    if (!item) return;
    const gallery = this.getGaleriaObra(item);
    if (gallery.length === 0) return;

    this._lbState = {
      obraId,
      item,
      gallery,
      idx: Math.max(0, Math.min(idx, gallery.length - 1))
    };
    this.ensureFotoLightboxDom();
    this.renderFotoLightbox();
    document.getElementById('obraFotoLightbox').classList.remove('hidden');
  },

  cerrarFotoLightbox() {
    const lb = document.getElementById('obraFotoLightbox');
    if (lb) lb.classList.add('hidden');
  },

  navegarFotoLightbox(delta) {
    if (!this._lbState || !this._lbState.gallery.length) return;
    const n = this._lbState.gallery.length;
    this._lbState.idx = (this._lbState.idx + delta + n) % n;
    this.renderFotoLightbox();
  },

  irFotoLightbox(idx) {
    if (!this._lbState || !this._lbState.gallery.length) return;
    this._lbState.idx = Math.max(0, Math.min(idx, this._lbState.gallery.length - 1));
    this.renderFotoLightbox();
  },

  renderFotoLightbox() {
    const st = this._lbState;
    if (!st) return;
    const cur = st.gallery[st.idx];
    const badge = document.getElementById('lbStageBadge');
    badge.textContent = cur.label;
    badge.className = `px-2.5 py-0.5 rounded-full text-[11px] font-bold text-white shadow ${cur.stage === 'ini' ? 'bg-amber-600' : 'bg-emerald-600'}`;
    document.getElementById('lbCounter').textContent = `Foto ${st.idx + 1} de ${st.gallery.length}`;
    document.getElementById('lbContrato').textContent = st.item.clave || st.item.contrato || '';
    document.getElementById('lbTitle').textContent = st.item.nombre || 'Evidencia de Obra Pública';
    document.getElementById('lbImg').src = cur.src;

    const showNav = st.gallery.length > 1;
    document.getElementById('lbBtnPrev').style.display = showNav ? 'flex' : 'none';
    document.getElementById('lbBtnNext').style.display = showNav ? 'flex' : 'none';

    const thumbs = document.getElementById('lbThumbs');
    if (!showNav) {
      thumbs.innerHTML = '';
      thumbs.style.display = 'none';
    } else {
      thumbs.style.display = 'flex';
      thumbs.innerHTML = st.gallery.map((g, i) => `
        <button type="button" onclick="ObrasApp.irFotoLightbox(${i})" class="relative shrink-0 rounded-lg overflow-hidden border-2 transition cursor-pointer ${i === st.idx ? 'border-cyan-400 scale-105 shadow-lg' : 'border-white/20 opacity-65 hover:opacity-100'}">
          <img src="${g.src}" alt="${g.label}" class="w-16 h-11 sm:w-20 sm:h-12 object-cover" loading="lazy" />
          <span class="absolute bottom-0.5 left-0.5 w-2 h-2 rounded-full ${g.stage === 'ini' ? 'bg-amber-400' : 'bg-emerald-400'}"></span>
        </button>
      `).join('');
    }
  },

  getCoordsObra(item) {
    if (!item) return { lat: 0, lng: 0 };
    let lat = Number(item.lat), lng = Number(item.lng);
    if ((!lat || !lng) && Array.isArray(item.linea) && item.linea.length > 0) {
      const mid = item.linea[Math.floor(item.linea.length / 2)];
      if (mid && mid.length >= 2) { lat = Number(mid[0]); lng = Number(mid[1]); }
    }
    return { lat, lng };
  },

  ensureMapaLightboxDom() {
    let lb = document.getElementById('obraMapaLightbox');
    if (lb) return lb;
    lb = document.createElement('div');
    lb.id = 'obraMapaLightbox';
    lb.className = 'fixed inset-0 z-[9999] hidden bg-slate-950/92 backdrop-blur-md flex flex-col justify-between p-3 sm:p-5 select-none';
    lb.innerHTML = `
      <div class="flex items-center justify-between gap-3 text-white max-w-6xl w-full mx-auto">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-cyan-600 text-white shadow">Google Maps Actual</span>
            <span id="mpLbCoords" class="text-xs font-mono text-cyan-300"></span>
            <span id="mpLbContrato" class="text-[11px] font-mono text-slate-300 hidden sm:inline"></span>
          </div>
          <h3 id="mpLbTitle" class="text-sm sm:text-base font-bold text-white truncate mt-1"></h3>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <a id="mpLbExtLink" href="#" target="_blank" rel="noopener" class="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold transition hidden sm:flex items-center gap-1.5">
            <span>Abrir en Google Maps</span>
          </a>
          <button type="button" onclick="ObrasApp.cerrarMapaAmpliadoLightbox()" class="w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition cursor-pointer" title="Cerrar (Esc)">
            <span class="text-xl leading-none font-bold">&times;</span>
          </button>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-center gap-2 my-2 max-w-6xl w-full mx-auto" id="mpLbTabs"></div>

      <div class="relative flex-1 min-h-0 max-w-6xl w-full mx-auto rounded-2xl overflow-hidden border border-white/15 bg-slate-900 shadow-2xl">
        <iframe id="mpLbIframe" src="about:blank" class="w-full h-full border-0" loading="lazy" allowfullscreen title="Vista ampliada de Google Maps"></iframe>
      </div>
    `;
    document.body.appendChild(lb);

    document.addEventListener('keydown', (e) => {
      const box = document.getElementById('obraMapaLightbox');
      if (!box || box.classList.contains('hidden')) return;
      if (e.key === 'Escape') ObrasApp.cerrarMapaAmpliadoLightbox();
      else if (e.key === 'ArrowLeft' && this._mpLbState) ObrasApp.seleccionarVistaMapaLightbox((this._mpLbState.idx + 3) % 4);
      else if (e.key === 'ArrowRight' && this._mpLbState) ObrasApp.seleccionarVistaMapaLightbox((this._mpLbState.idx + 1) % 4);
    });
    return lb;
  },

  abrirMapaAmpliadoLightbox(obraId, tabIdx = 0) {
    const item = (this.items || window.OBRAS_DATA || []).find(o => o.id === obraId);
    if (!item) return;
    const { lat, lng } = this.getCoordsObra(item);
    if (!lat || !lng) return;

    const views = [
      { label: 'Vista Satelital HD', url: `https://maps.google.com/maps?q=${lat},${lng}&t=k&z=19&ie=UTF8&iwloc=&output=embed` },
      { label: 'Calle Frente (0°)', url: `https://www.google.com/maps?layer=c&cbll=${lat},${lng}&cbp=12,0,0,0,0&output=svembed` },
      { label: 'Calle Lateral (90°)', url: `https://www.google.com/maps?layer=c&cbll=${lat},${lng}&cbp=12,90,0,0,0&output=svembed` },
      { label: 'Calle Opuesta (180°)', url: `https://www.google.com/maps?layer=c&cbll=${lat},${lng}&cbp=12,180,0,0,0&output=svembed` }
    ];

    this._mpLbState = { item, lat, lng, views, idx: Math.max(0, Math.min(tabIdx, views.length - 1)) };
    this.ensureMapaLightboxDom();
    document.getElementById('mpLbCoords').textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
    document.getElementById('mpLbContrato').textContent = item.clave || item.contrato || '';
    document.getElementById('mpLbTitle').textContent = item.nombre || 'Vista Google Maps';
    document.getElementById('mpLbExtLink').href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`;
    this.seleccionarVistaMapaLightbox(this._mpLbState.idx);
    document.getElementById('obraMapaLightbox').classList.remove('hidden');
  },

  seleccionarVistaMapaLightbox(idx) {
    const st = this._mpLbState;
    if (!st) return;
    st.idx = Math.max(0, Math.min(idx, st.views.length - 1));
    const iframe = document.getElementById('mpLbIframe');
    if (iframe) iframe.src = st.views[st.idx].url;

    const tabsEl = document.getElementById('mpLbTabs');
    if (tabsEl) {
      tabsEl.innerHTML = st.views.map((v, i) => `
        <button type="button" onclick="ObrasApp.seleccionarVistaMapaLightbox(${i})" class="px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer border ${i === st.idx ? 'bg-cyan-500 text-white border-cyan-400 shadow' : 'bg-white/10 text-slate-200 border-white/15 hover:bg-white/20'}">
          ${v.label}
        </button>
      `).join('');
    }
  },

  cerrarMapaAmpliadoLightbox() {
    const lb = document.getElementById('obraMapaLightbox');
    if (lb) lb.classList.add('hidden');
    const iframe = document.getElementById('mpLbIframe');
    if (iframe) iframe.src = 'about:blank';
  },

  renderFotoObraHtml(item, esModal = false) {
    const infoRubro = this.iconosRubro[item.rubro] || { color: '#009FB9' };
    let lat = Number(item.lat), lng = Number(item.lng);
    if ((!lat || !lng) && Array.isArray(item.linea) && item.linea.length > 0) {
      const mid = item.linea[Math.floor(item.linea.length / 2)];
      if (mid && mid.length >= 2) { lat = Number(mid[0]); lng = Number(mid[1]); }
    }

    const gallery = this.getGaleriaObra(item);
    if (gallery.length > 0) {
      const iniPics = gallery.map((g, i) => ({ ...g, gIdx: i })).filter(g => g.stage === 'ini');
      const finPics = gallery.map((g, i) => ({ ...g, gIdx: i })).filter(g => g.stage === 'fin');

      if (!esModal) {
        if (iniPics.length > 0 && finPics.length > 0) {
          const pIni = iniPics[0];
          const pFin = finPics[0];
          const extraBtn = gallery.length > 2
            ? `<button type="button" onclick="ObrasApp.abrirFotoLightbox(${item.id}, 0)" class="mt-1 w-full py-1 px-2 bg-slate-100 hover:bg-slate-200 text-[#013954] text-[10px] font-bold rounded-md border border-slate-200 transition cursor-pointer flex items-center justify-center gap-1">Ver todas las fotos (${gallery.length}: ${iniPics.length} inicio · ${finPics.length} final)</button>`
            : '';
          return `
            <div class="mb-2 min-w-[244px]">
              <div class="grid grid-cols-2 gap-1.5">
                <div onclick="ObrasApp.abrirFotoLightbox(${item.id}, ${pIni.gIdx})" class="rounded-lg overflow-hidden border border-slate-200 bg-slate-100 relative group cursor-zoom-in">
                  <img src="${pIni.src}" alt="Inicio" class="w-full h-28 object-cover group-hover:scale-105 transition duration-300" loading="lazy" onerror="this.onerror=null; this.parentElement.style.display='none';">
                  <span class="absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[9px] bg-amber-600/90 text-white font-bold rounded-md shadow">Inicio (${iniPics.length})</span>
                </div>
                <div onclick="ObrasApp.abrirFotoLightbox(${item.id}, ${pFin.gIdx})" class="rounded-lg overflow-hidden border border-slate-200 bg-slate-100 relative group cursor-zoom-in">
                  <img src="${pFin.src}" alt="Final" class="w-full h-28 object-cover group-hover:scale-105 transition duration-300" loading="lazy" onerror="this.onerror=null; this.parentElement.style.display='none';">
                  <span class="absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[9px] bg-emerald-600/90 text-white font-bold rounded-md shadow">Final (${finPics.length})</span>
                </div>
              </div>
              ${extraBtn}
            </div>
          `;
        }
        const p0 = gallery[0];
        const badgeCls = p0.stage === 'ini' ? 'bg-amber-600/90' : 'bg-emerald-600/90';
        const extraBtn = gallery.length > 1
          ? `<button type="button" onclick="ObrasApp.abrirFotoLightbox(${item.id}, 0)" class="mt-1 w-full py-1 px-2 bg-slate-100 hover:bg-slate-200 text-[#013954] text-[10px] font-bold rounded-md border border-slate-200 transition cursor-pointer">Ver todas (${gallery.length} fotos)</button>`
          : '';
        return `
          <div class="mb-2 min-w-[236px]">
            <div onclick="ObrasApp.abrirFotoLightbox(${item.id}, 0)" class="rounded-lg overflow-hidden border border-slate-200 bg-slate-100 relative group cursor-zoom-in">
              <img src="${p0.src}" alt="${p0.label}" class="w-full h-32 object-cover group-hover:scale-105 transition duration-300" loading="lazy" onerror="this.onerror=null; this.parentElement.style.display='none';">
              <span class="absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[9px] ${badgeCls} text-white font-bold rounded-md shadow">${p0.label}${gallery.length > 1 ? ` (${gallery.length})` : ''}</span>
            </div>
            ${extraBtn}
          </div>
        `;
      }

      // Modal gallery: show ALL Inicio and ALL Final photos with click-to-enlarge Lightbox
      const renderModalGroup = (pics, title, dotCls, badgeBg, gridCols) => {
        if (pics.length === 0) return '';
        const hCls = pics.length === 1 ? 'h-52' : (pics.length === 2 ? 'h-44' : 'h-32');
        return `
          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <span class="w-2.5 h-2.5 rounded-full ${dotCls}"></span>
                <span class="text-xs font-black text-brand-navy uppercase tracking-wider font-display">${title}</span>
              </div>
              <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">${pics.length} ${pics.length === 1 ? 'foto' : 'fotos'} · Clic para ampliar</span>
            </div>
            <div class="grid ${gridCols} gap-2.5">
              ${pics.map((p, idx) => `
                <div onclick="ObrasApp.abrirFotoLightbox(${item.id}, ${p.gIdx})" class="rounded-xl overflow-hidden border border-slate-200 shadow-sm relative group bg-slate-100 cursor-zoom-in">
                  <img src="${p.src}" alt="${p.label} ${idx + 1}" class="w-full ${hCls} object-cover group-hover:scale-105 transition duration-300" loading="lazy" onerror="this.onerror=null; this.parentElement.style.display='none';">
                  <span class="absolute top-2 left-2 px-2 py-0.5 text-[10px] ${badgeBg} text-white font-bold rounded-md shadow backdrop-blur-sm">${p.label}${pics.length > 1 ? ` ${idx + 1}/${pics.length}` : ''}</span>
                  <span class="absolute bottom-2 right-2 px-2 py-1 bg-black/65 group-hover:bg-black text-white text-[10px] font-bold rounded-lg backdrop-blur-sm transition flex items-center gap-1">
                    <i data-lucide="maximize-2" class="w-3 h-3"></i>
                    <span>Ampliar</span>
                  </span>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      };

      // Clean compact 2-column side-by-side layout when exactly 1 Inicio + 1 Final exist
      if (iniPics.length === 1 && finPics.length === 1) {
        return `
          <div class="space-y-1.5">
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              ${[iniPics[0], finPics[0]].map(p => `
                <div onclick="ObrasApp.abrirFotoLightbox(${item.id}, ${p.gIdx})" class="rounded-2xl overflow-hidden border border-slate-200 shadow-md relative group bg-slate-100 cursor-zoom-in">
                  <img src="${p.src}" alt="${p.label}" class="w-full h-52 object-cover group-hover:scale-105 transition duration-500" loading="lazy" onerror="this.onerror=null; this.parentElement.style.display='none';">
                  <span class="absolute top-2.5 left-2.5 px-2.5 py-1 text-[11px] ${p.stage === 'ini' ? 'bg-amber-600/90' : 'bg-emerald-600/90'} text-white font-bold rounded-lg shadow backdrop-blur-sm">${p.label}</span>
                  <span class="absolute bottom-2.5 right-2.5 px-2.5 py-1 bg-black/70 group-hover:bg-black text-white text-[11px] font-bold rounded-lg backdrop-blur-sm transition flex items-center gap-1">
                    <i data-lucide="maximize-2" class="w-3 h-3"></i>
                    <span>Ampliar</span>
                  </span>
                </div>
              `).join('')}
            </div>
            <p class="text-[11px] text-slate-500 text-right font-medium">Haz clic en cualquier fotografía para verla en grande</p>
          </div>
        `;
      }

      const gridIni = iniPics.length === 1 ? 'grid-cols-1' : (iniPics.length === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4');
      const gridFin = finPics.length === 1 ? 'grid-cols-1' : (finPics.length === 2 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4');
      return `
        <div class="space-y-4">
          ${renderModalGroup(iniPics, 'Evidencias de Inicio / En Proceso', 'bg-amber-500', 'bg-amber-600/90', gridIni)}
          ${renderModalGroup(finPics, 'Evidencias de Terminación / Final', 'bg-emerald-500', 'bg-emerald-600/90', gridFin)}
        </div>
      `;
    }

    if (!lat || !lng || (lat === 0 && lng === 0)) return '';

    const z = 19;
    const n = Math.pow(2, z);
    const sinLat = Math.sin(lat * Math.PI / 180);
    const xPx = ((lng + 180) / 360) * n * 256;
    const yPx = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * n * 256;
    const cx = Math.floor(xPx / 256);
    const cy = Math.floor(yPx / 256);
    const offX = Math.round(xPx - cx * 256);
    const offY = Math.round(yPx - cy * 256);

    const cols = esModal ? (offX < 128 ? [-2, -1, 0, 1] : [-1, 0, 1, 2]) : (offX < 128 ? [-1, 0] : [0, 1]);
    const rows = offY < 128 ? [-1, 0] : [0, 1];
    const stageW = cols.length * 256;
    const stageH = rows.length * 256;
    const pinX = (-cols[0]) * 256 + offX;
    const pinY = (-rows[0]) * 256 + offY;

    let tilesHtml = '';
    rows.forEach(dr => {
      cols.forEach(dc => {
        tilesHtml += `<img src="https://mt1.google.com/vt/lyrs=y&x=${cx + dc}&y=${cy + dr}&z=${z}" alt="" style="width:256px;height:256px;display:block;pointer-events:none;" loading="lazy" referrerpolicy="no-referrer" />`;
      });
    });

    const svUrlFront = `https://www.google.com/maps?layer=c&cbll=${lat},${lng}&cbp=12,0,0,0,0&output=svembed`;
    const svUrlBack = `https://www.google.com/maps?layer=c&cbll=${lat},${lng}&cbp=12,180,0,0,0&output=svembed`;

    const renderSatCard = (cls, dotSz, pillTxt) => `
      <div onclick="ObrasApp.abrirMapaAmpliadoLightbox(${item.id}, 0)" class="${cls} cursor-zoom-in">
        <div style="position:absolute;width:${stageW}px;height:${stageH}px;left:calc(50% - ${pinX}px);top:calc(50% - ${pinY}px);display:grid;grid-template-columns:repeat(${cols.length},256px);grid-template-rows:repeat(${rows.length},256px);">
          ${tilesHtml}
        </div>
        <div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:10;pointer-events:none;">
          <span style="display:block;width:${dotSz}px;height:${dotSz}px;border-radius:9999px;background:${infoRubro.color};border:2.5px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.65);"></span>
        </div>
        <div style="position:absolute;inset:0;background:linear-gradient(to top,rgba(2,6,23,0.65) 0%,transparent 48%);pointer-events:none;z-index:10;"></div>
        <span class="absolute top-1.5 left-1.5 z-20 px-2 py-0.5 text-[10px] bg-slate-900/85 text-cyan-300 font-bold rounded-md shadow backdrop-blur-sm">${pillTxt}</span>
        ${esModal ? `<span class="absolute bottom-2 right-2 z-20 px-2 py-1 bg-black/70 hover:bg-black text-white text-[10px] font-bold rounded-lg backdrop-blur-sm flex items-center gap-1"><i data-lucide="maximize-2" class="w-3 h-3"></i><span>Ampliar</span></span>` : ''}
      </div>`;

    if (!esModal) {
      return `
        <div class="mb-2 min-w-[244px]">
          <div class="grid grid-cols-2 gap-1.5">
            ${renderSatCard('rounded-lg overflow-hidden border border-slate-200 bg-slate-900 relative h-28 select-none', 12, 'Satélite HD')}
            <div class="rounded-lg overflow-hidden border border-slate-200 bg-slate-900 relative h-28">
              <iframe src="${svUrlFront}" class="w-full h-full border-0 block" loading="lazy" title="Google Maps Calle Actual"></iframe>
              <span class="absolute top-1.5 left-1.5 px-1.5 py-0.5 text-[9px] bg-cyan-600/90 text-white font-bold rounded-md shadow pointer-events-none">Google Calle</span>
            </div>
          </div>
          <button type="button" onclick="ObrasApp.abrirMapaAmpliadoLightbox(${item.id}, 1)" class="mt-1 w-full py-1 px-2 bg-slate-100 hover:bg-slate-200 text-[#013954] text-[10px] font-bold rounded-md border border-slate-200 transition cursor-pointer flex items-center justify-center gap-1">Ampliar vistas Google Maps (Satélite y Calle 360°)</button>
        </div>
      `;
    }

    return `
      <div class="space-y-2">
        <div class="flex items-center justify-between gap-2 flex-wrap">
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full bg-cyan-500"></span>
            <span class="text-xs font-black text-brand-navy uppercase tracking-wider font-display">Vistas Actuales en Google Maps (Satélite + Nivel de Calle)</span>
          </div>
          <span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">Sin fotos de obra · Respaldo georreferenciado</span>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          ${renderSatCard('rounded-2xl overflow-hidden border border-slate-200 shadow-md relative bg-slate-900 h-48 select-none', 16, 'Satélite HD • ' + (item.colonia || 'Ags').toString().slice(0, 18))}
          <div class="rounded-2xl overflow-hidden border border-slate-200 shadow-md relative bg-slate-900 h-48">
            <iframe src="${svUrlFront}" class="w-full h-full border-0 block" loading="lazy" allowfullscreen title="Google Street View Norte"></iframe>
            <span class="absolute top-2 left-2 px-2 py-0.5 text-[10px] bg-cyan-600/90 text-white font-bold rounded-md shadow pointer-events-none">Google Calle (Vista 1)</span>
            <button type="button" onclick="ObrasApp.abrirMapaAmpliadoLightbox(${item.id}, 1)" class="absolute bottom-2 right-2 px-2.5 py-1 bg-black/75 hover:bg-black text-white text-[10px] font-bold rounded-lg backdrop-blur-sm transition flex items-center gap-1 cursor-pointer">
              <i data-lucide="maximize-2" class="w-3 h-3"></i>
              <span>Ampliar</span>
            </button>
          </div>
          <div class="rounded-2xl overflow-hidden border border-slate-200 shadow-md relative bg-slate-900 h-48">
            <iframe src="${svUrlBack}" class="w-full h-full border-0 block" loading="lazy" allowfullscreen title="Google Street View Sur"></iframe>
            <span class="absolute top-2 left-2 px-2 py-0.5 text-[10px] bg-cyan-600/90 text-white font-bold rounded-md shadow pointer-events-none">Google Calle (Vista 2)</span>
            <button type="button" onclick="ObrasApp.abrirMapaAmpliadoLightbox(${item.id}, 3)" class="absolute bottom-2 right-2 px-2.5 py-1 bg-black/75 hover:bg-black text-white text-[10px] font-bold rounded-lg backdrop-blur-sm transition flex items-center gap-1 cursor-pointer">
              <i data-lucide="maximize-2" class="w-3 h-3"></i>
              <span>Ampliar</span>
            </button>
          </div>
        </div>
        <p class="text-[11px] text-slate-500 text-right font-medium">Puedes recorrer las panorámicas 360° o hacer clic en «Ampliar» para ver 4 ángulos de Google Maps en grande</p>
      </div>
    `;
  },

  abrirFicha(id) {
    const item = (window.OBRAS_ITEMS || []).find(i => i.id === id);
    if (!item) return;

    const modal = document.getElementById('modalFichaObra');
    const contenedor = document.getElementById('modalFichaObraContenido');
    if (!modal || !contenedor) return;

    const infoRubro = this.iconosRubro[item.rubro] || { color: '#009FB9', bg: '#ECFEFF' };
    const googleMapsUrl = (item.lat && item.lng) ? `https://www.google.com/maps/search/?api=1&query=${item.lat},${item.lng}` : null;
    const streetViewUrl = (item.lat && item.lng) ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${item.lat},${item.lng}` : null;
    const dirUrl = (item.lat && item.lng) ? `https://www.google.com/maps/dir/?api=1&destination=${item.lat},${item.lng}` : null;
    const fichaFotoHtml = this.renderFotoObraHtml(item, true);
    const esPub = (typeof window.esAccesoPublico === 'function') && window.esAccesoPublico();

    contenedor.innerHTML = `
      <div class="space-y-5 font-sans">
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div class="flex items-center gap-2 flex-wrap">
            <span class="px-3 py-1 rounded-full text-xs font-bold text-white shadow-sm" style="background-color: ${infoRubro.color}">
              ${item.rubro}
            </span>
            <span class="px-2.5 py-1 bg-slate-100 text-slate-800 text-xs font-extrabold rounded-full">
              Año ${item.anio}
            </span>
            <span class="px-2.5 py-1 ${item.tipoGeom === 'LineString' ? 'bg-amber-100 text-amber-800 border border-amber-300' : 'bg-blue-100 text-brand-navy border border-blue-200'} text-xs font-bold rounded-full">
              ${item.tipoGeom === 'LineString' ? 'Tramo Vial / Línea' : 'Punto Georreferenciado'}
            </span>
            ${item.zap2026 ? `
              <span class="px-2.5 py-1 bg-emerald-100 text-emerald-800 border border-emerald-300 text-xs font-bold rounded-full">
                ZAP 2026: ${item.zap2026}
              </span>
            ` : ''}
          </div>
          <span class="text-xs font-mono font-bold text-slate-400">ID #${item.id}</span>
        </div>

        ${fichaFotoHtml}

        <div>
          <h3 class="text-lg font-black text-slate-900 leading-snug font-display">${item.nombre}</h3>
          <p class="text-xs text-slate-600 mt-2 bg-slate-50 p-3 rounded-xl border border-slate-200/80 leading-relaxed">${item.descripcion}</p>
        </div>

        ${item.resumen_tecnico ? `
          <div class="p-4 bg-gradient-to-br from-blue-50/90 via-sky-50/50 to-slate-50 rounded-2xl border border-blue-200/90 shadow-sm space-y-2.5">
            <div class="flex items-center justify-between gap-2 flex-wrap">
              <div class="flex items-center gap-2">
                <span class="w-2.5 h-2.5 rounded-full bg-brand-cyan animate-pulse"></span>
                <span class="text-xs font-black text-brand-navy uppercase tracking-wider font-display">Resumen Técnico de la Obra (Expediente Oficial ${item.anio})</span>
              </div>
              ${item.departamento ? `
                <span class="px-2.5 py-0.5 bg-blue-100 text-blue-900 text-[10px] font-bold rounded-full border border-blue-200">
                  ${item.departamento}
                </span>
              ` : ''}
            </div>
            <p class="text-xs text-slate-700 leading-relaxed text-justify font-sans bg-white/80 p-3.5 rounded-xl border border-blue-100/80 shadow-xs">
              ${item.resumen_tecnico}
            </p>
            ${(!esPub && (item.avance_fisico || item.avance_financiero || item.fecha_inicio)) ? `
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-[11px]">
                <div class="p-2.5 bg-white rounded-xl border border-slate-200/80 shadow-xs">
                  <span class="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Avance Físico</span>
                  <div class="flex items-center gap-1.5 mt-0.5">
                    <span class="w-2 h-2 rounded-full bg-emerald-500"></span>
                    <span class="font-black text-emerald-700 text-xs">${item.avance_fisico ? item.avance_fisico + '%' : '100%'}</span>
                  </div>
                </div>
                <div class="p-2.5 bg-white rounded-xl border border-slate-200/80 shadow-xs">
                  <span class="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Avance Financiero</span>
                  <div class="flex items-center gap-1.5 mt-0.5">
                    <span class="w-2 h-2 rounded-full bg-cyan-500"></span>
                    <span class="font-black text-brand-cyan text-xs">${item.avance_financiero ? item.avance_financiero + '%' : '100%'}</span>
                  </div>
                </div>
                <div class="p-2.5 bg-white rounded-xl border border-slate-200/80 col-span-2 shadow-xs">
                  <span class="text-[9px] font-bold text-slate-400 uppercase tracking-wider block">Periodo de Ejecución</span>
                  <span class="font-bold text-slate-800 text-xs mt-0.5 block">${(item.fecha_inicio && item.fecha_fin) ? `${item.fecha_inicio} al ${item.fecha_fin}` : (item.plazo_ejecucion || ('Ejercicio Fiscal ' + item.anio))}</span>
                </div>
              </div>
            ` : ''}
          </div>
        ` : ''}

        ${!esPub ? `
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          <div class="p-3 bg-gradient-to-br from-slate-50 to-blue-50/40 rounded-xl border border-slate-200">
            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Inversión Registrada</span>
            <span class="text-base font-black text-brand-navy mt-0.5 block">${this.formatearMonedaCompleta(item.monto)}</span>
          </div>
          <div class="p-3 bg-gradient-to-br from-emerald-50 to-teal-50/50 rounded-xl border border-emerald-200">
            <span class="text-[10px] font-bold text-emerald-700 uppercase tracking-wider block flex items-center gap-1">
              <i data-lucide="users" class="w-3.5 h-3.5"></i>
              <span>Número de Beneficiarios</span>
            </span>
            <span class="text-base font-black text-emerald-800 mt-0.5 block">${item.beneficiarios || 'Impacto Municipal'}</span>
            <span class="text-[10px] text-emerald-600 block mt-0.5 font-medium">${item.beneficiarios_directos ? `${item.beneficiarios_directos} directos` : 'Habitantes'}</span>
          </div>
          <div class="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Clave / Contrato</span>
            <span class="font-mono font-bold text-slate-800 mt-0.5 block truncate">${item.clave || 'No asignada'}</span>
          </div>
          <div class="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Colonia / Localidad</span>
            <span class="font-bold text-slate-800 mt-0.5 block truncate">${item.colonia || 'Municipio de Aguascalientes'}</span>
          </div>
          <div class="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Distrito Local</span>
            <span class="font-semibold text-slate-700 mt-0.5 block truncate">${item.distrito || 'Aguascalientes'}</span>
          </div>
          ${item.distancia ? `
            <div class="p-3 bg-amber-50/60 rounded-xl border border-amber-200">
              <span class="text-[10px] font-bold text-amber-700 uppercase tracking-wider block">Longitud de Tramo</span>
              <span class="font-bold text-amber-900 mt-0.5 block">${item.distancia}</span>
            </div>
          ` : ''}
          ${item.folio ? `
            <div class="p-3 bg-slate-50 rounded-xl border border-slate-200">
              <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Folio Atención Ciudadana</span>
              <span class="font-mono font-bold text-slate-800 mt-0.5 block truncate">${item.folio}</span>
            </div>
          ` : ''}
          ${item.peticion ? `
            <div class="p-3 bg-slate-50 rounded-xl border border-slate-200 sm:col-span-2">
              <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Petición / Solicitud</span>
              <span class="text-slate-700 mt-0.5 block leading-tight">${item.peticion}</span>
            </div>
          ` : ''}
          <div class="p-3 bg-slate-50 rounded-xl border border-slate-200">
            <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Fuente Oficial</span>
            <span class="font-medium text-slate-700 mt-0.5 block">${item.fuente}</span>
          </div>
        </div>

        <!-- Área de Influencia, Colonias Aledañas e Impacto Territorial -->
        <div class="p-4 bg-gradient-to-br from-slate-50 via-sky-50/20 to-blue-50/30 rounded-2xl border border-slate-200/90 shadow-sm space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap border-b border-slate-200 pb-2.5">
            <div class="flex items-center gap-2">
              <span class="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span class="text-xs font-black text-brand-navy uppercase tracking-wider font-display">Área de Influencia, Colonias Aledañas e Impacto Territorial</span>
            </div>
            <span class="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold rounded-full border border-emerald-200">
              ${item.cobertura_territorial || 'Cobertura Zonal'}
            </span>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <!-- Colonias Aledañas -->
            <div class="p-3 bg-white rounded-xl border border-slate-200/80 shadow-xs space-y-1.5">
              <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <i data-lucide="home" class="w-3.5 h-3.5 text-brand-navy"></i>
                <span>Colonias y Fraccionamientos Aledaños Beneficiados</span>
              </span>
              <div class="flex flex-wrap gap-1.5 pt-0.5">
                ${(item.colonias_aledanas && item.colonias_aledanas.length > 0) ? item.colonias_aledanas.map(col => `
                  <span class="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[11px] rounded-lg transition border border-slate-200/60">
                    ${col}
                  </span>
                `).join('') : `
                  <span class="px-2.5 py-1 bg-slate-100 text-slate-700 font-bold text-[11px] rounded-lg border border-slate-200/60">
                    ${item.colonia || 'Municipio de Aguascalientes'}
                  </span>
                `}
              </div>
              <p class="text-[10px] text-slate-500 pt-1">Comunidades colindantes con impacto positivo directo en conectividad y servicios.</p>
            </div>

            <!-- Secciones Censales e INE -->
            <div class="p-3 bg-white rounded-xl border border-slate-200/80 shadow-xs space-y-1.5">
              <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <i data-lucide="map" class="w-3.5 h-3.5 text-brand-navy"></i>
                <span>Secciones Censales e INE de Impacto Directo</span>
              </span>
              <div class="flex flex-wrap gap-1.5 pt-0.5">
                ${(item.secciones_impacto && item.secciones_impacto.length > 0) ? item.secciones_impacto.map(sec => `
                  <span class="px-2.5 py-1 bg-blue-50 text-brand-navy font-bold text-[11px] rounded-lg border border-blue-200/80">
                    ${sec}
                  </span>
                `).join('') : `
                  <span class="px-2.5 py-1 bg-blue-50 text-brand-navy font-bold text-[11px] rounded-lg border border-blue-200/80">
                    Sección Censal Oficial
                  </span>
                `}
                <span class="px-2 py-1 bg-slate-50 text-slate-600 text-[10px] font-medium rounded-lg">
                  Distrito ${item.distrito || 'Local'}
                </span>
              </div>
              <p class="text-[10px] text-slate-500 pt-1">Delimitación territorial oficial según marco geoestadístico INEGI / IMPLAN.</p>
            </div>

            <!-- Población y Número de Beneficiarios -->
            <div class="p-3 bg-white rounded-xl border border-slate-200/80 shadow-xs space-y-1.5">
              <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <i data-lucide="users" class="w-3.5 h-3.5 text-emerald-600"></i>
                <span>Población y Beneficiarios Estimados (INEGI 2020)</span>
              </span>
              <div class="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                <div class="p-2 bg-emerald-50/70 rounded-lg border border-emerald-200/70">
                  <span class="text-[9px] font-bold text-emerald-800 uppercase block">Beneficiarios Directos</span>
                  <span class="text-sm font-black text-emerald-700 block">${item.beneficiarios_directos || (item.poblacion_beneficiada ? item.poblacion_beneficiada.directa : 'N/D')}</span>
                </div>
                <div class="p-2 bg-sky-50/70 rounded-lg border border-sky-200/70">
                  <span class="text-[9px] font-bold text-sky-800 uppercase block">Beneficiarios Indirectos</span>
                  <span class="text-sm font-black text-brand-navy block">${item.beneficiarios_indirectos || (item.poblacion_beneficiada ? item.poblacion_beneficiada.indirecta : 'N/D')}</span>
                </div>
              </div>
              <div class="flex items-center justify-between text-[11px] font-bold text-slate-700 pt-1 px-1">
                <span>Total Impacto Social:</span>
                <span class="text-brand-navy font-black text-xs">${item.beneficiarios || (item.poblacion_beneficiada ? item.poblacion_beneficiada.total : 'Consolidado')}</span>
              </div>
            </div>

            <!-- Alineación con PDM y Beneficio Urbano -->
            <div class="p-3 bg-white rounded-xl border border-slate-200/80 shadow-xs space-y-1.5">
              <span class="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                <i data-lucide="target" class="w-3.5 h-3.5 text-brand-navy"></i>
                <span>Alineación Estratégica (Plan Municipal de Desarrollo)</span>
              </span>
              <div class="space-y-1 pt-0.5">
                <div class="text-[11px] font-bold text-slate-800">${item.eje_pdm || 'Eje 1: Ordenamiento Urbano y Dignificación Barrial'}</div>
                <div class="text-[10px] text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-100">
                  <span class="font-bold text-slate-700">Tipo de Beneficio: </span>${item.tipo_impacto || 'Dignificación del Entorno Urbano'}
                </div>
                <div class="text-[10px] text-slate-500 flex items-center justify-between pt-0.5">
                  <span>Plazo Estimado:</span>
                  <span class="font-bold text-slate-700">${item.plazo_ejecucion || '45 a 90 días naturales'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
        ` : ''}

        <!-- Inversión Total / Desglose Presupuestal -->
        <div class="space-y-2.5 pt-1">
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full bg-brand-cyan"></span>
            <span class="text-xs font-black text-brand-navy uppercase tracking-wider font-display">${esPub ? 'Inversión Total de la Obra' : 'Desglose Presupuestal y Financiero de la Cantidad Total'}</span>
          </div>
          ${this.generarDesgloseInversion(item)}
        </div>

        <!-- Exploración Visual y Fotográfica (Satélite HD + Street View 360°) -->
        ${(item.lat && item.lng && (item.lat !== 0 || item.lng !== 0)) ? `
          <div class="rounded-2xl overflow-hidden border border-slate-200 shadow-md bg-slate-900 text-white">
            <div class="px-4 py-3 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/80">
              <div class="flex items-center gap-2.5">
                <div class="w-8 h-8 rounded-xl bg-cyan-500/20 text-cyan-400 flex items-center justify-center border border-cyan-500/30">
                  <i data-lucide="camera" class="w-4 h-4"></i>
                </div>
                <div>
                  <h4 class="text-xs font-black text-white uppercase tracking-wider font-display">Exploración Visual de la Obra</h4>
                  <p class="text-[10px] text-slate-300">Fotografía satelital aérea en alta resolución y vista 360° a nivel de calle</p>
                </div>
              </div>
              <div class="flex items-center gap-2">
                <!-- Selector de Modo de Imagen -->
                <div class="flex flex-wrap items-center bg-slate-800/90 p-0.5 rounded-xl border border-slate-700">
                  <button id="btnFichaModoSatelite" onclick="ObrasApp.cambiarModoVisorFicha('satelite')" class="px-2.5 py-1 text-xs font-bold rounded-lg transition bg-cyan-500 text-white shadow-sm flex items-center gap-1 cursor-pointer">
                    <i data-lucide="satellite" class="w-3.5 h-3.5"></i>
                    <span>Satélite Ortofoto HD</span>
                  </button>
                  <button id="btnFichaModoStreetView" onclick="ObrasApp.cambiarModoVisorFicha('streetview')" class="px-2.5 py-1 text-xs font-bold rounded-lg transition text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer">
                    <i data-lucide="map-pin" class="w-3.5 h-3.5"></i>
                    <span>Google Maps Satélite</span>
                  </button>
                  <button id="btnFichaModoCalle360" onclick="ObrasApp.cambiarModoVisorFicha('calle360')" class="px-2.5 py-1 text-xs font-bold rounded-lg transition text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer">
                    <i data-lucide="eye" class="w-3.5 h-3.5"></i>
                    <span>Google Calle 360°</span>
                  </button>
                </div>
                ${streetViewUrl ? `
                  <a href="${streetViewUrl}" target="_blank" rel="noopener" class="px-2.5 py-1.5 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 text-xs font-bold rounded-xl transition flex items-center gap-1 border border-cyan-500/40" title="Abrir Street View 360° en Google Maps (busca toma más cercana)">
                    <i data-lucide="camera" class="w-3.5 h-3.5"></i>
                    <span>Street View 360°</span>
                  </a>
                ` : ''}
              </div>
            </div>

            <!-- Contenedor Satélite HD (Foto Aérea Real Garantizada para el 100% de las obras) -->
            <div id="contenedorVistaSatelital" class="relative w-full h-72 bg-slate-950">
              <div id="miniMapaSatelitalFicha" class="w-full h-full"></div>
              <div class="absolute top-2 left-2 z-[400] bg-slate-900/85 backdrop-blur-sm px-2.5 py-1 rounded-lg text-[10px] font-bold text-cyan-300 border border-slate-700/80 flex items-center gap-1.5 shadow">
                <span class="w-2 h-2 rounded-full bg-cyan-400 animate-pulse"></span>
                <span>Fotografía Aérea Satelital HD • Cobertura 100% Garantizada</span>
              </div>
            </div>

            <!-- Contenedor Google Maps Satelital (Garantizado sin pantallas negras) -->
            <div id="contenedorVistaStreetView" class="relative w-full h-72 bg-slate-950 hidden">
              <iframe
                id="iframeStreetViewFicha"
                src="https://maps.google.com/maps?q=${item.lat},${item.lng}&t=k&z=17&ie=UTF8&iwloc=&output=embed"
                class="w-full h-full border-0"
                loading="lazy"
                allowfullscreen
                title="Google Maps Satelital">
              </iframe>
              <div class="absolute bottom-2 left-2 right-2 bg-slate-900/95 backdrop-blur-sm p-2 rounded-lg text-[10px] text-slate-300 flex items-center justify-between border border-slate-700/60 z-10">
                <span class="flex items-center gap-1.5">
                  <i data-lucide="satellite" class="w-3.5 h-3.5 text-cyan-400"></i>
                  <span>Vista Satelital Oficial Google Maps centrada en las coordenadas de la obra.</span>
                </span>
                ${streetViewUrl ? `
                  <a href="${streetViewUrl}" target="_blank" rel="noopener" class="px-2.5 py-1 bg-cyan-500 hover:bg-cyan-600 text-white rounded font-bold cursor-pointer shrink-0 ml-2 flex items-center gap-1 shadow-sm">
                    <i data-lucide="external-link" class="w-3 h-3"></i>
                    <span>Abrir Panorámica 360°</span>
                  </a>
                ` : ''}
              </div>
            </div>

            <!-- Contenedor Google Calle 360° (Panorámica interactiva actual) -->
            <div id="contenedorVistaCalle360" class="relative w-full h-72 bg-slate-950 hidden">
              <iframe
                id="iframeCalle360Ficha"
                src="https://www.google.com/maps?layer=c&cbll=${item.lat},${item.lng}&cbp=12,0,0,0,0&output=svembed"
                class="w-full h-full border-0"
                loading="lazy"
                allowfullscreen
                title="Google Street View Calle Actual">
              </iframe>
            </div>

            <div class="p-3 bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-xs border-t border-slate-800">
              <div class="flex items-center gap-2">
                <div class="font-mono text-cyan-400 font-bold">${item.lat.toFixed(6)}, ${item.lng.toFixed(6)}</div>
                <span class="text-slate-400">• ${item.calle || item.colonia || 'Municipio de Aguascalientes'}</span>
              </div>
              <div class="flex items-center gap-2">
                <button onclick="ObrasApp.cerrarFicha(); ObrasApp.centrarEnMapa(${item.id});" class="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-300 font-bold rounded-xl text-xs transition flex items-center gap-1.5 cursor-pointer border border-slate-700">
                  <i data-lucide="map" class="w-3.5 h-3.5"></i>
                  <span>Centrar en Visor</span>
                </button>
                ${googleMapsUrl ? `
                  <a href="${googleMapsUrl}" target="_blank" rel="noopener" class="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white font-bold rounded-xl text-xs transition flex items-center gap-1.5" title="Abrir en Google Maps">
                    <i data-lucide="external-link" class="w-3.5 h-3.5"></i>
                    <span>Google Maps</span>
                  </a>
                ` : ''}
                ${dirUrl ? `
                  <a href="${dirUrl}" target="_blank" rel="noopener" class="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white font-bold rounded-xl text-xs transition flex items-center gap-1.5" title="Cómo Llegar con GPS">
                    <i data-lucide="navigation" class="w-3.5 h-3.5"></i>
                    <span>Ruta GPS</span>
                  </a>
                ` : ''}
              </div>
            </div>
          </div>
        ` : ''}

        <div class="pt-2 flex justify-end">
          <button onclick="ObrasApp.cerrarFicha()" class="px-5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs transition cursor-pointer">
            Cerrar Ficha
          </button>
        </div>
      </div>
    `;

    modal.style.display = 'flex';
    modal.classList.remove('hidden');
    if (window.lucide) lucide.createIcons();

    // Iniciar mini mapa satelital HD de inmediato
    this.modoVisorFicha = 'satelite';
    setTimeout(() => {
      this.iniciarMiniMapaSatelital(item);
      if (window.lucide) lucide.createIcons();
    }, 150);
  },

  iniciarMiniMapaSatelital(item) {
    const contenedor = document.getElementById('miniMapaSatelitalFicha');
    if (!contenedor) return;

    if (this.miniMapaSatelital) {
      try { this.miniMapaSatelital.remove(); } catch(e) {}
      this.miniMapaSatelital = null;
    }

    if (!item.lat || !item.lng) return;

    try {
      const miniMapa = L.map('miniMapaSatelitalFicha', {
        center: [item.lat, item.lng],
        zoom: 17,
        zoomControl: true,
        scrollWheelZoom: true,
        attributionControl: false
      });

      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19
      }).addTo(miniMapa);

      L.tileLayer('https://services.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19
      }).addTo(miniMapa);

      if (item.tipoGeom === 'LineString' && item.linea && item.linea.length > 0) {
        const poly = L.polyline(item.linea, {
          color: '#00F0FF',
          weight: 6,
          opacity: 0.95,
          lineCap: 'round',
          lineJoin: 'round'
        }).addTo(miniMapa);
        miniMapa.fitBounds(poly.getBounds(), { padding: [35, 35], maxZoom: 18 });
      } else {
        const markerHtml = `
          <div style="position:relative;display:flex;align-items:center;justify-content:center;width:28px;height:28px;">
            <div style="position:absolute;width:28px;height:28px;border-radius:50%;background:rgba(0,240,255,0.4);animation:ping 1.5s cubic-bezier(0,0,0.2,1) infinite;"></div>
            <div style="width:20px;height:20px;border-radius:50%;background:#00F0FF;border:3px solid white;box-shadow:0 0 10px rgba(0,0,0,0.6);"></div>
          </div>
        `;
        const icon = L.divIcon({
          className: 'custom-satellite-pin',
          html: markerHtml,
          iconSize: [28, 28],
          iconAnchor: [14, 14]
        });
        L.marker([item.lat, item.lng], { icon: icon }).addTo(miniMapa);
      }

      this.miniMapaSatelital = miniMapa;
      setTimeout(() => miniMapa.invalidateSize(), 200);
    } catch(err) {
      console.warn('Error iniciando mini mapa satelital:', err);
    }
  },

  cambiarModoVisorFicha(modo) {
    this.modoVisorFicha = modo;
    const contSat = document.getElementById('contenedorVistaSatelital');
    const contStreet = document.getElementById('contenedorVistaStreetView');
    const contCalle = document.getElementById('contenedorVistaCalle360');
    const btnSat = document.getElementById('btnFichaModoSatelite');
    const btnStreet = document.getElementById('btnFichaModoStreetView');
    const btnCalle = document.getElementById('btnFichaModoCalle360');

    const inactiveCls = "px-2.5 py-1 text-xs font-bold rounded-lg transition text-slate-300 hover:text-white flex items-center gap-1 cursor-pointer";
    const activeCls = "px-2.5 py-1 text-xs font-bold rounded-lg transition bg-cyan-500 text-white shadow-sm flex items-center gap-1 cursor-pointer";

    if (contSat) contSat.classList.toggle('hidden', modo !== 'satelite');
    if (contStreet) contStreet.classList.toggle('hidden', modo !== 'streetview');
    if (contCalle) contCalle.classList.toggle('hidden', modo !== 'calle360');

    if (btnSat) btnSat.className = modo === 'satelite' ? activeCls : inactiveCls;
    if (btnStreet) btnStreet.className = modo === 'streetview' ? activeCls : inactiveCls;
    if (btnCalle) btnCalle.className = modo === 'calle360' ? activeCls : inactiveCls;

    if (modo === 'satelite' && this.miniMapaSatelital) {
      setTimeout(() => this.miniMapaSatelital.invalidateSize(), 60);
    }
    if (window.lucide) lucide.createIcons();
  },

  cerrarFicha() {
    if (this.miniMapaSatelital) {
      try { this.miniMapaSatelital.remove(); } catch(e) {}
      this.miniMapaSatelital = null;
    }
    const modal = document.getElementById('modalFichaObra');
    if (modal) {
      modal.style.display = 'none';
      modal.classList.add('hidden');
    }
  },

  iniciarGraficos() {
    try {
      this.iniciarGraficoRubros();
      this.iniciarGraficoAnual();
      this.iniciarGraficoTopObras();
    } catch(e) {
      console.warn('Error iniciando graficos:', e);
    }
  },

  iniciarGraficoRubros() {
    const canvas = document.getElementById('graficoObraRubros');
    if (!canvas) return;

    const metricas = window.OBRAS_METRICAS.porRubro || [];
    const labels = metricas.map(m => m.nombre);
    const dataMontos = metricas.map(m => m.inversion);
    const colors = metricas.map(m => m.color);

    if (this.graficoRubros) {
      try { this.graficoRubros.destroy(); } catch(e) {}
    }

    const ctx = canvas.getContext('2d');
    this.graficoRubros = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: labels,
        datasets: [{
          data: dataMontos,
          backgroundColor: colors,
          borderWidth: 2,
          borderColor: '#ffffff',
          hoverOffset: 6
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              boxWidth: 10,
              font: { size: 10, family: 'sans-serif' },
              padding: 8
            }
          },
          tooltip: {
            callbacks: {
              label: (context) => {
                const val = context.raw || 0;
                if (this.modoGraficoRubro === 'monto') {
                  return ` ${context.label}: $${(val / 1000000).toFixed(2)}M MXN`;
                }
                return ` ${context.label}: ${val} proyectos`;
              }
            }
          }
        },
        onClick: (evt, elements) => {
          if (elements.length > 0) {
            const index = elements[0].index;
            const rubroSel = labels[index];
            const sel = document.getElementById('obraFiltroRubro');
            if (sel) sel.value = rubroSel;
            this.filtrarPorRubro(rubroSel);
          }
        }
      }
    });
  },

  toggleModoGraficoRubro(modo) {
    this.modoGraficoRubro = modo;
    const btnMonto = document.getElementById('btnGraficoRubroMonto');
    const btnCant = document.getElementById('btnGraficoRubroCant');

    if (btnMonto && btnCant) {
      if (modo === 'monto') {
        btnMonto.className = 'px-2.5 py-1 rounded-md text-[10px] font-bold bg-white text-brand-navy shadow-sm cursor-pointer';
        btnCant.className = 'px-2.5 py-1 rounded-md text-[10px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer';
      } else {
        btnCant.className = 'px-2.5 py-1 rounded-md text-[10px] font-bold bg-white text-brand-navy shadow-sm cursor-pointer';
        btnMonto.className = 'px-2.5 py-1 rounded-md text-[10px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer';
      }
    }

    this.actualizarGraficoRubros();
  },

  iniciarGraficoAnual() {
    const canvas = document.getElementById('graficoObraAnual');
    if (!canvas) return;

    const porAnio = window.OBRAS_METRICAS.porAnio || [];
    const labels = porAnio.map(a => a.anio.toString());
    const dataObras = porAnio.map(a => a.total);
    const dataInversionM = porAnio.map(a => (a.inversion / 1000000).toFixed(2));

    if (this.graficoAnual) {
      try { this.graficoAnual.destroy(); } catch(e) {}
    }

    const ctx = canvas.getContext('2d');
    this.graficoAnual = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [
          {
            label: 'Inversión ($ MDP)',
            data: dataInversionM,
            backgroundColor: '#009FB9',
            borderRadius: 6,
            yAxisID: 'y1'
          },
          {
            label: 'Número de Obras',
            data: dataObras,
            backgroundColor: '#0A3B66',
            borderRadius: 6,
            yAxisID: 'y'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'top',
            labels: {
              boxWidth: 10,
              font: { size: 10 }
            }
          },
          tooltip: {
            callbacks: {
              label: (context) => {
                if (context.datasetIndex === 0) {
                  return ` Inversión: $${context.raw}M MXN`;
                }
                return ` Proyectos: ${context.raw} obras`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { font: { size: 10, weight: 'bold' } }
          },
          y: {
            type: 'linear',
            display: true,
            position: 'left',
            title: {
              display: true,
              text: 'Obras',
              font: { size: 10, weight: 'bold' },
              color: '#0A3B66'
            },
            grid: { color: '#f1f5f9' },
            ticks: { font: { size: 9 } }
          },
          y1: {
            type: 'linear',
            display: true,
            position: 'right',
            title: {
              display: true,
              text: 'Inversión ($ MDP)',
              font: { size: 10, weight: 'bold' },
              color: '#009FB9'
            },
            grid: { drawOnChartArea: false },
            ticks: { font: { size: 9 }, callback: (v) => `$${v}M` }
          }
        },
        onClick: (evt, elements) => {
          if (elements.length > 0) {
            const index = elements[0].index;
            const anioSel = labels[index];
            const tabBtn = document.getElementById(`tabObraAnio${anioSel}`);
            this.filtrarPorAnio(anioSel, tabBtn);
          }
        }
      }
    });
  },

  iniciarGraficoTopObras() {
    this.actualizarGraficoTopObras();
  },

  actualizarGraficos() {
    this.actualizarGraficoRubros();
    this.actualizarGraficoTopObras();
  },

  actualizarGraficoRubros() {
    if (!this.graficoRubros) return;

    const rubrosMap = {};
    const rubrosColores = {};
    (window.OBRAS_METRICAS.porRubro || []).forEach(r => {
      rubrosMap[r.nombre] = { total: 0, inversion: 0 };
      rubrosColores[r.nombre] = r.color;
    });

    this.itemsFiltrados.forEach(item => {
      if (!rubrosMap[item.rubro]) {
        rubrosMap[item.rubro] = { total: 0, inversion: 0 };
      }
      rubrosMap[item.rubro].total += 1;
      rubrosMap[item.rubro].inversion += (item.monto || 0);
    });

    const activeRubros = Object.keys(rubrosMap).filter(k => rubrosMap[k].total > 0);
    const labels = activeRubros;
    const data = activeRubros.map(k => this.modoGraficoRubro === 'monto' ? rubrosMap[k].inversion : rubrosMap[k].total);
    const colors = activeRubros.map(k => rubrosColores[k] || '#009FB9');

    this.graficoRubros.data.labels = labels;
    this.graficoRubros.data.datasets[0].data = data;
    this.graficoRubros.data.datasets[0].backgroundColor = colors;
    this.graficoRubros.update();
  },

  actualizarGraficoTopObras() {
    const canvas = document.getElementById('graficoObraTop');
    if (!canvas) return;

    const obrasConMonto = [...this.itemsFiltrados].filter(o => o.monto > 0).sort((a, b) => b.monto - a.monto).slice(0, 6);

    const labels = obrasConMonto.map(o => {
      const short = o.nombre.length > 25 ? o.nombre.substring(0, 22) + '...' : o.nombre;
      return short;
    });
    const data = obrasConMonto.map(o => (o.monto / 1000000).toFixed(2));
    const colors = obrasConMonto.map(o => {
      const info = this.iconosRubro[o.rubro];
      return info ? info.color : '#009FB9';
    });

    if (this.graficoTopObras) {
      try { this.graficoTopObras.destroy(); } catch(e) {}
    }

    const ctx = canvas.getContext('2d');
    this.graficoTopObras = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: labels,
        datasets: [{
          label: 'Inversión ($ MDP)',
          data: data,
          backgroundColor: colors,
          borderRadius: 6
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => {
                if (items.length > 0) {
                  const idx = items[0].dataIndex;
                  return obrasConMonto[idx].nombre;
                }
                return '';
              },
              label: (context) => {
                const idx = context.dataIndex;
                const o = obrasConMonto[idx];
                return ` Inversión: $${context.raw}M MXN (${o.rubro})`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { color: '#f1f5f9' },
            ticks: { font: { size: 9 } }
          },
          y: {
            grid: { display: false },
            ticks: { font: { size: 9 } }
          }
        },
        onClick: (evt, elements) => {
          if (elements.length > 0) {
            const index = elements[0].index;
            const targetObra = obrasConMonto[index];
            if (targetObra) {
              this.centrarEnMapa(targetObra.id);
            }
          }
        }
      }
    });
  },

  exportarCSV() {
    const items = this.itemsFiltrados || [];
    if (items.length === 0) {
      alert('No hay datos para exportar con los filtros actuales.');
      return;
    }

    const headers = ['ID', 'Año', 'Clave / Contrato', 'Nombre de Obra', 'Descripción', 'Rubro / Sector', 'Monto Inversión (MXN)', 'Colonia / Localidad', 'Tipo Geometría', 'Latitud', 'Longitud', 'Fuente'];
    
    let csvContent = '\uFEFF';
    csvContent += headers.map(h => `"${h}"`).join(',') + '\r\n';

    items.forEach(i => {
      const row = [
        i.id,
        i.anio,
        (i.clave || '').replace(/"/g, '""'),
        (i.nombre || '').replace(/"/g, '""'),
        (i.descripcion || '').replace(/"/g, '""'),
        (i.rubro || '').replace(/"/g, '""'),
        i.monto || 0,
        (i.colonia || '').replace(/"/g, '""'),
        i.tipoGeom,
        i.lat || '',
        i.lng || '',
        (i.fuente || '').replace(/"/g, '""')
      ];
      csvContent += row.map(v => `"${v}"`).join(',') + '\r\n';
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `PIMAgs_Obra_Publica_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
};
